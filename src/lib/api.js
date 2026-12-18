const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export function getCsrfToken() {
  const match = document.cookie.match(/(?:^|;\s*)vp_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

export function apiUrl(path) {
  return `${API_BASE}${path}`;
}

export async function apiFetch(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { ...(options.headers || {}) };

  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const csrf = getCsrfToken();
    if (csrf) headers["X-CSRF-Token"] = csrf;
  }

  const timeout = path.startsWith("/api/auth/") ? AbortSignal.timeout(30000) : null;
  const signal = timeout && options.signal ? AbortSignal.any([timeout, options.signal]) : timeout || options.signal;
  try {
    return await fetch(apiUrl(path), {
      ...options,
      headers,
      signal,
      credentials: "include",
    });
  } catch (err) {
    if (timeout?.aborted) throw new Error("Sign-in is taking longer than expected. Please try again.");
    throw err;
  }
}
