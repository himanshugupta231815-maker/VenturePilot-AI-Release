import "dotenv/config";
import crypto from "node:crypto";
import { db } from "./db.js";
import { executeResearchRun } from "./agents/orchestrator.js";

const WORKER_ID = `worker-${process.pid}-${crypto.randomBytes(3).toString("hex")}`;
let activeCount = 0;
const MAX_CONCURRENCY = Number(process.env.WORKER_CONCURRENCY || 2);
let workerTimer = null;

export function enqueueResearchJob({
  projectId,
  userId = null,
  jobType = "full_pipeline",
  targetAgent = "",
  revisionNotes = "",
}) {
  const now = new Date().toISOString();
  const prevRow = db
    .prepare("SELECT COALESCE(MAX(run_number), 0) as maxRun FROM research_runs WHERE project_id = ?")
    .get(projectId);
  const runNumber = (prevRow?.maxRun || 0) + 1;

  const runRes = db
    .prepare(
      `INSERT INTO research_runs (project_id, user_id, run_number, status, created_at)
       VALUES (?, ?, ?, 'queued', ?)`
    )
    .run(projectId, userId, runNumber, now);
  const researchRunId = runRes.lastInsertRowid;

  const jobRes = db
    .prepare(
      `INSERT INTO research_jobs (
        research_run_id, project_id, job_type, target_agent, revision_notes,
        status, attempts, max_attempts, next_run_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'queued', 0, 3, ?, ?, ?)`
    )
    .run(researchRunId, projectId, jobType, targetAgent, revisionNotes, now, now, now);

  db.prepare("UPDATE projects SET status = 'queued', updated_at = ? WHERE id = ?").run(
    now,
    projectId
  );

  // Trigger immediate tick if embedded worker is active
  setImmediate(() => {
    tickWorker().catch(() => {});
  });

  return { researchRunId, jobId: jobRes.lastInsertRowid, runNumber };
}

export function recoverInterruptedJobs() {
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `UPDATE research_jobs
       SET status = 'retrying', locked_at = '', locked_by = '', next_run_at = ?, updated_at = ?
       WHERE status = 'running'`
    )
    .run(now, now);
  if (res.changes > 0) {
    console.log(`[Worker ${WORKER_ID}] Recovered ${res.changes} interrupted job(s).`);
  }
}

export async function tickWorker() {
  if (activeCount >= MAX_CONCURRENCY) return;

  const now = new Date().toISOString();
  const job = db
    .prepare(
      `SELECT * FROM research_jobs
       WHERE status IN ('queued', 'retrying') AND next_run_at <= ?
       ORDER BY id ASC LIMIT 1`
    )
    .get(now);

  if (!job) return;

  // Optimistic lock
  const lockRes = db
    .prepare(
      `UPDATE research_jobs
       SET status = 'running', locked_at = ?, locked_by = ?, attempts = attempts + 1, updated_at = ?
       WHERE id = ? AND status IN ('queued', 'retrying')`
    )
    .run(now, WORKER_ID, now, job.id);

  if (lockRes.changes === 0) return;

  activeCount += 1;
  try {
    await executeResearchRun(job.research_run_id, job.target_agent, job.revision_notes);
    db.prepare(
      `UPDATE research_jobs SET status = 'completed', locked_at = '', updated_at = ? WHERE id = ?`
    ).run(new Date().toISOString(), job.id);
  } catch (err) {
    const updatedJob = db.prepare("SELECT attempts, max_attempts FROM research_jobs WHERE id = ?").get(job.id);
    const shouldRetry = updatedJob && updatedJob.attempts < updatedJob.max_attempts && !String(err.message).includes("No permitted LLM API key");
    const backoffMs = Math.pow(2, updatedJob?.attempts || 1) * 4000;
    const nextRun = new Date(Date.now() + backoffMs).toISOString();

    db.prepare(
      `UPDATE research_jobs
       SET status = ?, locked_at = '', next_run_at = ?, last_error = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      shouldRetry ? "retrying" : "failed",
      nextRun,
      String(err.message || "Unknown worker error").slice(0, 500),
      new Date().toISOString(),
      job.id
    );
  } finally {
    activeCount -= 1;
  }
}

export function startWorkerLoop(intervalMs = 1500) {
  recoverInterruptedJobs();
  if (workerTimer) return;
  workerTimer = setInterval(() => {
    tickWorker().catch((err) => console.error("[Worker] Tick error:", err));
  }, intervalMs);
}

export function stopWorkerLoop() {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}

// Allow standalone worker process: `node server/worker.js`
if (process.argv[1] && process.argv[1].endsWith("worker.js")) {
  console.log(`[Worker ${WORKER_ID}] Starting standalone VenturePilot AI background worker...`);
  startWorkerLoop(1000);
}
