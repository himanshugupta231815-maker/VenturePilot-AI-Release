import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Lock, LogOut, UserCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export function AuthPage() {
  const { user, login, register, logout } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState("login"); // 'login' | 'register' | 'forgot' | 'reset'
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email, password);
        navigate("/contact");
      } else if (mode === "register") {
        await register(name, email, password);
        navigate("/contact");
      } else if (mode === "forgot") {
        const res = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to request reset.");
        setMessage(
          data.resetTokenForDev
            ? `${data.message} Dev Token: ${data.resetTokenForDev}`
            : data.message
        );
        if (data.resetTokenForDev) setResetToken(data.resetTokenForDev);
        setMode("reset");
      } else if (mode === "reset") {
        const res = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: resetToken, newPassword }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to reset password.");
        setMessage(data.message);
        setMode("login");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="page-wrapper"
      style={{
        minHeight: "100vh",
        backgroundColor: "#529dff",
        paddingTop: 148,
        paddingBottom: 80,
        display: "flex",
        alignItems: "center",
      }}
    >
      <div className="section-container" style={{ maxWidth: 560, width: "100%" }}>
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          style={{
            backgroundColor: "#ffffff",
            borderRadius: 24,
            padding: 36,
            display: "flex",
            flexDirection: "column",
            gap: 20,
          }}
        >
          {user ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: "50%",
                    backgroundColor: "#53c690",
                    color: "#133324",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <UserCheck size={22} />
                </div>
                <div>
                  <h1 className="type-h4" style={{ color: "#030f2e", fontSize: 28 }}>
                    {user.name}
                  </h1>
                  <p className="type-small" style={{ color: "#596078" }}>
                    {user.email}
                  </p>
                </div>
              </div>

              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => navigate("/contact")}
                  className="type-nav"
                  style={{
                    backgroundColor: "#030f2e",
                    color: "#ffffff",
                    padding: "12px 22px",
                    borderRadius: 999,
                    cursor: "pointer",
                  }}
                >
                  Launch New Validation
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/works")}
                  className="type-nav"
                  style={{
                    backgroundColor: "#f1f2f3",
                    color: "#030f2e",
                    padding: "12px 22px",
                    borderRadius: 999,
                    cursor: "pointer",
                  }}
                >
                  My Ventures
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="type-nav"
                  style={{
                    backgroundColor: "#ff7373",
                    color: "#331313",
                    padding: "12px 22px",
                    borderRadius: 999,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <LogOut size={16} /> Log Out
                </button>
              </div>
            </>
          ) : (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <h1 className="type-h4" style={{ color: "#030f2e", fontSize: 32 }}>
                  {mode === "login"
                    ? "Founder Sign In"
                    : mode === "register"
                    ? "Create Account"
                    : mode === "forgot"
                    ? "Forgot Password"
                    : "Reset Password"}
                </h1>
                <Lock size={22} color="#030f2e" />
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {["login", "register", "forgot"].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMode(m);
                      setError("");
                      setMessage("");
                    }}
                    className="type-small"
                    style={{
                      padding: "8px 14px",
                      borderRadius: 999,
                      cursor: "pointer",
                      fontWeight: 700,
                      backgroundColor: mode === m ? "#030f2e" : "#f1f2f3",
                      color: mode === m ? "#ffffff" : "#030f2e",
                    }}
                  >
                    {m === "login" ? "Sign In" : m === "register" ? "Sign Up" : "Forgot Password"}
                  </button>
                ))}
              </div>

              {error && (
                <div className="type-small" style={{ backgroundColor: "#ff7373", color: "#331313", padding: 12, borderRadius: 12, fontWeight: 600 }}>
                  {error}
                </div>
              )}
              {message && (
                <div className="type-small" style={{ backgroundColor: "#53c690", color: "#133324", padding: 12, borderRadius: 12, fontWeight: 600 }}>
                  {message}
                </div>
              )}

              <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {mode === "register" && (
                  <input
                    type="text"
                    required
                    placeholder="Full Name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    style={{ backgroundColor: "#f1f2f3", border: "none", borderRadius: 12, padding: "12px 14px", fontSize: 15 }}
                  />
                )}

                {(mode === "login" || mode === "register" || mode === "forgot") && (
                  <input
                    type="email"
                    required
                    placeholder="founder@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    style={{ backgroundColor: "#f1f2f3", border: "none", borderRadius: 12, padding: "12px 14px", fontSize: 15 }}
                  />
                )}

                {(mode === "login" || mode === "register") && (
                  <input
                    type="password"
                    required
                    placeholder="Password (6+ characters)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    style={{ backgroundColor: "#f1f2f3", border: "none", borderRadius: 12, padding: "12px 14px", fontSize: 15 }}
                  />
                )}

                {mode === "reset" && (
                  <>
                    <input
                      type="text"
                      required
                      placeholder="Reset Token"
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      style={{ backgroundColor: "#f1f2f3", border: "none", borderRadius: 12, padding: "12px 14px", fontSize: 15 }}
                    />
                    <input
                      type="password"
                      required
                      placeholder="New Password (6+ characters)"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      style={{ backgroundColor: "#f1f2f3", border: "none", borderRadius: 12, padding: "12px 14px", fontSize: 15 }}
                    />
                  </>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="type-nav"
                  style={{
                    backgroundColor: "#030f2e",
                    color: "#ffffff",
                    padding: "14px 24px",
                    borderRadius: 999,
                    cursor: "pointer",
                    marginTop: 4,
                  }}
                >
                  {submitting
                    ? "Please wait..."
                    : mode === "login"
                    ? "Sign In"
                    : mode === "register"
                    ? "Create Account"
                    : mode === "forgot"
                    ? "Send Reset Token"
                    : "Update Password"}
                </button>
              </form>

              <p className="type-small" style={{ color: "#596078" }}>
                Demo founder account: <code>founder@venturepilot.ai</code> / <code>VenturePilot2026!</code>
              </p>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}
