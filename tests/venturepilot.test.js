import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

// STRICT TEST ISOLATION:
// Clear all external credentials inside this test process and disable live network calls.
const tmpDb = path.join(os.tmpdir(), `vp-isolated-test-${Date.now()}.db`);
process.env.NODE_ENV = "test";
process.env.SQLITE_PATH = tmpDb;
process.env.ALLOW_DETERMINISTIC_FALLBACK = "true";
for (const key of [
  "GEMINI_API_KEY",
  "GROQ_API_KEY",
  "OPENROUTER_API_KEY",
  "OLLAMA_BASE_URL",
  "SEARCH_API_KEY",
  "DATABASE_URL",
  "SMTP_HOST",
  "SMTP_USER",
  "SMTP_PASSWORD",
]) {
  delete process.env[key];
}

// Block outbound fetch in normal tests (allow only local test server 127.0.0.1)
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input?.url || "";
  if (url.startsWith("http://127.0.0.1:") || url.startsWith("http://localhost:")) {
    return realFetch(input, init);
  }
  throw new Error(`TEST_ISOLATION_BLOCKED_OUTBOUND_FETCH: ${url}`);
};

const { startServer } = await import("../server/index.js");
const { closeDatabase, execute, queryOne, insertAndGetId } = await import("../server/db.js");
const { validateExternalUrl, setResearchTransport, resetResearchTransport, extractSourceContent } = await import(
  "../server/tools/researchTools.js"
);
const { validateAgentOutput } = await import("../server/agents/llmClient.js");
const { validateFileSignature, processAndStoreDocument, retrieveRelevantDocumentChunks } = await import(
  "../server/services/documentService.js"
);
const {
  enqueueResearchJob,
  claimNextJob,
  tickWorker,
  cancelProjectJobs,
  recoverInterruptedJobs,
  assertJobOwnership,
} = await import("../server/worker.js");

let server;
let baseUrl;

