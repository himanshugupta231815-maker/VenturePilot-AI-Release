import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";
import { DatabaseSync } from "node:sqlite";

const { Pool } = pg;

export const databaseUrl =
  process.env.DATABASE_URL || process.env.VENTUREPILOT_POSTGRES_DATABASE_URL || "";
export const isPostgres = Boolean(databaseUrl);
export const REQUIRED_SCHEMA_VERSION = "003_lease_generation_and_run_uniqueness";

if (process.env.NODE_ENV === "production" && !isPostgres) {
  throw new Error("FATAL: DATABASE_URL (PostgreSQL) is required in production. SQLite fallback is disabled.");
}

let sqliteDb = null;
let pgPool = null;

function toPgSql(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

export async function initDatabase() {
  if (isPostgres) {
    if (!pgPool) {
      pgPool = new Pool({
        connectionString: databaseUrl,
        ssl: process.env.PG_SSL === "true" ? { rejectUnauthorized: false } : false,
        max: Number(process.env.PG_POOL_MAX || 10),
        idleTimeoutMillis: 30000,
      });
      await pgPool.query("SELECT 1");
    }
    return;
  }

  if (!sqliteDb) {
    const dataDir = path.resolve(process.cwd(), "server", "data");
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const dbPath = process.env.SQLITE_PATH || path.join(dataDir, "venturepilot.db");
    sqliteDb = new DatabaseSync(dbPath);
    sqliteDb.exec("PRAGMA journal_mode = WAL;");
    sqliteDb.exec("PRAGMA foreign_keys = ON;");
    ensureSqliteSchema(sqliteDb);
  }
}

function ensureSqliteSchema(s) {
  s.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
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
      lease_expires_at TEXT DEFAULT '',
      lease_generation INTEGER NOT NULL DEFAULT 0,
      cancellation_requested_at TEXT DEFAULT '',
      last_error TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_research_runs_project_run_number
      ON research_runs(project_id, run_number);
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
      content_base64 TEXT DEFAULT '',
      extraction_status TEXT DEFAULT 'completed',
      extraction_error TEXT DEFAULT '',
      extracted_text TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS document_chunks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER NOT NULL REFERENCES uploaded_documents(id) ON DELETE CASCADE,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      chunk_index INTEGER NOT NULL,
      content TEXT NOT NULL,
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
    CREATE TABLE IF NOT EXISTS worker_heartbeats (
      worker_id TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'active',
      active_jobs INTEGER NOT NULL DEFAULT 0,
      last_heartbeat_at TEXT NOT NULL,
      started_at TEXT NOT NULL
    );
  `);

  const alters = [
    "ALTER TABLE research_jobs ADD COLUMN lease_expires_at TEXT DEFAULT ''",
    "ALTER TABLE research_jobs ADD COLUMN lease_generation INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE research_jobs ADD COLUMN cancellation_requested_at TEXT DEFAULT ''",
    "ALTER TABLE research_runs ADD COLUMN cancellation_requested_at TEXT DEFAULT ''",
    "ALTER TABLE uploaded_documents ADD COLUMN content_base64 TEXT DEFAULT ''",
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_research_runs_project_run_number ON research_runs(project_id, run_number)",
  ];
  for (const sql of alters) {
    try {
      s.exec(sql);
    } catch {
      // Ignore if column already exists
    }
  }
}

export async function queryOne(sql, params = []) {
  await initDatabase();
  if (isPostgres) {
    const res = await pgPool.query(toPgSql(sql), params);
    return res.rows[0] || null;
  }
  return sqliteDb.prepare(sql).get(...params) || null;
}

export async function queryAll(sql, params = []) {
  await initDatabase();
  if (isPostgres) {
    const res = await pgPool.query(toPgSql(sql), params);
    return res.rows;
  }
  return sqliteDb.prepare(sql).all(...params);
}

export async function execute(sql, params = []) {
  await initDatabase();
  if (isPostgres) {
    const res = await pgPool.query(toPgSql(sql), params);
    return { changes: res.rowCount || 0 };
  }
  const res = sqliteDb.prepare(sql).run(...params);
  return { changes: res.changes || 0 };
}

export async function insertAndGetId(sql, params = []) {
  await initDatabase();
  if (isPostgres) {
    const pgSql = /\bRETURNING\b/i.test(sql) ? toPgSql(sql) : `${toPgSql(sql)} RETURNING id`;
    const res = await pgPool.query(pgSql, params);
    return res.rows[0]?.id;
  }
  const res = sqliteDb.prepare(sql).run(...params);
  return res.lastInsertRowid;
}

let sqliteTxQueue = Promise.resolve();

export async function withTransaction(fn) {
  await initDatabase();
  if (isPostgres) {
    const client = await pgPool.connect();
    const tx = {
      queryOne: async (sql, params = []) => (await client.query(toPgSql(sql), params)).rows[0] || null,
      queryAll: async (sql, params = []) => (await client.query(toPgSql(sql), params)).rows,
      execute: async (sql, params = []) => ({ changes: (await client.query(toPgSql(sql), params)).rowCount || 0 }),
      insertAndGetId: async (sql, params = []) => {
        const pgSql = /\bRETURNING\b/i.test(sql) ? toPgSql(sql) : `${toPgSql(sql)} RETURNING id`;
        return (await client.query(pgSql, params)).rows[0]?.id;
      },
    };
    try {
      await client.query("BEGIN");
      const out = await fn(tx);
      await client.query("COMMIT");
      return out;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  // Serialize SQLite transactions across async microtasks
  const prev = sqliteTxQueue;
  let releaseLock;
  sqliteTxQueue = new Promise((r) => {
    releaseLock = r;
  });
  await prev;

  const tx = {
    queryOne: async (sql, params = []) => sqliteDb.prepare(sql).get(...params) || null,
    queryAll: async (sql, params = []) => sqliteDb.prepare(sql).all(...params),
    execute: async (sql, params = []) => ({ changes: sqliteDb.prepare(sql).run(...params).changes || 0 }),
    insertAndGetId: async (sql, params = []) => sqliteDb.prepare(sql).run(...params).lastInsertRowid,
  };
  sqliteDb.exec("BEGIN IMMEDIATE");
  try {
    const out = await fn(tx);
    sqliteDb.exec("COMMIT");
    return out;
  } catch (err) {
    sqliteDb.exec("ROLLBACK");
    throw err;
  } finally {
    releaseLock();
  }
}

export async function verifyDatabaseReadiness() {
  await initDatabase();
  if (isPostgres) {
    const migTable = await queryOne(
      "SELECT to_regclass('public.schema_migrations') as tbl"
    );
    if (!migTable?.tbl) {
      throw new Error("Database schema_migrations table missing. Run 'npm run migrate' before starting.");
    }
    const appliedRows = await queryAll("SELECT version, checksum FROM schema_migrations");
    const appliedMap = new Map(appliedRows.map((r) => [r.version, r.checksum || ""]));

    if (!appliedMap.has(REQUIRED_SCHEMA_VERSION)) {
      throw new Error(
        `Database missing required migration '${REQUIRED_SCHEMA_VERSION}'. Run 'npm run migrate' before starting.`
      );
    }

    const migrationsDir = path.resolve(process.cwd(), "server", "database", "migrations");
    if (fs.existsSync(migrationsDir)) {
      const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
      for (const file of files) {
        const version = file.replace(/\.sql$/, "");
        if (!appliedMap.has(version)) {
          throw new Error(`Database missing migration '${version}'. Run 'npm run migrate' before starting.`);
        }
        const storedChecksum = appliedMap.get(version);
        if (storedChecksum) {
          const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
          const expectedChecksum = crypto.createHash("sha256").update(sql).digest("hex");
          if (storedChecksum !== expectedChecksum) {
            throw new Error(`Migration checksum mismatch detected for '${version}'.`);
          }
        }
      }
    }

    const reqTables = [
      "users",
      "projects",
      "research_runs",
      "research_jobs",
      "agent_runs",
      "evidence_items",
      "worker_heartbeats",
      "uploaded_documents",
      "document_chunks",
    ];
    const tableRows = await queryAll(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"
    );
    const tableSet = new Set(tableRows.map((r) => r.table_name));
    const missingTables = reqTables.filter((t) => !tableSet.has(t));
    if (missingTables.length > 0) {
      throw new Error(`Database missing required tables: ${missingTables.join(", ")}`);
    }

    const colRows = await queryAll(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name IN ('research_jobs', 'uploaded_documents')`
    );
    const colSet = new Set(colRows.map((r) => `${r.table_name}.${r.column_name}`));
    for (const reqCol of [
      "research_jobs.lease_generation",
      "research_jobs.cancellation_requested_at",
      "uploaded_documents.content_base64",
    ]) {
      if (!colSet.has(reqCol)) {
        throw new Error(`Database missing required column '${reqCol}'. Run 'npm run migrate' before starting.`);
      }
    }
  }
  await queryOne("SELECT 1 as ok");
}

