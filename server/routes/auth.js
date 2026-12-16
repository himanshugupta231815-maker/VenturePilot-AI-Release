import crypto from "node:crypto";
import express from "express";
import rateLimit from "express-rate-limit";
import { db, hashPassword, verifyPassword, sha256 } from "../db.js";
import {
  createUserSession,
  extractRequestToken,
  requireAuth,
  revokeSession,
} from "../middleware/auth.js";
import { isSmtpConfigured, sendPasswordResetEmail } from "../services/emailService.js";

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many authentication attempts. Please wait 15 minutes." },
});

function setSessionCookies(res, token) {
  const isProd = process.env.NODE_ENV === "production";
  const csrfToken = crypto.randomBytes(24).toString("hex");
  res.cookie("vp_session", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });
  res.cookie("vp_csrf", csrfToken, {
    httpOnly: false,
    sameSite: "lax",
    secure: isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });
  return csrfToken;
}

router.post("/register", authLimiter, (req, res) => {
  const { name, email, password } = req.body || {};
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanName = String(name || "").trim();

  if (
    !cleanName ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
    !password ||
    String(password).length < 8
  ) {
    return res.status(400).json({
      error: "Name, valid email, and password (at least 8 characters) are required.",
    });
  }

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(cleanEmail);
  if (existing) {
    return res.status(409).json({ error: "Unable to create account with those details." });
  }

  const now = new Date().toISOString();
  const result = db
    .prepare("INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)")
    .run(cleanEmail, cleanName, hashPassword(password), now);

  const user = { id: result.lastInsertRowid, email: cleanEmail, name: cleanName, created_at: now };
  const { token } = createUserSession(user.id, user.email);
  const csrfToken = setSessionCookies(res, token);

  res.status(201).json({ user, token, csrfToken });
});

router.post("/login", authLimiter, (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || "").trim().toLowerCase();
  const userRow = db.prepare("SELECT * FROM users WHERE email = ?").get(cleanEmail);

  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    return res.status(401).json({ error: "Invalid email or password." });
  }

  const user = {
    id: userRow.id,
    email: userRow.email,
    name: userRow.name,
    created_at: userRow.created_at,
  };
  const { token } = createUserSession(user.id, user.email);
  const csrfToken = setSessionCookies(res, token);

  res.json({ user, token, csrfToken });
});

router.post("/logout", (req, res) => {
  const { token } = extractRequestToken(req);
  if (token) revokeSession(token);
  res.clearCookie("vp_session", { path: "/" });
  res.clearCookie("vp_csrf", { path: "/" });
  res.json({ ok: true });
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.post("/forgot-password", authLimiter, async (req, res) => {
  if (!isSmtpConfigured()) {
    return res.status(503).json({
      error:
        "Password recovery email service is not configured (SMTP_HOST/SMTP_USER/SMTP_PASSWORD/SMTP_FROM required).",
    });
  }

  const cleanEmail = String(req.body?.email || "").trim().toLowerCase();
  const user = db.prepare("SELECT id, email FROM users WHERE email = ?").get(cleanEmail);

  if (user) {
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = sha256(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();

    db.prepare(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, used_at, created_at)
       VALUES (?, ?, ?, '', ?)`
    ).run(user.id, tokenHash, expiresAt, now.toISOString());

    const frontendUrl = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
    const resetUrl = `${frontendUrl}/auth?resetToken=${encodeURIComponent(rawToken)}`;
    try {
      await sendPasswordResetEmail({ to: user.email, resetUrl });
    } catch (err) {
      console.error("SMTP reset email error:", err.message);
    }
  }

  res.json({
    ok: true,
    message: "If an account exists for that email, a password reset link has been sent.",
  });
});

router.post("/reset-password", authLimiter, (req, res) => {
  const { token, newPassword } = req.body || {};
  if (!token || !newPassword || String(newPassword).length < 8) {
    return res.status(400).json({
      error: "Valid reset token and new password (at least 8 characters) are required.",
    });
  }

  const tokenHash = sha256(String(token).trim());
  const row = db
    .prepare("SELECT * FROM password_reset_tokens WHERE token_hash = ?")
    .get(tokenHash);

  const nowIso = new Date().toISOString();
  if (!row || row.used_at !== "" || row.expires_at < nowIso) {
    return res.status(400).json({ error: "Invalid or expired reset token." });
  }

  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
    hashPassword(newPassword),
    row.user_id
  );
  db.prepare("UPDATE password_reset_tokens SET used_at = ? WHERE id = ?").run(nowIso, row.id);
  db.prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at = ''").run(
    nowIso,
    row.user_id
  );

  res.json({ ok: true, message: "Password updated successfully. Please sign in." });
});

export default router;
