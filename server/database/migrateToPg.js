/**
 * Safe, Non-Destructive SQLite -> PostgreSQL Migration Utility.
 * Usage: DATABASE_URL=postgres://... node server/database/migrateToPg.js
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { db as sqlite } from "../db.js";

const { Pool } = pg;

async function migrate() {
  if (!process.env.DATABASE_URL) {
    console.error("ERROR: DATABASE_URL environment variable is required.");
    process.exit(1);
  }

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
      "research_reports",
      "execution_events",
    ];

    await client.query("BEGIN");
    for (const table of tables) {
      const rows = sqlite.prepare(`SELECT * FROM ${table}`).all();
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
    }
    await client.query("COMMIT");
    console.log("Migration to PostgreSQL completed successfully. Original SQLite DB preserved.");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Migration failed (rolled back):", err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
