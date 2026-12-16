import "dotenv/config";
import crypto from "node:crypto";
import {
  isPostgres,
  queryOne,
  execute,
  insertAndGetId,
  withTransaction,
  verifyDatabaseReadiness,
} from "./db.js";
import { executeResearchRun } from "./agents/orchestrator.js";

const WORKER_ID = `worker-${process.pid}-${crypto.randomBytes(3).toString("hex")}`;
const MAX_CONCURRENCY = Number(process.env.WORKER_CONCURRENCY || 2);
const LEASE_MS = Number(process.env.WORKER_LEASE_MS || 120 * 1000);

let activeCount = 0;
let isShuttingDown = false;
let workerTimer = null;
let heartbeatTimer = null;
const startedAt = new Date().toISOString();

async function writeWorkerHeartbeat(status = "active") {
  const now = new Date().toISOString();
  try {
    if (isPostgres) {
      await execute(
        `INSERT INTO worker_heartbeats (worker_id, status, active_jobs, last_heartbeat_at, started_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (worker_id) DO UPDATE
         SET status = EXCLUDED.status, active_jobs = EXCLUDED.active_jobs, last_heartbeat_at = EXCLUDED.last_heartbeat_at`,
        [WORKER_ID, status, activeCount, now, startedAt]
      );
    } else {
      await execute(
        `INSERT OR REPLACE INTO worker_heartbeats (worker_id, status, active_jobs, last_heartbeat_at, started_at)
         VALUES (?, ?, ?, ?, ?)`,
        [WORKER_ID, status, activeCount, now, startedAt]
      );
    }
  } catch {
    // Ignore transient heartbeat errors
  }
}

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
  const res = await execute(
    `UPDATE research_jobs
     SET status = 'retrying', locked_at = '', locked_by = '', lease_expires_at = '', next_run_at = ?, updated_at = ?
     WHERE status = 'running' AND (lease_expires_at = '' OR lease_expires_at < ?)`,
    [now, now, now]
  );
  if (res.changes > 0) {
    console.log(`[Worker ${WORKER_ID}] Recovered ${res.changes} expired/interrupted job(s).`);
  }
}

/**
 * Cooperative cancellation:
 *  - Queued/retrying jobs are immediately cancelled.
 *  - Running jobs get cancellation_requested_at stamped so the owning worker's AbortController terminates cleanly.
 */
export async function cancelProjectJobs(projectId) {
  const now = new Date().toISOString();
  const queuedCancel = await execute(
    `UPDATE research_jobs SET status = 'cancelled', cancellation_requested_at = ?, locked_at = '', lease_expires_at = '', updated_at = ?
     WHERE project_id = ? AND status IN ('queued', 'retrying')`,
    [now, now, projectId]
  );
  const runningReq = await execute(
    `UPDATE research_jobs SET cancellation_requested_at = ?, updated_at = ?
     WHERE project_id = ? AND status = 'running'`,
    [now, now, projectId]
  );
  await execute(
    `UPDATE research_runs SET cancellation_requested_at = ?
     WHERE project_id = ? AND status IN ('queued', 'running')`,
    [now, projectId]
  );
  if (queuedCancel.changes > 0 && runningReq.changes === 0) {
    await execute(
      `UPDATE research_runs SET status = 'cancelled', completed_at = ?
       WHERE project_id = ? AND status = 'queued'`,
      [now, projectId]
    );
    await execute("UPDATE projects SET status = 'cancelled', updated_at = ? WHERE id = ?", [
      now,
      projectId,
    ]);
  }
  return { queuedCancelled: queuedCancel.changes, runningCancellationRequested: runningReq.changes };
}

export async function claimNextJob(customWorkerId = WORKER_ID) {
  if (isShuttingDown) return null;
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
      [now, customWorkerId, leaseUntil, now, job.id]
    );
    if (upd.changes === 0) return null;
    return { ...job, locked_by: customWorkerId, lease_expires_at: leaseUntil };
  });
}

