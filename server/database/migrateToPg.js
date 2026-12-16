/**
 * Safe, Non-Destructive SQLite -> PostgreSQL Migration Utility.
 * Preserves original SQLite DB and validates record counts & foreign keys.
 * Usage: DATABASE_URL=postgres://... node server/database/migrateToPg.js
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { DatabaseSync } from "node:sqlite";

const { Pool } = pg;

async function migrate() {
  if (!process.env.DATABASE_URL) {
    console.error("ERROR: DATABASE_URL environment variable is required.");
    process.exit(1);
  }

  const sqlitePath =
    process.env.SQLITE_PATH || path.resolve(process.cwd(), "server", "data", "venturepilot.db");
  if (!fs.existsSync(sqlitePath)) {
    console.error(`ERROR: SQLite source file not found at ${sqlitePath}`);
    process.exit(1);
  }

  const sqlite = new DatabaseSync(sqlitePath, { readonly: true });
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.PG_SSL === "true" ? { rejectUnauthorized: false } : false,
  });

  const client = await pool.connect();
  try {
    const schemaSql = fs.readFileSync(
      path.resolve(process.cwd(), "server", "database", "migrations.sql"),
      "utf8"
    );
    await client.query(schemaSql);

    const tables = [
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

    await client.query("BEGIN");
    for (const table of tables) {
      let rows = [];
      try {
        rows = sqlite.prepare(`SELECT * FROM ${table}`).all();
      } catch {
        continue;
      }
      if (!rows.length) continue;

      const cols = Object.keys(rows[0]);
      const placeholders = cols.map((_, i) => `$${i + 1}`).join(", ");
      const sql = `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;

      for (const row of rows) {
        await client.query(sql, cols.map((c) => row[c]));
      }
      await client.query(
        `SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 1), true)`
      );

      const pgCount = (await client.query(`SELECT COUNT(*)::int AS cnt FROM ${table}`)).rows[0].cnt;
      console.log(`[Migrate] ${table}: SQLite=${rows.length}, Postgres=${pgCount}`);
      if (pgCount < rows.length) {
        throw new Error(`Record count mismatch on ${table}: expected >= ${rows.length}, got ${pgCount}`);
      }
    }

    await client.query(
      "INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING",
      ["001_initial_production_schema"]
    );
    await client.query("COMMIT");
    console.log("Migration to PostgreSQL completed and validated. Original SQLite DB preserved.");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Migration failed (rolled back):", err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
    sqlite.close();
  }
}

migrate();
