import crypto from "node:crypto";
import express from "express";
import { db, hashPassword, verifyPassword } from "../db.js";
import { requireAuth, signToken } from "../middleware/auth.js";

const router = express.Router();

router.post("/register", (req, res) => {
  const { name, email, password } = req.body || {};
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanName = String(name || "").trim();

  if (!cleanName || !cleanEmail || !password || String(password).length < 6) {
    return res.status(400).json({
      error: "Name, valid email, and password (at least 6 characters) are required.",
    });
  }

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(cleanEmail);
  if (existing) {
    return res.status(409).json({ error: "An account with this email already exists." });
  }

  const now = new Date().toISOString();
  const result = db
    .prepare("INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)")
    .run(cleanEmail, cleanName, hashPassword(password), now);

  const user = { id: result.lastInsertRowid, email: cleanEmail, name: cleanName, created_at: now };
  const token = signToken({ sub: user.id, email: user.email });
  res.status(201).json({ user, token });
});

router.post("/login", (req, res) => {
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
  const token = signToken({ sub: user.id, email: user.email });
  res.json({ user, token });
});

router.post("/logout", (_req, res) => {
  res.json({ ok: true });
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.post("/forgot-password", (req, res) => {
  const cleanEmail = String(req.body?.email || "").trim().toLowerCase();
  const user = db.prepare("SELECT id FROM users WHERE email = ?").get(cleanEmail);
  if (!user) {
    return res.json({
      ok: true,
      message: "If an account exists for that email, a reset token has been generated.",
    });
  }

  const resetToken = crypto.randomBytes(16).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  db.prepare("UPDATE users SET reset_token = ?, reset_expires_at = ? WHERE id = ?").run(
    resetToken,
    expiresAt,
    user.id
  );

  res.json({
    ok: true,
    message: "Password reset token generated (valid for 30 minutes).",
    resetTokenForDev: process.env.NODE_ENV === "production" ? undefined : resetToken,
  });
});

router.post("/reset-password", (req, res) => {
  const { token, newPassword } = req.body || {};
  if (!token || !newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ error: "Valid reset token and new password (6+ chars) required." });
  }

  const user = db.prepare("SELECT * FROM users WHERE reset_token = ?").get(String(token).trim());
  if (!user || !user.reset_expires_at || user.reset_expires_at < new Date().toISOString()) {
    return res.status(400).json({ error: "Invalid or expired reset token." });
  }

  db.prepare(
    "UPDATE users SET password_hash = ?, reset_token = '', reset_expires_at = '' WHERE id = ?"
  ).run(hashPassword(newPassword), user.id);

  res.json({ ok: true, message: "Password updated successfully. You can now log in." });
});

export default router;
