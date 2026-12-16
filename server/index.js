import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { db, seedInitialProjects, slugify } from "./db.js";
import { getActiveModelConfig } from "./agents/llmClient.js";
import { runMultiAgentPipeline, runRevisionForProject } from "./agents/orchestrator.js";
import { optionalAuth, requireAuth } from "./middleware/auth.js";
import authRoutes from "./routes/auth.js";
import { buildReportData, streamReportPdf } from "./services/reportPdf.js";

seedInitialProjects();

const app = express();
const PORT = Number(process.env.PORT || 3001);

const allowedOrigins = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(",").map((s) => s.trim())
  : true;

app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: "1mb" }));

// Rate limiting for API protection
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use("/api", apiLimiter);

// Safe file upload configuration (.txt, .md, .csv, .json up to 2MB)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowedExt = [".txt", ".md", ".csv", ".json"];
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (allowedExt.includes(ext)) return cb(null, true);
    cb(new Error("Only .txt, .md, .csv, and .json supporting documents are allowed."));
  },
});

const DEFAULT_COVERS = [
  "/images/agent-market.svg",
  "/images/agent-competitor.svg",
  "/images/agent-customer.svg",
  "/images/agent-opportunity.svg",
];

function canAccessProject(project, user) {
  if (!project) return false;
  if (project.is_public_demo === 1) return true;
  if (!user) return false;
  return project.user_id === user.id;
}

function canMutateProject(project, user) {
  if (!project) return false;
  if (project.is_public_demo === 1 && !project.user_id) return true;
  if (!user) return project.is_public_demo === 1;
  return project.user_id === user.id || project.is_public_demo === 1;
}

function loadFullProject(project) {
  const agentRuns = db
    .prepare("SELECT * FROM agent_runs WHERE project_id = ? ORDER BY id ASC")
    .all(project.id)
    .map((r) => ({
      ...r,
      tools_used: JSON.parse(r.tools_used || "[]"),
      findings: JSON.parse(r.findings_json || "{}"),
      human_edited: r.human_edited_json ? JSON.parse(r.human_edited_json) : null,
    }));

  const evidence = db
    .prepare("SELECT * FROM evidence_items WHERE project_id = ? ORDER BY id ASC")
    .all(project.id);

  const customerFeedback = db
    .prepare("SELECT * FROM customer_feedback WHERE project_id = ? ORDER BY id DESC")
    .all(project.id);

  const reviewLogs = db
    .prepare("SELECT * FROM review_logs WHERE project_id = ? ORDER BY id DESC")
    .all(project.id);

  const documents = db
    .prepare(
      "SELECT id, filename, mime_type, size_bytes, created_at FROM uploaded_documents WHERE project_id = ? ORDER BY id DESC"
    )
    .all(project.id);

  const reports = db
    .prepare("SELECT id, title, created_at FROM research_reports WHERE project_id = ? ORDER BY id DESC")
    .all(project.id);

  return { project, agentRuns, evidence, customerFeedback, reviewLogs, documents, reports };
}

// Health check
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "VenturePilot AI Backend",
    activeModel: getActiveModelConfig(),
    timestamp: new Date().toISOString(),
  });
});

// Auth routes
app.use("/api/auth", authRoutes);

// List projects (user's own projects + public demo examples)
app.get("/api/projects", optionalAuth, (req, res) => {
  const rows = req.user
    ? db
        .prepare(
          "SELECT * FROM projects WHERE user_id = ? OR is_public_demo = 1 ORDER BY id DESC"
        )
        .all(req.user.id)
    : db.prepare("SELECT * FROM projects WHERE is_public_demo = 1 ORDER BY id DESC").all();

  res.json({ projects: rows });
});

// Create startup project (requires authenticated user)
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
  } = req.body || {};

  if (!title?.trim() || !target_market?.trim() || !problem_statement?.trim()) {
    return res.status(400).json({
      error: "Please provide startup name, target customers, and problem statement.",
    });
  }

  const now = new Date().toISOString();
  const slug = slugify(title);
  const cover = DEFAULT_COVERS[Math.floor(Math.random() * DEFAULT_COVERS.length)];
  const baseline = Number(process.env.MANUAL_BASELINE_MINUTES || 1110);

  const result = db
    .prepare(
      `INSERT INTO projects (
        user_id, slug, title, category, industry, geography, target_market,
        problem_statement, idea_summary, proposed_solution, business_model, startup_stage,
        founder_notes, status, human_decision, manual_baseline_minutes,
        model_used, cover_image, is_public_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 'pending', ?, ?, ?, 0, ?, ?)`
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
      baseline,
      getActiveModelConfig().model,
      cover,
      now,
      now
    );

  const projectId = result.lastInsertRowid;
  const project = db.prepare("SELECT * FROM projects WHERE id = ?").get(projectId);

  runMultiAgentPipeline(projectId).catch((err) => {
    console.error("Async pipeline failure:", err);
  });

  res.status(201).json({ project });
});

