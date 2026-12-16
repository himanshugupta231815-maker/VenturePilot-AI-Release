/**
 * Explicit Idempotent PostgreSQL Migration Runner.
 * Usage: DATABASE_URL=postgres://... node server/database/migrate.js
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

async function runMigrations() {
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
    const schemaPath = path.resolve(process.cwd(), "server", "database", "migrations.sql");
    const sql = fs.readFileSync(schemaPath, "utf8");

    await client.query("BEGIN");
    await client.query(sql);
    await client.query(
      "INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING",
      ["001_initial_production_schema"]
    );
    await client.query("COMMIT");
    console.log("PostgreSQL migrations applied successfully (version: 001_initial_production_schema).");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("PostgreSQL migration failed:", err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations();
