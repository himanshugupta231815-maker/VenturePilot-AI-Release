import "dotenv/config";
import crypto from "node:crypto";
import {
  isPostgres,
  queryOne,
  queryAll,
  execute,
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
const activeJobControllers = new Map();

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
  return withTransaction(async (tx) => {
    const prevRow = await tx.queryOne(
      "SELECT COALESCE(MAX(run_number), 0) as maxRun FROM research_runs WHERE project_id = ?",
      [projectId]
    );
    const runNumber = Number(prevRow?.maxRun || prevRow?.maxrun || 0) + 1;

    const researchRunId = await tx.insertAndGetId(
      `INSERT INTO research_runs (project_id, user_id, run_number, status, created_at)
       VALUES (?, ?, ?, 'queued', ?)`,
      [projectId, userId, runNumber, now]
    );

    const jobId = await tx.insertAndGetId(
      `INSERT INTO research_jobs (
        research_run_id, project_id, job_type, target_agent, revision_notes,
        status, attempts, max_attempts, lease_generation, next_run_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'queued', 0, 3, 0, ?, ?, ?)`,
      [researchRunId, projectId, jobType, targetAgent, revisionNotes, now, now, now]
    );

    await tx.execute("UPDATE projects SET status = 'queued', updated_at = ? WHERE id = ?", [
      now,
      projectId,
    ]);

    return { researchRunId, jobId, runNumber };
  });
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
 *  - Running jobs get cancellation_requested_at stamped and any local AbortController is aborted immediately.
 */
export async function cancelProjectJobs(projectId) {
  const now = new Date().toISOString();
  const runningJobs = await queryAll(
    "SELECT id FROM research_jobs WHERE project_id = ? AND status = 'running'",
    [projectId]
  );
  for (const rj of runningJobs) {
    const ctrl = activeJobControllers.get(rj.id);
    if (ctrl && !ctrl.signal.aborted) {
      ctrl.abort("USER_CANCELLED");
    }
  }

  const queuedCancel = await execute(
    `UPDATE research_jobs SET status = 'cancelled', cancellation_requested_at = ?, locked_at = '', locked_by = '', lease_expires_at = '', updated_at = ?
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

export async function claimNextJob(customWorkerId = WORKER_ID, jobId = null) {
  if (isShuttingDown) return null;
  const now = new Date().toISOString();
  const leaseUntil = new Date(Date.now() + LEASE_MS).toISOString();

  return withTransaction(async (tx) => {
    const targetClause = jobId == null ? "" : " AND id = ?";
    const selectSql = isPostgres
      ? `SELECT * FROM research_jobs
         WHERE status IN ('queued', 'retrying') AND next_run_at <= ?${targetClause}
         ORDER BY id ASC LIMIT 1 FOR UPDATE SKIP LOCKED`
      : `SELECT * FROM research_jobs
         WHERE status IN ('queued', 'retrying') AND next_run_at <= ?${targetClause}
         ORDER BY id ASC LIMIT 1`;

    const job = await tx.queryOne(selectSql, jobId == null ? [now] : [now, jobId]);
    if (!job) return null;

    const nextGen = Number(job.lease_generation || 0) + 1;
    const upd = await tx.execute(
      `UPDATE research_jobs
       SET status = 'running', locked_at = ?, locked_by = ?, lease_expires_at = ?,
           lease_generation = ?, attempts = attempts + 1, updated_at = ?
       WHERE id = ? AND status IN ('queued', 'retrying')`,
      [now, customWorkerId, leaseUntil, nextGen, now, job.id]
    );
    if (upd.changes === 0) return null;
    return {
      ...job,
      status: "running",
      locked_by: customWorkerId,
      lease_expires_at: leaseUntil,
      lease_generation: nextGen,
      attempts: Number(job.attempts || 0) + 1,
    };
  });
}

export async function assertJobOwnership(jobId, workerId, leaseGeneration) {
  const now = new Date().toISOString();
  const row = await queryOne(
    "SELECT status, locked_by, lease_generation, lease_expires_at, cancellation_requested_at FROM research_jobs WHERE id = ?",
    [jobId]
  );
  if (
    !row ||
    row.status !== "running" ||
    row.locked_by !== workerId ||
    Number(row.lease_generation || 0) !== Number(leaseGeneration || 0) ||
    (row.lease_expires_at && row.lease_expires_at < now)
  ) {
    throw new Error("LEASE_LOST");
  }
  if (row.cancellation_requested_at) {
    throw new Error("JOB_CANCELLED");
  }
  return row;
}

export async function tickWorker(customWorkerId = WORKER_ID, jobId = null, shutdownSignal = null) {
  if (isShuttingDown || activeCount >= MAX_CONCURRENCY) return false;
  const job = await claimNextJob(customWorkerId, jobId);
  if (!job) return false;

  activeCount += 1;
  const leaseGeneration = Number(job.lease_generation || 1);
  const abortController = new AbortController();
  const onShutdown = () => abortController.abort("WORKER_SHUTDOWN");
  if (shutdownSignal?.aborted) onShutdown();
  else shutdownSignal?.addEventListener("abort", onShutdown, { once: true });
  activeJobControllers.set(job.id, abortController);
  let ownershipLost = false;

  // Heartbeat extends lease ONLY if this worker still owns the job (locked_by + lease_generation + unexpired lease)
  // and checks for cooperative cancellation.
  const jobHeartbeat = setInterval(async () => {
    try {
      const now = new Date().toISOString();
      const row = await queryOne(
        "SELECT status, locked_by, lease_generation, lease_expires_at, cancellation_requested_at FROM research_jobs WHERE id = ?",
        [job.id]
      );
      if (
        !row ||
        row.status !== "running" ||
        row.locked_by !== customWorkerId ||
        Number(row.lease_generation || 0) !== leaseGeneration ||
        (row.lease_expires_at && row.lease_expires_at < now)
      ) {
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
         WHERE id = ? AND status = 'running' AND locked_by = ? AND lease_generation = ?
           AND (lease_expires_at = '' OR lease_expires_at >= ?)`,
        [newLease, now, job.id, customWorkerId, leaseGeneration, now]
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
      jobId: job.id,
      workerId: customWorkerId,
      leaseGeneration,
      signal: abortController.signal,
      checkCancelled: async () => {
        if (abortController.signal.aborted) {
          if (abortController.signal.reason === "WORKER_SHUTDOWN") {
            throw new Error("WORKER_SHUTDOWN");
          }
          if (abortController.signal.reason === "LEASE_LOST") {
            ownershipLost = true;
            throw new Error("LEASE_LOST");
          }
          throw new Error("JOB_CANCELLED");
        }
        try {
          await assertJobOwnership(job.id, customWorkerId, leaseGeneration);
        } catch (err) {
          if (err.message === "LEASE_LOST") {
            ownershipLost = true;
            abortController.abort("LEASE_LOST");
          } else if (err.message === "JOB_CANCELLED") {
            abortController.abort("USER_CANCELLED");
          }
          throw err;
        }
      },
    });

    // Finalize ONLY if we still own the job via locked_by + lease_generation + unexpired lease
    if (!ownershipLost) {
      const now = new Date().toISOString();
      const fin = await execute(
        `UPDATE research_jobs
         SET status = 'completed', locked_at = '', locked_by = '', lease_expires_at = '', updated_at = ?
         WHERE id = ? AND status = 'running' AND locked_by = ? AND lease_generation = ?
           AND (lease_expires_at = '' OR lease_expires_at >= ?)`,
        [now, job.id, customWorkerId, leaseGeneration, now]
      );
      if (fin.changes === 0) {
        ownershipLost = true;
      }
    }
  } catch (err) {
    if (ownershipLost || err.message === "LEASE_LOST" || abortController.signal.reason === "LEASE_LOST") {
      // Stale worker MUST NOT overwrite the new worker's job state
      return true;
    }

    const now = new Date().toISOString();
    if (err.message === "JOB_CANCELLED" || abortController.signal.reason === "USER_CANCELLED") {
      const cancUpd = await execute(
        `UPDATE research_jobs SET status = 'cancelled', locked_at = '', locked_by = '', lease_expires_at = '', updated_at = ?
         WHERE id = ? AND status = 'running' AND locked_by = ? AND lease_generation = ?`,
        [now, job.id, customWorkerId, leaseGeneration]
      );
      if (cancUpd.changes === 1) {
        await execute(
          "UPDATE research_runs SET status = 'cancelled', completed_at = ? WHERE id = ?",
          [now, job.research_run_id]
        );
        await execute("UPDATE projects SET status = 'cancelled', updated_at = ? WHERE id = ?", [
          now,
          job.project_id,
        ]);
      }
      return true;
    }

    if (abortController.signal.reason === "WORKER_SHUTDOWN" && job.attempts < job.max_attempts) {
      await execute(
        `UPDATE research_jobs SET status = 'retrying', locked_at = '', locked_by = '', lease_expires_at = '', next_run_at = ?, updated_at = ?
         WHERE id = ? AND status = 'running' AND locked_by = ? AND lease_generation = ?`,
        [now, now, job.id, customWorkerId, leaseGeneration]
      );
      return true;
    }

    const updatedJob = await queryOne("SELECT attempts, max_attempts FROM research_jobs WHERE id = ?", [
      job.id,
    ]);
    const shouldRetry =
      updatedJob &&
      Number(updatedJob.attempts) < Number(updatedJob.max_attempts) &&
      !String(err.message).includes("No permitted LLM API key");
    const quotaLimited = /quota|rate limit|RESOURCE_EXHAUSTED|\b429\b/i.test(String(err.message));
    const backoffMs = quotaLimited
      ? Math.pow(2, Number(updatedJob?.attempts || 1) - 1) * 30000
      : Math.pow(2, Number(updatedJob?.attempts || 1)) * 4000;
    const nextRun = new Date(Date.now() + backoffMs).toISOString();

    const failure = await execute(
      `UPDATE research_jobs
       SET status = ?, locked_at = '', locked_by = '', lease_expires_at = '', next_run_at = ?, last_error = ?, updated_at = ?
       WHERE id = ? AND status = 'running' AND locked_by = ? AND lease_generation = ?`,
      [
        shouldRetry ? "retrying" : "failed",
        nextRun,
        String(err.message || "Unknown worker error").slice(0, 500),
        now,
        job.id,
        customWorkerId,
        leaseGeneration,
      ]
    );
    if (!shouldRetry && failure.changes === 1) {
      await execute(
        "UPDATE research_runs SET status = 'failed', completed_at = ?, error_message = ? WHERE id = ?",
        [now, String(err.message || "Unknown worker error").slice(0, 500), job.research_run_id]
      );
      await execute("UPDATE projects SET status = 'failed', updated_at = ? WHERE id = ?", [now, job.project_id]);
    }
  } finally {
    clearInterval(jobHeartbeat);
    shutdownSignal?.removeEventListener("abort", onShutdown);
    activeJobControllers.delete(job.id);
    activeCount -= 1;
  }
  return true;
}

