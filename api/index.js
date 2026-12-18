import { app } from "../server/index.js";

export default function handler(req, res) {
  // Vercel rewrites /api/* to this function. Restore the Express route.
  const url = new URL(req.url, "http://localhost");
  const route = url.searchParams.get("__route");
  if (route !== null) {
    url.searchParams.delete("__route");
    req.url = `/api/${route}${url.search}`;
  }
  return app(req, res);
}
