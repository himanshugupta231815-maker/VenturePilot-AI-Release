/**
 * Free-Tier & Open-Weight LLM Client for VenturePilot AI.
 * Supports:
 *  - Google Gemini Free Tier (GEMINI_API_KEY)
 *  - Groq Free Tier (GROQ_API_KEY)
 *  - OpenRouter Free Tier (:free models via OPENROUTER_API_KEY)
 *  - Local Ollama (OLLAMA_BASE_URL)
 *
 * Never uses paid runtime APIs or hardcoded keys.
 */

const LLM_TIMEOUT_MS = 18000;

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

export function getActiveModelConfig() {
  const pref = (process.env.AI_PROVIDER || "auto").toLowerCase();
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);
  const hasGroq = Boolean(process.env.GROQ_API_KEY);
  const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY);
  const hasOllama = Boolean(process.env.OLLAMA_BASE_URL);

  const order =
    pref !== "auto"
      ? [pref]
      : ["gemini", "groq", "openrouter", "ollama"];

  for (const provider of order) {
    if (provider === "gemini" && hasGemini) {
      return {
        provider: "gemini",
        model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
      };
    }
    if (provider === "groq" && hasGroq) {
      return {
        provider: "groq",
        model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
      };
    }
    if (provider === "openrouter" && hasOpenRouter) {
      return {
        provider: "openrouter",
        model: process.env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct:free",
      };
    }
    if (provider === "ollama" && hasOllama) {
      return {
        provider: "ollama",
        model: process.env.OLLAMA_MODEL || "llama3.2",
      };
    }
  }

  return {
    provider: "deterministic",
    model: "tool-backed-deterministic",
  };
}

export async function generateStructuredJSON({ systemPrompt, userPrompt }) {
  const cfg = getActiveModelConfig();
  if (cfg.provider === "deterministic") {
    return { ok: false, data: null, modelUsed: cfg.model, reason: "no_api_key_configured" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);

  try {
    if (cfg.provider === "gemini") {
      const apiKey = process.env.GEMINI_API_KEY;
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        cfg.model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const res = await fetch(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.25,
            responseMimeType: "application/json",
          },
        }),
      });

      if (!res.ok) {
        return {
          ok: false,
          data: null,
          modelUsed: `gemini:${cfg.model}`,
          reason: `http_${res.status}`,
        };
      }
      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const parsed = extractJson(text);
      return parsed
        ? { ok: true, data: parsed, modelUsed: `gemini:${cfg.model}` }
        : { ok: false, data: null, modelUsed: `gemini:${cfg.model}`, reason: "invalid_json" };
    }

    if (cfg.provider === "groq" || cfg.provider === "openrouter") {
      const isGroq = cfg.provider === "groq";
      const url = isGroq
        ? "https://api.groq.com/openai/v1/chat/completions"
        : "https://openrouter.ai/api/v1/chat/completions";
      const apiKey = isGroq ? process.env.GROQ_API_KEY : process.env.OPENROUTER_API_KEY;

      const res = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.25,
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
          data: null,
          modelUsed: `${cfg.provider}:${cfg.model}`,
          reason: `http_${res.status}`,
        };
      }
      const json = await res.json();
      const text = json?.choices?.[0]?.message?.content || "";
      const parsed = extractJson(text);
      return parsed
        ? { ok: true, data: parsed, modelUsed: `${cfg.provider}:${cfg.model}` }
        : { ok: false, data: null, modelUsed: `${cfg.provider}:${cfg.model}`, reason: "invalid_json" };
    }

    if (cfg.provider === "ollama") {
      const baseUrl = process.env.OLLAMA_BASE_URL.replace(/\/$/, "");
      const res = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        signal: controller.signal,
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
        return {
          ok: false,
          data: null,
          modelUsed: `ollama:${cfg.model}`,
          reason: `http_${res.status}`,
        };
      }
      const json = await res.json();
      const text = json?.message?.content || "";
      const parsed = extractJson(text);
      return parsed
        ? { ok: true, data: parsed, modelUsed: `ollama:${cfg.model}` }
        : { ok: false, data: null, modelUsed: `ollama:${cfg.model}`, reason: "invalid_json" };
    }

    return { ok: false, data: null, modelUsed: "tool-backed-deterministic", reason: "unsupported" };
  } catch (err) {
    return {
      ok: false,
      data: null,
      modelUsed: `${cfg.provider}:${cfg.model}`,
      reason: err.name === "AbortError" ? "timeout" : err.message,
    };
  } finally {
    clearTimeout(timer);
  }
}
