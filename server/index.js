import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { db, seedInitialProjects, slugify } from "./db.js";
import { getActiveModelConfig, isDeterministicFallbackAllowed } from "./agents/llmClient.js";
import {
  optionalAuth,
  requireAuth,
  requireProjectRead,
  requireProjectOwner,
} from "./middleware/auth.js";
import authRoutes from "./routes/auth.js";
import { processAndStoreDocument } from "./services/documentService.js";
import { buildReportData, streamReportPdf } from "./services/reportPdf.js";
import { enqueueResearchJob, startWorkerLoop } from "./worker.js";

seedInitialProjects();

export const app = express();
const PORT = Number(process.env.PORT || 3001);

const allowedOrigins = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(",").map((s) => s.trim())
  : true;

app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "1mb" }));

// Correlation ID & safe request logging
app.use((req, res, next) => {
  const reqId = req.headers["x-request-id"] || crypto.randomUUID();
  req.requestId = reqId;
  res.setHeader("X-Request-Id", reqId);
  next();
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 150,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use("/api", apiLimiter);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
});

const DEFAULT_COVERS = [
  "/images/venture-coldchain.svg",
  "/images/venture-grantpilot.svg",
  "/images/agent-market.svg",
  "/images/agent-competitor.svg",
];

function loadFullProject(project) {
  const runs = db
    .prepare("SELECT * FROM research_runs WHERE project_id = ? ORDER BY run_number DESC")
    .all(project.id);
  const latestRun = runs[0] || null;

  const agentRuns = latestRun
    ? db
        .prepare("SELECT * FROM agent_runs WHERE research_run_id = ? ORDER BY id ASC")
        .all(latestRun.id)
        .map((r) => ({
          ...r,
          tools_used: JSON.parse(r.tools_used || "[]"),
          findings: JSON.parse(r.findings_json || "{}"),
          human_edited: r.human_edited_json ? JSON.parse(r.human_edited_json) : null,
          token_usage: JSON.parse(r.token_usage_json || "{}"),
        }))
    : [];

  const evidence = latestRun
    ? db
        .prepare("SELECT * FROM evidence_items WHERE research_run_id = ? ORDER BY id ASC")
        .all(latestRun.id)
    : [];

  const customerFeedback = db
    .prepare("SELECT * FROM customer_feedback WHERE project_id = ? ORDER BY id DESC")
    .all(project.id);

  const reviewLogs = db
    .prepare("SELECT * FROM review_logs WHERE project_id = ? ORDER BY id DESC")
    .all(project.id);

  const documents = db
    .prepare(
      "SELECT id, filename, mime_type, size_bytes, extraction_status, extraction_error, created_at FROM uploaded_documents WHERE project_id = ? ORDER BY id DESC"
    )
    .all(project.id);

  const reports = db
    .prepare("SELECT id, research_run_id, title, created_at FROM research_reports WHERE project_id = ? ORDER BY id DESC")
    .all(project.id);

  const jobs = db
    .prepare("SELECT id, research_run_id, status, attempts, max_attempts, last_error, created_at, updated_at FROM research_jobs WHERE project_id = ? ORDER BY id DESC LIMIT 5")
    .all(project.id);

  return {
    project,
    latestRun,
    researchRuns: runs,
    agentRuns,
    evidence,
    customerFeedback,
    reviewLogs,
    documents,
    reports,
    jobs,
  };
}

