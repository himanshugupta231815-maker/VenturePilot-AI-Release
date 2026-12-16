import "dotenv/config";
import crypto from "node:crypto";
import { isPostgres, queryOne, execute, insertAndGetId, withTransaction, initDatabase } from "./db.js";
import { executeResearchRun } from "./agents/orchestrator.js";

const WORKER_ID = `worker-${process.pid}-${crypto.randomBytes(3).toString("hex")}`;
const MAX_CONCURRENCY = Number(process.env.WORKER_CONCURRENCY || 2);
const LEASE_MS = 120 * 1000;

let activeCount = 0;
let workerTimer = null;

export async function enqueueResearchJob({
  projectId,
  userId = null,
  jobType = "full_pipeline",
  targetAgent = "",
  revisionNotes = "",
}) {
  const now = new Date().toISOString();
  const prevRow = await queryOne(
    "SELECT COALESCE(MAX(run_number), 0) as maxRun FROM research_runs WHERE project_id = ?",
    [projectId]
  );
  const runNumber = Number(prevRow?.maxRun || prevRow?.maxrun || 0) + 1;

  const researchRunId = await insertAndGetId(
    `INSERT INTO research_runs (project_id, user_id, run_number, status, created_at)
     VALUES (?, ?, ?, 'queued', ?)`,
    [projectId, userId, runNumber, now]
  );

  const jobId = await insertAndGetId(
    `INSERT INTO research_jobs (
      research_run_id, project_id, job_type, target_agent, revision_notes,
      status, attempts, max_attempts, next_run_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'queued', 0, 3, ?, ?, ?)`,
    [researchRunId, projectId, jobType, targetAgent, revisionNotes, now, now, now]
  );

  await execute("UPDATE projects SET status = 'queued', updated_at = ? WHERE id = ?", [
    now,
    projectId,
  ]);

  return { researchRunId, jobId, runNumber };
}

export async function recoverInterruptedJobs() {
  const now = new Date().toISOString();
  // Recover jobs that were running with expired leases or after a crash
  const res = await execute(
    `UPDATE research_jobs
     SET status = 'retrying', locked_at = '', locked_by = '', lease_expires_at = '', next_run_at = ?, updated_at = ?
     WHERE status = 'running' AND (lease_expires_at = '' OR lease_expires_at < ?)`,
    [now, now, now]
  );
  if (res.changes > 0) {
    console.log(`[Worker ${WORKER_ID}] Recovered ${res.changes} interrupted job(s).`);
  }
}

export async function cancelProjectJobs(projectId) {
  const now = new Date().toISOString();
  await execute(
    `UPDATE research_jobs SET status = 'cancelled', locked_at = '', lease_expires_at = '', updated_at = ?
     WHERE project_id = ? AND status IN ('queued', 'retrying')`,
    [now, projectId]
  );
  await execute(
    `UPDATE research_runs SET status = 'cancelled', completed_at = ?
     WHERE project_id = ? AND status IN ('queued', 'running')`,
    [now, projectId]
  );
  await execute("UPDATE projects SET status = 'cancelled', updated_at = ? WHERE id = ?", [
    now,
    projectId,
  ]);
}

async function claimNextJob() {
  const now = new Date().toISOString();
  const leaseUntil = new Date(Date.now() + LEASE_MS).toISOString();

  return withTransaction(async (tx) => {
    const selectSql = isPostgres
      ? `SELECT * FROM research_jobs
         WHERE status IN ('queued', 'retrying') AND next_run_at <= ?
         ORDER BY id ASC LIMIT 1 FOR UPDATE SKIP LOCKED`
      : `SELECT * FROM research_jobs
         WHERE status IN ('queued', 'retrying') AND next_run_at <= ?
         ORDER BY id ASC LIMIT 1`;

    const job = await tx.queryOne(selectSql, [now]);
    if (!job) return null;

    const upd = await tx.execute(
      `UPDATE research_jobs
       SET status = 'running', locked_at = ?, locked_by = ?, lease_expires_at = ?,
           attempts = attempts + 1, updated_at = ?
       WHERE id = ? AND status IN ('queued', 'retrying')`,
      [now, WORKER_ID, leaseUntil, now, job.id]
    );
    if (upd.changes === 0) return null;
    return job;
  });
}

export async function tickWorker() {
  if (activeCount >= MAX_CONCURRENCY) return false;
  const job = await claimNextJob();
  if (!job) return false;

  activeCount += 1;
  // Heartbeat extends lease while executing
  const heartbeat = setInterval(() => {
    const newLease = new Date(Date.now() + LEASE_MS).toISOString();
    execute("UPDATE research_jobs SET lease_expires_at = ?, updated_at = ? WHERE id = ? AND status = 'running'", [
      newLease,
      new Date().toISOString(),
      job.id,
    ]).catch(() => {});
  }, 30000);

  try {
    await executeResearchRun(job.research_run_id, job.target_agent, job.revision_notes);
    await execute(
      `UPDATE research_jobs SET status = 'completed', locked_at = '', lease_expires_at = '', updated_at = ? WHERE id = ?`,
      [new Date().toISOString(), job.id]
    );
  } catch (err) {
    const updatedJob = await queryOne("SELECT attempts, max_attempts FROM research_jobs WHERE id = ?", [
      job.id,
    ]);
    const shouldRetry =
      updatedJob &&
      Number(updatedJob.attempts) < Number(updatedJob.max_attempts) &&
      !String(err.message).includes("No permitted LLM API key");
    const backoffMs = Math.pow(2, Number(updatedJob?.attempts || 1)) * 4000;
    const nextRun = new Date(Date.now() + backoffMs).toISOString();

    await execute(
      `UPDATE research_jobs
       SET status = ?, locked_at = '', lease_expires_at = '', next_run_at = ?, last_error = ?, updated_at = ?
       WHERE id = ?`,
      [
        shouldRetry ? "retrying" : "failed",
        nextRun,
        String(err.message || "Unknown worker error").slice(0, 500),
        new Date().toISOString(),
        job.id,
      ]
    );
  } finally {
    clearInterval(heartbeat);
    activeCount -= 1;
  }
  return true;
}

export async function startWorkerLoop(intervalMs = 1500) {
  await initDatabase();
  await recoverInterruptedJobs();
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

if (process.argv[1] && process.argv[1].endsWith("worker.js")) {
  console.log(`[Worker ${WORKER_ID}] Starting standalone VenturePilot AI background worker (Postgres=${isPostgres})...`);
  startWorkerLoop(1000).catch((err) => {
    console.error("Worker startup failed:", err);
    process.exit(1);
  });
}
