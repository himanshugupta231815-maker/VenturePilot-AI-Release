import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const dataDir = path.resolve(process.cwd(), "server", "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = process.env.SQLITE_PATH || path.join(dataDir, "venturepilot.db");
export const db = new DatabaseSync(dbPath);

db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT UNIQUE NOT NULL,
    expires_at TEXT NOT NULL,
    revoked_at TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT UNIQUE NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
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
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS research_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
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
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS research_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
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
    last_error TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS agent_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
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
    id INTEGER PRIMARY KEY AUTOINCREMENT,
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
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    source_type TEXT NOT NULL DEFAULT 'founder_interview',
    segment TEXT NOT NULL,
    interviewee_role TEXT DEFAULT '',
    pain_point TEXT NOT NULL,
    quote_or_note TEXT NOT NULL,
    is_sample INTEGER DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS review_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    research_run_id INTEGER REFERENCES research_runs(id) ON DELETE SET NULL,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    actor TEXT DEFAULT 'Founder',
    target_agent TEXT DEFAULT 'all',
    original_finding TEXT DEFAULT '',
    edited_finding TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS uploaded_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    storage_path TEXT DEFAULT '',
    extraction_status TEXT DEFAULT 'completed',
    extraction_error TEXT DEFAULT '',
    extracted_text TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS research_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    research_run_id INTEGER REFERENCES research_runs(id) ON DELETE SET NULL,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    report_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS execution_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    research_run_id INTEGER NOT NULL REFERENCES research_runs(id) ON DELETE CASCADE,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    agent_key TEXT DEFAULT '',
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

// Safe incremental migrations for existing databases
const migrations = [
  "ALTER TABLE projects ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE CASCADE",
  "ALTER TABLE projects ADD COLUMN industry TEXT DEFAULT ''",
  "ALTER TABLE projects ADD COLUMN geography TEXT DEFAULT 'Global'",
  "ALTER TABLE projects ADD COLUMN proposed_solution TEXT DEFAULT ''",
  "ALTER TABLE projects ADD COLUMN business_model TEXT DEFAULT ''",
  "ALTER TABLE projects ADD COLUMN startup_stage TEXT DEFAULT 'Idea'",
  "ALTER TABLE projects ADD COLUMN is_public_demo INTEGER DEFAULT 0",
  "ALTER TABLE projects ADD COLUMN baseline_source TEXT DEFAULT 'none'",
  "ALTER TABLE agent_runs ADD COLUMN research_run_id INTEGER REFERENCES research_runs(id) ON DELETE CASCADE",
  "ALTER TABLE agent_runs ADD COLUMN provider TEXT DEFAULT ''",
  "ALTER TABLE agent_runs ADD COLUMN is_fallback INTEGER DEFAULT 0",
  "ALTER TABLE agent_runs ADD COLUMN token_usage_json TEXT DEFAULT '{}'",
  "ALTER TABLE agent_runs ADD COLUMN human_review_status TEXT DEFAULT 'pending'",
  "ALTER TABLE evidence_items ADD COLUMN research_run_id INTEGER REFERENCES research_runs(id) ON DELETE CASCADE",
  "ALTER TABLE evidence_items ADD COLUMN verification_method TEXT DEFAULT ''",
  "ALTER TABLE evidence_items ADD COLUMN source_domain TEXT DEFAULT ''",
  "ALTER TABLE evidence_items ADD COLUMN source_excerpt TEXT DEFAULT ''",
  "ALTER TABLE evidence_items ADD COLUMN human_review_status TEXT DEFAULT 'pending'",
  "ALTER TABLE customer_feedback ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE SET NULL",
  "ALTER TABLE customer_feedback ADD COLUMN is_sample INTEGER DEFAULT 0",
  "ALTER TABLE review_logs ADD COLUMN research_run_id INTEGER REFERENCES research_runs(id) ON DELETE SET NULL",
  "ALTER TABLE review_logs ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE SET NULL",
  "ALTER TABLE review_logs ADD COLUMN original_finding TEXT DEFAULT ''",
  "ALTER TABLE review_logs ADD COLUMN edited_finding TEXT DEFAULT ''",
  "ALTER TABLE uploaded_documents ADD COLUMN storage_path TEXT DEFAULT ''",
  "ALTER TABLE uploaded_documents ADD COLUMN extraction_status TEXT DEFAULT 'completed'",
  "ALTER TABLE uploaded_documents ADD COLUMN extraction_error TEXT DEFAULT ''",
  "ALTER TABLE research_reports ADD COLUMN research_run_id INTEGER REFERENCES research_runs(id) ON DELETE SET NULL",
];
for (const sql of migrations) {
  try {
    db.exec(sql);
  } catch {
    // Column already exists
  }
}

// Create indexes
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);
  CREATE INDEX IF NOT EXISTS idx_runs_project ON research_runs(project_id);
  CREATE INDEX IF NOT EXISTS idx_jobs_status ON research_jobs(status, next_run_at);
  CREATE INDEX IF NOT EXISTS idx_evidence_run ON evidence_items(research_run_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
`);

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, key] = String(stored || "").split(":");
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(key, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function sha256(val) {
  return crypto.createHash("sha256").update(String(val)).digest("hex");
}

export function slugify(text) {
  const base = String(text || "venture")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 48);
  return `${base || "venture"}-${Date.now().toString(36).slice(-4)}`;
}

/**
 * Remove any previously seeded hardcoded demo account and ensure
 * public demo examples are strictly read-only (user_id = NULL, is_public_demo = 1).
 */
export function cleanupLegacyDemoAccount() {
  const demoUser = db
    .prepare("SELECT id FROM users WHERE email = ?")
    .get("founder@venturepilot.ai");

  if (demoUser) {
    db.prepare(
      "UPDATE projects SET user_id = NULL WHERE user_id = ? AND is_public_demo = 1"
    ).run(demoUser.id);
    db.prepare("DELETE FROM users WHERE id = ?").run(demoUser.id);
  }

  db.prepare(
    "UPDATE projects SET is_public_demo = 1, user_id = NULL WHERE slug IN ('coldchain-ai-pharma-telemetry', 'grantpilot-eu-sme-copilot')"
  ).run();
  db.prepare(
    "UPDATE projects SET cover_image = '/images/venture-coldchain.svg' WHERE slug = 'coldchain-ai-pharma-telemetry' OR cover_image LIKE '%framerusercontent.com%'"
  ).run();
  db.prepare(
    "UPDATE projects SET cover_image = '/images/venture-grantpilot.svg' WHERE slug = 'grantpilot-eu-sme-copilot'"
  ).run();
  db.prepare(
    "UPDATE customer_feedback SET is_sample = 1 WHERE project_id IN (SELECT id FROM projects WHERE is_public_demo = 1)"
  ).run();
}

export function seedInitialProjects() {
  cleanupLegacyDemoAccount();

  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM projects WHERE is_public_demo = 1").get();
  if (countRow && countRow.cnt > 0) return;

  const now = new Date().toISOString();

  const p1 = db
    .prepare(
      `INSERT INTO projects (
        user_id, slug, title, category, industry, geography, target_market,
        problem_statement, idea_summary, proposed_solution, business_model, startup_stage,
        founder_notes, status, human_decision, human_feedback,
        measured_duration_ms, manual_baseline_minutes, baseline_source, model_used, cover_image, is_public_demo,
        created_at, updated_at
      ) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .run(
      "coldchain-ai-pharma-telemetry",
      "ColdChain Guard (Sample)",
      "Supply Chain & BioTech",
      "Healthcare & Logistics",
      "Europe (France & DACH)",
      "Independent pharmacies & regional clinics in Europe",
      "Small clinics lose temperature-sensitive vaccines and biologics due to manual fridge logs and delayed excursion alerts.",
      "Low-cost LoRaWAN temperature sensor + automated compliance log & excursion prediction for independent clinics.",
      "Plug-and-play LoRaWAN temperature probes + 1-click ANSM/GDP compliance PDF exports.",
      "EUR 39/month hardware-enabled B2B SaaS",
      "MVP / Pilot",
      "Illustrative sample: Interviewed 4 pharmacy owners in Paris; 3 currently use paper logs.",
      "approved",
      "approved",
      "Sample illustrative approval.",
      14820,
      null,
      "sample_illustrative",
      "illustrative-sample",
      "/images/venture-coldchain.svg",
      now,
      now
    );

  const p1Id = p1.lastInsertRowid;
  const r1 = db
    .prepare(
      `INSERT INTO research_runs (project_id, run_number, status, model_provider, model_name, is_fallback, started_at, completed_at, duration_ms, created_at)
       VALUES (?, 1, 'completed', 'sample', 'illustrative-sample', 1, ?, ?, 14820, ?)`
    )
    .run(p1Id, now, now, now);

  const insertAgent = db.prepare(
    `INSERT INTO agent_runs (
      research_run_id, project_id, agent_key, agent_name, status, provider, started_at, completed_at,
      duration_ms, model_used, is_fallback, tools_used, findings_json
    ) VALUES (?, ?, ?, ?, 'completed', 'sample', ?, ?, ?, 'illustrative-sample', 1, ?, ?)`
  );

  for (const ag of [
    {
      key: "coordinator",
      name: "AI Research Coordinator",
      duration: 1850,
      tools: ["task_decomposition", "contradiction_checker"],
      findings: {
        summary: "Illustrative Sample: Coordinated 4 specialized agents for ColdChain Guard. Detected 1 pricing contradiction between enterprise cold-chain SaaS and independent clinic budgets.",
        contradictions: ["Enterprise competitors charge EUR 150+/month per site, whereas independent pharmacies interviewed expect under EUR 45/month."],
        missing_info: ["Exact French ANSM digital logbook certification timeline is not publicly listed in retrieved sources."],
        readiness_score: 82,
      },
    },
    {
      key: "market",
      name: "Market Research Agent",
      duration: 4120,
      tools: ["wikipedia_search", "duckduckgo_search"],
      findings: {
        summary: "Illustrative Sample: Cold chain monitoring is driven by biologics and vaccine storage compliance. Independent clinics remain underserved compared to hospital networks.",
        opportunities: ["Automated GDP/ANSM compliance audit export", "Retrofittable wireless sensors requiring zero Wi-Fi IT setup"],
        trends: ["Shift toward biologic and mRNA therapies requiring strict 2C-8C monitoring"],
        missing_data: ["Verified 2026 churn rate for SMB pharmacy IoT subscriptions is unavailable in public sources."],
      },
    },
    {
      key: "competitor",
      name: "Competitor Intelligence Agent",
      duration: 3890,
      tools: ["duckduckgo_search", "content_extractor"],
      findings: {
        summary: "Illustrative Sample: Existing solutions target large hospital systems or food logistics with complex enterprise onboarding.",
        competitors: [
          {
            name: "Monnit",
            positioning: "General-purpose wireless IoT sensors",
            pricing: "Hardware + gateway + annual software tier (varies by bundle)",
            strengths: "Broad sensor catalog",
            weaknesses: "Not tailored to pharmacy audit workflows",
            source_url: "https://www.monnit.com/",
            confidence_status: "confirmed",
          },
        ],
        market_gaps: ["Turnkey 10-minute setup with one-click regulator-ready PDF compliance logs"],
      },
    },
    {
      key: "customer",
      name: "Customer Discovery Agent",
      duration: 2640,
      tools: ["segment_analyzer", "interview_question_generator"],
      findings: {
        summary: "Illustrative Sample: Primary buyer is the lead pharmacist/clinic manager who personally signs off on compliance logs.",
        segments: ["Independent community pharmacies (1-3 fridges)", "Rural vaccination & pediatric clinics"],
        ai_assumptions: ["Clinics may prefer SMS/WhatsApp alerts over email-only dashboards (requires interview validation)."],
        interview_questions: ["Walk me through the last time a fridge temperature drifted or a sensor failed—what happened?"],
      },
    },
    {
      key: "opportunity",
      name: "Business Opportunity Agent",
      duration: 2320,
      tools: ["viability_scorer", "experiment_designer"],
      findings: {
        summary: "Illustrative Sample: Strong B2B hardware-enabled SaaS wedge if hardware BOM stays under EUR 45.",
        business_models: ["EUR 39/month per clinic including 2 sensors + automated compliance archive"],
        risks: ["Hardware warranty and battery replacement logistics"],
        experiments: ["Run a 14-day concierge pilot with 5 local pharmacies using off-the-shelf sensors before custom PCB manufacturing."],
      },
    },
  ]) {
    insertAgent.run(r1.lastInsertRowid, p1Id, ag.key, ag.name, now, now, ag.duration, JSON.stringify(ag.tools), JSON.stringify(ag.findings));
  }

  db.prepare(
    `INSERT INTO evidence_items (
      research_run_id, project_id, agent_key, claim_text, claim_type, verification_status, verification_method,
      confidence_score, confidence_reason, source_url, source_domain, source_name, source_excerpt, published_date, retrieved_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    r1.lastInsertRowid,
    p1Id,
    "market",
    "Pharmaceutical cold chain requires continuous temperature control (typically 2C-8C for standard vaccines).",
    "fact",
    "content_extracted",
    "wikipedia_summary",
    88,
    "Extracted from public Wikipedia Cold Chain overview.",
    "https://en.wikipedia.org/wiki/Cold_chain",
    "en.wikipedia.org",
    "Wikipedia - Cold Chain",
    "A cold chain is a temperature-controlled supply chain used to preserve and extend shelf life of vaccines and biologics.",
    "2026",
    now
  );

  db.prepare(
    `INSERT INTO customer_feedback (project_id, source_type, segment, interviewee_role, pain_point, quote_or_note, is_sample, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
  ).run(p1Id, "founder_interview", "Independent Pharmacies", "Lead Pharmacist (Sample)", "Manual twice-daily paper logging", "Sample quote: We lost EUR 1,800 of insulin when a fridge door stayed ajar over a Sunday.", now);
}
