-- 003_lease_generation_and_run_uniqueness.sql

ALTER TABLE research_jobs ADD COLUMN IF NOT EXISTS lease_generation INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS idx_research_runs_project_run_number
  ON research_runs(project_id, run_number);
