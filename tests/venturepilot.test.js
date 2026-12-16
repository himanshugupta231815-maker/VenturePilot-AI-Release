import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

// Isolate test database in temp directory
const tmpDb = path.join(os.tmpdir(), `vp-test-${Date.now()}.db`);
process.env.NODE_ENV = "test";
process.env.SQLITE_PATH = tmpDb;
process.env.ALLOW_DETERMINISTIC_FALLBACK = "true";

const { app } = await import("../server/index.js");
const { validateExternalUrl } = await import("../server/tools/researchTools.js");
const { validateAgentOutput } = await import("../server/agents/llmClient.js");
const { validateFileSignature } = await import("../server/services/documentService.js");
const { tickWorker } = await import("../server/worker.js");

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  try {
    fs.unlinkSync(tmpDb);
  } catch {
    // Ignore cleanup error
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

test("Auth, Public Demo Read-Only, Cross-User Isolation, Job Execution, HITL & PDF E2E", async () => {
  // 1. Anonymous user cannot create project
  const anonCreate = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Anon", target_market: "All", problem_statement: "Test" }),
  });
  assert.equal(anonCreate.status, 401);

  // 2. Register User A & User B
  const regA = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Founder A", email: "foundera@example.com", password: "Password123!" }),
  });
  assert.equal(regA.status, 201);
  const { token: tokenA } = await regA.json();

  const regB = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Founder B", email: "founderb@example.com", password: "Password123!" }),
  });
  assert.equal(regB.status, 201);
  const { token: tokenB } = await regB.json();

  // 3. Public demo project is readable but strictly read-only (403 on mutation)
  const demoRead = await fetch(`${baseUrl}/api/projects/coldchain-ai-pharma-telemetry`);
  assert.equal(demoRead.status, 200);

  const demoMutate = await fetch(`${baseUrl}/api/projects/coldchain-ai-pharma-telemetry/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ segment: "X", pain_point: "Y", quote_or_note: "Z" }),
  });
  assert.equal(demoMutate.status, 403);

  // 4. User A creates a private project -> job queued
  const createRes = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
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

  // 5. User B CANNOT read, edit, approve, or download User A's private project
  const crossRead = await fetch(`${baseUrl}/api/projects/${project.slug}`, {
    headers: { Authorization: `Bearer ${tokenB}` },
  });
  assert.equal(crossRead.status, 403);

  const crossReview = await fetch(`${baseUrl}/api/projects/${project.slug}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenB}` },
    body: JSON.stringify({ decision: "approved" }),
  });
  assert.equal(crossReview.status, 403);

  // 6. Execute background worker job and wait for completion
  await tickWorker();

  let ws;
  for (let i = 0; i < 80; i++) {
    const wsRes = await fetch(`${baseUrl}/api/projects/${project.slug}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(wsRes.status, 200);
    ws = await wsRes.json();
    if (ws.project.status === "awaiting_review" || ws.project.status === "failed") break;
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.equal(ws.project.status, "awaiting_review", `Run failed: ${ws.latestRun?.error_message || ""}`);
  assert.equal(ws.agentRuns.length, 5);

  // 7. User A logs real customer feedback & approves report
  const fbRes = await fetch(`${baseUrl}/api/projects/${project.slug}/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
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
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenA}` },
    body: JSON.stringify({ decision: "approved", feedback: "Verified with nursing coordinator." }),
  });
  assert.equal(approveRes.status, 200);

  // 8. Generate report & download PDF
  const repRes = await fetch(`${baseUrl}/api/research/${project.slug}/report`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(repRes.status, 201);

  const pdfRes = await fetch(`${baseUrl}/api/projects/${project.slug}/report/download`, {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(pdfRes.status, 200);
  const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
  assert.equal(pdfBuf.subarray(0, 5).toString("ascii"), "%PDF-");

  // 9. Logout revokes session
  await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  const afterLogout = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(afterLogout.status, 401);
});
