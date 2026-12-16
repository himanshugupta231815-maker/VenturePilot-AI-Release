-- VenturePilot AI PostgreSQL Production Schema (Versioned & Idempotent)

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS projects (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  industry TEXT DEFAULT '',
  geography TEXT DEFAULT 'Global',
  target_market TEXT NOT NULL,
  problem_statement TEXT NOT NULL,
  idea_summary TEXT NOT NULL,
  proposed_solution TEXT DEFAULT '',
  business_model TEXT DEFAULT '',
  startup_stage TEXT DEFAULT 'Idea',
  founder_notes TEXT DEFAULT '',
  status TEXT DEFAULT 'queued',
  human_decision TEXT DEFAULT 'pending',
  human_feedback TEXT DEFAULT '',
  measured_duration_ms INTEGER DEFAULT 0,
  manual_baseline_minutes INTEGER,
  baseline_source TEXT DEFAULT 'none',
  model_used TEXT DEFAULT '',
  cover_image TEXT DEFAULT '',
  is_public_demo INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS research_runs (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  run_number INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'queued',
  model_provider TEXT DEFAULT '',
  model_name TEXT DEFAULT '',
  is_fallback INTEGER DEFAULT 0,
  started_at TEXT,
  completed_at TEXT,
  duration_ms INTEGER DEFAULT 0,
  error_message TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS research_jobs (
  id SERIAL PRIMARY KEY,
  research_run_id INTEGER NOT NULL REFERENCES research_runs(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL DEFAULT 'full_pipeline',
  target_agent TEXT DEFAULT '',
  revision_notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'queued',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  next_run_at TEXT NOT NULL,
  locked_at TEXT DEFAULT '',
  locked_by TEXT DEFAULT '',
  lease_expires_at TEXT DEFAULT '',
  last_error TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_runs (
  id SERIAL PRIMARY KEY,
  research_run_id INTEGER REFERENCES research_runs(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  agent_key TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  status TEXT NOT NULL,
  provider TEXT DEFAULT '',
  model_used TEXT DEFAULT '',
  is_fallback INTEGER DEFAULT 0,
  token_usage_json TEXT DEFAULT '{}',
  started_at TEXT,
  completed_at TEXT,
  duration_ms INTEGER DEFAULT 0,
  tools_used TEXT DEFAULT '[]',
  findings_json TEXT DEFAULT '{}',
  human_edited_json TEXT,
  human_review_status TEXT DEFAULT 'pending',
  error_message TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS evidence_items (
  id SERIAL PRIMARY KEY,
  research_run_id INTEGER REFERENCES research_runs(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  agent_key TEXT NOT NULL,
  claim_text TEXT NOT NULL,
  claim_type TEXT NOT NULL,
  verification_status TEXT NOT NULL,
  verification_method TEXT DEFAULT '',
  confidence_score INTEGER NOT NULL,
  confidence_reason TEXT NOT NULL,
  source_url TEXT DEFAULT '',
  source_domain TEXT DEFAULT '',
  source_name TEXT DEFAULT '',
  source_excerpt TEXT DEFAULT '',
  published_date TEXT DEFAULT '',
  retrieved_at TEXT NOT NULL,
  challenged_by_human INTEGER DEFAULT 0,
  human_challenge_note TEXT DEFAULT '',
  human_review_status TEXT DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS customer_feedback (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL DEFAULT 'founder_interview',
  segment TEXT NOT NULL,
  interviewee_role TEXT DEFAULT '',
  pain_point TEXT NOT NULL,
  quote_or_note TEXT NOT NULL,
  is_sample INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS review_logs (
  id SERIAL PRIMARY KEY,
  research_run_id INTEGER REFERENCES research_runs(id) ON DELETE SET NULL,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  actor TEXT DEFAULT 'Founder',
  target_agent TEXT DEFAULT 'all',
  original_finding TEXT DEFAULT '',
  edited_finding TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS uploaded_documents (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_path TEXT DEFAULT '',
  content_base64 TEXT DEFAULT '',
  extraction_status TEXT DEFAULT 'completed',
  extraction_error TEXT DEFAULT '',
  extracted_text TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS document_chunks (
  id SERIAL PRIMARY KEY,
  document_id INTEGER NOT NULL REFERENCES uploaded_documents(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS research_reports (
  id SERIAL PRIMARY KEY,
  research_run_id INTEGER REFERENCES research_runs(id) ON DELETE SET NULL,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  report_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS execution_events (
  id SERIAL PRIMARY KEY,
  research_run_id INTEGER NOT NULL REFERENCES research_runs(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  agent_key TEXT DEFAULT '',
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pg_projects_user ON projects(user_id);
CREATE INDEX IF NOT EXISTS idx_pg_runs_project ON research_runs(project_id);
CREATE INDEX IF NOT EXISTS idx_pg_jobs_status ON research_jobs(status, next_run_at);
CREATE INDEX IF NOT EXISTS idx_pg_evidence_run ON evidence_items(research_run_id);
CREATE INDEX IF NOT EXISTS idx_pg_doc_chunks_proj ON document_chunks(project_id);
