import crypto from "node:crypto";
import express from "express";
import rateLimit from "express-rate-limit";
import { queryOne, execute, insertAndGetId, hashPassword, verifyPassword, sha256 } from "../db.js";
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
  max: 30,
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
}

router.post("/register", authLimiter, async (req, res, next) => {
  try {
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

    const existing = await queryOne("SELECT id FROM users WHERE email = ?", [cleanEmail]);
    if (existing) {
      return res.status(409).json({ error: "Unable to create account with those details." });
    }

    const now = new Date().toISOString();
    const userId = await insertAndGetId(
      "INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)",
      [cleanEmail, cleanName, hashPassword(password), now]
    );

    const user = { id: userId, email: cleanEmail, name: cleanName, created_at: now };
    const { token } = await createUserSession(user.id, user.email);
    setSessionCookies(res, token);

    // Cookie-only session: never expose raw session token in JSON body
    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
});

router.post("/login", authLimiter, async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    const cleanEmail = String(email || "").trim().toLowerCase();
    const userRow = await queryOne("SELECT * FROM users WHERE email = ?", [cleanEmail]);

    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const user = {
      id: userRow.id,
      email: userRow.email,
      name: userRow.name,
      created_at: userRow.created_at,
    };
    const { token } = await createUserSession(user.id, user.email);
    setSessionCookies(res, token);

    res.json({ user });
  } catch (err) {
    next(err);
  }
});

router.post("/logout", async (req, res, next) => {
  try {
    const { token } = extractRequestToken(req);
    if (token) await revokeSession(token);
    res.clearCookie("vp_session", { path: "/" });
    res.clearCookie("vp_csrf", { path: "/" });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.post("/forgot-password", authLimiter, async (req, res, next) => {
  try {
    if (!isSmtpConfigured()) {
      return res.status(503).json({
        error:
          "Password recovery email service is not configured (SMTP_HOST/SMTP_USER/SMTP_PASSWORD/SMTP_FROM required).",
      });
    }

    const cleanEmail = String(req.body?.email || "").trim().toLowerCase();
    const user = await queryOne("SELECT id, email FROM users WHERE email = ?", [cleanEmail]);

    if (user) {
      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = sha256(rawToken);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();

      await execute(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, used_at, created_at)
         VALUES (?, ?, ?, '', ?)`,
        [user.id, tokenHash, expiresAt, now.toISOString()]
      );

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
  } catch (err) {
    next(err);
  }
});

router.post("/reset-password", authLimiter, async (req, res, next) => {
  try {
    const { token, newPassword } = req.body || {};
    if (!token || !newPassword || String(newPassword).length < 8) {
      return res.status(400).json({
        error: "Valid reset token and new password (at least 8 characters) are required.",
      });
    }

    const tokenHash = sha256(String(token).trim());
    const row = await queryOne("SELECT * FROM password_reset_tokens WHERE token_hash = ?", [
      tokenHash,
    ]);

    const nowIso = new Date().toISOString();
    if (!row || row.used_at !== "" || new Date(row.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ error: "Invalid or expired reset token." });
    }

    await execute("UPDATE users SET password_hash = ? WHERE id = ?", [
      hashPassword(newPassword),
      row.user_id,
    ]);
    await execute("UPDATE password_reset_tokens SET used_at = ? WHERE id = ?", [nowIso, row.id]);
    await execute("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at = ''", [
      nowIso,
      row.user_id,
    ]);

    res.json({ ok: true, message: "Password updated successfully. Please sign in." });
  } catch (err) {
    next(err);
  }
});

export default router;
