import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { testLiveModelConnectivity } from "../server/agents/llmClient.js";

test("Live Gemini Model Connectivity Test (explicitly invoked)", async () => {
  const res = await testLiveModelConnectivity();
  console.log(
    `[Live AI Test] provider=${res.provider} model=${res.model} ok=${res.ok} durationMs=${res.durationMs} tokens=${JSON.stringify(
      res.tokenUsage || {}
    )}${res.error ? ` error=${res.error}` : ""}`
  );
  assert.equal(res.ok, true, `Live AI connectivity failed: ${res.error}`);
});
