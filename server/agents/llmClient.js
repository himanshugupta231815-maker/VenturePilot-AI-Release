/**
 * Server-Side Free-Tier & Open-Weight LLM Client for VenturePilot AI.
 *
 * Strict Production AI Mode:
 *  - Uses configured GEMINI_MODEL (default: gemini-3.5-flash-lite).
 *  - Never silently switches to older/unconfigured models.
 *  - Respects ALLOW_DETERMINISTIC_FALLBACK=false in production.
 *  - Never exposes API keys or silently falls back to paid APIs.
 */

const LLM_TIMEOUT_MS = 22000;
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export function isDeterministicFallbackAllowed() {
  return String(process.env.ALLOW_DETERMINISTIC_FALLBACK || "false").toLowerCase() === "true";
}

function extractJson(text) {
  const raw = String(text || "").trim();
  try {
    return JSON.parse(raw);
  } catch {
    const match = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (match) {
      try {
        return JSON.parse(match[1].trim());
      } catch {
        return null;
      }
    }
    const firstBrace = raw.indexOf("{");
    const lastBrace = raw.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(raw.slice(firstBrace, lastBrace + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function validateAgentOutput(schemaName, data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { valid: false, error: "Output must be a JSON object." };
  }
  if (typeof data.summary !== "string" || data.summary.trim().length < 10) {
    return { valid: false, error: "Field 'summary' must be a non-empty string." };
  }

  if (schemaName === "market") {
    if (!Array.isArray(data.opportunities) || !Array.isArray(data.trends) || !Array.isArray(data.missing_data)) {
      return { valid: false, error: "Market output requires 'opportunities', 'trends', and 'missing_data' arrays." };
    }
  } else if (schemaName === "competitor") {
    if (!Array.isArray(data.competitors) || !Array.isArray(data.market_gaps)) {
      return { valid: false, error: "Competitor output requires 'competitors' and 'market_gaps' arrays." };
    }
  } else if (schemaName === "customer") {
    if (
      !Array.isArray(data.segments) ||
      !Array.isArray(data.ai_assumptions) ||
      !Array.isArray(data.interview_questions)
    ) {
      return { valid: false, error: "Customer output requires 'segments', 'ai_assumptions', and 'interview_questions' arrays." };
    }
  } else if (schemaName === "opportunity") {
    if (
      !Array.isArray(data.business_models) ||
      !Array.isArray(data.risks) ||
      !Array.isArray(data.experiments)
    ) {
      return { valid: false, error: "Opportunity output requires 'business_models', 'risks', and 'experiments' arrays." };
    }
  } else if (schemaName === "coordinator") {
    if (!Array.isArray(data.contradictions) || !Array.isArray(data.missing_info)) {
      return { valid: false, error: "Coordinator output requires 'contradictions' and 'missing_info' arrays." };
    }
  }

  return { valid: true };
}

export function getActiveModelConfig() {
  const pref = (process.env.AI_PROVIDER || "gemini").toLowerCase();
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);
  const hasGroq = Boolean(process.env.GROQ_API_KEY);
  const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY);
  const hasOllama = Boolean(process.env.OLLAMA_BASE_URL);

  const order = pref !== "auto" ? [pref] : ["gemini", "groq", "openrouter", "ollama"];

  for (const provider of order) {
    if (provider === "gemini" && hasGemini) {
      return { provider: "gemini", model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite", configured: true };
    }
    if (provider === "groq" && hasGroq) {
      return { provider: "groq", model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile", configured: true };
    }
    if (provider === "openrouter" && hasOpenRouter) {
      return {
        provider: "openrouter",
        model: process.env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct:free",
        configured: true,
      };
    }
    if (provider === "ollama" && hasOllama) {
      return { provider: "ollama", model: process.env.OLLAMA_MODEL || "llama3.2", configured: true };
    }
  }

  return {
    provider: pref,
    model: pref === "gemini" ? process.env.GEMINI_MODEL || "gemini-3.5-flash-lite" : "unconfigured",
    configured: false,
  };
}

async function callProviderOnce(cfg, systemPrompt, userPrompt, externalSignal = null) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);
  const combinedSignal = externalSignal
    ? AbortSignal.any([controller.signal, externalSignal])
    : controller.signal;

  try {
    if (cfg.provider === "gemini") {
      const apiKey = process.env.GEMINI_API_KEY;
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        cfg.model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const res = await fetch(endpoint, {
        method: "POST",
        signal: combinedSignal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
          },
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        return {
          ok: false,
          reason: res.status === 429 ? "rate_limit_or_quota_exceeded" : `http_${res.status}`,
          error: res.status === 429
            ? "Gemini quota or rate limit reached (429)."
            : errText.slice(0, 240) || `Gemini HTTP ${res.status}`,
        };
      }

      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const tokenUsage = json?.usageMetadata
        ? {
            promptTokens: json.usageMetadata.promptTokenCount || 0,
            outputTokens: json.usageMetadata.candidatesTokenCount || 0,
            totalTokens: json.usageMetadata.totalTokenCount || 0,
          }
        : {};
      return { ok: true, text, tokenUsage };
    }

    if (cfg.provider === "groq" || cfg.provider === "openrouter") {
      const isGroq = cfg.provider === "groq";
      const url = isGroq
        ? "https://api.groq.com/openai/v1/chat/completions"
        : "https://openrouter.ai/api/v1/chat/completions";
      const apiKey = isGroq ? process.env.GROQ_API_KEY : process.env.OPENROUTER_API_KEY;

      const res = await fetch(url, {
        method: "POST",
        signal: combinedSignal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });

      if (!res.ok) {
        return {
          ok: false,
          reason: res.status === 429 ? "rate_limit_or_quota_exceeded" : `http_${res.status}`,
          error: `${cfg.provider} HTTP ${res.status}`,
        };
      }
      const json = await res.json();
      const text = json?.choices?.[0]?.message?.content || "";
      return { ok: true, text, tokenUsage: json?.usage || {} };
    }

    if (cfg.provider === "ollama") {
      const baseUrl = process.env.OLLAMA_BASE_URL.replace(/\/$/, "");
      const res = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        signal: combinedSignal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: cfg.model,
          stream: false,
          format: "json",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        return { ok: false, reason: `http_${res.status}`, error: `Ollama HTTP ${res.status}` };
      }
      const json = await res.json();
      return { ok: true, text: json?.message?.content || "", tokenUsage: {} };
    }

    return { ok: false, reason: "unsupported_provider", error: `Unsupported AI_PROVIDER: ${cfg.provider}` };
  } catch (err) {
    return {
      ok: false,
      reason: err.name === "AbortError" ? "timeout" : "network_error",
      error: err.message,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function callProviderWithRetry(cfg, systemPrompt, userPrompt, signal = null) {
  // Only try explicitly configured fallback models if GEMINI_FALLBACK_MODELS is set; never silently switch
  const explicitFallbacks =
    cfg.provider === "gemini" && process.env.GEMINI_FALLBACK_MODELS
      ? process.env.GEMINI_FALLBACK_MODELS.split(",").map((s) => s.trim()).filter(Boolean)
      : [];
  const modelsToTry = Array.from(new Set([cfg.model, ...explicitFallbacks]));

  let lastRes = null;
  for (const modelName of modelsToTry) {
    const attemptCfg = { ...cfg, model: modelName };
    for (let attempt = 0; attempt < 3; attempt++) {
      if (signal?.aborted) {
        return { ok: false, reason: "cancelled", error: "Cancelled by signal." };
      }
      const res = await callProviderOnce(attemptCfg, systemPrompt, userPrompt, signal);
      if (res.ok) {
        return { ...res, actualModel: modelName, switchedModel: modelName !== cfg.model };
      }
      if (signal?.aborted) {
        return { ok: false, reason: "cancelled", error: "Cancelled by signal." };
      }
      lastRes = res;
      // Let the job scheduler retry quota failures with a longer delay.
      if (res.reason === "rate_limit_or_quota_exceeded") break;
      const isRetryable =
        res.reason === "rate_limit_or_quota_exceeded" ||
        RETRYABLE_STATUS.has(Number(res.reason?.replace("http_", "")));
      if (!isRetryable) {
        return res;
      }
      if (attempt < 2) {
        await sleep(1200 * (attempt + 1) + Math.floor(Math.random() * 400));
      }
    }
  }
  return lastRes || { ok: false, reason: "provider_unavailable", error: "Configured model temporarily unavailable." };
}

export async function generateStructuredJSON({ schemaName, systemPrompt, userPrompt, signal = null }) {
  const start = Date.now();
  const cfg = getActiveModelConfig();

  if (signal?.aborted) {
    return { ok: false, data: null, provider: cfg.provider, modelUsed: cfg.model, isFallback: false, reason: "cancelled", error: "Cancelled" };
  }

  if (!cfg.configured) {
    return {
      ok: false,
      data: null,
      provider: cfg.provider,
      modelUsed: cfg.model,
      isFallback: false,
      tokenUsage: {},
      durationMs: Date.now() - start,
      reason: "missing_api_key",
      error: `No permitted LLM API key configured for AI_PROVIDER=${cfg.provider}. Configure GEMINI_API_KEY in .env.`,
    };
  }

  const first = await callProviderWithRetry(cfg, systemPrompt, userPrompt, signal);
  if (!first.ok) {
    return {
      ok: false,
      data: null,
      provider: cfg.provider,
      modelUsed: cfg.model,
      isFallback: false,
      tokenUsage: {},
      durationMs: Date.now() - start,
      reason: first.reason,
      error: first.error,
    };
  }

  const usedModel = first.actualModel || cfg.model;
  let parsed = extractJson(first.text);
  let check = validateAgentOutput(schemaName, parsed);
  if (check.valid) {
    return {
      ok: true,
      data: parsed,
      provider: cfg.provider,
      modelUsed: usedModel,
      isFallback: false,
      tokenUsage: first.tokenUsage || {},
      durationMs: Date.now() - start,
    };
  }

  const retryPrompt = `${userPrompt}\n\nPREVIOUS RESPONSE WAS INVALID (${check.error}). Return ONLY valid JSON matching the exact schema.`;
  const second = await callProviderWithRetry({ ...cfg, model: usedModel }, systemPrompt, retryPrompt, signal);
  if (second.ok) {
    parsed = extractJson(second.text);
    check = validateAgentOutput(schemaName, parsed);
    if (check.valid) {
      return {
        ok: true,
        data: parsed,
        provider: cfg.provider,
        modelUsed: second.actualModel || usedModel,
        isFallback: false,
        tokenUsage: second.tokenUsage || {},
        durationMs: Date.now() - start,
      };
    }
  }

  return {
    ok: false,
    data: null,
    provider: cfg.provider,
    modelUsed: usedModel,
    isFallback: false,
    tokenUsage: first.tokenUsage || {},
    durationMs: Date.now() - start,
    reason: "schema_validation_failed",
    error: `Model response failed schema validation: ${check.error}`,
  };
}

export async function testLiveModelConnectivity() {
  const start = Date.now();
  const cfg = getActiveModelConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      provider: cfg.provider,
      model: cfg.model,
      durationMs: Date.now() - start,
      error: "No API key configured.",
    };
  }
  const res = await callProviderOnce(
    cfg,
    'Return strict JSON: {"ok": true}',
    'Reply with {"ok": true}'
  );
  return {
    ok: res.ok,
    provider: cfg.provider,
    model: cfg.model,
    durationMs: Date.now() - start,
    tokenUsage: res.tokenUsage || {},
    error: res.ok ? null : res.error,
  };
}
