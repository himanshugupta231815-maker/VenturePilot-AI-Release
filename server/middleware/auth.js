import crypto from "node:crypto";
import { queryOne, execute, insertAndGetId, sha256 } from "../db.js";

const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString("hex");

export function getJwtSecret() {
  const configured = process.env.JWT_SECRET_KEY || "";
  if (process.env.NODE_ENV === "production") {
    if (configured.length < 32) {
      throw new Error("FATAL: JWT_SECRET_KEY must be at least 32 characters in production.");
    }
    return configured;
  }
  return configured.length >= 16 ? configured : EPHEMERAL_DEV_SECRET;
}

const SECRET = getJwtSecret();

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(str) {
  let padded = str.replace(/-/g, "+").replace(/_/g, "/");
  while (padded.length % 4) padded += "=";
  return Buffer.from(padded, "base64").toString("utf8");
}

export function signToken(payload, expiresInSec = 60 * 60 * 24 * 7) {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64UrlEncode(
    JSON.stringify({
      ...payload,
      jti: crypto.randomBytes(12).toString("hex"),
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + expiresInSec,
    })
  );
  const sig = crypto
    .createHmac("sha256", SECRET)
    .update(`${header}.${body}`)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  return `${header}.${body}.${sig}`;
}

export function verifyToken(token) {
  try {
    const parts = String(token || "").split(".");
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expectedSig = crypto
      .createHmac("sha256", SECRET)
      .update(`${header}.${body}`)
      .digest("base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
    if (sig.length !== expectedSig.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
    const payload = JSON.parse(base64UrlDecode(body));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function createUserSession(userId, email) {
  const token = signToken({ sub: userId, email });
  const tokenHash = sha256(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
  await insertAndGetId(
    `INSERT INTO sessions (user_id, token_hash, expires_at, revoked_at, created_at)
     VALUES (?, ?, ?, '', ?)`,
    [userId, tokenHash, expiresAt, now.toISOString()]
  );
  return { token, expiresAt };
}

export async function revokeSession(token) {
  if (!token) return;
  await execute("UPDATE sessions SET revoked_at = ? WHERE token_hash = ?", [
    new Date().toISOString(),
    sha256(token),
  ]);
}

export function extractRequestToken(req) {
  if (req.cookies?.vp_session) {
    return { token: String(req.cookies.vp_session), viaCookie: true };
  }
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    return { token: authHeader.slice(7).trim(), viaCookie: false };
  }
  return { token: null, viaCookie: false };
}

export async function optionalAuth(req, _res, next) {
  try {
    const { token, viaCookie } = extractRequestToken(req);
    if (token) {
      const payload = verifyToken(token);
      if (payload?.sub) {
        const session = await queryOne(
          "SELECT * FROM sessions WHERE token_hash = ? AND revoked_at = ''",
          [sha256(token)]
        );
        if (session && new Date(session.expires_at).getTime() > Date.now()) {
          const user = await queryOne(
            "SELECT id, email, name, created_at FROM users WHERE id = ?",
            [payload.sub]
          );
          if (user) {
            req.user = user;
            req.authToken = token;
            req.authViaCookie = viaCookie;
          }
        }
      }
    }
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireAuth(req, res, next) {
  await optionalAuth(req, res, (err) => {
    if (err) return next(err);
    if (!req.user) {
      return res.status(401).json({ error: "Authentication required. Please sign in." });
    }
    const isStateChanging = !["GET", "HEAD", "OPTIONS"].includes(req.method);
    if (isStateChanging && req.authViaCookie) {
      const csrfCookie = req.cookies?.vp_csrf;
      const csrfHeader = req.headers["x-csrf-token"];
      if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
        return res.status(403).json({ error: "Invalid CSRF token." });
      }
    }
    next();
  });
}

export async function requireProjectRead(req, res, next) {
  try {
    const project = await queryOne("SELECT * FROM projects WHERE slug = ?", [req.params.slug]);
    if (!project) {
      return res.status(404).json({ error: "Project not found." });
    }
    if (project.is_public_demo === 1) {
      req.project = project;
      return next();
    }
    if (!req.user || Number(project.user_id) !== Number(req.user.id)) {
      return res.status(403).json({ error: "You do not have permission to access this project." });
    }
    req.project = project;
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireProjectOwner(req, res, next) {
  try {
    const project = await queryOne("SELECT * FROM projects WHERE slug = ?", [req.params.slug]);
    if (!project) {
      return res.status(404).json({ error: "Project not found." });
    }
    if (project.is_public_demo === 1) {
      return res.status(403).json({
        error: "Public demonstration projects are read-only. Create your own project to edit or run research.",
      });
    }
    if (!req.user || Number(project.user_id) !== Number(req.user.id)) {
      return res.status(403).json({ error: "You do not own this startup project." });
    }
    req.project = project;
    next();
  } catch (err) {
    next(err);
  }
}
