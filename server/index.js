import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import multer from "multer";
import {
  isPostgres,
  initDatabase,
  verifyDatabaseReadiness,
  REQUIRED_SCHEMA_VERSION,
  queryOne,
  queryAll,
  execute,
  insertAndGetId,
  seedInitialProjects,
  slugify,
} from "./db.js";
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
import { isVerifiedEvidence } from "./services/evidenceRules.js";
import { cancelProjectJobs, enqueueResearchJob, startWorkerLoop } from "./worker.js";
import { onDemandAvailable, resumeResearchJob, scheduleResearchJob } from "./onDemandResearch.js";
import { runPostgresMigrations } from "./database/migrate.js";

const productionOrigin = process.env.FRONTEND_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "");

if (process.env.NODE_ENV === "production") {
  if (!productionOrigin) {
    throw new Error("FATAL: FRONTEND_URL must be configured in production for strict CORS.");
  }
  if (!process.env.DATABASE_URL && !process.env.VENTUREPILOT_POSTGRES_DATABASE_URL) {
    throw new Error("FATAL: DATABASE_URL must be configured in production.");
  }
}

export const app = express();
const PORT = Number(process.env.PORT || 3001);

const configuredOrigins = productionOrigin
  ? productionOrigin.split(",").map((s) => s.trim())
  : ["http://localhost:5173", "http://127.0.0.1:5173"];
// Vercel's generated deployment and branch URLs also serve this app.
const deploymentOrigins = process.env.VERCEL
  ? [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
      .filter(Boolean)
      .map((host) => `https://${host}`)
  : [];
const allowedOrigins = [...configuredOrigins, ...deploymentOrigins];

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
      cb(new Error("CORS origin not allowed"));
    },
    credentials: true,
  })
);
app.use(cookieParser());
app.use(express.json({ limit: "1mb" }));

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

let serverlessInitialization = null;
if (process.env.VERCEL) {
  app.use("/api", async (req, _res, next) => {
    // An anonymous session check can return 401 without waking PostgreSQL.
    if (req.path === "/auth/me" && !req.cookies?.vp_session && !req.headers.authorization) {
      return next();
    }
    if (!serverlessInitialization) {
      serverlessInitialization = (async () => {
        await initDatabase();
        let currentSchema = null;
        try {
          currentSchema = await queryOne("SELECT version FROM schema_migrations WHERE version = ?", [REQUIRED_SCHEMA_VERSION]);
        } catch (err) {
          if (err.code !== "42P01") throw err;
        }
        if (!currentSchema) {
          const migration = await runPostgresMigrations();
          await verifyDatabaseReadiness();
          if (migration.appliedNow.length) await seedInitialProjects();
        }
      })().catch((err) => {
        serverlessInitialization = null;
        throw err;
      });
    }
    try {
      await serverlessInitialization;
      next();
    } catch (err) {
      next(err);
    }
  });
}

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

async function loadFullProject(project) {
  const runs = await queryAll(
    "SELECT * FROM research_runs WHERE project_id = ? ORDER BY run_number DESC",
    [project.id]
  );
  const latestRun = runs[0] || null;

  const agentRunsRaw = latestRun
    ? await queryAll("SELECT * FROM agent_runs WHERE research_run_id = ? ORDER BY id ASC", [
        latestRun.id,
      ])
    : [];
  const agentRuns = agentRunsRaw.map((r) => ({
    ...r,
    tools_used: JSON.parse(r.tools_used || "[]"),
    findings: JSON.parse(r.findings_json || "{}"),
    human_edited: r.human_edited_json ? JSON.parse(r.human_edited_json) : null,
    token_usage: JSON.parse(r.token_usage_json || "{}"),
  }));

  const evidence = latestRun
    ? await queryAll("SELECT * FROM evidence_items WHERE research_run_id = ? ORDER BY id ASC", [
        latestRun.id,
      ])
    : [];

  const customerFeedback = await queryAll(
    "SELECT * FROM customer_feedback WHERE project_id = ? ORDER BY id DESC",
    [project.id]
  );

  const reviewLogs = await queryAll(
    "SELECT * FROM review_logs WHERE project_id = ? ORDER BY id DESC",
    [project.id]
  );

  const documents = await queryAll(
    "SELECT id, filename, mime_type, size_bytes, extraction_status, extraction_error, created_at FROM uploaded_documents WHERE project_id = ? ORDER BY id DESC",
    [project.id]
  );

  const reports = await queryAll(
    "SELECT id, research_run_id, title, created_at FROM research_reports WHERE project_id = ? ORDER BY id DESC",
    [project.id]
  );

  const jobs = await queryAll(
    "SELECT id, research_run_id, status, attempts, max_attempts, last_error, created_at, updated_at FROM research_jobs WHERE project_id = ? ORDER BY id DESC LIMIT 5",
    [project.id]
  );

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
    onDemandAvailable,
  };
}