async function waitForDatabaseReadiness(maxAttempts = 6, delayMs = 2000) {
  let lastErr;
  for (let i = 1; i <= maxAttempts; i++) {
    try {
      await verifyDatabaseReadiness();
      return;
    } catch (err) {
      lastErr = err;
      if (i < maxAttempts) {
        console.warn(`[Worker ${WORKER_ID}] Database not ready (attempt ${i}/${maxAttempts}): ${err.message}`);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastErr;
}

export async function startWorkerLoop(intervalMs = 1500) {
  isShuttingDown = false;
  await waitForDatabaseReadiness();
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
  // Signal all active jobs to stop cooperatively before releasing any leases
  for (const ctrl of activeJobControllers.values()) {
    if (!ctrl.signal.aborted) {
      ctrl.abort("WORKER_SHUTDOWN");
    }
  }
  const deadline = Date.now() + 8000;
  while (activeCount > 0 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 150));
  }
  // Release leases ONLY after active tasks have stopped
  if (activeCount === 0) {
    await execute(
      `UPDATE research_jobs SET status = 'retrying', locked_at = '', locked_by = '', lease_expires_at = '', updated_at = ?
       WHERE status = 'running' AND locked_by = ?`,
      [new Date().toISOString(), WORKER_ID]
    ).catch(() => {});
  }
  await writeWorkerHeartbeat("stopped");
}

const isMainModule =
  process.argv[1] &&
  (process.argv[1].endsWith("worker.js") || process.argv[1].includes("server/worker.js"));

if (isMainModule) {
  console.log(`[Worker ${WORKER_ID}] Starting standalone VenturePilot AI worker...`);
  startWorkerLoop().catch((err) => {
    console.error(`[Worker ${WORKER_ID}] Fatal startup error:`, err);
    process.exit(1);
  });

  const handleShutdown = async (sig) => {
    console.log(`[Worker ${WORKER_ID}] Received ${sig}, shutting down gracefully...`);
    await stopWorkerLoop();
    process.exit(0);
  };
  process.on("SIGTERM", () => handleShutdown("SIGTERM"));
  process.on("SIGINT", () => handleShutdown("SIGINT"));
}