function extractCookies(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const jar = {};
  for (const c of raw) {
    const [pair] = c.split(";");
    const idx = pair.indexOf("=");
    if (idx > 0) jar[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
  }
  return jar;
}

function cookieHeaders(jar, includeCsrf = true) {
  const cookieStr = Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  const headers = { Cookie: cookieStr };
  if (includeCsrf && jar.vp_csrf) headers["X-CSRF-Token"] = jar.vp_csrf;
  return headers;
}

test.before(async () => {
  setResearchTransport(async (targetUrl, _check, options = {}) => {
    if (options.signal?.aborted) {
      throw new Error("JOB_CANCELLED");
    }
    return {
      status: 200,
      ok: true,
      headers: { "content-type": "text/html" },
      text: async () => `<html><head><title>Mocked Source</title></head><body><main>Mocked offline content for ${targetUrl}</main></body></html>`,
      json: async () => ({ query: { search: [] }, hits: [], RelatedTopics: [] }),
    };
  });
  server = await startServer(0);
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  resetResearchTransport();
  if (server) await new Promise((resolve) => server.close(resolve));
  await closeDatabase();
  try {
    fs.unlinkSync(tmpDb);
  } catch {
    // Ignore cleanup
  }
});

test("SSRF Protection blocks localhost, private IPs, metadata IP, and non-HTTP schemes", async () => {
  const blocked = [
    "http://localhost:3001/api/health",
    "http://127.0.0.1:8080",
    "http://169.254.169.254/latest/meta-data/",
    "http://192.168.1.1/admin",
    "file:///etc/passwd",
    "ftp://example.com/file",
  ];
  for (const url of blocked) {
    const res = await validateExternalUrl(url);
    assert.equal(res.safe, false, `Expected ${url} to be blocked`);
  }
});

test("Schema validator rejects malformed agent outputs", () => {
  assert.equal(validateAgentOutput("market", null).valid, false);
  assert.equal(validateAgentOutput("market", { summary: "short" }).valid, false);
  assert.equal(
    validateAgentOutput("market", {
      summary: "Valid market summary text here.",
      opportunities: [],
      trends: [],
      missing_data: [],
    }).valid,
    true
  );
  assert.equal(validateAgentOutput("competitor", { summary: "Valid competitor summary." }).valid, false);
});

test("File signature validation rejects spoofed PDF without %PDF- header", () => {
  assert.equal(validateFileSignature(Buffer.from("not a pdf"), ".pdf"), false);
  assert.equal(validateFileSignature(Buffer.from("%PDF-1.7\n..."), ".pdf"), true);
  assert.equal(validateFileSignature(Buffer.from("Hello world"), ".txt"), true);
});

test("Worker ownership (locked_by), lease recovery, and queued job cancellation", async () => {
  const email = `worker-test-${Date.now()}@example.com`;
  const userId = await insertAndGetId(
    "INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)",
    [email, "Worker Tester", "hash", new Date().toISOString()]
  );
  const projectId = await insertAndGetId(
    `INSERT INTO projects (
      user_id, slug, title, category, target_market, problem_statement, idea_summary,
      status, human_decision, is_public_demo, created_at, updated_at
    ) VALUES (?, ?, 'Worker Queue Venture', 'SaaS', 'Founders', 'Problem', 'Idea', 'queued', 'pending', 0, ?, ?)`,
    [userId, `worker-proj-${Date.now()}`, new Date().toISOString(), new Date().toISOString()]
  );

  const { jobId } = await enqueueResearchJob({ projectId, userId });

  // Competing workers claim the single job: only 1 succeeds
  const [c1, c2] = await Promise.all([claimNextJob("worker-A"), claimNextJob("worker-B")]);
  const winners = [c1, c2].filter(Boolean);
  assert.equal(winners.length, 1);
  const winnerId = winners[0].locked_by;
  const loserId = winnerId === "worker-A" ? "worker-B" : "worker-A";
  assert.ok(["worker-A", "worker-B"].includes(winnerId));
  assert.equal(winners[0].lease_generation, 1);

  const dbClaimed = await queryOne("SELECT status, locked_by, lease_generation FROM research_jobs WHERE id = ?", [jobId]);
  assert.equal(dbClaimed.status, "running");
  assert.equal(dbClaimed.locked_by, winnerId);
  assert.equal(dbClaimed.lease_generation, 1);

  // Losing worker cannot complete or assert ownership
  await assert.rejects(() => assertJobOwnership(jobId, loserId, 1), /LEASE_LOST/);
  const loserAttempt = await execute(
    "UPDATE research_jobs SET status = 'completed' WHERE id = ? AND status = 'running' AND locked_by = ? AND lease_generation = ?",
    [jobId, loserId, 1]
  );
  assert.equal(loserAttempt.changes, 0);

  // Simulate expired lease & recovery -> new worker reclaims with incremented lease_generation
  await execute("UPDATE research_jobs SET lease_expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?", [jobId]);
  await recoverInterruptedJobs();
  const recovered = await queryOne("SELECT status, locked_by FROM research_jobs WHERE id = ?", [jobId]);
  assert.equal(recovered.status, "retrying");
  assert.equal(recovered.locked_by, "");

  const reclaimed = await claimNextJob("worker-C");
  assert.ok(reclaimed);
  assert.equal(reclaimed.locked_by, "worker-C");
  assert.equal(reclaimed.lease_generation, 2);

  // Old winner (stale worker) is fenced out by lease_generation
  await assert.rejects(() => assertJobOwnership(jobId, winnerId, 1), /LEASE_LOST/);

  // New owner can complete cleanly
  const ownerComplete = await execute(
    "UPDATE research_jobs SET status = 'completed', locked_at = '', locked_by = '', lease_expires_at = '' WHERE id = ? AND status = 'running' AND locked_by = ? AND lease_generation = ?",
    [jobId, "worker-C", 2]
  );
  assert.equal(ownerComplete.changes, 1);

  // Enqueue second job and verify queued cancellation + AbortSignal propagation on research tools
  const { jobId: jobId2 } = await enqueueResearchJob({ projectId, userId });
  await cancelProjectJobs(projectId);
  const cancelled = await queryOne("SELECT status FROM research_jobs WHERE id = ?", [jobId2]);
  assert.equal(cancelled.status, "cancelled");

  const abortCtrl = new AbortController();
  abortCtrl.abort("USER_CANCELLED");
  await assert.rejects(() => extractSourceContent("https://example.com/test", abortCtrl.signal), /JOB_CANCELLED/);

  await execute("DELETE FROM users WHERE id = ?", [userId]);
});

test("Offline E2E: Cookie Auth, CSRF, Demo Read-Only, Cross-User Isolation, Evidence Analytics, HITL & PDF", async () => {
  const anonCreate = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Anon", target_market: "All", problem_statement: "Test" }),
  });
  assert.equal(anonCreate.status, 401);

  const regA = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Founder A", email: "foundera@example.com", password: "Password123!" }),
  });
  assert.equal(regA.status, 201);
  const regABody = await regA.json();
  assert.equal(regABody.token, undefined);
  const jarA = extractCookies(regA);

  const regB = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Founder B", email: "founderb@example.com", password: "Password123!" }),
  });
  assert.equal(regB.status, 201);
  const jarB = extractCookies(regB);

  const noCsrfRes = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...cookieHeaders(jarA, false) },
    body: JSON.stringify({ title: "CSRF", target_market: "X", problem_statement: "Y" }),
  });
  assert.equal(noCsrfRes.status, 403);

  const demoMutate = await fetch(`${baseUrl}/api/projects/coldchain-ai-pharma-telemetry/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...cookieHeaders(jarA) },
    body: JSON.stringify({ segment: "X", pain_point: "Y", quote_or_note: "Z" }),
  });
  assert.equal(demoMutate.status, 403);

  const createRes = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...cookieHeaders(jarA) },
    body: JSON.stringify({
      title: "MedRoute AI",
      category: "HealthTech",
      geography: "France",
      target_market: "Home-care nursing agencies",
      problem_statement: "Nurses spend 45 minutes daily optimizing patient visit routes manually.",
      manual_baseline_minutes: 600,
    }),
  });
  assert.equal(createRes.status, 201);
  const { project } = await createRes.json();

  const prematureApprove = await fetch(`${baseUrl}/api/projects/${project.slug}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...cookieHeaders(jarA) },
    body: JSON.stringify({ decision: "approved" }),
  });
  assert.equal(prematureApprove.status, 400);

  await processAndStoreDocument({
    projectId: project.id,
    userId: regABody.user.id,
    file: {
      originalname: "nursing-notes.txt",
      mimetype: "text/plain",
      size: 120,
      buffer: Buffer.from("Home-care nursing agencies in Lyon report 45 minutes wasted on route spreadsheets daily."),
    },
  });
  const chunks = await retrieveRelevantDocumentChunks(project.id, "nursing route spreadsheets", 2);
  assert.ok(chunks.includes("nursing-notes.txt"));

  const crossRead = await fetch(`${baseUrl}/api/projects/${project.slug}`, {
    headers: cookieHeaders(jarB, false),
  });
  assert.equal(crossRead.status, 403);

  // Run worker offline (uses isolated deterministic fallback because external keys/fetch are blocked)
  await tickWorker("isolated-test-worker");

  const wsRes = await fetch(`${baseUrl}/api/projects/${project.slug}`, {
    headers: cookieHeaders(jarA, false),
  });
  const ws = await wsRes.json();
  assert.equal(ws.project.status, "awaiting_review");
  assert.equal(ws.agentRuns.length, 5);

  // Verify evidence analytics accuracy:
  // Insert a 'content_extracted' evidence item -> must NOT increase verifiedEvidence
  const evId = await insertAndGetId(
    `INSERT INTO evidence_items (
      research_run_id, project_id, agent_key, claim_text, claim_type, verification_status,
      verification_method, confidence_score, confidence_reason, retrieved_at
    ) VALUES (?, ?, 'market', 'Extracted passage claim', 'fact', 'content_extracted', 'http', 70, 'Extracted only', ?)`,
    [ws.latestRun.id, project.id, new Date().toISOString()]
  );

  const analyticsBefore = await (
    await fetch(`${baseUrl}/api/analytics`, { headers: cookieHeaders(jarA, false) })
  ).json();
  assert.equal(analyticsBefore.verifiedEvidence, 0, "content_extracted must NOT count as verified evidence");

  // Explicitly verify that evidence item via human review -> verifiedEvidence becomes 1
  const verifyRes = await fetch(`${baseUrl}/api/projects/${project.slug}/evidence/${evId}/verify`, {
    method: "POST",
    headers: cookieHeaders(jarA),
  });
  assert.equal(verifyRes.status, 200);

  const analyticsAfter = await (
    await fetch(`${baseUrl}/api/analytics`, { headers: cookieHeaders(jarA, false) })
  ).json();
  assert.equal(analyticsAfter.verifiedEvidence, 1, "human_reviewed must count as verified evidence");

  // Challenge it -> verifiedEvidence returns to 0
  await fetch(`${baseUrl}/api/projects/${project.slug}/evidence/${evId}/challenge`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...cookieHeaders(jarA) },
    body: JSON.stringify({ note: "Needs better source" }),
  });
  const analyticsChallenged = await (
    await fetch(`${baseUrl}/api/analytics`, { headers: cookieHeaders(jarA, false) })
  ).json();
  assert.equal(analyticsChallenged.verifiedEvidence, 0, "Challenged claim must be excluded from verified evidence");

  // Approve, generate report, download PDF, logout
  const approveRes = await fetch(`${baseUrl}/api/projects/${project.slug}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...cookieHeaders(jarA) },
    body: JSON.stringify({ decision: "approved", feedback: "Approved after review." }),
  });
  assert.equal(approveRes.status, 200);

  const repRes = await fetch(`${baseUrl}/api/research/${project.slug}/report`, {
    method: "POST",
    headers: cookieHeaders(jarA),
  });
  assert.equal(repRes.status, 201);

  const pdfRes = await fetch(`${baseUrl}/api/projects/${project.slug}/report/download`, {
    headers: cookieHeaders(jarA, false),
  });
  assert.equal(pdfRes.status, 200);
  const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
  assert.equal(pdfBuf.subarray(0, 5).toString("ascii"), "%PDF-");

  await fetch(`${baseUrl}/api/auth/logout`, { method: "POST", headers: cookieHeaders(jarA) });
  const afterLogout = await fetch(`${baseUrl}/api/auth/me`, { headers: cookieHeaders(jarA, false) });
  assert.equal(afterLogout.status, 401);
});
