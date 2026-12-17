/**
 * Canonical Versioned, Advisory-Locked PostgreSQL Migration Runner.
 * Usage: DATABASE_URL=postgres://... node server/database/migrate.js
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";

const { Pool } = pg;
const ADVISORY_LOCK_ID = 8842026;

const LEGACY_BASELINE_TABLES = [
  "users",
  "sessions",
  "password_reset_tokens",
  "projects",
  "research_runs",
  "research_jobs",
  "agent_runs",
  "evidence_items",
  "customer_feedback",
  "review_logs",
  "uploaded_documents",
  "document_chunks",
  "research_reports",
  "execution_events",
];

export function getMigrationFiles() {
  const migrationsDir = path.resolve(process.cwd(), "server", "database", "migrations");
  return fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((file) => {
      const version = file.replace(/\.sql$/, "");
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      const checksum = crypto.createHash("sha256").update(sql).digest("hex");
      return { file, version, sql, checksum };
    });
}

export async function runPostgresMigrations(
  connectionString = process.env.DATABASE_URL || process.env.VENTUREPILOT_POSTGRES_DATABASE_URL
) {
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is required to run PostgreSQL migrations.");
  }

  const pool = new Pool({
    connectionString,
    ssl: process.env.PG_SSL === "true" ? { rejectUnauthorized: false } : false,
  });

  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [ADVISORY_LOCK_ID]);

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        checksum TEXT DEFAULT '',
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    // Reconcile legacy schema_migrations created without checksum column
    await client.query("ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS checksum TEXT DEFAULT ''");

    const migrations = getMigrationFiles();
    const appliedRows = (await client.query("SELECT version, checksum FROM schema_migrations")).rows;
    const appliedMap = new Map(appliedRows.map((r) => [r.version, r.checksum || ""]));

    // Reconcile legacy '001_initial_production_schema' if present and 001_initial_schema is not yet recorded
    if (appliedMap.has("001_initial_production_schema") && !appliedMap.has("001_initial_schema")) {
      const existingTablesRes = await client.query(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`
      );
      const existingSet = new Set(existingTablesRes.rows.map((r) => r.table_name));
      const missingTables = LEGACY_BASELINE_TABLES.filter((t) => !existingSet.has(t));
      if (missingTables.length > 0) {
        throw new Error(
          `Legacy migration '001_initial_production_schema' is recorded, but required tables are missing: ${missingTables.join(", ")}. Refusing to mark baseline as complete.`
        );
      }
      const initialMig = migrations.find((m) => m.version === "001_initial_schema");
      if (initialMig) {
        await client.query(
          "INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2) ON CONFLICT (version) DO UPDATE SET checksum = EXCLUDED.checksum",
          [initialMig.version, initialMig.checksum]
        );
        appliedMap.set(initialMig.version, initialMig.checksum);
        console.log("[Migrate] Reconciled legacy 001_initial_production_schema -> 001_initial_schema");
      }
    }

    const appliedNow = [];
    for (const mig of migrations) {
      if (appliedMap.has(mig.version)) {
        const storedChecksum = appliedMap.get(mig.version);
        if (storedChecksum && storedChecksum !== mig.checksum) {
          throw new Error(
            `Migration checksum mismatch for '${mig.version}'. Historical migration files must not be modified after application; create a new incremental migration instead.`
          );
        }
        if (!storedChecksum) {
          await client.query("UPDATE schema_migrations SET checksum = $1 WHERE version = $2", [
            mig.checksum,
            mig.version,
          ]);
        }
        continue;
      }

      await client.query("BEGIN");
      try {
        await client.query(mig.sql);
        await client.query(
          "INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2) ON CONFLICT (version) DO NOTHING",
          [mig.version, mig.checksum]
        );
        await client.query("COMMIT");
        appliedNow.push(mig.version);
        console.log(`[Migrate] Applied ${mig.version}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${mig.version} failed: ${err.message}`);
      }
    }

    return { appliedNow, totalMigrations: migrations.length };
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [ADVISORY_LOCK_ID]).catch(() => {});
    client.release();
    await pool.end();
  }
}

if (process.argv[1] && process.argv[1].endsWith("migrate.js")) {
  runPostgresMigrations()
    .then((res) => {
      console.log(`PostgreSQL migrations up to date (${res.totalMigrations} total, ${res.appliedNow.length} newly applied).`);
    })
    .catch((err) => {
      console.error("PostgreSQL migration error:", err.message);
      process.exit(1);
    });
}