// Get single project workspace by slug
app.get("/api/projects/:slug", optionalAuth, (req, res) => {
  const project = db.prepare("SELECT * FROM projects WHERE slug = ?").get(req.params.slug);
  if (!canAccessProject(project, req.user)) {
    return res.status(404).json({ error: "Project not found or unauthorized." });
  }
  res.json(loadFullProject(project));
});

// Update project metadata
app.put("/api/projects/:slug", requireAuth, (req, res) => {
  const project = db.prepare("SELECT * FROM projects WHERE slug = ?").get(req.params.slug);
  if (!project || project.user_id !== req.user.id) {
    return res.status(404).json({ error: "Project not found or unauthorized." });
  }
  const { title, target_market, problem_statement, business_model, startup_stage } = req.body || {};
  db.prepare(
    `UPDATE projects
     SET title = COALESCE(?, title),
         target_market = COALESCE(?, target_market),
         problem_statement = COALESCE(?, problem_statement),
         business_model = COALESCE(?, business_model),
         startup_stage = COALESCE(?, startup_stage),
         updated_at = ?
     WHERE id = ?`
  ).run(
    title?.trim() || null,
    target_market?.trim() || null,
    problem_statement?.trim() || null,
    business_model?.trim() || null,
    startup_stage?.trim() || null,
    new Date().toISOString(),
    project.id
  );
  res.json({ project: db.prepare("SELECT * FROM projects WHERE id = ?").get(project.id) });
});

// Delete project
app.delete("/api/projects/:slug", requireAuth, (req, res) => {
  const project = db.prepare("SELECT * FROM projects WHERE slug = ?").get(req.params.slug);
  if (!project || project.user_id !== req.user.id) {
    return res.status(404).json({ error: "Project not found or unauthorized." });
  }
  db.prepare("DELETE FROM projects WHERE id = ?").run(project.id);
  res.json({ ok: true });
});

// Retry full research pipeline
app.post("/api/research/:slug/retry", requireAuth, (req, res) => {
  const project = db.prepare("SELECT * FROM projects WHERE slug = ?").get(req.params.slug);
  if (!canMutateProject(project, req.user)) {
    return res.status(403).json({ error: "Unauthorized." });
  }
  runMultiAgentPipeline(project.id).catch((err) => console.error("Retry error:", err));
  res.json({ ok: true, message: "Multi-agent research pipeline restarted." });
});

