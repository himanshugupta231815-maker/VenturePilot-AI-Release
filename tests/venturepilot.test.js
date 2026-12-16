import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const tmpDb = path.join(os.tmpdir(), `vp-final-test-${Date.now()}.db`);
process.env.NODE_ENV = "test";
process.env.SQLITE_PATH = tmpDb;
process.env.ALLOW_DETERMINISTIC_FALLBACK = "true";

const { app, startServer } = await import("../server/index.js");
const { closeDatabase } = await import("../server/db.js");
const { validateExternalUrl } = await import("../server/tools/researchTools.js");
const { validateAgentOutput } = await import("../server/agents/llmClient.js");
const { validateFileSignature, processAndStoreDocument, retrieveRelevantDocumentChunks } = await import(
  "../server/services/documentService.js"
);
const { tickWorker } = await import("../server/worker.js");

let server;
let baseUrl;

function extractCookies(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const jar = {};
  for (const c of raw) {
    const [pair] = c.split(";");
    const idx = pair.indexOf("=");
    if (idx > 0) {
      jar[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
    }
  }
  return jar;
}

function cookieHeaders(jar, includeCsrf = true) {
  const cookieStr = Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  const headers = { Cookie: cookieStr };
  if (includeCsrf && jar.vp_csrf) {
    headers["X-CSRF-Token"] = jar.vp_csrf;
  }
  return headers;
}

test.before(async () => {
  server = await startServer(0);
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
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
  assert.equal(
    validateAgentOutput("competitor", { summary: "Valid competitor summary." }).valid,
    false
  );
});

test("File signature validation rejects spoofed PDF without %PDF- header", () => {
  assert.equal(validateFileSignature(Buffer.from("not a pdf"), ".pdf"), false);
  assert.equal(validateFileSignature(Buffer.from("%PDF-1.7\n..."), ".pdf"), true);
  assert.equal(validateFileSignature(Buffer.from("Hello world"), ".txt"), true);
});

test("Cookie-Only Auth, CSRF, Demo Read-Only, Cross-User Isolation, BM25 Docs, HITL & PDF E2E", async () => {
  // 1. Anonymous user cannot create project
  const anonCreate = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Anon", target_market: "All", problem_statement: "Test" }),
  });
  assert.equal(anonCreate.status, 401);

  // 2. Register Founder A & Founder B (cookie-only; token NOT exposed in JSON!)
  const regA = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Founder A", email: "foundera@example.com", password: "Password123!" }),
  });
  assert.equal(regA.status, 201);
  const regABody = await regA.json();
  assert.equal(regABody.token, undefined, "Session token must NOT be exposed in JSON");
  const jarA = extractCookies(regA);
  assert.ok(jarA.vp_session && jarA.vp_csrf);

  const regB = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Founder B", email: "founderb@example.com", password: "Password123!" }),
  });
  assert.equal(regB.status, 201);
  const jarB = extractCookies(regB);

  // 3. CSRF protection rejects cookie-authenticated mutation without X-CSRF-Token
  const noCsrfRes = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...cookieHeaders(jarA, false) },
    body: JSON.stringify({ title: "CSRF Test", target_market: "X", problem_statement: "Y" }),
  });
  assert.equal(noCsrfRes.status, 403);

  // 4. Public demo project is readable but strictly read-only (403 on mutation)
  const demoRead = await fetch(`${baseUrl}/api/projects/coldchain-ai-pharma-telemetry`);
  assert.equal(demoRead.status, 200);

  const demoMutate = await fetch(`${baseUrl}/api/projects/coldchain-ai-pharma-telemetry/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...cookieHeaders(jarA) },
    body: JSON.stringify({ segment: "X", pain_point: "Y", quote_or_note: "Z" }),
  });
  assert.equal(demoMutate.status, 403);

  // 5. Founder A creates a private project -> job queued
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
  assert.ok(project.slug);

  // 6. Strict approval gate rejects approving a queued/incomplete run
  const prematureApprove = await fetch(`${baseUrl}/api/projects/${project.slug}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...cookieHeaders(jarA) },
    body: JSON.stringify({ decision: "approved" }),
  });
  assert.equal(prematureApprove.status, 400);

  // 7. Store a supporting document & verify BM25 chunk retrieval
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
  const retrievedChunks = await retrieveRelevantDocumentChunks(project.id, "nursing route spreadsheets", 2);
  assert.ok(retrievedChunks.includes("nursing-notes.txt"));

  // 8. Founder B CANNOT read, edit, approve, or download Founder A's private project
  const crossRead = await fetch(`${baseUrl}/api/projects/${project.slug}`, {
    headers: cookieHeaders(jarB, false),
  });
  assert.equal(crossRead.status, 403);

  const crossReview = await fetch(`${baseUrl}/api/projects/${project.slug}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...cookieHeaders(jarB) },
    body: JSON.stringify({ decision: "approved" }),
  });
  assert.equal(crossReview.status, 403);

  // 9. Execute background worker job & wait for completion
  await tickWorker();
  let ws;
  for (let i = 0; i < 80; i++) {
    const wsRes = await fetch(`${baseUrl}/api/projects/${project.slug}`, {
      headers: cookieHeaders(jarA, false),
    });
    assert.equal(wsRes.status, 200);
    ws = await wsRes.json();
    if (ws.project.status === "awaiting_review" || ws.project.status === "failed") break;
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.equal(ws.project.status, "awaiting_review", `Run failed: ${ws.latestRun?.error_message || ""}`);
  assert.equal(ws.agentRuns.length, 5);

  // 10. Founder A logs real customer feedback & approves report
  const fbRes = await fetch(`${baseUrl}/api/projects/${project.slug}/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...cookieHeaders(jarA) },
    body: JSON.stringify({
      segment: "Nursing Agencies",
      interviewee_role: "Lead Coordinator",
      pain_point: "Manual route planning",
      quote_or_note: "We waste 40 mins every morning on spreadsheets.",
    }),
  });
  assert.equal(fbRes.status, 201);

  const approveRes = await fetch(`${baseUrl}/api/projects/${project.slug}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...cookieHeaders(jarA) },
    body: JSON.stringify({ decision: "approved", feedback: "Verified with nursing coordinator." }),
  });
  assert.equal(approveRes.status, 200);

  // 11. Generate report & download valid PDF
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

  // 12. Logout revokes session
  await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: cookieHeaders(jarA),
  });
  const afterLogout = await fetch(`${baseUrl}/api/auth/me`, {
    headers: cookieHeaders(jarA, false),
  });
  assert.equal(afterLogout.status, 401);
});
