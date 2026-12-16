import test from "node:test";
import assert from "node:assert/strict";

const testDbUrl = process.env.TEST_DATABASE_URL || "";
if (!testDbUrl) {
  console.error("SKIPPED/BLOCKED: TEST_DATABASE_URL is required for PostgreSQL integration tests.");
  process.exit(1);
}
if (!/test/i.test(testDbUrl)) {
  console.error("REFUSED: TEST_DATABASE_URL must point to an isolated test database (name containing 'test').");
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
const { enqueueResearchJob, claimNextJob } = await import("../server/worker.js");

test.after(async () => {
  await closeDatabase();
});

test("PostgreSQL migrations are idempotent and pass readiness verification", async () => {
  const first = await runPostgresMigrations(testDbUrl);
  assert.ok(first.totalMigrations >= 2);
  const second = await runPostgresMigrations(testDbUrl);
  assert.equal(second.appliedNow.length, 0, "Repeated migration should apply 0 new files");
  await verifyDatabaseReadiness();
});

test("PostgreSQL transactions roll back cleanly and worker SKIP LOCKED prevents duplicate claims", async () => {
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

  await enqueueResearchJob({ projectId, userId });

  // Competing concurrent workers claim the single job; only 1 must succeed!
  const [claim1, claim2] = await Promise.all([
    claimNextJob("pg-worker-1"),
    claimNextJob("pg-worker-2"),
  ]);
  const claimedCount = [claim1, claim2].filter(Boolean).length;
  assert.equal(claimedCount, 1, "Only one worker may claim a single queued job");

  await execute("DELETE FROM users WHERE id = ?", [userId]);
});