export async function closeDatabase() {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (sqliteDb) {
    sqliteDb.close();
    sqliteDb = null;
  }
}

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

export async function seedInitialProjects() {
  await initDatabase();

  // Remove any legacy hardcoded demo user
  const demoUser = await queryOne("SELECT id FROM users WHERE email = ?", ["founder@venturepilot.ai"]);
  if (demoUser) {
    await execute("UPDATE projects SET user_id = NULL WHERE user_id = ? AND is_public_demo = 1", [demoUser.id]);
    await execute("DELETE FROM users WHERE id = ?", [demoUser.id]);
  }

  const countRow = await queryOne("SELECT COUNT(*) as cnt FROM projects WHERE is_public_demo = 1");
  if (countRow && Number(countRow.cnt) > 0) return;

  const now = new Date().toISOString();
  const p1Id = await insertAndGetId(
    `INSERT INTO projects (
      user_id, slug, title, category, industry, geography, target_market,
      problem_statement, idea_summary, proposed_solution, business_model, startup_stage,
      founder_notes, status, human_decision, human_feedback,
      measured_duration_ms, manual_baseline_minutes, baseline_source, model_used, cover_image, is_public_demo,
      created_at, updated_at
    ) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 1, ?, ?)`,
    [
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
      "sample_illustrative",
      "illustrative-sample",
      "/images/venture-coldchain.svg",
      now,
      now,
    ]
  );

  const r1Id = await insertAndGetId(
    `INSERT INTO research_runs (project_id, run_number, status, model_provider, model_name, is_fallback, started_at, completed_at, duration_ms, created_at)
     VALUES (?, 1, 'completed', 'sample', 'illustrative-sample', 1, ?, ?, 14820, ?)`,
    [p1Id, now, now, now]
  );

  const sampleAgents = [
    {
      key: "coordinator",
      name: "AI Research Coordinator",
      duration: 1850,
      tools: ["task_decomposition", "contradiction_checker"],
      findings: {
        summary: "Illustrative Sample: Coordinated 4 specialized agents for ColdChain Guard.",
        contradictions: ["Enterprise competitors charge EUR 150+/month, whereas independent pharmacies expect under EUR 45/month."],
        missing_info: ["French ANSM digital logbook certification timeline unavailable in public sources."],
        readiness_score: 82,
      },
    },
    {
      key: "market",
      name: "Market Research Agent",
      duration: 4120,
      tools: ["wikipedia_search", "duckduckgo_search"],
      findings: {
        summary: "Illustrative Sample: Cold chain monitoring is driven by biologics and vaccine storage compliance.",
        opportunities: ["Automated GDP/ANSM compliance audit export"],
        trends: ["Shift toward biologic therapies requiring strict 2C-8C monitoring"],
        missing_data: ["Verified 2026 churn rate for SMB pharmacy IoT subscriptions unavailable."],
      },
    },
    {
      key: "competitor",
      name: "Competitor Intelligence Agent",
      duration: 3890,
      tools: ["duckduckgo_search", "content_extractor"],
      findings: {
        summary: "Illustrative Sample: Existing solutions target large hospital systems.",
        competitors: [
          {
            name: "Monnit",
            positioning: "General-purpose wireless IoT sensors",
            pricing: "Hardware + gateway + annual software tier",
            strengths: "Broad sensor catalog",
            weaknesses: "Not tailored to pharmacy audit workflows",
            source_url: "https://www.monnit.com/",
            confidence_status: "confirmed",
          },
        ],
        market_gaps: ["Turnkey 10-minute setup with regulator-ready PDF compliance logs"],
      },
    },
    {
      key: "customer",
      name: "Customer Discovery Agent",
      duration: 2640,
      tools: ["segment_analyzer"],
      findings: {
        summary: "Illustrative Sample: Primary buyer is the lead pharmacist.",
        segments: ["Independent community pharmacies (1-3 fridges)"],
        ai_assumptions: ["Clinics prefer SMS/WhatsApp alerts over email dashboards."],
        interview_questions: ["Walk me through the last time a fridge temperature drifted."],
      },
    },
    {
      key: "opportunity",
      name: "Business Opportunity Agent",
      duration: 2320,
      tools: ["viability_scorer"],
      findings: {
        summary: "Illustrative Sample: Viable B2B hardware-enabled SaaS wedge.",
        business_models: ["EUR 39/month per clinic"],
        risks: ["Hardware warranty logistics"],
        experiments: ["14-day concierge pilot with 5 local pharmacies."],
      },
    },
  ];

  for (const ag of sampleAgents) {
    await execute(
      `INSERT INTO agent_runs (
        research_run_id, project_id, agent_key, agent_name, status, provider, started_at, completed_at,
        duration_ms, model_used, is_fallback, tools_used, findings_json
      ) VALUES (?, ?, ?, ?, 'completed', 'sample', ?, ?, ?, 'illustrative-sample', 1, ?, ?)`,
      [r1Id, p1Id, ag.key, ag.name, now, now, ag.duration, JSON.stringify(ag.tools), JSON.stringify(ag.findings)]
    );
  }

  await execute(
    `INSERT INTO evidence_items (
      research_run_id, project_id, agent_key, claim_text, claim_type, verification_status, verification_method,
      confidence_score, confidence_reason, source_url, source_domain, source_name, source_excerpt, published_date, retrieved_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      r1Id,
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
      now,
    ]
  );

  await execute(
    `INSERT INTO customer_feedback (project_id, source_type, segment, interviewee_role, pain_point, quote_or_note, is_sample, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
    [p1Id, "founder_interview", "Independent Pharmacies", "Lead Pharmacist (Sample)", "Manual twice-daily paper logging", "Sample quote: We lost EUR 1,800 of insulin when a fridge door stayed ajar over a Sunday.", now]
  );
}
