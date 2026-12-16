/**
 * Modular, SSRF-Pinned Research Engine for VenturePilot AI.
 *
 * Security:
 *  - Validates URL protocol (http/https only), blocks localhost, private CIDRs, cloud metadata IPs.
 *  - Pins the validated IP address directly in the HTTP/HTTPS transport `lookup` callback
 *    to prevent DNS rebinding (TOCTOU) attacks, while preserving TLS SNI hostname.
 *  - Re-validates every redirect manually up to 2 hops.
 */

import dns from "node:dns/promises";
import net from "node:net";
import http from "node:http";
import https from "node:https";

const FETCH_TIMEOUT_MS = 5500;
const MAX_HTML_BYTES = 250 * 1024;
const CACHE_TTL_MS = 10 * 60 * 1000;
const sourceCache = new Map();

let customTransport = null;

/**
 * Dependency-injection hook for isolated unit/integration tests.
 * Allows tests to mock or block external HTTP/HTTPS research requests without mutating production code.
 */
export function setResearchTransport(fn) {
  customTransport = typeof fn === "function" ? fn : null;
}

export function resetResearchTransport() {
  customTransport = null;
}

function throwIfAborted(signal) {
  if (signal?.aborted) {
    const reason = String(signal.reason || "");
    throw new Error(reason === "LEASE_LOST" ? "LEASE_LOST" : "JOB_CANCELLED");
  }
}

function isCancellationError(err) {
  const msg = String(err?.message || "");
  return msg === "JOB_CANCELLED" || msg === "LEASE_LOST";
}

function isPrivateIp(ip) {
  if (!ip) return true;
  if (ip.startsWith("::ffff:")) {
    return isPrivateIp(ip.slice(7));
  }
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
    if (lower.startsWith("fe80")) return true;
    return false;
  }
  return true;
}

export async function validateExternalUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || "").trim());
  } catch {
    return { safe: false, reason: "Invalid URL format" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { safe: false, reason: `Blocked non-HTTP protocol: ${parsed.protocol}` };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return { safe: false, reason: `Blocked internal hostname: ${host}` };
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      return { safe: false, reason: `Blocked private/loopback IP: ${host}` };
    }
    return { safe: true, url: parsed.toString(), host, pinnedIp: host, family: net.isIP(host) };
  }

  try {
    const addrs = await dns.lookup(host, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) {
      return { safe: false, reason: `DNS resolved to blocked private/loopback IP for ${host}` };
    }
    const chosen = addrs.find((a) => a.family === 4) || addrs[0];
    return { safe: true, url: parsed.toString(), host, pinnedIp: chosen.address, family: chosen.family };
  } catch {
    return { safe: false, reason: `DNS lookup failed for ${host}` };
  }
}

function requestWithPinnedIp(targetUrl, check, options = {}) {
  const signal = options.signal || null;
  throwIfAborted(signal);

  if (customTransport) {
    return customTransport(targetUrl, check, options);
  }

  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const mod = parsed.protocol === "https:" ? https : http;
    const method = options.method || "GET";
    let settled = false;

    const cleanup = () => {
      if (signal) {
        signal.removeEventListener("abort", onAbort);
      }
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const req = mod.request(
      parsed,
      {
        method,
        timeout: FETCH_TIMEOUT_MS,
        headers: {
          "User-Agent": "VenturePilotAI-ResearchBot/2.0",
          Accept: "application/json, text/html;q=0.9",
          ...(options.headers || {}),
        },
        // Pin DNS resolution to the pre-validated IP to prevent DNS rebinding (TOCTOU)
        lookup: (_hostname, opts, cb) => {
          if (opts && opts.all) {
            return cb(null, [{ address: check.pinnedIp, family: check.family }]);
          }
          return cb(null, check.pinnedIp, check.family);
        },
      },
      (res) => {
        const chunks = [];
        let totalBytes = 0;
        res.on("data", (chunk) => {
          totalBytes += chunk.length;
          if (totalBytes <= MAX_HTML_BYTES) {
            chunks.push(chunk);
          } else {
            res.destroy();
          }
        });
        res.on("end", () => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve({
            status: res.statusCode || 0,
            ok: (res.statusCode || 0) >= 200 && (res.statusCode || 0) < 300,
            headers: res.headers,
            text: () => Promise.resolve(Buffer.concat(chunks).toString("utf8")),
            json: () => Promise.resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))),
          });
        });
        res.on("close", () => {
          if (!settled && totalBytes > MAX_HTML_BYTES) {
            settled = true;
            cleanup();
            resolve({
              status: res.statusCode || 200,
              ok: (res.statusCode || 200) >= 200 && (res.statusCode || 200) < 300,
              headers: res.headers,
              text: () => Promise.resolve(Buffer.concat(chunks).toString("utf8")),
              json: () => Promise.resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))),
            });
          }
        });
      }
    );

    const onAbort = () => {
      const reason = String(signal?.reason || "");
      const err = new Error(reason === "LEASE_LOST" ? "LEASE_LOST" : "JOB_CANCELLED");
      req.destroy(err);
      fail(err);
    };

    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }

    req.on("timeout", () => {
      req.destroy(new Error("Request timeout"));
    });
    req.on("error", fail);
    if (options.body) req.write(options.body);
    req.end();
  });
}

