import PDFDocument from "pdfkit";

export function buildReportData(project, researchRun, agentRuns, evidence, customerFeedback, reviewLogs) {
  const byKey = Object.fromEntries(agentRuns.map((r) => [r.agent_key, r]));
  const pickFindings = (key) => {
    const r = byKey[key];
    if (!r) return {};
    if (r.human_review_status === "rejected") {
      return { summary: "[REJECTED BY FOUNDER — Excluded from approved conclusions]", rejected: true };
    }
    return r.human_edited || r.findings || {};
  };

  const coord = pickFindings("coordinator");
  const market = pickFindings("market");
  const comp = pickFindings("competitor");
  const cust = pickFindings("customer");
  const opp = pickFindings("opportunity");

  const realFeedback = customerFeedback.filter((f) => f.is_sample !== 1);

  return {
    generatedAt: new Date().toISOString(),
    researchRunId: researchRun?.id || null,
    runNumber: researchRun?.run_number || 1,
    aiDisclosure: {
      provider: researchRun?.model_provider || "unknown",
      model: researchRun?.model_name || project.model_used || "unknown",
      isFallback: Boolean(researchRun?.is_fallback),
    },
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
      measured_duration_ms: researchRun?.duration_ms ?? project.measured_duration_ms,
      manual_baseline_minutes: project.manual_baseline_minutes,
      baseline_source: project.baseline_source,
    },
    executiveSummary: coord.summary || "Multi-agent research completed.",
    contradictions: coord.contradictions || [],
    missingInfo: coord.missing_info || [],
    marketResearch: market,
    competitorAnalysis: comp,
    customerDiscovery: {
      ...cust,
      realCustomerFeedback: realFeedback,
    },
    businessOpportunity: opp,
    approvedFindings: agentRuns
      .filter((r) => r.human_review_status === "approved")
      .map((r) => r.agent_name),
    rejectedFindings: agentRuns
      .filter((r) => r.human_review_status === "rejected")
      .map((r) => r.agent_name),
    evidence: evidence.map((e) => ({
      claim: e.claim_text,
      type: e.claim_type,
      status: e.verification_status,
      method: e.verification_method,
      confidence: e.confidence_score,
      reason: e.confidence_reason,
      sourceUrl: e.source_url,
      sourceDomain: e.source_domain,
      sourceName: e.source_name,
      excerpt: e.source_excerpt,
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

  doc.fillColor(navy).fontSize(22).text("VenturePilot AI — Startup Validation Report");
  doc.moveDown(0.3);
  doc
    .fillColor(slate)
    .fontSize(10)
    .text(
      `Run #${reportData.runNumber} (ID: ${reportData.researchRunId || "—"})  |  Generated: ${reportData.generatedAt
        .slice(0, 19)
        .replace("T", " ")} UTC  |  Decision: ${String(reportData.project.human_decision).toUpperCase()}`
    );
  doc
    .fillColor(slate)
    .fontSize(9.5)
    .text(
      `AI Model Disclosure: ${reportData.aiDisclosure.provider} / ${reportData.aiDisclosure.model}${
        reportData.aiDisclosure.isFallback ? " [DEV FALLBACK]" : ""
      }`
    );
  doc.moveDown(0.8);

  const section = (title) => {
    doc.moveDown(0.5);
    doc.fillColor(navy).fontSize(13.5).text(title);
    doc.moveDown(0.2);
  };

  const body = (text) => {
    doc.fillColor("#111827").fontSize(10).text(String(text || "—"), { lineGap: 3 });
  };

  section("1. Startup Overview");
  body(`Startup: ${reportData.project.title} (${reportData.project.industry} · ${reportData.project.geography})`);
  body(`Stage: ${reportData.project.startup_stage}  |  Target Audience: ${reportData.project.target_market}`);
  body(`Problem: ${reportData.project.problem_statement}`);
  body(`Proposed Solution: ${reportData.project.proposed_solution}`);
  body(`Business Model: ${reportData.project.business_model}`);

  section("2. Executive Summary & Coordinator Audit");
  body(reportData.executiveSummary);
  if (reportData.contradictions.length) body(`Contradictions: ${reportData.contradictions.join(" | ")}`);
  if (reportData.missingInfo.length) body(`Missing Data / Limitations: ${reportData.missingInfo.join(" | ")}`);

  section("3. Market Research");
  body(reportData.marketResearch.summary);
  if (reportData.marketResearch.opportunities?.length) body(`Opportunities: ${reportData.marketResearch.opportunities.join("; ")}`);
  if (reportData.marketResearch.missing_data?.length) body(`Unverified/Missing: ${reportData.marketResearch.missing_data.join("; ")}`);

  section("4. Competitor Intelligence");
  body(reportData.competitorAnalysis.summary);
  for (const c of reportData.competitorAnalysis.competitors || []) {
    body(`• ${c.name} [${c.confidence_status || "unverified"}]: ${c.positioning} | Pricing: ${c.pricing} | Source: ${c.source_url || "None"}`);
  }

  section("5. Customer Discovery (Founder Feedback vs. AI Hypotheses)");
  body(reportData.customerDiscovery.summary);
  body(`AI Hypotheses (Unverified): ${(reportData.customerDiscovery.ai_assumptions || []).join("; ") || "None"}`);
  body(`Founder-Logged Interviews (${reportData.customerDiscovery.realCustomerFeedback.length}):`);
  for (const fb of reportData.customerDiscovery.realCustomerFeedback) {
    body(`• [${fb.segment} / ${fb.interviewee_role}] ${fb.pain_point} — "${fb.quote_or_note}"`);
  }

  section("6. Business Opportunity & Experiments");
  body(reportData.businessOpportunity.summary);
  body(`Risks: ${(reportData.businessOpportunity.risks || []).join("; ")}`);
  body(`Recommended Experiments: ${(reportData.businessOpportunity.experiments || []).join("; ")}`);

  section("7. Evidence Ledger (Supported vs. Extracted vs. Contradicted)");
  const supportedEv = reportData.evidence.filter((e) => ["claim_supported", "human_reviewed"].includes(e.status) && !e.challenged);
  const extractedEv = reportData.evidence.filter((e) => ["retrieved", "source_reachable", "content_extracted"].includes(e.status) && !e.challenged);
  const unverifiedOrContradicted = reportData.evidence.filter((e) => ["unverified", "contradicted"].includes(e.status) || e.challenged);

  body(`Verified / Human-Reviewed Claims (${supportedEv.length}):`);
  for (const ev of supportedEv) {
    body(`• [${ev.status.toUpperCase()} | ${ev.confidence}%] ${ev.claim} (${ev.sourceUrl || ev.sourceName})`);
  }
  body(`Extracted Sources Requiring Claim Verification (${extractedEv.length}):`);
  for (const ev of extractedEv) {
    body(`• [${ev.status.toUpperCase()}] ${ev.claim} (${ev.sourceUrl || ev.sourceName})`);
  }
  body(`Unverified Assumptions & Challenged/Contradicted (${unverifiedOrContradicted.length}):`);
  for (const ev of unverifiedOrContradicted) {
    body(`• [${ev.challenged ? "CHALLENGED" : ev.status.toUpperCase()}] ${ev.claim}`);
  }

  section("8. Human-in-the-Loop Sign-off & Measured Execution");
  body(`Founder Decision: ${String(reportData.project.human_decision).toUpperCase()}`);
  body(`Approved Agents: ${reportData.approvedFindings.join(", ") || "All non-rejected"}`);
  if (reportData.rejectedFindings.length) body(`Rejected Agents: ${reportData.rejectedFindings.join(", ")}`);
  body(`Founder Notes: ${reportData.project.human_feedback || "None"}`);
  const sec = ((reportData.project.measured_duration_ms || 0) / 1000).toFixed(1);
  body(`Measured AI Execution Time: ${sec}s`);
  if (reportData.project.manual_baseline_minutes) {
    body(`User-Provided Manual Baseline (Estimate): ${(reportData.project.manual_baseline_minutes / 60).toFixed(1)}h`);
  }

  doc.end();
}
