import { db } from "../db.js";
import {
  searchWikipedia,
  searchDuckDuckGo,
  searchHackerNews,
  verifyUrl,
} from "../tools/researchTools.js";
import { generateStructuredJSON, getActiveModelConfig } from "./llmClient.js";

function updateAgentRun(runId, patch) {
  const fields = [];
  const values = [];
  for (const [k, v] of Object.entries(patch)) {
    fields.push(`${k} = ?`);
    values.push(v);
  }
  values.push(runId);
  db.prepare(`UPDATE agent_runs SET ${fields.join(", ")} WHERE id = ?`).run(...values);
}

function insertEvidence(projectId, agentKey, item) {
  db.prepare(
    `INSERT INTO evidence_items (
      project_id, agent_key, claim_text, claim_type, verification_status,
      confidence_score, confidence_reason, source_url, source_name, published_date, retrieved_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    projectId,
    agentKey,
    item.claim_text,
    item.claim_type || "assumption",
    item.verification_status || "unverified",
    Number.isFinite(item.confidence_score) ? item.confidence_score : 50,
    item.confidence_reason || "Requires founder verification.",
    item.source_url || "",
    item.source_name || "",
    item.published_date || "",
    item.retrieved_at || new Date().toISOString()
  );
}

function buildKeywords(project) {
  const raw = `${project.title} ${project.category} ${project.target_market}`.replace(
    /[^\w\s]/g,
    " "
  );
  const words = raw
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 5);
  return words.join(" ") || project.title;
}

async function runMarketAgent(project, runId, revisionNotes = "") {
  const start = Date.now();
  const startedAt = new Date().toISOString();
  updateAgentRun(runId, { status: "running", started_at: startedAt });

  const queryBase = buildKeywords(project);
  const marketQuery = `${project.category} ${project.target_market}`.slice(0, 80);

  const [wikiRes, ddgRes] = await Promise.all([
    searchWikipedia(queryBase),
    searchDuckDuckGo(marketQuery),
  ]);

  const combinedResults = [...wikiRes.results, ...ddgRes.results].slice(0, 6);
  const verifiedChecks = await Promise.all(
    combinedResults.slice(0, 3).map((r) => verifyUrl(r.url))
  );

  const toolsUsed = [
    `wikipedia_search("${queryBase}") -> ${wikiRes.results.length} hits`,
    `duckduckgo_search("${marketQuery}") -> ${ddgRes.results.length} hits`,
    `url_verifier(${verifiedChecks.length} URLs checked)`,
  ];

  const llmRes = await generateStructuredJSON({
    systemPrompt: `You are the Market Research Agent for VenturePilot AI.
Analyze ONLY the provided startup idea and retrieved live web sources.
CRITICAL RULES:
- Never invent market sizes, percentages, or statistics not in the retrieved sources.
- If market size or growth data is missing, list it explicitly in "missing_data".
- Return JSON: { "summary": string, "opportunities": string[], "trends": string[], "missing_data": string[] }`,
    userPrompt: JSON.stringify({
      startup: {
        title: project.title,
        category: project.category,
        target_market: project.target_market,
        problem_statement: project.problem_statement,
        idea_summary: project.idea_summary,
      },
      revisionNotes,
      retrievedSources: combinedResults,
    }),
  });

  const findings = llmRes.ok && llmRes.data
    ? {
        summary: llmRes.data.summary || "Market research synthesized from retrieved public sources.",
        opportunities: Array.isArray(llmRes.data.opportunities) ? llmRes.data.opportunities : [],
        trends: Array.isArray(llmRes.data.trends) ? llmRes.data.trends : [],
        missing_data: Array.isArray(llmRes.data.missing_data) ? llmRes.data.missing_data : [],
      }
    : {
        summary:
          combinedResults.length > 0
            ? `Retrieved ${combinedResults.length} public reference sources for ${project.category} targeting ${project.target_market}.`
            : `No direct public market summaries returned for "${marketQuery}". Treat market sizing as unverified until primary interviews are completed.`,
        opportunities: [
          `Address "${project.problem_statement.slice(0, 110)}" for ${project.target_market}`,
          revisionNotes ? `Revision focus: ${revisionNotes}` : "Narrow initial wedge to an underserved early-adopter sub-segment",
        ],
        trends: combinedResults.slice(0, 3).map((r) => `${r.title}: ${r.snippet.slice(0, 140)}`),
        missing_data: [
          "Verified 2026 TAM/SAM/SOM revenue figures were not returned by free public APIs; avoid citing unverified market size numbers.",
        ],
      };

  for (let i = 0; i < combinedResults.length; i++) {
    const src = combinedResults[i];
    const check = verifiedChecks[i];
    insertEvidence(project.id, "market", {
      claim_text: `${src.title}: ${src.snippet.slice(0, 180)}`,
      claim_type: "fact",
      verification_status: check?.reachable ? "verified_source" : "unverified",
      confidence_score: check?.reachable ? 85 : 55,
      confidence_reason: check?.reachable
        ? `Live HTTP ${check.status} verified on ${src.sourceName}.`
        : "Retrieved from public search index; direct URL check was not reachable or skipped.",
      source_url: src.url,
      source_name: src.sourceName,
      published_date: src.publishedDate || check?.publishedDate || "",
    });
  }

  if (combinedResults.length === 0) {
    insertEvidence(project.id, "market", {
      claim_text: `Market demand exists for ${project.title} in ${project.target_market}.`,
      claim_type: "assumption",
      verification_status: "unverified",
      confidence_score: 40,
      confidence_reason: "No external public sources matched this niche query; requires primary founder validation.",
      source_name: "System Limitation Notice",
    });
  }

  const duration = Date.now() - start;
  updateAgentRun(runId, {
    status: "completed",
    completed_at: new Date().toISOString(),
    duration_ms: duration,
    model_used: llmRes.ok ? llmRes.modelUsed : "tool-backed-deterministic",
    tools_used: JSON.stringify(toolsUsed),
    findings_json: JSON.stringify(findings),
  });

  return { findings, duration, modelUsed: llmRes.ok ? llmRes.modelUsed : "tool-backed-deterministic" };
}

async function runCompetitorAgent(project, runId, revisionNotes = "") {
  const start = Date.now();
  updateAgentRun(runId, { status: "running", started_at: new Date().toISOString() });

  const compQuery = `${project.category} software tools ${buildKeywords(project)}`.slice(0, 80);
  const [ddgRes, hnRes] = await Promise.all([
    searchDuckDuckGo(compQuery),
    searchHackerNews(`${project.category} ${project.title}`.slice(0, 60)),
  ]);

  const sources = [...ddgRes.results, ...hnRes.results].slice(0, 6);
  const urlChecks = await Promise.all(sources.slice(0, 3).map((s) => verifyUrl(s.url)));

  const toolsUsed = [
    `duckduckgo_search("${compQuery}") -> ${ddgRes.results.length} hits`,
    `hn_algolia_search("${project.category}") -> ${hnRes.results.length} hits`,
    `url_verifier(${urlChecks.length} URLs checked)`,
  ];

  const llmRes = await generateStructuredJSON({
    systemPrompt: `You are the Competitor Intelligence Agent for VenturePilot AI.
Analyze ONLY the retrieved sources and startup context.
CRITICAL RULES:
- Do NOT invent competitor names or fake pricing. If pricing is not in the retrieved sources, state "Pricing not verified in retrieved public sources".
- Every competitor entry must include a real "source_url" from the retrieved sources (or "" if none).
- Return JSON: { "summary": string, "competitors": [{ "name": string, "positioning": string, "pricing": string, "strengths": string, "weaknesses": string, "source_url": string }], "market_gaps": string[] }`,
    userPrompt: JSON.stringify({
      startup: {
        title: project.title,
        category: project.category,
        target_market: project.target_market,
        idea_summary: project.idea_summary,
        founder_notes: project.founder_notes,
      },
      revisionNotes,
      retrievedSources: sources,
    }),
  });

  const findings = llmRes.ok && llmRes.data
    ? {
        summary: llmRes.data.summary || "Competitor landscape derived from retrieved public discussions and listings.",
        competitors: Array.isArray(llmRes.data.competitors) ? llmRes.data.competitors : [],
        market_gaps: Array.isArray(llmRes.data.market_gaps) ? llmRes.data.market_gaps : [],
      }
    : {
        summary:
          sources.length > 0
            ? `Analyzed ${sources.length} live public references (DuckDuckGo & Hacker News) for competing approaches.`
            : "No direct public competitor pages were returned; manual competitor URL entry by the founder is recommended.",
        competitors: sources.slice(0, 3).map((s) => ({
          name: s.title.slice(0, 64),
          positioning: s.snippet.slice(0, 140),
          pricing: "Pricing not verified in retrieved public sources",
          strengths: `Public visibility on ${s.sourceName}`,
          weaknesses: "Specific workflow fit for target segment requires direct comparison",
          source_url: s.url,
        })),
        market_gaps: [
          `Workflow-specific automation for ${project.target_market}`,
          revisionNotes ? `Revision focus: ${revisionNotes}` : "Transparent self-serve onboarding without enterprise lock-in",
        ],
      };

  for (let i = 0; i < Math.min(sources.length, 3); i++) {
    const s = sources[i];
    const check = urlChecks[i];
    insertEvidence(project.id, "competitor", {
      claim_text: `Related market/competitor reference: ${s.title}`,
      claim_type: "fact",
      verification_status: check?.reachable ? "verified_source" : "unverified",
      confidence_score: check?.reachable ? 82 : 52,
      confidence_reason: check?.reachable
        ? `HTTP ${check.status} reachable on ${s.sourceName}.`
        : "Found via public search API; live page reachability unconfirmed.",
      source_url: s.url,
      source_name: s.sourceName,
      published_date: s.publishedDate || "",
    });
  }

  const duration = Date.now() - start;
  updateAgentRun(runId, {
    status: "completed",
    completed_at: new Date().toISOString(),
    duration_ms: duration,
    model_used: llmRes.ok ? llmRes.modelUsed : "tool-backed-deterministic",
    tools_used: JSON.stringify(toolsUsed),
    findings_json: JSON.stringify(findings),
  });

  return { findings, duration, modelUsed: llmRes.ok ? llmRes.modelUsed : "tool-backed-deterministic" };
}

async function runCustomerAgent(project, runId, revisionNotes = "") {
  const start = Date.now();
  updateAgentRun(runId, { status: "running", started_at: new Date().toISOString() });

  const feedbackRows = db
    .prepare("SELECT * FROM customer_feedback WHERE project_id = ? ORDER BY id DESC")
    .all(project.id);

  const toolsUsed = [
    `customer_feedback_db_lookup(${feedbackRows.length} founder entries)`,
    "segment_analyzer",
    "interview_question_generator",
  ];

  const llmRes = await generateStructuredJSON({
    systemPrompt: `You are the Customer Discovery Agent for VenturePilot AI.
Separate real founder-provided customer feedback from AI-generated assumptions.
Never invent fake customer quotes or testimonials.
Return JSON: { "summary": string, "segments": string[], "ai_assumptions": string[], "interview_questions": string[] }`,
    userPrompt: JSON.stringify({
      startup: {
        title: project.title,
        target_market: project.target_market,
        problem_statement: project.problem_statement,
        founder_notes: project.founder_notes,
      },
      realCustomerFeedback: feedbackRows,
      revisionNotes,
    }),
  });

  const findings = llmRes.ok && llmRes.data
    ? {
        summary: llmRes.data.summary || "Customer segments and discovery plan prepared.",
        segments: Array.isArray(llmRes.data.segments) ? llmRes.data.segments : [project.target_market],
        ai_assumptions: Array.isArray(llmRes.data.ai_assumptions) ? llmRes.data.ai_assumptions : [],
        interview_questions: Array.isArray(llmRes.data.interview_questions)
          ? llmRes.data.interview_questions
          : [],
      }
    : {
        summary:
          feedbackRows.length > 0
            ? `Organized ${feedbackRows.length} real founder-logged customer feedback entries alongside AI hypotheses.`
            : `No real customer interviews logged yet. Generated unbiased discovery questions for ${project.target_market}.`,
        segments: [
          project.target_market,
          `Operations / decision-makers experiencing: ${project.problem_statement.slice(0, 90)}`,
        ],
        ai_assumptions: [
          `Target buyers experience "${project.problem_statement.slice(0, 80)}" frequently enough to adopt a new tool (unverified AI assumption).`,
          revisionNotes ? `Revision focus: ${revisionNotes}` : "Buyers have budget authority for a self-serve monthly subscription.",
        ],
        interview_questions: [
          `Tell me about the last time you dealt with ${project.problem_statement.slice(0, 70)}—what did you do?`,
          "What tools, spreadsheets, or workarounds are you currently paying for or using?",
          "If this problem disappeared tomorrow, what measurable impact would it have on your week?",
        ],
      };

  insertEvidence(project.id, "customer", {
    claim_text: findings.ai_assumptions[0] || `Target segment ${project.target_market} has an urgent unmet need.`,
    claim_type: "assumption",
    verification_status: feedbackRows.length > 0 ? "founder_validated" : "unverified",
    confidence_score: feedbackRows.length > 0 ? 75 : 42,
    confidence_reason:
      feedbackRows.length > 0
        ? `Backed by ${feedbackRows.length} founder-logged customer interview(s).`
        : "Pure AI assumption—zero real customer interviews logged in the workspace yet.",
    source_name: feedbackRows.length > 0 ? "Founder Customer Discovery Log" : "AI Assumption (Unverified)",
  });

  const duration = Date.now() - start;
  updateAgentRun(runId, {
    status: "completed",
    completed_at: new Date().toISOString(),
    duration_ms: duration,
    model_used: llmRes.ok ? llmRes.modelUsed : "tool-backed-deterministic",
    tools_used: JSON.stringify(toolsUsed),
    findings_json: JSON.stringify(findings),
  });

  return { findings, duration, modelUsed: llmRes.ok ? llmRes.modelUsed : "tool-backed-deterministic" };
}

async function runOpportunityAgent(project, runId, marketFindings, competitorFindings, customerFindings, revisionNotes = "") {
  const start = Date.now();
  updateAgentRun(runId, { status: "running", started_at: new Date().toISOString() });

  const toolsUsed = ["viability_analyzer", "experiment_designer"];

  const llmRes = await generateStructuredJSON({
    systemPrompt: `You are the Business Opportunity Agent for VenturePilot AI.
Evaluate viability, business models, risks, and practical validation experiments based ONLY on the project and prior agent findings.
Explain your reasoning clearly. Do not fabricate revenue projections.
Return JSON: { "summary": string, "business_models": string[], "risks": string[], "experiments": string[] }`,
    userPrompt: JSON.stringify({
      startup: {
        title: project.title,
        target_market: project.target_market,
        problem_statement: project.problem_statement,
        idea_summary: project.idea_summary,
      },
      marketFindings,
      competitorFindings,
      customerFindings,
      revisionNotes,
    }),
  });

  const findings = llmRes.ok && llmRes.data
    ? {
        summary: llmRes.data.summary || "Business viability and validation experiment plan prepared.",
        business_models: Array.isArray(llmRes.data.business_models) ? llmRes.data.business_models : [],
        risks: Array.isArray(llmRes.data.risks) ? llmRes.data.risks : [],
        experiments: Array.isArray(llmRes.data.experiments) ? llmRes.data.experiments : [],
      }
    : {
        summary: `${project.title} targets a concrete pain point (${project.problem_statement.slice(0, 90)}). Viability depends on validating willingness-to-pay before building full automation.`,
        business_models: [
          "Concierge / Pilot-first B2B SaaS subscription (validate price point via 5 paid pilots)",
          "Usage-based or tiered team workspace",
        ],
        risks: [
          "Building product features before confirming problem urgency with 10+ target buyers",
          "Incumbent workflow inertia (spreadsheets / manual processes)",
        ],
        experiments: [
          `Run a 7-day concierge MVP test with 5 prospects from ${project.target_market} using manual/semi-automated workflows.`,
          "Test a clear landing page + discovery call CTA to measure problem-solution resonance before engineering.",
        ],
      };

  insertEvidence(project.id, "opportunity", {
    claim_text: `Recommended validation experiment: ${findings.experiments[0] || "Concierge MVP pilot"}`,
    claim_type: "estimate",
    verification_status: "unverified",
    confidence_score: 60,
    confidence_reason: "Strategic recommendation derived from problem structure; outcome depends on real-world test.",
    source_name: "Business Opportunity Agent",
  });

  const duration = Date.now() - start;
  updateAgentRun(runId, {
    status: "completed",
    completed_at: new Date().toISOString(),
    duration_ms: duration,
    model_used: llmRes.ok ? llmRes.modelUsed : "tool-backed-deterministic",
    tools_used: JSON.stringify(toolsUsed),
    findings_json: JSON.stringify(findings),
  });

  return { findings, duration, modelUsed: llmRes.ok ? llmRes.modelUsed : "tool-backed-deterministic" };
}

async function runCoordinatorSynthesis(project, runId, marketRes, compRes, _custRes, _oppRes) {
  const start = Date.now();
  updateAgentRun(runId, { status: "running", started_at: new Date().toISOString() });

  const evidenceRows = db
    .prepare("SELECT * FROM evidence_items WHERE project_id = ?")
    .all(project.id);

  const verifiedCount = evidenceRows.filter((e) => e.verification_status === "verified_source").length;
  const unverifiedCount = evidenceRows.filter((e) => e.verification_status === "unverified").length;
  const feedbackCount = db
    .prepare("SELECT COUNT(*) as cnt FROM customer_feedback WHERE project_id = ?")
    .get(project.id).cnt;

  const contradictions = [];
  if (verifiedCount === 0) {
    contradictions.push(
      "Zero external URLs passed live source verification; market claims must be treated as unverified hypotheses."
    );
  }
  if (feedbackCount === 0) {
    contradictions.push(
      "Customer Discovery Agent has 0 real founder-logged interviews; customer pain points remain AI assumptions."
    );
  }
  if ((compRes.findings.competitors || []).length === 0) {
    contradictions.push(
      "No direct competitors were verified in public APIs; assume hidden/manual alternatives exist (e.g., spreadsheets or agencies)."
    );
  }

  const missingInfo = [
    ...(marketRes.findings.missing_data || []),
    ...(feedbackCount === 0 ? ["Primary customer interview transcripts or survey responses."] : []),
  ];

  const readinessScore = Math.min(
    95,
    40 + verifiedCount * 10 + (feedbackCount > 0 ? 15 : 0) + ((compRes.findings.competitors || []).length > 0 ? 10 : 0)
  );

  const findings = {
    summary: `Coordinator completed multi-agent orchestration for ${project.title}. Verified ${verifiedCount} external source(s), flagged ${unverifiedCount} unverified claim(s), and detected ${contradictions.length} gap/contradiction notice(s). Human approval is required before finalizing.`,
    contradictions,
    missing_info: missingInfo,
    readiness_score: readinessScore,
  };

  const duration = Date.now() - start;
  updateAgentRun(runId, {
    status: "completed",
    completed_at: new Date().toISOString(),
    duration_ms: duration,
    model_used: marketRes.modelUsed || getActiveModelConfig().model,
    tools_used: JSON.stringify(["task_decomposition", "contradiction_checker", "evidence_aggregator"]),
    findings_json: JSON.stringify(findings),
  });

  return { findings, duration };
}

export async function runMultiAgentPipeline(projectId) {
  const project = db.prepare("SELECT * FROM projects WHERE id = ?").get(projectId);
  if (!project) return;

  const pipelineStart = Date.now();
  db.prepare("UPDATE projects SET status = 'researching', updated_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    projectId
  );

  // Clear previous runs/evidence if re-running from scratch
  db.prepare("DELETE FROM agent_runs WHERE project_id = ?").run(projectId);
  db.prepare("DELETE FROM evidence_items WHERE project_id = ?").run(projectId);

  const agents = [
    { key: "coordinator", name: "AI Research Coordinator" },
    { key: "market", name: "Market Research Agent" },
    { key: "competitor", name: "Competitor Intelligence Agent" },
    { key: "customer", name: "Customer Discovery Agent" },
    { key: "opportunity", name: "Business Opportunity Agent" },
  ];

  const runIds = {};
  const insertRun = db.prepare(
    `INSERT INTO agent_runs (project_id, agent_key, agent_name, status) VALUES (?, ?, ?, 'pending')`
  );
  for (const ag of agents) {
    const r = insertRun.run(projectId, ag.key, ag.name);
    runIds[ag.key] = r.lastInsertRowid;
  }

  try {
    // Run Market, Competitor, and Customer agents in parallel
    const [marketRes, compRes, custRes] = await Promise.all([
      runMarketAgent(project, runIds.market),
      runCompetitorAgent(project, runIds.competitor),
      runCustomerAgent(project, runIds.customer),
    ]);

    // Business Opportunity Agent synthesizes prior outputs
    const oppRes = await runOpportunityAgent(
      project,
      runIds.opportunity,
      marketRes.findings,
      compRes.findings,
      custRes.findings
    );

    // Coordinator final synthesis & contradiction detection
    await runCoordinatorSynthesis(project, runIds.coordinator, marketRes, compRes, custRes, oppRes);

    const totalMs = Date.now() - pipelineStart;
    db.prepare(
      `UPDATE projects
       SET status = 'awaiting_review',
           human_decision = 'pending',
           measured_duration_ms = ?,
           model_used = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(totalMs, marketRes.modelUsed || "tool-backed-deterministic", new Date().toISOString(), projectId);
  } catch (err) {
    db.prepare("UPDATE projects SET status = 'failed', updated_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      projectId
    );
    console.error("Pipeline error:", err);
  }
}