async function fetchSafeExternal(url, options = {}, maxRedirects = 2) {
  let currentUrl = url;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    throwIfAborted(options.signal);
    const check = await validateExternalUrl(currentUrl);
    if (!check.safe) {
      throw new Error(`SSRF_BLOCKED: ${check.reason}`);
    }
    const res = await requestWithPinnedIp(currentUrl, check, options);
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers?.location;
      if (!loc) return res;
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }
    return res;
  }
  throw new Error("Too many redirects");
}

export async function searchWikipedia(query, signal = null) {
  const q = String(query || "").trim();
  if (!q) return { tool: "wikipedia_search", query: q, results: [], error: "Empty query" };
  try {
    throwIfAborted(signal);
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      q
    )}&srlimit=4&format=json&utf8=1`;
    const res = await fetchSafeExternal(url, { signal });
    if (!res.ok) return { tool: "wikipedia_search", query: q, results: [], error: `HTTP ${res.status}` };
    const json = await res.json();
    const hits = json?.query?.search || [];
    return {
      tool: "wikipedia_search",
      query: q,
      results: hits.map((h) => ({
        title: h.title,
        snippet: String(h.snippet || "").replace(/<[^>]+>/g, ""),
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, "_"))}`,
        sourceName: "Wikipedia",
        domain: "en.wikipedia.org",
        publishedDate: h.timestamp ? h.timestamp.slice(0, 10) : "",
      })),
    };
  } catch (err) {
    if (isCancellationError(err)) throw err;
    return { tool: "wikipedia_search", query: q, results: [], error: err.message };
  }
}

export async function searchDuckDuckGo(query, signal = null) {
  const q = String(query || "").trim();
  if (!q) return { tool: "duckduckgo_search", query: q, results: [], error: "Empty query" };
  try {
    throwIfAborted(signal);
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(
      q
    )}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetchSafeExternal(url, { signal });
    if (!res.ok) return { tool: "duckduckgo_search", query: q, results: [], error: `HTTP ${res.status}` };
    const json = await res.json();
    const results = [];
    if (json.AbstractText && json.AbstractURL) {
      results.push({
        title: json.Heading || q,
        snippet: json.AbstractText,
        url: json.AbstractURL,
        sourceName: json.AbstractSource || "DuckDuckGo Instant Answer",
        domain: new URL(json.AbstractURL).hostname,
        publishedDate: "",
      });
    }
    for (const item of (Array.isArray(json.RelatedTopics) ? json.RelatedTopics : []).slice(0, 4)) {
      if (item?.Text && item?.FirstURL) {
        results.push({
          title: item.Text.split(" - ")[0].slice(0, 80),
          snippet: item.Text,
          url: item.FirstURL,
          sourceName: "DuckDuckGo",
          domain: new URL(item.FirstURL).hostname,
          publishedDate: "",
        });
      }
    }
    return { tool: "duckduckgo_search", query: q, results };
  } catch (err) {
    if (isCancellationError(err)) throw err;
    return { tool: "duckduckgo_search", query: q, results: [], error: err.message };
  }
}

export async function searchHackerNews(query, signal = null) {
  const q = String(query || "").trim();
  if (!q) return { tool: "hn_algolia_search", query: q, results: [], error: "Empty query" };
  try {
    throwIfAborted(signal);
    const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(
      q
    )}&tags=story&hitsPerPage=4`;
    const res = await fetchSafeExternal(url, { signal });
    if (!res.ok) return { tool: "hn_algolia_search", query: q, results: [], error: `HTTP ${res.status}` };
    const json = await res.json();
    return {
      tool: "hn_algolia_search",
      query: q,
      results: (Array.isArray(json.hits) ? json.hits : [])
        .filter((h) => h.title)
        .map((h) => {
          const itemUrl = h.url || `https://news.ycombinator.com/item?id=${h.objectID}`;
          return {
            title: h.title,
            snippet: `Hacker News discussion (${h.points || 0} points, ${h.num_comments || 0} comments)`,
            url: itemUrl,
            sourceName: "Hacker News",
            domain: new URL(itemUrl).hostname,
            publishedDate: h.created_at ? h.created_at.slice(0, 10) : "",
          };
        }),
    };
  } catch (err) {
    if (isCancellationError(err)) throw err;
    return { tool: "hn_algolia_search", query: q, results: [], error: err.message };
  }
}

