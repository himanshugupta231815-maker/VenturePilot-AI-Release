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

  return fetch(apiUrl(path), {
    ...options,
    headers,
    credentials: "include",
  });
}