export async function runRevisionForProject(projectId, targetAgent, revisionNotes) {
  const project = db.prepare("SELECT * FROM projects WHERE id = ?").get(projectId);
  if (!project) return;

  const start = Date.now();
  const agentKey = targetAgent && targetAgent !== "all" ? targetAgent : "market";
  const existingRun = db
    .prepare("SELECT * FROM agent_runs WHERE project_id = ? AND agent_key = ?")
    .get(projectId, agentKey);

  if (!existingRun) return;

  if (agentKey === "market") {
    await runMarketAgent(project, existingRun.id, revisionNotes);
  } else if (agentKey === "competitor") {
    await runCompetitorAgent(project, existingRun.id, revisionNotes);
  } else if (agentKey === "customer") {
    await runCustomerAgent(project, existingRun.id, revisionNotes);
  } else if (agentKey === "opportunity") {
    const marketRun = db.prepare("SELECT findings_json FROM agent_runs WHERE project_id = ? AND agent_key = 'market'").get(projectId);
    const compRun = db.prepare("SELECT findings_json FROM agent_runs WHERE project_id = ? AND agent_key = 'competitor'").get(projectId);
    const custRun = db.prepare("SELECT findings_json FROM agent_runs WHERE project_id = ? AND agent_key = 'customer'").get(projectId);
    await runOpportunityAgent(
      project,
      existingRun.id,
      JSON.parse(marketRun?.findings_json || "{}"),
      JSON.parse(compRun?.findings_json || "{}"),
      JSON.parse(custRun?.findings_json || "{}"),
      revisionNotes
    );
  }

  const extraMs = Date.now() - start;
  db.prepare(
    `UPDATE projects
     SET status = 'awaiting_review',
         measured_duration_ms = measured_duration_ms + ?,
         updated_at = ?
     WHERE id = ?`
  ).run(extraMs, new Date().toISOString(), projectId);
}