// Health endpoints (no secrets exposed)
app.get("/api/health", (_req, res) => {
  const cfg = getActiveModelConfig();
  res.json({
    ok: true,
    service: "VenturePilot AI Backend",
    aiProvider: cfg.provider,
    aiConfigured: cfg.configured,
    deterministicFallbackAllowed: isDeterministicFallbackAllowed(),
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/health/ready", (_req, res) => {
  try {
    db.prepare("SELECT 1").get();
    const queued = db
      .prepare("SELECT COUNT(*) as cnt FROM research_jobs WHERE status IN ('queued', 'running', 'retrying')")
      .get().cnt;
    res.json({ ok: true, database: "connected", activeQueueDepth: queued });
  } catch (err) {
    res.status(503).json({ ok: false, database: "error", error: err.message });
  }
});

// Auth routes
app.use("/api/auth", authRoutes);

// List projects (user's own private projects + read-only public demo examples)
app.get("/api/projects", optionalAuth, (req, res) => {
  const rows = req.user
    ? db
        .prepare("SELECT * FROM projects WHERE user_id = ? OR is_public_demo = 1 ORDER BY id DESC")
        .all(req.user.id)
    : db.prepare("SELECT * FROM projects WHERE is_public_demo = 1 ORDER BY id DESC").all();

  res.json({ projects: rows });
});

// Create startup project & enqueue background research job
app.post("/api/projects", requireAuth, (req, res) => {
  const {
    title,
    category,
    industry,
    geography,
    target_market,
    problem_statement,
    idea_summary,
    proposed_solution,
    business_model,
    startup_stage,
    founder_notes,
    manual_baseline_minutes,
  } = req.body || {};

  if (!title?.trim() || !target_market?.trim() || !problem_statement?.trim()) {
    return res.status(400).json({
      error: "Please provide startup name, target customers, and problem statement.",
    });
  }

  const now = new Date().toISOString();
  const slug = slugify(title);
  const cover = DEFAULT_COVERS[Math.floor(Math.random() * DEFAULT_COVERS.length)];
  const parsedBaseline = Number(manual_baseline_minutes);
  const hasUserBaseline = Number.isFinite(parsedBaseline) && parsedBaseline > 0;

  const result = db
    .prepare(
      `INSERT INTO projects (
        user_id, slug, title, category, industry, geography, target_market,
        problem_statement, idea_summary, proposed_solution, business_model, startup_stage,
        founder_notes, status, human_decision, manual_baseline_minutes, baseline_source,
        model_used, cover_image, is_public_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 'pending', ?, ?, ?, ?, 0, ?, ?)`
    )
    .run(
      req.user.id,
      slug,
      title.trim(),
      (category || industry || "AI & SaaS").trim(),
      (industry || category || "AI & SaaS").trim(),
      (geography || "Global").trim(),
      target_market.trim(),
      problem_statement.trim(),
      (idea_summary || problem_statement).trim(),
      (proposed_solution || "").trim(),
      (business_model || "").trim(),
      (startup_stage || "Idea").trim(),
      (founder_notes || "").trim(),
      hasUserBaseline ? parsedBaseline : null,
      hasUserBaseline ? "user_provided" : "none",
      getActiveModelConfig().model,
      cover,
      now,
      now
    );

  const projectId = result.lastInsertRowid;
  const { researchRunId, jobId } = enqueueResearchJob({
    projectId,
    userId: req.user.id,
    jobType: "full_pipeline",
  });

  const project = db.prepare("SELECT * FROM projects WHERE id = ?").get(projectId);
  res.status(201).json({ project, researchRunId, jobId });
});

// Get single project workspace (read-only allowed for public demos, strict owner check for private)
app.get("/api/projects/:slug", optionalAuth, requireProjectRead, (req, res) => {
  res.json(loadFullProject(req.project));
});

// Real-time Server-Sent Events (SSE) for research progress
app.get("/api/projects/:slug/events", optionalAuth, requireProjectRead, (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  let lastEventId = 0;
  const sendSnapshot = () => {
    const events = db
      .prepare("SELECT * FROM execution_events WHERE project_id = ? AND id > ? ORDER BY id ASC")
      .all(req.project.id, lastEventId);
    for (const ev of events) {
      lastEventId = ev.id;
      res.write(`data: ${JSON.stringify(ev)}\n\n`);
    }
    const p = db.prepare("SELECT status FROM projects WHERE id = ?").get(req.project.id);
    if (p && !["queued", "researching"].includes(p.status)) {
      res.write(`event: done\ndata: ${JSON.stringify({ status: p.status })}\n\n`);
    }
  };

  sendSnapshot();
  const timer = setInterval(sendSnapshot, 1200);
  req.on("close", () => clearInterval(timer));
});

// Update project metadata (owner only, blocks public demos)
app.put("/api/projects/:slug", requireAuth, requireProjectOwner, (req, res) => {
  const { title, target_market, problem_statement, business_model, startup_stage, manual_baseline_minutes } =
    req.body || {};
  const parsedBaseline = Number(manual_baseline_minutes);
  const hasBaseline = Number.isFinite(parsedBaseline) && parsedBaseline > 0;

  db.prepare(
    `UPDATE projects
     SET title = COALESCE(?, title),
         target_market = COALESCE(?, target_market),
         problem_statement = COALESCE(?, problem_statement),
         business_model = COALESCE(?, business_model),
         startup_stage = COALESCE(?, startup_stage),
         manual_baseline_minutes = COALESCE(?, manual_baseline_minutes),
         baseline_source = CASE WHEN ? IS NOT NULL THEN 'user_provided' ELSE baseline_source END,
         updated_at = ?
     WHERE id = ?`
  ).run(
    title?.trim() || null,
    target_market?.trim() || null,
    problem_statement?.trim() || null,
    business_model?.trim() || null,
    startup_stage?.trim() || null,
    hasBaseline ? parsedBaseline : null,
    hasBaseline ? parsedBaseline : null,
    new Date().toISOString(),
    req.project.id
  );
  res.json({ project: db.prepare("SELECT * FROM projects WHERE id = ?").get(req.project.id) });
});

// Delete project (owner only, blocks public demos)
app.delete("/api/projects/:slug", requireAuth, requireProjectOwner, (req, res) => {
  db.prepare("DELETE FROM projects WHERE id = ?").run(req.project.id);
  res.json({ ok: true });
});

// Retry / start new research run (preserves previous runs in research_runs!)
app.post("/api/research/:slug/retry", requireAuth, requireProjectOwner, (req, res) => {
  const { researchRunId, jobId, runNumber } = enqueueResearchJob({
    projectId: req.project.id,
    userId: req.user.id,
    jobType: "full_pipeline",
  });
  res.json({
    ok: true,
    researchRunId,
    jobId,
    runNumber,
    message: `Research run #${runNumber} queued.`,
  });
});

// Upload supporting document (.txt, .md, .csv, .json, .pdf)
app.post(
  "/api/projects/:slug/documents",
  requireAuth,
  requireProjectOwner,
  upload.single("document"),
  async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "No supporting document provided." });
      }
      const doc = await processAndStoreDocument({
        projectId: req.project.id,
        userId: req.user.id,
        file: req.file,
      });
      res.status(201).json({ document: doc });
    } catch (err) {
      next(err);
    }
  }
);

