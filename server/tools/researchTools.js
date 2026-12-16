/**
 * Modular, SSRF-Safe Research Engine for VenturePilot AI.
 *
 * Features:
 *  - Modular search provider (Tavily / Serper when SEARCH_API_KEY is set, plus Wikipedia, DuckDuckGo, HN Algolia).
 *  - Strict SSRF protection: blocks localhost, private CIDRs, cloud metadata IPs, non-HTTP schemes, and unsafe redirects.
 *  - Actual webpage content & passage extraction with size caps, timeouts, and in-memory TTL caching.
 *  - Distinct evidence states: retrieved -> source_reachable -> content_extracted -> claim_supported / unverified.
 */

import dns from "node:dns/promises";
import net from "node:net";

const FETCH_TIMEOUT_MS = 5500;
const MAX_HTML_BYTES = 250 * 1024;
const CACHE_TTL_MS = 10 * 60 * 1000;
const sourceCache = new Map();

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
    if (a === 169 && b === 254) return true; // Cloud metadata & link-local
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA
    if (lower.startsWith("fe80")) return true; // Link-local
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
    return { safe: true, url: parsed.toString(), host };
  }

  try {
    const addrs = await dns.lookup(host, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) {
      return { safe: false, reason: `DNS resolved to blocked private/loopback IP for ${host}` };
    }
    return { safe: true, url: parsed.toString(), host };
  } catch {
    return { safe: false, reason: `DNS lookup failed for ${host}` };
  }
}

async function fetchSafeExternal(url, options = {}, maxRedirects = 2) {
  let currentUrl = url;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = await validateExternalUrl(currentUrl);
    if (!check.safe) {
      throw new Error(`SSRF_BLOCKED: ${check.reason}`);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(currentUrl, {
        ...options,
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "VenturePilotAI-ResearchBot/2.0 (+https://venturepilot.ai)",
          Accept: "application/json, text/html;q=0.9",
          ...(options.headers || {}),
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) return res;
        currentUrl = new URL(loc, currentUrl).toString();
        continue;
      }
      return res;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("Too many redirects");
}

export async function searchWikipedia(query) {
  const q = String(query || "").trim();
  if (!q) return { tool: "wikipedia_search", query: q, results: [], error: "Empty query" };

  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      q
    )}&srlimit=4&format=json&utf8=1`;
    const res = await fetchSafeExternal(url);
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
    return { tool: "wikipedia_search", query: q, results: [], error: err.message };
  }
}

export async function searchDuckDuckGo(query) {
  const q = String(query || "").trim();
  if (!q) return { tool: "duckduckgo_search", query: q, results: [], error: "Empty query" };

  try {
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(
      q
    )}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetchSafeExternal(url);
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

    const related = Array.isArray(json.RelatedTopics) ? json.RelatedTopics : [];
    for (const item of related.slice(0, 4)) {
      if (item && item.Text && item.FirstURL) {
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
    return { tool: "duckduckgo_search", query: q, results: [], error: err.message };
  }
}

export async function searchHackerNews(query) {
  const q = String(query || "").trim();
  if (!q) return { tool: "hn_algolia_search", query: q, results: [], error: "Empty query" };

  try {
    const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(
      q
    )}&tags=story&hitsPerPage=4`;
    const res = await fetchSafeExternal(url);
    if (!res.ok) return { tool: "hn_algolia_search", query: q, results: [], error: `HTTP ${res.status}` };
    const json = await res.json();
    const hits = Array.isArray(json.hits) ? json.hits : [];
    return {
      tool: "hn_algolia_search",
      query: q,
      results: hits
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
    return { tool: "hn_algolia_search", query: q, results: [], error: err.message };
  }
}

/**
 * Modular configurable search provider (Tavily / Serper / DuckDuckGo fallback).
 */
export async function searchConfigurableProvider(query) {
  const provider = (process.env.SEARCH_PROVIDER || "auto").toLowerCase();
  const apiKey = process.env.SEARCH_API_KEY || "";
  const maxResults = Math.min(10, Number(process.env.SEARCH_MAX_RESULTS || 6));

  if ((provider === "tavily" || (provider === "auto" && apiKey.startsWith("tvly-"))) && apiKey) {
    try {
      const res = await fetchSafeExternal("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: apiKey,
          query,
          max_results: maxResults,
          include_answer: false,
        }),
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
    } catch {
      // Fall through to supplementary public search
    }
  }

  if (provider === "serper" && apiKey) {
    try {
      const res = await fetchSafeExternal("https://google.serper.dev/search", {
        method: "POST",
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
    } catch {
      // Fall through
    }
  }

  return searchDuckDuckGo(query);
}

/**
 * Extracts real title, publication date, canonical domain, and readable text excerpt
 * from an external webpage with SSRF validation, size cap, and TTL caching.
 */
export async function extractSourceContent(url) {
  const target = String(url || "").trim();
  const checkedAt = new Date().toISOString();

  const cached = sourceCache.get(target);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const res = await fetchSafeExternal(target, { method: "GET" });
    const status = res.status;
    const reachable = status >= 200 && status < 400;
    let title = "";
    let publishedDate = "";
    let excerpt = "";
    let domain = "";

    try {
      domain = new URL(target).hostname;
    } catch {
      domain = "";
    }

    const contentType = res.headers.get("content-type") || "";
    if (reachable && contentType.includes("text/html")) {
      const rawHtml = (await res.text()).slice(0, MAX_HTML_BYTES);
      const titleMatch = rawHtml.match(/<title[^>]*>([^<]+)<\/title>/i);
      if (titleMatch) title = titleMatch[1].trim().slice(0, 160);

      const dateMatch = rawHtml.match(
        /(?:article:published_time|datePublished|name=["']date["'])[^>]*content=["']([^"']+)["']/i
      );
      if (dateMatch) publishedDate = dateMatch[1].slice(0, 10);

      const cleaned = rawHtml
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      excerpt = cleaned.slice(0, 420);
    }

    const result = {
      url: target,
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
    return {
      url: target,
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
