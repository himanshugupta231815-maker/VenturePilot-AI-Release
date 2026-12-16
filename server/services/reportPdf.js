import PDFDocument from "pdfkit";

export function buildReportData(project, agentRuns, evidence, customerFeedback, reviewLogs) {
  const byKey = Object.fromEntries(agentRuns.map((r) => [r.agent_key, r]));
  const coord = byKey.coordinator?.human_edited || byKey.coordinator?.findings || {};
  const market = byKey.market?.human_edited || byKey.market?.findings || {};
  const comp = byKey.competitor?.human_edited || byKey.competitor?.findings || {};
  const cust = byKey.customer?.human_edited || byKey.customer?.findings || {};
  const opp = byKey.opportunity?.human_edited || byKey.opportunity?.findings || {};

  return {
    generatedAt: new Date().toISOString(),
    project: {
      title: project.title,
      category: project.category,
      industry: project.industry || project.category,
      geography: project.geography || "Global",
      target_market: project.target_market,
      problem_statement: project.problem_statement,
      proposed_solution: project.proposed_solution || project.idea_summary,
      business_model: project.business_model || "To be validated",
      startup_stage: project.startup_stage || "Idea",
      human_decision: project.human_decision,
      human_feedback: project.human_feedback,
      measured_duration_ms: project.measured_duration_ms,
      manual_baseline_minutes: project.manual_baseline_minutes,
      model_used: project.model_used,
    },
    executiveSummary: coord.summary || "Multi-agent research completed.",
    contradictions: coord.contradictions || [],
    missingInfo: coord.missing_info || [],
    marketResearch: market,
    competitorAnalysis: comp,
    customerDiscovery: {
      ...cust,
      realCustomerFeedback: customerFeedback,
    },
    businessOpportunity: opp,
    evidence: evidence.map((e) => ({
      claim: e.claim_text,
      type: e.claim_type,
      status: e.verification_status,
      confidence: e.confidence_score,
      reason: e.confidence_reason,
      sourceUrl: e.source_url,
      sourceName: e.source_name,
      challenged: Boolean(e.challenged_by_human),
      challengeNote: e.human_challenge_note,
    })),
    reviewLogs,
  };
}

export function streamReportPdf(reportData, res) {
  const doc = new PDFDocument({ margin: 50, size: "A4" });
  const filename = `${String(reportData.project.title || "venturepilot-report")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")}-validation-report.pdf`;

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  doc.pipe(res);

  const navy = "#030f2e";
  const slate = "#596078";

  // Header
  doc.fillColor(navy).fontSize(22).text("VenturePilot AI — Startup Validation Report");
  doc.moveDown(0.3);
  doc
    .fillColor(slate)
    .fontSize(10)
    .text(
      `Generated: ${reportData.generatedAt.slice(0, 19).replace("T", " ")} UTC  |  Human Decision: ${String(
        reportData.project.human_decision
      ).toUpperCase()}`
    );
  doc.moveDown(1);

  const section = (title) => {
    doc.moveDown(0.5);
    doc.fillColor(navy).fontSize(14).text(title);
    doc.moveDown(0.25);
  };

  const body = (text) => {
    doc.fillColor("#111827").fontSize(10.5).text(String(text || "—"), { lineGap: 3 });
  };

  section("1. Startup Overview");
  body(`Startup: ${reportData.project.title} (${reportData.project.industry} · ${reportData.project.geography})`);
  body(`Stage: ${reportData.project.startup_stage}  |  Target Market: ${reportData.project.target_market}`);
  body(`Problem: ${reportData.project.problem_statement}`);
  body(`Proposed Solution: ${reportData.project.proposed_solution}`);
  body(`Business Model: ${reportData.project.business_model}`);

  section("2. Executive Summary & Coordinator Audit");
  body(reportData.executiveSummary);
  if (reportData.contradictions.length > 0) {
    body(`Contradictions / Gaps: ${reportData.contradictions.join(" | ")}`);
  }

  section("3. Market Research");
  body(reportData.marketResearch.summary);
  if (reportData.marketResearch.opportunities?.length) {
    body(`Opportunities: ${reportData.marketResearch.opportunities.join("; ")}`);
  }
  if (reportData.marketResearch.missing_data?.length) {
    body(`Missing Data: ${reportData.marketResearch.missing_data.join("; ")}`);
  }

  section("4. Competitor Intelligence");
  body(reportData.competitorAnalysis.summary);
  for (const c of reportData.competitorAnalysis.competitors || []) {
    body(`• ${c.name}: ${c.positioning} | Pricing: ${c.pricing} | Source: ${c.source_url || "None"}`);
  }

  section("5. Customer Discovery (Real Feedback vs. AI Assumptions)");
  body(reportData.customerDiscovery.summary);
  body(`AI Assumptions: ${(reportData.customerDiscovery.ai_assumptions || []).join("; ") || "None"}`);
  body(
    `Real Founder-Logged Interviews (${reportData.customerDiscovery.realCustomerFeedback.length}):`
  );
  for (const fb of reportData.customerDiscovery.realCustomerFeedback) {
    body(`• [${fb.segment} / ${fb.interviewee_role}] ${fb.pain_point} — "${fb.quote_or_note}"`);
  }

  section("6. Business Opportunity & Experiments");
  body(reportData.businessOpportunity.summary);
  body(`Risks: ${(reportData.businessOpportunity.risks || []).join("; ")}`);
  body(`Experiments: ${(reportData.businessOpportunity.experiments || []).join("; ")}`);

  section("7. Evidence & Verification Ledger");
  for (const ev of reportData.evidence) {
    body(
      `• [${ev.status.toUpperCase()} | ${ev.type.toUpperCase()} | ${ev.confidence}%] ${ev.claim} (${
        ev.sourceUrl || ev.sourceName || "No external URL"
      })`
    );
  }

  section("8. Human-in-the-Loop Sign-off & Time Saved");
  body(`Founder Decision: ${String(reportData.project.human_decision).toUpperCase()}`);
  body(`Founder Feedback: ${reportData.project.human_feedback || "None recorded"}`);
  const sec = ((reportData.project.measured_duration_ms || 0) / 1000).toFixed(1);
  const hrs = ((reportData.project.manual_baseline_minutes || 1110) / 60).toFixed(1);
  body(`Measured AI Execution: ${sec}s vs. Estimated Manual Baseline: ${hrs} hours`);

  doc.end();
}
