-- 002_worker_heartbeats_and_cancellation.sql

CREATE TABLE IF NOT EXISTS worker_heartbeats (
  worker_id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'active',
  active_jobs INTEGER NOT NULL DEFAULT 0,
  last_heartbeat_at TEXT NOT NULL,
  started_at TEXT NOT NULL
);

ALTER TABLE research_jobs ADD COLUMN IF NOT EXISTS cancellation_requested_at TEXT DEFAULT '';
ALTER TABLE research_runs ADD COLUMN IF NOT EXISTS cancellation_requested_at TEXT DEFAULT '';
