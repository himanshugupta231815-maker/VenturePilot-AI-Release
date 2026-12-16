import test from "node:test";
import assert from "node:assert/strict";

const testDbUrl = process.env.TEST_DATABASE_URL || "";
if (!testDbUrl) {
  console.error("SKIPPED/BLOCKED: TEST_DATABASE_URL is required for PostgreSQL integration tests.");
  process.exit(1);
}

let dbName = "";
try {
  const parsed = new URL(testDbUrl);
  dbName = parsed.pathname.replace(/^\/+/, "");
} catch {
  console.error("REFUSED: TEST_DATABASE_URL is not a valid PostgreSQL URL.");
  process.exit(1);
}

if (!/test/i.test(dbName)) {
  console.error(`REFUSED: Target database name '${dbName}' must contain 'test' to prevent destructive runs on production.`);
  process.exit(1);
}

process.env.DATABASE_URL = testDbUrl;
process.env.NODE_ENV = "test";
process.env.ALLOW_DETERMINISTIC_FALLBACK = "true";

const { runPostgresMigrations } = await import("../server/database/migrate.js");
const {
  verifyDatabaseReadiness,
  insertAndGetId,
  queryOne,
  execute,
  withTransaction,
  closeDatabase,
} = await import("../server/db.js");
const {
  enqueueResearchJob,
  claimNextJob,
  assertJobOwnership,
  recoverInterruptedJobs,
  cancelProjectJobs,
} = await import("../server/worker.js");

test.after(async () => {
  await closeDatabase();
});

test("PostgreSQL migrations are idempotent, detect checksum mismatches, and pass readiness verification", async () => {
  const first = await runPostgresMigrations(testDbUrl);
  assert.ok(first.totalMigrations >= 3);
  const second = await runPostgresMigrations(testDbUrl);
  assert.equal(second.appliedNow.length, 0, "Repeated migration should apply 0 new files");
  await verifyDatabaseReadiness();

  // Verify checksum mismatch detection
  const origRow = await queryOne("SELECT checksum FROM schema_migrations WHERE version = '001_initial_schema'");
  assert.ok(origRow?.checksum);
  await execute("UPDATE schema_migrations SET checksum = 'tampered_checksum' WHERE version = '001_initial_schema'");
  await assert.rejects(() => runPostgresMigrations(testDbUrl), /checksum mismatch/i);
  await execute("UPDATE schema_migrations SET checksum = ? WHERE version = '001_initial_schema'", [origRow.checksum]);
});

test("PostgreSQL transactions roll back, SKIP LOCKED prevents duplicate claims, and lease_generation fences stale workers", async () => {
  const email = `pgtest-${Date.now()}@example.com`;
  await assert.rejects(async () => {
    await withTransaction(async (tx) => {
      await tx.insertAndGetId(
        "INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)",
        [email, "PG Rollback", "hash", new Date().toISOString()]
      );
      throw new Error("Force rollback");
    });
  });
  const rolledBack = await queryOne("SELECT id FROM users WHERE email = ?", [email]);
  assert.equal(rolledBack, null);

  const userId = await insertAndGetId(
    "INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)",
    [email, "PG Test Founder", "hash", new Date().toISOString()]
  );
  const projectId = await insertAndGetId(
    `INSERT INTO projects (
      user_id, slug, title, category, target_market, problem_statement, idea_summary,
      status, human_decision, is_public_demo, created_at, updated_at
    ) VALUES (?, ?, 'PG Test Venture', 'SaaS', 'Founders', 'Problem', 'Idea', 'queued', 'pending', 0, ?, ?)`,
    [userId, `pg-test-${Date.now()}`, new Date().toISOString(), new Date().toISOString()]
  );

  const { jobId } = await enqueueResearchJob({ projectId, userId });

  // Competing concurrent workers claim the single job; only 1 must succeed!
  const [claim1, claim2] = await Promise.all([
    claimNextJob("pg-worker-1"),
    claimNextJob("pg-worker-2"),
  ]);
  const winners = [claim1, claim2].filter(Boolean);
  assert.equal(winners.length, 1, "Only one worker may claim a single queued job");
  const firstWinner = winners[0];
  assert.equal(firstWinner.lease_generation, 1);

  // Expire lease & recover -> second worker reclaims with lease_generation = 2
  await execute("UPDATE research_jobs SET lease_expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?", [jobId]);
  await recoverInterruptedJobs();
  const reclaimed = await claimNextJob("pg-worker-3");
  assert.ok(reclaimed);
  assert.equal(reclaimed.locked_by, "pg-worker-3");
  assert.equal(reclaimed.lease_generation, 2);

  // Stale worker is fenced out
  await assert.rejects(() => assertJobOwnership(jobId, firstWinner.locked_by, 1), /LEASE_LOST/);

  // New owner cancels/completes cleanly
  await cancelProjectJobs(projectId);
  const jobRow = await queryOne("SELECT cancellation_requested_at FROM research_jobs WHERE id = ?", [jobId]);
  assert.ok(jobRow.cancellation_requested_at);

  await execute("DELETE FROM users WHERE id = ?", [userId]);
});
