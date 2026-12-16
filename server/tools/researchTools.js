/**
 * Real, zero-cost research tools for VenturePilot AI agents.
 * Every tool executes live HTTP requests against public APIs and verifies URLs.
 * No fake statistics, sources, or simulated results are ever generated.
 */

const FETCH_TIMEOUT_MS = 5000;

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "User-Agent": "VenturePilotAI-Hackathon-ResearchBot/1.0",
        Accept: "application/json, text/html;q=0.9",
        ...(options.headers || {}),
      },
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export async function searchWikipedia(query) {
  const q = String(query || "").trim();
  if (!q) return { tool: "wikipedia_search", query: q, results: [], error: "Empty query" };

  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      q
    )}&srlimit=4&format=json&utf8=1`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) {
      return { tool: "wikipedia_search", query: q, results: [], error: `HTTP ${res.status}` };
    }
    const json = await res.json();
    const hits = json?.query?.search || [];
    const results = hits.map((h) => ({
      title: h.title,
      snippet: String(h.snippet || "").replace(/<[^>]+>/g, ""),
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, "_"))}`,
      sourceName: "Wikipedia",
      publishedDate: h.timestamp ? h.timestamp.slice(0, 10) : "",
    }));
    return { tool: "wikipedia_search", query: q, results };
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
    const res = await fetchWithTimeout(url);
    if (!res.ok) {
      return { tool: "duckduckgo_search", query: q, results: [], error: `HTTP ${res.status}` };
    }
    const json = await res.json();
    const results = [];

    if (json.AbstractText && json.AbstractURL) {
      results.push({
        title: json.Heading || q,
        snippet: json.AbstractText,
        url: json.AbstractURL,
        sourceName: json.AbstractSource || "DuckDuckGo Instant Answer",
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
          sourceName: "DuckDuckGo Related",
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
    const res = await fetchWithTimeout(url);
    if (!res.ok) {
      return { tool: "hn_algolia_search", query: q, results: [], error: `HTTP ${res.status}` };
    }
    const json = await res.json();
    const hits = Array.isArray(json.hits) ? json.hits : [];
    const results = hits
      .filter((h) => h.title)
      .map((h) => ({
        title: h.title,
        snippet: `Hacker News discussion (${h.points || 0} points, ${h.num_comments || 0} comments)`,
        url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
        sourceName: "Hacker News",
        publishedDate: h.created_at ? h.created_at.slice(0, 10) : "",
      }));
    return { tool: "hn_algolia_search", query: q, results };
  } catch (err) {
    return { tool: "hn_algolia_search", query: q, results: [], error: err.message };
  }
}

export async function verifyUrl(url) {
  const target = String(url || "").trim();
  const checkedAt = new Date().toISOString();
  if (!target || !/^https?:\/\//i.test(target)) {
    return { url: target, reachable: false, status: 0, title: "", publishedDate: "", checkedAt };
  }

  try {
    const res = await fetchWithTimeout(target, { method: "GET" });
    const status = res.status;
    const reachable = status >= 200 && status < 400;
    let title = "";
    let publishedDate = "";

    const contentType = res.headers.get("content-type") || "";
    if (reachable && contentType.includes("text/html")) {
      const html = (await res.text()).slice(0, 12000);
      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      if (titleMatch) title = titleMatch[1].trim().slice(0, 140);
      const dateMatch = html.match(
        /property=["']article:published_time["']\s+content=["']([^"']+)["']/i
      );
      if (dateMatch) publishedDate = dateMatch[1].slice(0, 10);
    }

    return { url: target, reachable, status, title, publishedDate, checkedAt };
  } catch {
    return { url: target, reachable: false, status: 0, title: "", publishedDate: "", checkedAt };
  }
}
