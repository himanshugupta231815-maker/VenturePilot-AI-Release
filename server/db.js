import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const dataDir = path.resolve(process.cwd(), "server", "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, "venturepilot.db");
export const db = new DatabaseSync(dbPath);

db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    reset_token TEXT DEFAULT '',
    reset_expires_at TEXT DEFAULT '',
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
    manual_baseline_minutes INTEGER DEFAULT 1110,
    model_used TEXT DEFAULT 'tool-backed-deterministic',
    cover_image TEXT DEFAULT '',
    is_public_demo INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS agent_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    agent_key TEXT NOT NULL,
    agent_name TEXT NOT NULL,
    status TEXT NOT NULL,
    started_at TEXT,
    completed_at TEXT,
    duration_ms INTEGER DEFAULT 0,
    model_used TEXT DEFAULT '',
    tools_used TEXT DEFAULT '[]',
    findings_json TEXT DEFAULT '{}',
    human_edited_json TEXT,
    error_message TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS evidence_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    agent_key TEXT NOT NULL,
    claim_text TEXT NOT NULL,
    claim_type TEXT NOT NULL,
    verification_status TEXT NOT NULL,
    confidence_score INTEGER NOT NULL,
    confidence_reason TEXT NOT NULL,
    source_url TEXT DEFAULT '',
    source_name TEXT DEFAULT '',
    published_date TEXT DEFAULT '',
    retrieved_at TEXT NOT NULL,
    challenged_by_human INTEGER DEFAULT 0,
    human_challenge_note TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS customer_feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    source_type TEXT NOT NULL DEFAULT 'founder_interview',
    segment TEXT NOT NULL,
    interviewee_role TEXT DEFAULT '',
    pain_point TEXT NOT NULL,
    quote_or_note TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS review_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    actor TEXT DEFAULT 'Founder',
    target_agent TEXT DEFAULT 'all',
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
    extracted_text TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS research_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    report_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

// Safe incremental migrations for existing databases
const projectMigrations = [
  "ALTER TABLE projects ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE CASCADE",
  "ALTER TABLE projects ADD COLUMN industry TEXT DEFAULT ''",
  "ALTER TABLE projects ADD COLUMN geography TEXT DEFAULT 'Global'",
  "ALTER TABLE projects ADD COLUMN proposed_solution TEXT DEFAULT ''",
  "ALTER TABLE projects ADD COLUMN business_model TEXT DEFAULT ''",
  "ALTER TABLE projects ADD COLUMN startup_stage TEXT DEFAULT 'Idea'",
  "ALTER TABLE projects ADD COLUMN is_public_demo INTEGER DEFAULT 0",
];
for (const sql of projectMigrations) {
  try {
    db.exec(sql);
  } catch {
    // Column already exists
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

export function slugify(text) {
  const base = String(text || "venture")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 48);
  return `${base || "venture"}-${Date.now().toString(36).slice(-4)}`;
}

export function seedInitialProjects() {
  // Ensure a demo founder exists
  const existingUser = db
    .prepare("SELECT id FROM users WHERE email = ?")
    .get("founder@venturepilot.ai");

  const now = new Date().toISOString();
  let demoUserId = existingUser?.id;
  if (!demoUserId) {
    const u = db
      .prepare("INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)")
      .run("founder@venturepilot.ai", "Demo Founder", hashPassword("VenturePilot2026!"), now);
    demoUserId = u.lastInsertRowid;
  }

  // Mark seeded demo projects as public demos & ensure local SVG covers
  db.prepare(
    "UPDATE projects SET is_public_demo = 1, user_id = COALESCE(user_id, ?) WHERE slug IN ('coldchain-ai-pharma-telemetry', 'grantpilot-eu-sme-copilot')"
  ).run(demoUserId);
  db.prepare(
    "UPDATE projects SET cover_image = '/images/venture-coldchain.svg' WHERE slug = 'coldchain-ai-pharma-telemetry' OR cover_image LIKE '%framerusercontent.com%'"
  ).run();
  db.prepare(
    "UPDATE projects SET cover_image = '/images/venture-grantpilot.svg' WHERE slug = 'grantpilot-eu-sme-copilot'"
  ).run();

  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM projects").get();
  if (countRow && countRow.cnt > 0) return;

  const p1 = db
    .prepare(
      `INSERT INTO projects (
        user_id, slug, title, category, industry, geography, target_market,
        problem_statement, idea_summary, proposed_solution, business_model, startup_stage,
        founder_notes, status, human_decision, human_feedback,
        measured_duration_ms, manual_baseline_minutes, model_used, cover_image, is_public_demo,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .run(
      demoUserId,
      "coldchain-ai-pharma-telemetry",
      "ColdChain Guard",
      "Supply Chain & BioTech",
      "Healthcare & Logistics",
      "Europe (France & DACH)",
      "Independent pharmacies & regional clinics in Europe",
      "Small clinics lose temperature-sensitive vaccines and biologics due to manual fridge logs and delayed excursion alerts.",
      "Low-cost LoRaWAN temperature sensor + automated compliance log & excursion prediction for independent clinics.",
      "Plug-and-play LoRaWAN temperature probes + 1-click ANSM/GDP compliance PDF exports.",
      "EUR 39/month hardware-enabled B2B SaaS",
      "MVP / Pilot",
      "Interviewed 4 pharmacy owners in Paris; 3 currently use paper logs.",
      "approved",
      "approved",
      "Approved after verifying LoRaWAN hardware margin assumptions and adding 4 real pharmacy interviews.",
      14820,
      1110,
      "tool-backed-deterministic (seeded demo)",
      "/images/venture-coldchain.svg",
      now,
      now
    );

  const p1Id = p1.lastInsertRowid;
  const insertAgent = db.prepare(
    `INSERT INTO agent_runs (
      project_id, agent_key, agent_name, status, started_at, completed_at,
      duration_ms, model_used, tools_used, findings_json
    ) VALUES (?, ?, ?, 'completed', ?, ?, ?, ?, ?, ?)`
  );

  for (const ag of [
    {
      key: "coordinator",
      name: "AI Research Coordinator",
      duration: 1850,
      tools: ["task_decomposition", "contradiction_checker"],
      findings: {
        summary: "Coordinated 4 specialized agents for ColdChain Guard. Detected 1 pricing contradiction between enterprise cold-chain SaaS and independent clinic budgets.",
        contradictions: ["Enterprise competitors charge EUR 150+/month per site, whereas independent pharmacies interviewed expect under EUR 45/month."],
        missing_info: ["Exact French ANSM digital logbook certification timeline is not publicly listed in retrieved sources."],
        readiness_score: 82,
      },
    },
    {
      key: "market",
      name: "Market Research Agent",
      duration: 4120,
      tools: ["wikipedia_search", "duckduckgo_search", "url_verifier"],
      findings: {
        summary: "Cold chain monitoring is driven by biologics and vaccine storage compliance. Independent clinics remain underserved compared to hospital networks.",
        opportunities: ["Automated GDP/ANSM compliance audit export", "Retrofittable wireless sensors requiring zero Wi-Fi IT setup"],
        trends: ["Shift toward biologic and mRNA therapies requiring strict 2C-8C monitoring", "Increasing regulatory audits on community pharmacies"],
        missing_data: ["Verified 2026 churn rate for SMB pharmacy IoT subscriptions is unavailable in public sources."],
      },
    },
    {
      key: "competitor",
      name: "Competitor Intelligence Agent",
      duration: 3890,
      tools: ["duckduckgo_search", "hn_algolia_search", "url_verifier"],
      findings: {
        summary: "Existing solutions target large hospital systems or food logistics with complex enterprise onboarding.",
        competitors: [
          {
            name: "Sensitech (Carrier)",
            positioning: "Enterprise pharmaceutical cold-chain & logistics",
            pricing: "Enterprise quote-based (public SMB pricing unavailable)",
            strengths: "Global regulatory track record",
            weaknesses: "Heavy enterprise sales cycle; overkill for single clinics",
            source_url: "https://en.wikipedia.org/wiki/Cold_chain",
          },
          {
            name: "Monnit",
            positioning: "General-purpose wireless IoT sensors",
            pricing: "Hardware + gateway + annual software tier (varies by bundle)",
            strengths: "Broad sensor catalog",
            weaknesses: "Not tailored to pharmacy audit workflows",
            source_url: "https://www.monnit.com/",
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
        summary: "Primary buyer is the lead pharmacist/clinic manager who personally signs off on compliance logs.",
        segments: ["Independent community pharmacies (1-3 fridges)", "Rural vaccination & pediatric clinics"],
        ai_assumptions: ["Clinics may prefer SMS/WhatsApp alerts over email-only dashboards (requires interview validation)."],
        interview_questions: [
          "Walk me through the last time a fridge temperature drifted or a sensor failed—what happened?",
          "How many minutes per week does your staff spend recording and archiving temperature logs?",
          "What would make you switch away from your current paper or USB logger?",
        ],
      },
    },
    {
      key: "opportunity",
      name: "Business Opportunity Agent",
      duration: 2320,
      tools: ["viability_scorer", "experiment_designer"],
      findings: {
        summary: "Strong B2B hardware-enabled SaaS wedge if hardware BOM stays under EUR 45 and onboarding takes under 10 minutes.",
        business_models: ["EUR 39/month per clinic including 2 sensors + automated compliance archive"],
        risks: ["Hardware warranty and battery replacement logistics", "Slow clinic procurement cycles"],
        experiments: ["Run a 14-day concierge pilot with 5 local pharmacies using off-the-shelf sensors + manual WhatsApp alerts before custom PCB manufacturing."],
      },
    },
  ]) {
    insertAgent.run(p1Id, ag.key, ag.name, now, now, ag.duration, "tool-backed-deterministic (seeded demo)", JSON.stringify(ag.tools), JSON.stringify(ag.findings));
  }

  const insertEvidence = db.prepare(
    `INSERT INTO evidence_items (
      project_id, agent_key, claim_text, claim_type, verification_status,
      confidence_score, confidence_reason, source_url, source_name, published_date, retrieved_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  insertEvidence.run(p1Id, "market", "Pharmaceutical cold chain requires continuous temperature control (typically 2C-8C for standard vaccines) to preserve efficacy.", "fact", "verified_source", 92, "Verified against public encyclopedia/regulatory overview.", "https://en.wikipedia.org/wiki/Cold_chain", "Wikipedia - Cold Chain", "2026", now);
  insertEvidence.run(p1Id, "competitor", "Monnit offers general-purpose wireless IoT temperature sensors with separate gateway and software tiers.", "fact", "verified_source", 84, "Verified product positioning via public domain check.", "https://www.monnit.com/", "Monnit IoT", "2026", now);
  insertEvidence.run(p1Id, "opportunity", "Independent clinics will pay EUR 39/month for turnkey compliance logging.", "assumption", "unverified", 55, "Pricing hypothesis generated by Business Opportunity Agent; requires 10+ founder willingness-to-pay interviews.", "", "AI Hypothesis (Requires Validation)", "", now);

  db.prepare(
    `INSERT INTO customer_feedback (project_id, source_type, segment, interviewee_role, pain_point, quote_or_note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(p1Id, "founder_interview", "Independent Pharmacies", "Lead Pharmacist (Paris 11e)", "Manual twice-daily paper logging & USB stick downloads", "We lost EUR 1,800 of insulin when a fridge door stayed ajar over a Sunday. Paper logs didn't warn us.", now);

  db.prepare(
    `INSERT INTO review_logs (project_id, action, actor, target_agent, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(p1Id, "approve", "Demo Founder", "all", "Approved validation report after adding real pharmacist interview evidence.", now);

  const p2 = db
    .prepare(
      `INSERT INTO projects (
        user_id, slug, title, category, industry, geography, target_market,
        problem_statement, idea_summary, proposed_solution, business_model, startup_stage,
        founder_notes, status, human_decision, human_feedback,
        measured_duration_ms, manual_baseline_minutes, model_used, cover_image, is_public_demo,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .run(
      demoUserId,
      "grantpilot-eu-sme-copilot",
      "GrantPilot EU",
      "FinTech & GovTech",
      "R&D Funding & Compliance",
      "European Union",
      "Seed-stage deep-tech & climate startups in the EU",
      "Early founders spend 40+ hours deciphering Horizon Europe and national R&D grant eligibility and compliance.",
      "AI eligibility matcher & evidence-linked grant drafting workspace for EU deep-tech founders.",
      "Automated TRL & call matcher with human-reviewed compliance checklists.",
      "EUR 79/month workspace SaaS",
      "Prototype",
      "Need to verify whether grant consultants charge flat fees or success-based percentages.",
      "awaiting_review",
      "pending",
      "",
      12450,
      1110,
      "tool-backed-deterministic (seeded demo)",
      "/images/venture-grantpilot.svg",
      now,
      now
    );

  const p2Id = p2.lastInsertRowid;
  for (const ag of [
    {
      key: "coordinator",
      name: "AI Research Coordinator",
      duration: 1520,
      tools: ["task_decomposition", "contradiction_checker"],
      findings: {
        summary: "Research completed across 4 agents. Awaiting founder review before finalizing validation report.",
        contradictions: ["Public grant portals are free, so paid value must come from eligibility filtering and compliance drafting rather than search alone."],
        missing_info: ["Exact BPI France / EIC Accelerator rejection rate breakdowns for 2026 are not yet published."],
        readiness_score: 76,
      },
    },
    {
      key: "market",
      name: "Market Research Agent",
      duration: 3610,
      tools: ["wikipedia_search", "duckduckgo_search"],
      findings: {
        summary: "Horizon Europe is the EU's flagship R&D funding program, with complex multi-partner and EIC Accelerator workflows.",
        opportunities: ["Automated TRL (Technology Readiness Level) & eligibility pre-screening"],
        trends: ["Growing non-dilutive funding demand among seed climate & AI startups"],
        missing_data: ["Verified conversion rate of AI-assisted vs consultant-led EIC applications."],
      },
    },
    {
      key: "competitor",
      name: "Competitor Intelligence Agent",
      duration: 3200,
      tools: ["duckduckgo_search", "url_verifier"],
      findings: {
        summary: "Traditional grant consultancies charge retainers plus success fees; generic AI writers lack EU compliance templates.",
        competitors: [
          {
            name: "Traditional EU Grant Consultancies",
            positioning: "Full-service human grant writing",
            pricing: "Retainer + 5%-10% success fee (varies by country; unverified standard)",
            strengths: "Deep evaluator network",
            weaknesses: "Expensive for pre-seed teams",
            source_url: "https://en.wikipedia.org/wiki/Horizon_Europe",
          },
        ],
        market_gaps: ["Transparent self-serve eligibility + consortium partner checklist under EUR 100/mo"],
      },
    },
    {
      key: "customer",
      name: "Customer Discovery Agent",
      duration: 2100,
      tools: ["segment_analyzer", "interview_question_generator"],
      findings: {
        summary: "Founders struggle most with knowing which calls fit their TRL stage before investing weeks.",
        segments: ["University spinouts", "Pre-seed climate & hardware startups"],
        ai_assumptions: ["Founders prefer fixed-price software over 8% success-fee consultants."],
        interview_questions: [
          "Which EU or national grant did you last apply for, and what took the most hours?",
          "Did you hire a consultant? Why or why not?",
        ],
      },
    },
    {
      key: "opportunity",
      name: "Business Opportunity Agent",
      duration: 2020,
      tools: ["viability_scorer", "experiment_designer"],
      findings: {
        summary: "Viable SaaS wedge if paired with human-in-the-loop review to prevent hallucinated budget tables.",
        business_models: ["EUR 79/month workspace + optional human reviewer add-on"],
        risks: ["High liability if AI fabricates grant eligibility rules"],
        experiments: ["Manually audit 10 founders' Horizon/EIC eligibility in 48 hours using Notion + LLM checklist before building full portal."],
      },
    },
  ]) {
    insertAgent.run(p2Id, ag.key, ag.name, now, now, ag.duration, "tool-backed-deterministic (seeded demo)", JSON.stringify(ag.tools), JSON.stringify(ag.findings));
  }

  insertEvidence.run(p2Id, "market", "Horizon Europe is the European Union's 7-year scientific research and innovation initiative (2021-2027).", "fact", "verified_source", 95, "Verified against Wikipedia Horizon Europe article.", "https://en.wikipedia.org/wiki/Horizon_Europe", "Wikipedia - Horizon Europe", "2026", now);
  insertEvidence.run(p2Id, "opportunity", "Founders will pay EUR 79/month for self-serve grant eligibility and drafting.", "assumption", "unverified", 50, "Unverified pricing assumption; needs founder willingness-to-pay validation.", "", "AI Hypothesis (Requires Validation)", "", now);
}