export async function searchConfigurableProvider(query, signal = null) {
  throwIfAborted(signal);
  const provider = (process.env.SEARCH_PROVIDER || "auto").toLowerCase();
  const apiKey = process.env.SEARCH_API_KEY || "";
  const maxResults = Math.min(10, Number(process.env.SEARCH_MAX_RESULTS || 6));

  if ((provider === "tavily" || (provider === "auto" && apiKey.startsWith("tvly-"))) && apiKey) {
    try {
      const res = await fetchSafeExternal("https://api.tavily.com/search", {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: apiKey, query, max_results: maxResults, include_answer: false }),
      });
      if (res.ok) {
        const json = await res.json();
        return {
          tool: "tavily_search",
          query,
          results: (json.results || []).map((r) => ({
            title: r.title || query,
            snippet: String(r.content || "").slice(0, 320),
            url: r.url,
            sourceName: new URL(r.url).hostname,
            domain: new URL(r.url).hostname,
            publishedDate: r.published_date || "",
          })),
        };
      }
      return { tool: "tavily_search", query, results: [], error: `Tavily HTTP ${res.status}`, providerFailed: true };
    } catch (err) {
      if (isCancellationError(err)) throw err;
      return { tool: "tavily_search", query, results: [], error: err.message, providerFailed: true };
    }
  }

  if (provider === "serper" && apiKey) {
    try {
      const res = await fetchSafeExternal("https://google.serper.dev/search", {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json", "X-API-KEY": apiKey },
        body: JSON.stringify({ q: query, num: maxResults }),
      });
      if (res.ok) {
        const json = await res.json();
        return {
          tool: "serper_search",
          query,
          results: (json.organic || []).map((r) => ({
            title: r.title || query,
            snippet: String(r.snippet || "").slice(0, 320),
            url: r.link,
            sourceName: new URL(r.link).hostname,
            domain: new URL(r.link).hostname,
            publishedDate: r.date || "",
          })),
        };
      }
      return { tool: "serper_search", query, results: [], error: `Serper HTTP ${res.status}`, providerFailed: true };
    } catch (err) {
      if (isCancellationError(err)) throw err;
      return { tool: "serper_search", query, results: [], error: err.message, providerFailed: true };
    }
  }

  return searchDuckDuckGo(query, signal);
}

/**
 * Extracts readable article/main content, canonical URL, title, and publication date.
 */
export async function extractSourceContent(url, signal = null) {
  throwIfAborted(signal);
  const target = String(url || "").trim();
  const checkedAt = new Date().toISOString();

  const cached = sourceCache.get(target);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const res = await fetchSafeExternal(target, { method: "GET", signal });
    const status = res.status;
    const reachable = status >= 200 && status < 400;
    let title = "";
    let publishedDate = "";
    let excerpt = "";
    let canonicalUrl = target;
    let domain = "";

    try {
      domain = new URL(target).hostname;
    } catch {
      domain = "";
    }

    const contentType = String(res.headers?.["content-type"] || "");
    if (reachable && contentType.includes("text/html")) {
      const rawHtml = await res.text();
      const titleMatch = rawHtml.match(/<title[^>]*>([^<]+)<\/title>/i);
      if (titleMatch) title = titleMatch[1].trim().slice(0, 160);

      const canonMatch = rawHtml.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
      if (canonMatch) canonicalUrl = canonMatch[1].trim();

      const dateMatch = rawHtml.match(
        /(?:article:published_time|datePublished|name=["']date["'])[^>]*content=["']([^"']+)["']/i
      );
      if (dateMatch) publishedDate = dateMatch[1].slice(0, 10);

      // Prefer <article> or <main> body if available, stripping boilerplate tags
      const mainMatch = rawHtml.match(/<(?:article|main)[^>]*>([\s\S]*?)<\/(?:article|main)>/i);
      const bodySource = mainMatch ? mainMatch[1] : rawHtml;

      const cleaned = bodySource
        .replace(/<(?:script|style|nav|header|footer|aside|noscript|svg)[\s\S]*?<\/(?:script|style|nav|header|footer|aside|noscript|svg)>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      excerpt = cleaned.slice(0, 520);
    }

    const result = {
      url: target,
      canonicalUrl,
      domain,
      reachable,
      status,
      title,
      publishedDate,
      excerpt,
      verificationStatus: excerpt ? "content_extracted" : reachable ? "source_reachable" : "unverified",
      checkedAt,
    };

    sourceCache.set(target, { ts: Date.now(), data: result });
    return result;
  } catch (err) {
    if (isCancellationError(err)) throw err;
    return {
      url: target,
      canonicalUrl: target,
      domain: "",
      reachable: false,
      status: 0,
      title: "",
      publishedDate: "",
      excerpt: "",
      verificationStatus: "unverified",
      error: err.message,
      checkedAt,
    };
  }
}