export async function tickWorker(customWorkerId = WORKER_ID) {
  if (isShuttingDown || activeCount >= MAX_CONCURRENCY) return false;
  const job = await claimNextJob(customWorkerId);
  if (!job) return false;

  activeCount += 1;
  const abortController = new AbortController();
  let ownershipLost = false;

  // Heartbeat extends lease ONLY if this worker still owns the job (locked_by = customWorkerId)
  // and checks for cooperative cancellation.
  const jobHeartbeat = setInterval(async () => {
    try {
      const row = await queryOne(
        "SELECT status, locked_by, cancellation_requested_at FROM research_jobs WHERE id = ?",
        [job.id]
      );
      if (!row || row.status !== "running" || row.locked_by !== customWorkerId) {
        ownershipLost = true;
        abortController.abort("LEASE_LOST");
        return;
      }
      if (row.cancellation_requested_at) {
        abortController.abort("USER_CANCELLED");
        return;
      }
      const newLease = new Date(Date.now() + LEASE_MS).toISOString();
      const ext = await execute(
        `UPDATE research_jobs SET lease_expires_at = ?, updated_at = ?
         WHERE id = ? AND status = 'running' AND locked_by = ?`,
        [newLease, new Date().toISOString(), job.id, customWorkerId]
      );
      if (ext.changes === 0) {
        ownershipLost = true;
        abortController.abort("LEASE_LOST");
      }
    } catch {
      // Transient heartbeat check failure
    }
  }, 5000);

  try {
    await executeResearchRun(job.research_run_id, job.target_agent, job.revision_notes, {
      signal: abortController.signal,
      checkCancelled: async () => {
        const row = await queryOne(
          "SELECT status, locked_by, cancellation_requested_at FROM research_jobs WHERE id = ?",
          [job.id]
        );
        if (!row || row.status !== "running" || row.locked_by !== customWorkerId) {
          ownershipLost = true;
          abortController.abort("LEASE_LOST");
          throw new Error("LEASE_LOST");
        }
        if (row.cancellation_requested_at || abortController.signal.aborted) {
          abortController.abort("USER_CANCELLED");
          throw new Error("JOB_CANCELLED");
        }
      },
    });

    // Finalize ONLY if we still own the job via locked_by
    if (!ownershipLost) {
      await execute(
        `UPDATE research_jobs
         SET status = 'completed', locked_at = '', lease_expires_at = '', updated_at = ?
         WHERE id = ? AND status = 'running' AND locked_by = ?`,
        [new Date().toISOString(), job.id, customWorkerId]
      );
    }
  } catch (err) {
    if (ownershipLost || err.message === "LEASE_LOST") {
      // Stale worker MUST NOT overwrite the new worker's job state
      return true;
    }

    const now = new Date().toISOString();
    if (err.message === "JOB_CANCELLED" || abortController.signal.reason === "USER_CANCELLED") {
      await execute(
        `UPDATE research_jobs SET status = 'cancelled', locked_at = '', lease_expires_at = '', updated_at = ?
         WHERE id = ? AND status = 'running' AND locked_by = ?`,
        [now, job.id, customWorkerId]
      );
      await execute(
        "UPDATE research_runs SET status = 'cancelled', completed_at = ? WHERE id = ?",
        [now, job.research_run_id]
      );
      await execute("UPDATE projects SET status = 'cancelled', updated_at = ? WHERE id = ?", [
        now,
        job.project_id,
      ]);
      return true;
    }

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
       WHERE id = ? AND status = 'running' AND locked_by = ?`,
      [
        shouldRetry ? "retrying" : "failed",
        nextRun,
        String(err.message || "Unknown worker error").slice(0, 500),
        now,
        job.id,
        customWorkerId,
      ]
    );
  } finally {
    clearInterval(jobHeartbeat);
    activeCount -= 1;
  }
  return true;
}

export async function startWorkerLoop(intervalMs = 1500) {
  await verifyDatabaseReadiness();
  await recoverInterruptedJobs();
  await writeWorkerHeartbeat("active");
  if (workerTimer) return;

  workerTimer = setInterval(() => {
    tickWorker().catch((err) => console.error("[Worker] Tick error:", err));
  }, intervalMs);

  heartbeatTimer = setInterval(() => {
    writeWorkerHeartbeat("active").catch(() => {});
  }, 10000);
}

export async function stopWorkerLoop() {
  isShuttingDown = true;
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  // Allow active jobs a brief controlled shutdown window
  const deadline = Date.now() + 8000;
  while (activeCount > 0 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 200));
  }
  // Release any remaining unfinished leases held by this worker
  await execute(
    `UPDATE research_jobs SET status = 'retrying', locked_at = '', locked_by = '', lease_expires_at = '', updated_at = ?
     WHERE status = 'running' AND locked_by = ?`,
    [new Date().toISOString(), WORKER_ID]
  ).catch(() => {});
  await writeWorkerHeartbeat("stopped");
}

if (process.argv[1] && process.argv[1].endsWith("worker.js")) {
  console.log(`[Worker ${WORKER_ID}] Starting standalone VenturePilot AI background worker (Postgres=${isPostgres})...`);
  startWorkerLoop(1000).catch((err) => {
    console.error("Worker startup failed:", err.message);
    process.exit(1);
  });

  const shutdown = async () => {
    console.log(`[Worker ${WORKER_ID}] Graceful shutdown initiated...`);
    await stopWorkerLoop();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