// Edit agent finding inline (owner only)
app.patch("/api/projects/:slug/findings", requireAuth, requireProjectOwner, (req, res) => {
  const { agentKey, editedSummary, notes } = req.body || {};
  if (!agentKey || typeof editedSummary !== "string") {
    return res.status(400).json({ error: "agentKey and editedSummary are required." });
  }

  const latestRun = db
    .prepare("SELECT id FROM research_runs WHERE project_id = ? ORDER BY run_number DESC LIMIT 1")
    .get(req.project.id);
  if (!latestRun) return res.status(404).json({ error: "No research run found." });

  const agentRun = db
    .prepare("SELECT * FROM agent_runs WHERE research_run_id = ? AND agent_key = ?")
    .get(latestRun.id, agentKey);
  if (!agentRun) return res.status(404).json({ error: "Agent run not found." });

  const baseFindings = JSON.parse(agentRun.findings_json || "{}");
  const updated = { ...baseFindings, summary: editedSummary.trim(), edited_by_founder: true };
  const now = new Date().toISOString();

  db.prepare("UPDATE agent_runs SET human_edited_json = ? WHERE id = ?").run(
    JSON.stringify(updated),
    agentRun.id
  );
  db.prepare(
    `INSERT INTO review_logs (research_run_id, project_id, user_id, action, actor, target_agent, original_finding, edited_finding, notes, created_at)
     VALUES (?, ?, ?, 'edit_finding', ?, ?, ?, ?, ?, ?)`
  ).run(
    latestRun.id,
    req.project.id,
    req.user.id,
    req.user.name,
    agentKey,
    baseFindings.summary || "",
    editedSummary.trim(),
    notes || "Founder edited agent summary.",
    now
  );
  db.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(now, req.project.id);

  res.json({ ok: true, updated });
});

