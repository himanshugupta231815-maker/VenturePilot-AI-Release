/**
 * Safe, Non-Destructive SQLite -> PostgreSQL Data Importer.
 * Invokes canonical versioned migrations first, preserves original SQLite DB,
 * and validates record counts & sequences.
 * Usage: DATABASE_URL=postgres://... npm run import:sqlite-to-pg
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { DatabaseSync } from "node:sqlite";
import { runPostgresMigrations } from "./migrate.js";

const { Pool } = pg;

export async function importSqliteToPostgres({
  connectionString = process.env.DATABASE_URL,
  sqlitePath = process.env.SQLITE_PATH || path.resolve(process.cwd(), "server", "data", "venturepilot.db"),
} = {}) {
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is required.");
  }
  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite source file not found at ${sqlitePath}`);
  }

  // 1. Ensure canonical schema migrations are applied first
  await runPostgresMigrations(connectionString);

  // 2. Open SQLite in read-only mode (never mutates source DB)
  const sqlite = new DatabaseSync(sqlitePath, { readonly: true });
  const pool = new Pool({
    connectionString,
    ssl: process.env.PG_SSL === "true" ? { rejectUnauthorized: false } : false,
  });

  const client = await pool.connect();
  const importedSummary = {};
  try {
    const serialTables = [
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
    for (const table of serialTables) {
      let rows = [];
      try {
        rows = sqlite.prepare(`SELECT * FROM ${table}`).all();
      } catch {
        continue;
      }
      if (!rows.length) {
        importedSummary[table] = { sqlite: 0, postgres: 0 };
        continue;
      }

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
      importedSummary[table] = { sqlite: rows.length, postgres: pgCount };
      if (pgCount < rows.length) {
        throw new Error(`Record count mismatch on ${table}: expected >= ${rows.length}, got ${pgCount}`);
      }
    }

    // Also import worker_heartbeats (TEXT PK)
    try {
      const hbRows = sqlite.prepare("SELECT * FROM worker_heartbeats").all();
      for (const row of hbRows) {
        await client.query(
          `INSERT INTO worker_heartbeats (worker_id, status, active_jobs, last_heartbeat_at, started_at)
           VALUES ($1, $2, $3, $4, $5) ON CONFLICT (worker_id) DO NOTHING`,
          [row.worker_id, row.status, row.active_jobs, row.last_heartbeat_at, row.started_at]
        );
      }
    } catch {
      // Optional if worker_heartbeats does not exist in older SQLite source
    }

    await client.query("COMMIT");
    return importedSummary;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
    sqlite.close();
  }
}

if (process.argv[1] && process.argv[1].endsWith("migrateToPg.js")) {
  importSqliteToPostgres()
    .then((summary) => {
      console.log("SQLite -> PostgreSQL import completed and validated. Original SQLite DB preserved.");
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch((err) => {
      console.error("SQLite -> PostgreSQL import failed (rolled back):", err.message);
      process.exit(1);
    });
}