// Health endpoints (zero secrets exposed)
app.get("/api/health", (_req, res) => {
  const cfg = getActiveModelConfig();
  res.json({
    ok: true,
    service: "VenturePilot AI Backend",
    databaseEngine: isPostgres ? "postgresql" : "sqlite",
    aiProvider: cfg.provider,
    aiConfigured: cfg.configured,
    deterministicFallbackAllowed: isDeterministicFallbackAllowed(),
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/health/ready", async (_req, res) => {
  try {
    await verifyDatabaseReadiness();
    const q = await queryOne(
      "SELECT COUNT(*) as cnt FROM research_jobs WHERE status IN ('queued', 'running', 'retrying')"
    );
    const activeWorker = await queryOne(
      "SELECT worker_id, status, last_heartbeat_at FROM worker_heartbeats WHERE status = 'active' ORDER BY last_heartbeat_at DESC LIMIT 1"
    );
    const workerFresh =
      activeWorker && Date.now() - new Date(activeWorker.last_heartbeat_at).getTime() < 45000;

    if (process.env.NODE_ENV === "production" && !workerFresh && !onDemandAvailable) {
      return res.status(503).json({
        ok: false,
        database: isPostgres ? "postgresql_connected" : "sqlite_connected",
        schemaVersion: REQUIRED_SCHEMA_VERSION,
        workerReady: false,
        error: "No active background worker heartbeat detected within 45s.",
      });
    }

    res.json({
      ok: true,
      database: isPostgres ? "postgresql_connected" : "sqlite_connected",
      schemaVersion: REQUIRED_SCHEMA_VERSION,
      workerReady: Boolean(workerFresh || onDemandAvailable || process.env.NODE_ENV !== "production"),
      workerMode: onDemandAvailable ? "on_demand" : "background",
      activeQueueDepth: Number(q?.cnt || 0),
    });
  } catch (err) {
    res.status(503).json({
      ok: false,
      database: "error",
      error: process.env.NODE_ENV === "production" ? "Database not ready" : err.message,
    });
  }
});

app.use("/api/auth", authRoutes);

app.get("/api/projects", optionalAuth, async (req, res, next) => {
  try {
    const rows = req.user
      ? await queryAll(
          "SELECT * FROM projects WHERE user_id = ? OR is_public_demo = 1 ORDER BY id DESC",
          [req.user.id]
        )
      : await queryAll("SELECT * FROM projects WHERE is_public_demo = 1 ORDER BY id DESC");
    res.json({ projects: rows });
  } catch (err) {
    next(err);
  }
});

app.post("/api/projects", requireAuth, async (req, res, next) => {
  try {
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

    const projectId = await insertAndGetId(
      `INSERT INTO projects (
        user_id, slug, title, category, industry, geography, target_market,
        problem_statement, idea_summary, proposed_solution, business_model, startup_stage,
        founder_notes, status, human_decision, manual_baseline_minutes, baseline_source,
        model_used, cover_image, is_public_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 'pending', ?, ?, ?, ?, 0, ?, ?)`,
      [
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
        now,
      ]
    );

    const { researchRunId, jobId } = await enqueueResearchJob({
      projectId,
      userId: req.user.id,
      jobType: "full_pipeline",
    });
    scheduleResearchJob(jobId);

    const project = await queryOne("SELECT * FROM projects WHERE id = ?", [projectId]);
    res.status(201).json({ project, researchRunId, jobId });
  } catch (err) {
    next(err);
  }
});

app.get("/api/projects/:slug", optionalAuth, requireProjectRead, async (req, res, next) => {
  try {
    res.json(await loadFullProject(req.project));
  } catch (err) {
    next(err);
  }
});

app.get("/api/projects/:slug/events", optionalAuth, requireProjectRead, async (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  let lastEventId = 0;
  const sendSnapshot = async () => {
    try {
      const events = await queryAll(
        "SELECT * FROM execution_events WHERE project_id = ? AND id > ? ORDER BY id ASC",
        [req.project.id, lastEventId]
      );
      for (const ev of events) {
        lastEventId = ev.id;
        res.write(`data: ${JSON.stringify(ev)}\n\n`);
      }
      const p = await queryOne("SELECT status FROM projects WHERE id = ?", [req.project.id]);
      if (p && !["queued", "researching"].includes(p.status)) {
        res.write(`event: done\ndata: ${JSON.stringify({ status: p.status })}\n\n`);
      }
    } catch {
      // Ignore transient SSE poll errors
    }
  };

  await sendSnapshot();
  const timer = setInterval(sendSnapshot, 1200);
  req.on("close", () => clearInterval(timer));
});

app.put("/api/projects/:slug", requireAuth, requireProjectOwner, async (req, res, next) => {
  try {
    const { title, target_market, problem_statement, business_model, startup_stage, manual_baseline_minutes } =
      req.body || {};
    const parsedBaseline = Number(manual_baseline_minutes);
    const hasBaseline = Number.isFinite(parsedBaseline) && parsedBaseline > 0;

    await execute(
      `UPDATE projects
       SET title = COALESCE(?, title),
           target_market = COALESCE(?, target_market),
           problem_statement = COALESCE(?, problem_statement),
           business_model = COALESCE(?, business_model),
           startup_stage = COALESCE(?, startup_stage),
           manual_baseline_minutes = COALESCE(?, manual_baseline_minutes),
           baseline_source = CASE WHEN ? IS NOT NULL THEN 'user_provided' ELSE baseline_source END,
           updated_at = ?
       WHERE id = ?`,
      [
        title?.trim() || null,
        target_market?.trim() || null,
        problem_statement?.trim() || null,
        business_model?.trim() || null,
        startup_stage?.trim() || null,
        hasBaseline ? parsedBaseline : null,
        hasBaseline ? parsedBaseline : null,
        new Date().toISOString(),
        req.project.id,
      ]
    );
    res.json({ project: await queryOne("SELECT * FROM projects WHERE id = ?", [req.project.id]) });
  } catch (err) {
    next(err);
  }
});

app.delete("/api/projects/:slug", requireAuth, requireProjectOwner, async (req, res, next) => {
  try {
    await execute("DELETE FROM projects WHERE id = ?", [req.project.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.post("/api/research/:slug/retry", requireAuth, requireProjectOwner, async (req, res, next) => {
  try {
    const { researchRunId, jobId, runNumber } = await enqueueResearchJob({
      projectId: req.project.id,
      userId: req.user.id,
      jobType: "full_pipeline",
    });
    scheduleResearchJob(jobId);
    res.json({
      ok: true,
      researchRunId,
      jobId,
      runNumber,
      message: `Research run #${runNumber} queued.`,
    });
  } catch (err) {
    next(err);
  }
});

app.post("/api/research/:slug/resume", requireAuth, requireProjectOwner, async (req, res, next) => {
  try {
    res.json({ scheduled: await resumeResearchJob(req.project.id) });
  } catch (err) {
    next(err);
  }
});

app.post("/api/research/:slug/cancel", requireAuth, requireProjectOwner, async (req, res, next) => {
  try {
    await cancelProjectJobs(req.project.id);
    res.json({ ok: true, message: "Queued research jobs cancelled." });
  } catch (err) {
    next(err);
  }
});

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

app.patch("/api/projects/:slug/findings", requireAuth, requireProjectOwner, async (req, res, next) => {
  try {
    const { agentKey, editedSummary, notes } = req.body || {};
    if (!agentKey || typeof editedSummary !== "string") {
      return res.status(400).json({ error: "agentKey and editedSummary are required." });
    }

    const latestRun = await queryOne(
      "SELECT id FROM research_runs WHERE project_id = ? ORDER BY run_number DESC LIMIT 1",
      [req.project.id]
    );
    if (!latestRun) return res.status(404).json({ error: "No research run found." });

    const agentRun = await queryOne(
      "SELECT * FROM agent_runs WHERE research_run_id = ? AND agent_key = ?",
      [latestRun.id, agentKey]
    );
    if (!agentRun) return res.status(404).json({ error: "Agent run not found." });

    const baseFindings = JSON.parse(agentRun.findings_json || "{}");
    const updated = { ...baseFindings, summary: editedSummary.trim(), edited_by_founder: true };
    const now = new Date().toISOString();

    await execute("UPDATE agent_runs SET human_edited_json = ? WHERE id = ?", [
      JSON.stringify(updated),
      agentRun.id,
    ]);
    await execute(
      `INSERT INTO review_logs (research_run_id, project_id, user_id, action, actor, target_agent, original_finding, edited_finding, notes, created_at)
       VALUES (?, ?, ?, 'edit_finding', ?, ?, ?, ?, ?, ?)`,
      [
        latestRun.id,
        req.project.id,
        req.user.id,
        req.user.name,
        agentKey,
        baseFindings.summary || "",
        editedSummary.trim(),
        notes || "Founder edited agent summary.",
        now,
      ]
    );
    await execute("UPDATE projects SET updated_at = ? WHERE id = ?", [now, req.project.id]);

    res.json({ ok: true, updated });
  } catch (err) {
    next(err);
  }
});

app.post("/api/projects/:slug/agents/:agentKey/review", requireAuth, requireProjectOwner, async (req, res, next) => {
  try {
    const { status, comment } = req.body || {};
    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({ error: "Agent review status must be 'approved' or 'rejected'." });
    }
    const latestRun = await queryOne(
      "SELECT id FROM research_runs WHERE project_id = ? ORDER BY run_number DESC LIMIT 1",
      [req.project.id]
    );
    if (!latestRun) return res.status(404).json({ error: "No research run found." });

    const r = await execute(
      "UPDATE agent_runs SET human_review_status = ? WHERE research_run_id = ? AND agent_key = ?",
      [status, latestRun.id, req.params.agentKey]
    );
    if (r.changes === 0) return res.status(404).json({ error: "Agent run not found." });

    await execute(
      `INSERT INTO review_logs (research_run_id, project_id, user_id, action, actor, target_agent, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        latestRun.id,
        req.project.id,
        req.user.id,
        `agent_${status}`,
        req.user.name,
        req.params.agentKey,
        (comment || "").trim(),
        new Date().toISOString(),
      ]
    );

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.post("/api/projects/:slug/feedback", requireAuth, requireProjectOwner, async (req, res, next) => {
  try {
    const { source_type, segment, interviewee_role, pain_point, quote_or_note } = req.body || {};
    if (!segment?.trim() || !pain_point?.trim() || !quote_or_note?.trim()) {
      return res.status(400).json({ error: "Segment, pain point, and quote/note are required." });
    }

    const now = new Date().toISOString();
    const fbId = await insertAndGetId(
      `INSERT INTO customer_feedback (
        project_id, user_id, source_type, segment, interviewee_role, pain_point, quote_or_note, is_sample, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [
        req.project.id,
        req.user.id,
        source_type || "founder_interview",
        segment.trim(),
        (interviewee_role || "Customer").trim(),
        pain_point.trim(),
        quote_or_note.trim(),
        now,
      ]
    );

    const entry = await queryOne("SELECT * FROM customer_feedback WHERE id = ?", [fbId]);
    res.status(201).json({ feedback: entry });
  } catch (err) {
    next(err);
  }
});

app.post("/api/projects/:slug/evidence/:id/verify", requireAuth, requireProjectOwner, async (req, res, next) => {
  try {
    const item = await queryOne("SELECT * FROM evidence_items WHERE id = ? AND project_id = ?", [
      Number(req.params.id),
      req.project.id,
    ]);
    if (!item) return res.status(404).json({ error: "Evidence item not found" });

    const now = new Date().toISOString();
    await execute(
      `UPDATE evidence_items
       SET verification_status = 'human_reviewed',
           human_review_status = 'approved',
           challenged_by_human = 0
       WHERE id = ?`,
      [item.id]
    );
    await execute(
      `INSERT INTO review_logs (research_run_id, project_id, user_id, action, actor, target_agent, notes, created_at)
       VALUES (?, ?, ?, 'verify_evidence', ?, ?, ?, ?)`,
      [
        item.research_run_id,
        req.project.id,
        req.user.id,
        req.user.name,
        item.agent_key,
        `Explicitly verified evidence claim #${item.id}`,
        now,
      ]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.post("/api/projects/:slug/evidence/:id/challenge", requireAuth, requireProjectOwner, async (req, res, next) => {
  try {
    const { note } = req.body || {};
    const item = await queryOne("SELECT * FROM evidence_items WHERE id = ? AND project_id = ?", [
      Number(req.params.id),
      req.project.id,
    ]);
    if (!item) return res.status(404).json({ error: "Evidence item not found" });

    const now = new Date().toISOString();
    await execute(
      `UPDATE evidence_items
       SET challenged_by_human = 1,
           human_challenge_note = ?,
           verification_status = 'contradicted',
           human_review_status = 'rejected'
       WHERE id = ?`,
      [(note || "Challenged by founder during review.").trim(), item.id]
    );

    await execute(
      `INSERT INTO review_logs (research_run_id, project_id, user_id, action, actor, target_agent, notes, created_at)
       VALUES (?, ?, ?, 'challenge_claim', ?, ?, ?, ?)`,
      [
        item.research_run_id,
        req.project.id,
        req.user.id,
        req.user.name,
        item.agent_key,
        note || `Challenged claim #${item.id}`,
        now,
      ]
    );

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Strict Human-in-the-Loop approval gate
app.post("/api/projects/:slug/review", requireAuth, requireProjectOwner, async (req, res, next) => {
  try {
    const { decision, feedback, targetAgent } = req.body || {};
    const allowed = ["approved", "rejected", "revision_requested"];
    if (!allowed.includes(decision)) {
      return res.status(400).json({ error: "Decision must be approved, rejected, or revision_requested." });
    }

    const latestRun = await queryOne(
      "SELECT * FROM research_runs WHERE project_id = ? ORDER BY run_number DESC LIMIT 1",
      [req.project.id]
    );
    if (!latestRun) {
      return res.status(400).json({ error: "No research run exists for this project." });
    }

    if (decision === "approved") {
      if (latestRun.status !== "awaiting_review") {
        return res.status(400).json({
          error: `Cannot approve run with status '${latestRun.status}'. Research must complete and await review.`,
        });
      }
      const activeJobs = await queryOne(
        "SELECT COUNT(*) as cnt FROM research_jobs WHERE project_id = ? AND status IN ('queued', 'running', 'retrying')",
        [req.project.id]
      );
      if (Number(activeJobs?.cnt || 0) > 0) {
        return res.status(400).json({
          error: "Cannot approve while background research jobs are still queued or running.",
        });
      }
      const agentRuns = await queryAll(
        "SELECT status FROM agent_runs WHERE research_run_id = ?",
        [latestRun.id]
      );
      if (agentRuns.length < 5 || agentRuns.some((a) => a.status !== "completed")) {
        return res.status(400).json({
          error: "Cannot approve until all 5 AI agents have completed successfully.",
        });
      }
    }

    const now = new Date().toISOString();
    await execute(
      `UPDATE projects
       SET status = ?, human_decision = ?, human_feedback = ?, updated_at = ?
       WHERE id = ?`,
      [decision, decision, (feedback || "").trim(), now, req.project.id]
    );

    await execute(
      `INSERT INTO review_logs (research_run_id, project_id, user_id, action, actor, target_agent, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        latestRun.id,
        req.project.id,
        req.user.id,
        decision,
        req.user.name,
        targetAgent || "all",
        (feedback || "").trim(),
        now,
      ]
    );

    if (decision === "revision_requested") {
      const { jobId } = await enqueueResearchJob({
        projectId: req.project.id,
        userId: req.user.id,
        jobType: "revision",
        targetAgent: targetAgent || "market",
        revisionNotes: (feedback || "").trim(),
      });
      scheduleResearchJob(jobId);
    }

    const updatedProject = await queryOne("SELECT * FROM projects WHERE id = ?", [req.project.id]);
    res.json({ project: updatedProject });
  } catch (err) {
    next(err);
  }
});

app.post("/api/research/:slug/report", requireAuth, requireProjectOwner, async (req, res, next) => {
  try {
    if (req.project.human_decision !== "approved") {
      return res.status(403).json({
        error: "Human approval is required before generating a finalized validation report.",
      });
    }

    const full = await loadFullProject(req.project);
    const reportData = buildReportData(
      full.project,
      full.latestRun,
      full.agentRuns,
      full.evidence,
      full.customerFeedback,
      full.reviewLogs
    );
    const now = new Date().toISOString();
    const reportId = await insertAndGetId(
      `INSERT INTO research_reports (research_run_id, project_id, user_id, title, report_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        full.latestRun?.id || null,
        req.project.id,
        req.user.id,
        `${req.project.title} — Validation Report`,
        JSON.stringify(reportData),
        now,
      ]
    );

    res.status(201).json({
      report: {
        id: reportId,
        title: `${req.project.title} — Validation Report`,
        created_at: now,
        data: reportData,
      },
    });
  } catch (err) {
    next(err);
  }
});

app.get("/api/projects/:slug/report/download", optionalAuth, requireProjectRead, async (req, res, next) => {
  try {
    if (req.project.human_decision !== "approved") {
      return res.status(403).json({
        error: "Human approval is required before downloading the PDF validation report.",
      });
    }
    const full = await loadFullProject(req.project);
    const reportData = buildReportData(
      full.project,
      full.latestRun,
      full.agentRuns,
      full.evidence,
      full.customerFeedback,
      full.reviewLogs
    );
    streamReportPdf(reportData, res);
  } catch (err) {
    next(err);
  }
});

app.get("/api/analytics", optionalAuth, async (req, res, next) => {
  try {
    const userProjects = req.user
      ? await queryAll("SELECT * FROM projects WHERE user_id = ? AND is_public_demo = 0", [
          req.user.id,
        ])
      : [];

    const projectIds = userProjects.map((p) => p.id);
    const placeholders = projectIds.map(() => "?").join(",");

    const completedRuns = projectIds.length
      ? await queryAll(
          `SELECT * FROM research_runs
           WHERE project_id IN (${placeholders})
             AND status IN ('awaiting_review', 'completed')`,
          projectIds
        )
      : [];

    const totalProjects = userProjects.length;
    const approvedCount = userProjects.filter((p) => p.human_decision === "approved").length;
    const awaitingCount = userProjects.filter((p) => p.human_decision === "pending").length;
    const runningCount = userProjects.filter((p) => ["queued", "researching"].includes(p.status)).length;

    const measuredTotalMs = completedRuns.reduce((acc, r) => acc + Number(r.duration_ms || 0), 0);
    const avgMeasuredSec =
      completedRuns.length > 0 ? Number((measuredTotalMs / completedRuns.length / 1000).toFixed(1)) : 0;

    const userBaselineMinutes = userProjects.reduce(
      (acc, p) =>
        acc +
        (p.baseline_source === "user_provided" && p.manual_baseline_minutes
          ? Number(p.manual_baseline_minutes)
          : 0),
      0
    );
    const manualBaselineHours = Number((userBaselineMinutes / 60).toFixed(1));

    const evidence = projectIds.length
      ? await queryAll(
          `SELECT verification_status, challenged_by_human FROM evidence_items WHERE project_id IN (${placeholders})`,
          projectIds
        )
      : [];

    // Only claim_supported and explicitly human_reviewed (and not challenged) count as verified evidence
    const verifiedEvidence = evidence.filter((e) => isVerifiedEvidence(e)).length;

    const fbRow = projectIds.length
      ? await queryOne(
          `SELECT COUNT(*) as cnt FROM customer_feedback WHERE project_id IN (${placeholders}) AND is_sample = 0`,
          projectIds
        )
      : { cnt: 0 };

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
      founderInterviewsLogged: Number(fbRow?.cnt || 0),
      activeModel: getActiveModelConfig(),
      deterministicFallbackAllowed: isDeterministicFallbackAllowed(),
      methodologyNote:
        "Analytics exclude public demo projects and failed/incomplete runs. Measured AI seconds come from server timestamps; estimated manual baseline hours reflect only user-provided baselines.",
    });
  } catch (err) {
    next(err);
  }
});

// Centralized error handler (no stack traces or internal DB details in production)
app.use((err, req, res, _next) => {
  const status = err.status || 400;
  if (process.env.NODE_ENV !== "production") {
    console.error(`[${req.requestId}] Error:`, err.message);
  }
  res.status(status).json({
    error:
      process.env.NODE_ENV === "production" && status >= 500
        ? "Internal server error"
        : err.message || "Request failed",
    requestId: req.requestId,
  });
});

const siteIndexPath = path.resolve(process.cwd(), "dist", "index.html");
if (fs.existsSync(siteIndexPath)) {
  const publicPath = path.resolve(process.cwd(), "public");
  const sitePath = path.dirname(siteIndexPath);

  if (!process.env.VERCEL) {
    app.use(express.static(sitePath));
    app.use(express.static(publicPath));
    app.get("/{*splat}", (req, res, next) => {
      if (req.path.startsWith("/api") || path.extname(req.path)) return next();
      res.sendFile(siteIndexPath);
    });
  }
}

export async function startServer(port = PORT) {
  await initDatabase();
  await verifyDatabaseReadiness();
  await seedInitialProjects();
  if (
    process.env.NODE_ENV !== "production" &&
    process.env.NODE_ENV !== "test" &&
    process.env.ENABLE_EMBEDDED_WORKER !== "false"
  ) {
    await startWorkerLoop(1500);
  }
  return app.listen(port, () => {
    const cfg = getActiveModelConfig();
    console.log(
      `VenturePilot AI server running on http://localhost:${port} (DB=${isPostgres ? "postgresql" : "sqlite"}, AI=${cfg.provider}/${cfg.model})`
    );
  });
}

if (process.env.NODE_ENV !== "test" && !process.env.VITEST && !process.env.VERCEL) {
  startServer().catch((err) => {
    console.error("Startup failed:", err);
    process.exit(1);
  });
}