// Upload supporting document (treated as untrusted text, max 2MB)
app.post("/api/projects/:slug/documents", requireAuth, upload.single("document"), (req, res) => {
  const project = db.prepare("SELECT * FROM projects WHERE slug = ?").get(req.params.slug);
  if (!canMutateProject(project, req.user)) {
    return res.status(403).json({ error: "Unauthorized." });
  }
  if (!req.file) {
    return res.status(400).json({ error: "No valid supporting document uploaded." });
  }
  const safeText = req.file.buffer.toString("utf8").slice(0, 10000);
  const now = new Date().toISOString();
  const r = db
    .prepare(
      `INSERT INTO uploaded_documents (project_id, user_id, filename, mime_type, size_bytes, extracted_text, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(project.id, req.user.id, req.file.originalname, req.file.mimetype, req.file.size, safeText, now);

  res.status(201).json({
    document: {
      id: r.lastInsertRowid,
      filename: req.file.originalname,
      size_bytes: req.file.size,
      created_at: now,
    },
  });
});

// Edit findings inline
app.patch("/api/projects/:slug/findings", optionalAuth, (req, res) => {
  const project = db.prepare("SELECT * FROM projects WHERE slug = ?").get(req.params.slug);
  if (!canMutateProject(project, req.user)) return res.status(404).json({ error: "Project not found" });

  const { agentKey, editedSummary, notes } = req.body || {};
  if (!agentKey || typeof editedSummary !== "string") {
    return res.status(400).json({ error: "agentKey and editedSummary are required." });
  }

  const run = db
    .prepare("SELECT * FROM agent_runs WHERE project_id = ? AND agent_key = ?")
    .get(project.id, agentKey);
  if (!run) return res.status(404).json({ error: "Agent run not found" });

  const baseFindings = JSON.parse(run.findings_json || "{}");
  const updated = { ...baseFindings, summary: editedSummary.trim(), edited_by_founder: true };
  const now = new Date().toISOString();

  db.prepare("UPDATE agent_runs SET human_edited_json = ? WHERE id = ?").run(
    JSON.stringify(updated),
    run.id
  );
  db.prepare(
    `INSERT INTO review_logs (project_id, action, actor, target_agent, notes, created_at)
     VALUES (?, 'edit_finding', ?, ?, ?, ?)`
  ).run(project.id, req.user?.name || "Founder", agentKey, notes || "Founder edited agent summary.", now);
  db.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(now, project.id);

  res.json({ ok: true, updated });
});

// Add real customer feedback
app.post("/api/projects/:slug/feedback", optionalAuth, (req, res) => {
  const project = db.prepare("SELECT * FROM projects WHERE slug = ?").get(req.params.slug);
  if (!canMutateProject(project, req.user)) return res.status(404).json({ error: "Project not found" });

  const { source_type, segment, interviewee_role, pain_point, quote_or_note } = req.body || {};
  if (!segment?.trim() || !pain_point?.trim() || !quote_or_note?.trim()) {
    return res.status(400).json({ error: "Segment, pain point, and quote/note are required." });
  }

  const now = new Date().toISOString();
  const r = db
    .prepare(
      `INSERT INTO customer_feedback (
        project_id, source_type, segment, interviewee_role, pain_point, quote_or_note, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      project.id,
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

// Challenge evidence claim
app.post("/api/projects/:slug/evidence/:id/challenge", optionalAuth, (req, res) => {
  const project = db.prepare("SELECT * FROM projects WHERE slug = ?").get(req.params.slug);
  if (!canMutateProject(project, req.user)) return res.status(404).json({ error: "Project not found" });

  const { note } = req.body || {};
  const item = db
    .prepare("SELECT * FROM evidence_items WHERE id = ? AND project_id = ?")
    .get(Number(req.params.id), project.id);
  if (!item) return res.status(404).json({ error: "Evidence item not found" });

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE evidence_items
     SET challenged_by_human = 1,
         human_challenge_note = ?,
         verification_status = 'contradiction_flagged'
     WHERE id = ?`
  ).run((note || "Challenged by founder during review.").trim(), item.id);

  db.prepare(
    `INSERT INTO review_logs (project_id, action, actor, target_agent, notes, created_at)
     VALUES (?, 'challenge_claim', ?, ?, ?, ?)`
  ).run(project.id, req.user?.name || "Founder", item.agent_key, note || `Challenged claim #${item.id}`, now);

  res.json({ ok: true });
});

// Human-in-the-loop approval gate
app.post("/api/projects/:slug/review", optionalAuth, (req, res) => {
  const project = db.prepare("SELECT * FROM projects WHERE slug = ?").get(req.params.slug);
  if (!canMutateProject(project, req.user)) return res.status(404).json({ error: "Project not found" });

  const { decision, feedback, targetAgent } = req.body || {};
  const allowed = ["approved", "rejected", "revision_requested"];
  if (!allowed.includes(decision)) {
    return res.status(400).json({ error: "Decision must be approved, rejected, or revision_requested." });
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE projects
     SET status = ?,
         human_decision = ?,
         human_feedback = ?,
         updated_at = ?
     WHERE id = ?`
  ).run(decision, decision, (feedback || "").trim(), now, project.id);

  db.prepare(
    `INSERT INTO review_logs (project_id, action, actor, target_agent, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(project.id, decision, req.user?.name || "Founder", targetAgent || "all", (feedback || "").trim(), now);

  if (decision === "revision_requested") {
    runRevisionForProject(project.id, targetAgent || "market", feedback || "").catch((err) => {
      console.error("Revision error:", err);
    });
  }

  const updatedProject = db.prepare("SELECT * FROM projects WHERE id = ?").get(project.id);
  res.json({ project: updatedProject });
});

// Generate persistent report
app.post("/api/research/:slug/report", optionalAuth, (req, res) => {
  const project = db.prepare("SELECT * FROM projects WHERE slug = ?").get(req.params.slug);
  if (!canAccessProject(project, req.user)) return res.status(404).json({ error: "Project not found" });
  if (project.human_decision !== "approved") {
    return res.status(403).json({
      error: "Human approval is required before generating a finalized validation report.",
    });
  }

  const full = loadFullProject(project);
  const reportData = buildReportData(
    full.project,
    full.agentRuns,
    full.evidence,
    full.customerFeedback,
    full.reviewLogs
  );
  const now = new Date().toISOString();
  const r = db
    .prepare(
      `INSERT INTO research_reports (project_id, user_id, title, report_json, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(project.id, req.user?.id || project.user_id, `${project.title} — Validation Report`, JSON.stringify(reportData), now);

  res.status(201).json({
    report: { id: r.lastInsertRowid, title: `${project.title} — Validation Report`, created_at: now, data: reportData },
  });
});

// Download PDF report directly for a project (requires human approval)
app.get("/api/projects/:slug/report/download", optionalAuth, (req, res) => {
  const project = db.prepare("SELECT * FROM projects WHERE slug = ?").get(req.params.slug);
  if (!canAccessProject(project, req.user)) return res.status(404).json({ error: "Project not found" });
  if (project.human_decision !== "approved") {
    return res.status(403).json({
      error: "Human approval is required before downloading the PDF validation report.",
    });
  }
  const full = loadFullProject(project);
  const reportData = buildReportData(
    full.project,
    full.agentRuns,
    full.evidence,
    full.customerFeedback,
    full.reviewLogs
  );
  streamReportPdf(reportData, res);
});

// Dashboard summary & analytics
app.get("/api/analytics", optionalAuth, (req, res) => {
  const projects = req.user
    ? db.prepare("SELECT * FROM projects WHERE user_id = ? OR is_public_demo = 1").all(req.user.id)
    : db.prepare("SELECT * FROM projects WHERE is_public_demo = 1").all();

  const projectIds = projects.map((p) => p.id);
  const evidence = projectIds.length
    ? db
        .prepare(
          `SELECT verification_status, claim_type FROM evidence_items WHERE project_id IN (${projectIds
            .map(() => "?")
            .join(",")})`
        )
        .all(...projectIds)
    : [];
  const feedbackCount = projectIds.length
    ? db
        .prepare(
          `SELECT COUNT(*) as cnt FROM customer_feedback WHERE project_id IN (${projectIds
            .map(() => "?")
            .join(",")})`
        )
        .get(...projectIds).cnt
    : 0;

  const totalProjects = projects.length;
  const approvedCount = projects.filter((p) => p.human_decision === "approved").length;
  const awaitingCount = projects.filter((p) => p.human_decision === "pending").length;
  const runningCount = projects.filter((p) => p.status === "researching" || p.status === "queued").length;

  const measuredTotalMs = projects.reduce((acc, p) => acc + (p.measured_duration_ms || 0), 0);
  const avgMeasuredSec = totalProjects > 0 ? Number((measuredTotalMs / totalProjects / 1000).toFixed(1)) : 0;
  const manualBaselineHours =
    totalProjects > 0
      ? Number((projects.reduce((acc, p) => acc + (p.manual_baseline_minutes || 1110), 0) / 60).toFixed(1))
      : 0;

  const verifiedEvidence = evidence.filter((e) => e.verification_status === "verified_source").length;
  const unverifiedEvidence = evidence.filter((e) => e.verification_status === "unverified").length;

  res.json({
    totalProjects,
    approvedCount,
    awaitingCount,
    runningCount,
    avgMeasuredSec,
    measuredTotalSec: Number((measuredTotalMs / 1000).toFixed(1)),
    manualBaselineHours,
    totalEvidence: evidence.length,
    verifiedEvidence,
    unverifiedEvidence,
    founderInterviewsLogged: feedbackCount,
    activeModel: getActiveModelConfig(),
    methodologyNote:
      "Agent execution seconds are directly measured via server timestamps. Manual baseline (18.5 hrs/venture) is an explicit estimate comparing manual desk research across market, competitor, interview prep, and opportunity synthesis.",
  });
});

// Error handler for multer & unexpected errors
app.use((err, _req, res, _next) => {
  if (err?.message) {
    return res.status(400).json({ error: err.message });
  }
  res.status(500).json({ error: "Internal server error" });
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

app.listen(PORT, () => {
  const cfg = getActiveModelConfig();
  console.log(`VenturePilot AI server running on http://localhost:${PORT} (AI mode: ${cfg.provider}/${cfg.model})`);
});