// Per-agent human approval or rejection
app.post("/api/projects/:slug/agents/:agentKey/review", requireAuth, requireProjectOwner, (req, res) => {
  const { status, comment } = req.body || {};
  if (!["approved", "rejected"].includes(status)) {
    return res.status(400).json({ error: "Agent review status must be 'approved' or 'rejected'." });
  }
  const latestRun = db
    .prepare("SELECT id FROM research_runs WHERE project_id = ? ORDER BY run_number DESC LIMIT 1")
    .get(req.project.id);
  if (!latestRun) return res.status(404).json({ error: "No research run found." });

  const r = db
    .prepare("UPDATE agent_runs SET human_review_status = ? WHERE research_run_id = ? AND agent_key = ?")
    .run(status, latestRun.id, req.params.agentKey);
  if (r.changes === 0) return res.status(404).json({ error: "Agent run not found." });

  db.prepare(
    `INSERT INTO review_logs (research_run_id, project_id, user_id, action, actor, target_agent, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    latestRun.id,
    req.project.id,
    req.user.id,
    `agent_${status}`,
    req.user.name,
    req.params.agentKey,
    (comment || "").trim(),
    new Date().toISOString()
  );

  res.json({ ok: true });
});

// Add real customer feedback (owner only)
app.post("/api/projects/:slug/feedback", requireAuth, requireProjectOwner, (req, res) => {
  const { source_type, segment, interviewee_role, pain_point, quote_or_note } = req.body || {};
  if (!segment?.trim() || !pain_point?.trim() || !quote_or_note?.trim()) {
    return res.status(400).json({ error: "Segment, pain point, and quote/note are required." });
  }

  const now = new Date().toISOString();
  const r = db
    .prepare(
      `INSERT INTO customer_feedback (
        project_id, user_id, source_type, segment, interviewee_role, pain_point, quote_or_note, is_sample, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .run(
      req.project.id,
      req.user.id,
      source_type || "founder_interview",
      segment.trim(),
      (interviewee_role || "Customer").trim(),
      pain_point.trim(),
      quote_or_note.trim(),
      now
    );

  const entry = db.prepare("SELECT * FROM customer_feedback WHERE id = ?").get(r.lastInsertRowid);
  res.status(201).json({ feedback: entry });
});

// Challenge evidence claim (owner only)
app.post("/api/projects/:slug/evidence/:id/challenge", requireAuth, requireProjectOwner, (req, res) => {
  const { note } = req.body || {};
  const item = db
    .prepare("SELECT * FROM evidence_items WHERE id = ? AND project_id = ?")
    .get(Number(req.params.id), req.project.id);
  if (!item) return res.status(404).json({ error: "Evidence item not found" });

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE evidence_items
     SET challenged_by_human = 1,
         human_challenge_note = ?,
         verification_status = 'contradicted',
         human_review_status = 'rejected'
     WHERE id = ?`
  ).run((note || "Challenged by founder during review.").trim(), item.id);

  db.prepare(
    `INSERT INTO review_logs (research_run_id, project_id, user_id, action, actor, target_agent, notes, created_at)
     VALUES (?, ?, ?, 'challenge_claim', ?, ?, ?, ?)`
  ).run(
    item.research_run_id,
    req.project.id,
    req.user.id,
    req.user.name,
    item.agent_key,
    note || `Challenged claim #${item.id}`,
    now
  );

  res.json({ ok: true });
});

// Final Human-in-the-Loop approval gate (owner only)
app.post("/api/projects/:slug/review", requireAuth, requireProjectOwner, (req, res) => {
  const { decision, feedback, targetAgent } = req.body || {};
  const allowed = ["approved", "rejected", "revision_requested"];
  if (!allowed.includes(decision)) {
    return res.status(400).json({ error: "Decision must be approved, rejected, or revision_requested." });
  }

  const latestRun = db
    .prepare("SELECT * FROM research_runs WHERE project_id = ? ORDER BY run_number DESC LIMIT 1")
    .get(req.project.id);
  if (!latestRun || latestRun.status === "failed") {
    return res.status(400).json({
      error: "Cannot approve a research run that has failed or not completed.",
    });
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE projects
     SET status = ?, human_decision = ?, human_feedback = ?, updated_at = ?
     WHERE id = ?`
  ).run(decision, decision, (feedback || "").trim(), now, req.project.id);

  db.prepare(
    `INSERT INTO review_logs (research_run_id, project_id, user_id, action, actor, target_agent, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    latestRun.id,
    req.project.id,
    req.user.id,
    decision,
    req.user.name,
    targetAgent || "all",
    (feedback || "").trim(),
    now
  );

  if (decision === "revision_requested") {
    enqueueResearchJob({
      projectId: req.project.id,
      userId: req.user.id,
      jobType: "revision",
      targetAgent: targetAgent || "market",
      revisionNotes: (feedback || "").trim(),
    });
  }

  const updatedProject = db.prepare("SELECT * FROM projects WHERE id = ?").get(req.project.id);
  res.json({ project: updatedProject });
});

// Generate persistent report (owner or read-only sample if already approved)
app.post("/api/research/:slug/report", requireAuth, requireProjectOwner, (req, res) => {
  if (req.project.human_decision !== "approved") {
    return res.status(403).json({
      error: "Human approval is required before generating a finalized validation report.",
    });
  }

  const full = loadFullProject(req.project);
  const reportData = buildReportData(
    full.project,
    full.latestRun,
    full.agentRuns,
    full.evidence,
    full.customerFeedback,
    full.reviewLogs
  );
  const now = new Date().toISOString();
  const r = db
    .prepare(
      `INSERT INTO research_reports (research_run_id, project_id, user_id, title, report_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      full.latestRun?.id || null,
      req.project.id,
      req.user.id,
      `${req.project.title} — Validation Report`,
      JSON.stringify(reportData),
      now
    );

  res.status(201).json({
    report: {
      id: r.lastInsertRowid,
      title: `${req.project.title} — Validation Report`,
      created_at: now,
      data: reportData,
    },
  });
});

// Download PDF report
app.get("/api/projects/:slug/report/download", optionalAuth, requireProjectRead, (req, res) => {
  if (req.project.human_decision !== "approved") {
    return res.status(403).json({
      error: "Human approval is required before downloading the PDF validation report.",
    });
  }
  const full = loadFullProject(req.project);
  const reportData = buildReportData(
    full.project,
    full.latestRun,
    full.agentRuns,
    full.evidence,
    full.customerFeedback,
    full.reviewLogs
  );
  streamReportPdf(reportData, res);
});

// Honest Analytics (excludes demo projects and failed/incomplete runs from productivity claims)
app.get("/api/analytics", optionalAuth, (req, res) => {
  const userProjects = req.user
    ? db
        .prepare("SELECT * FROM projects WHERE user_id = ? AND is_public_demo = 0")
        .all(req.user.id)
    : [];

  const completedRuns = userProjects.length
    ? db
        .prepare(
          `SELECT * FROM research_runs
           WHERE project_id IN (${userProjects.map(() => "?").join(",")})
             AND status IN ('awaiting_review', 'completed')`
        )
        .all(...userProjects.map((p) => p.id))
    : [];

  const totalProjects = userProjects.length;
  const approvedCount = userProjects.filter((p) => p.human_decision === "approved").length;
  const awaitingCount = userProjects.filter((p) => p.human_decision === "pending").length;
  const runningCount = userProjects.filter((p) => ["queued", "researching"].includes(p.status)).length;

  const measuredTotalMs = completedRuns.reduce((acc, r) => acc + (r.duration_ms || 0), 0);
  const avgMeasuredSec =
    completedRuns.length > 0 ? Number((measuredTotalMs / completedRuns.length / 1000).toFixed(1)) : 0;

  // Only sum user-provided baselines (never invent a universal 18.5h claim)
  const userBaselineMinutes = userProjects.reduce(
    (acc, p) => acc + (p.baseline_source === "user_provided" && p.manual_baseline_minutes ? p.manual_baseline_minutes : 0),
    0
  );
  const manualBaselineHours = Number((userBaselineMinutes / 60).toFixed(1));

  const projectIds = userProjects.map((p) => p.id);
  const evidence = projectIds.length
    ? db
        .prepare(
          `SELECT verification_status FROM evidence_items WHERE project_id IN (${projectIds
            .map(() => "?")
            .join(",")})`
        )
        .all(...projectIds)
    : [];

  const verifiedEvidence = evidence.filter((e) =>
    ["content_extracted", "claim_supported", "human_reviewed"].includes(e.verification_status)
  ).length;

  const feedbackCount = projectIds.length
    ? db
        .prepare(
          `SELECT COUNT(*) as cnt FROM customer_feedback WHERE project_id IN (${projectIds
            .map(() => "?")
            .join(",")}) AND is_sample = 0`
        )
        .get(...projectIds).cnt
    : 0;

  res.json({
    totalProjects,
    completedRunsCount: completedRuns.length,
    approvedCount,
    awaitingCount,
    runningCount,
    avgMeasuredSec,
    measuredTotalSec: Number((measuredTotalMs / 1000).toFixed(1)),
    manualBaselineHours,
    totalEvidence: evidence.length,
    verifiedEvidence,
    unverifiedEvidence: evidence.length - verifiedEvidence,
    founderInterviewsLogged: feedbackCount,
    activeModel: getActiveModelConfig(),
    deterministicFallbackAllowed: isDeterministicFallbackAllowed(),
    methodologyNote:
      "Analytics exclude public demo projects and failed/incomplete runs. Measured AI seconds come from server timestamps; estimated manual baseline hours reflect only user-provided baselines.",
  });
});

// Centralized error handler (no stack traces in production)
app.use((err, req, res, _next) => {
  const status = err.status || 400;
  if (process.env.NODE_ENV !== "production") {
    console.error(`[${req.requestId}] Error:`, err.message);
  }
  res.status(status).json({
    error: err.message || "Internal server error",
    requestId: req.requestId,
  });
});

// Serve built frontend in production
const distPath = path.resolve(process.cwd(), "dist");
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get("/{*splat}", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(distPath, "index.html"));
  });
}

if (process.env.NODE_ENV !== "test" && !process.env.VITEST) {
  if (process.env.ENABLE_EMBEDDED_WORKER !== "false") {
    startWorkerLoop(1500);
  }
  app.listen(PORT, () => {
    const cfg = getActiveModelConfig();
    console.log(
      `VenturePilot AI server running on http://localhost:${PORT} (AI: ${cfg.provider}/${cfg.model}, configured=${cfg.configured})`
    );
  });
}
