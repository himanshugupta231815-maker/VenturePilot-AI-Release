/**
 * Versioned, Advisory-Locked PostgreSQL Migration Runner.
 * Usage: DATABASE_URL=postgres://... node server/database/migrate.js
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";

const { Pool } = pg;
const ADVISORY_LOCK_ID = 8842026;

export async function runPostgresMigrations(connectionString = process.env.DATABASE_URL) {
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

    const migrationsDir = path.resolve(process.cwd(), "server", "database", "migrations");
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    const appliedRows = (await client.query("SELECT version FROM schema_migrations")).rows;
    const appliedSet = new Set(appliedRows.map((r) => r.version));

    const appliedNow = [];
    for (const file of files) {
      const version = file.replace(/\.sql$/, "");
      if (appliedSet.has(version)) continue;

      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      const checksum = crypto.createHash("sha256").update(sql).digest("hex");

      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2) ON CONFLICT (version) DO NOTHING",
          [version, checksum]
        );
        await client.query("COMMIT");
        appliedNow.push(version);
        console.log(`[Migrate] Applied ${version}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${version} failed: ${err.message}`);
      }
    }

    return { appliedNow, totalMigrations: files.length };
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
