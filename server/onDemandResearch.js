import { waitUntil } from "@vercel/functions";
import { queryOne, execute } from "./db.js";
import { tickWorker } from "./worker.js";

// Leave time for the function to release its lease before Vercel terminates it.
const RUN_WINDOW_MS = 230_000;

export const onDemandAvailable = Boolean(process.env.VERCEL);

export function scheduleResearchJob(jobId) {
  if (!onDemandAvailable) return;

  const work = async () => {
    const controller = new AbortController();
    const deadline = Date.now() + RUN_WINDOW_MS;
    const timer = setTimeout(() => controller.abort(), RUN_WINDOW_MS);
    try {
      while (!controller.signal.aborted) {
        const job = await queryOne(
          "SELECT status, next_run_at FROM research_jobs WHERE id = ?",
          [jobId]
        );
        if (!job || !["queued", "retrying"].includes(job.status)) return;
        const delay = Math.max(0, new Date(job.next_run_at).getTime() - Date.now()) || 0;
        if (delay > 0) {
          if (Date.now() + delay >= deadline) return;
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }
        if (await tickWorker(undefined, jobId, controller.signal)) continue;
        // Another invocation may have claimed the job or filled the local slots.
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    } finally {
      clearTimeout(timer);
    }
  };

  waitUntil(work().catch((err) => console.error("On-demand research failed:", err.message)));
}

export async function resumeResearchJob(projectId) {
  if (!onDemandAvailable) return false;
  const job = await queryOne(
    "SELECT id, status, lease_expires_at, next_run_at FROM research_jobs WHERE project_id = ? ORDER BY id DESC LIMIT 1",
    [projectId]
  );
  if (!job) return false;
  const now = new Date().toISOString();
  if (job.status === "running" && job.lease_expires_at && job.lease_expires_at < now) {
    await execute(
      `UPDATE research_jobs SET status = 'retrying', locked_at = '', locked_by = '',
       lease_expires_at = '', next_run_at = ?, updated_at = ?
       WHERE id = ? AND status = 'running' AND lease_expires_at < ?`,
      [now, now, job.id, now]
    );
    job.status = "retrying";
  }
  if (!["queued", "retrying"].includes(job.status)) return false;
  if (job.next_run_at && job.next_run_at > now) return false;
  scheduleResearchJob(job.id);
  return true;
}
