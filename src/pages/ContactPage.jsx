import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Cpu, ShieldCheck, UserCheck, Send } from "lucide-react";
import { CONTACT_PAGE } from "../data/siteData";
import { useAuth } from "../context/AuthContext";

export function ContactPage() {
  const navigate = useNavigate();
  const { user, authHeaders, login } = useAuth();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("B2B SaaS");
  const [geography, setGeography] = useState("Europe");
  const [startupStage, setStartupStage] = useState("Idea");
  const [targetMarket, setTargetMarket] = useState("");
  const [businessModel, setBusinessModel] = useState("");
  const [problemStatement, setProblemStatement] = useState("");
  const [founderNotes, setFounderNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleDemoSignIn = async () => {
    setError("");
    try {
      await login("founder@venturepilot.ai", "VenturePilot2026!");
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!user) {
      setError("Please sign in first (or click Quick Demo Sign-In above) to save and launch your startup project.");
      return;
    }
    if (!title.trim() || !targetMarket.trim() || !problemStatement.trim()) {
      setError("Please fill in startup name, target market, and problem statement.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(),
        },
        body: JSON.stringify({
          title: title.trim(),
          category: category.trim() || "B2B SaaS",
          industry: category.trim() || "B2B SaaS",
          geography: geography.trim() || "Global",
          startup_stage: startupStage,
          target_market: targetMarket.trim(),
          business_model: businessModel.trim(),
          problem_statement: problemStatement.trim(),
          idea_summary: problemStatement.trim(),
          founder_notes: founderNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to launch validation.");
      }
      navigate(`/works/${data.project.slug}`);
    } catch (err) {
      setError(err.message || "Network error launching agents.");
      setSubmitting(false);
    }
  };

  return (
    <div
      className="page-wrapper"
      style={{
        minHeight: "100vh",
        backgroundColor: "#529dff",
        paddingTop: 120,
        paddingBottom: 32,
        display: "flex",
        alignItems: "center",
      }}
    >
      <div
        className="section-container contact-split-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1.15fr",
          gap: 16,
          alignItems: "stretch",
        }}
      >
        {/* Left Dark Navy Card */}
        <motion.div
          initial={{ opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          style={{
            backgroundColor: "#030f2e",
            borderRadius: 24,
            padding: 48,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            gap: 16,
            minHeight: 540,
            position: "relative",
            overflow: "hidden",
          }}
        >
          <span className="type-hand" style={{ color: "#f8f47c" }}>
            founder intake!
          </span>

          <h1 className="type-h2" style={{ color: "#f8f47c" }}>
            READY TO
          </h1>

          <div
            style={{
              position: "relative",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <motion.img
              src={CONTACT_PAGE.superbSvg}
              alt=""
              className="contact-flank-sticker"
              animate={{ rotate: [-6, 4, -6], y: [0, -5, 0] }}
              transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
              style={{
                position: "absolute",
                left: -120,
                top: -26,
                width: 112,
                height: "auto",
                pointerEvents: "none",
              }}
            />

            <span
              className="type-h2"
              style={{
                backgroundColor: "#ffffff",
                color: "#02091d",
                padding: "4px 26px 0px",
                borderRadius: 20,
                display: "inline-block",
              }}
            >
              VALIDATE?
            </span>

            <motion.img
              src={CONTACT_PAGE.highVibeSvg}
              alt=""
              className="contact-flank-sticker"
              animate={{ rotate: [6, -4, 6], y: [0, 5, 0] }}
              transition={{ duration: 4.2, repeat: Infinity, ease: "easeInOut" }}
              style={{
                position: "absolute",
                right: -112,
                bottom: -24,
                width: 108,
                height: "auto",
                pointerEvents: "none",
              }}
            />
          </div>
        </motion.div>

        {/* Right White Launch Card */}
        <motion.div
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          style={{
            backgroundColor: "#ffffff",
            borderRadius: 24,
            padding: 36,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 20,
          }}
        >
          {/* Header Row */}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <h2 className="type-h4" style={{ color: "#030f2e" }}>
                Launch Validation
              </h2>
              {user ? (
                <Link
                  to="/auth"
                  className="type-small"
                  style={{
                    backgroundColor: "#53c690",
                    color: "#133324",
                    padding: "6px 12px",
                    borderRadius: 999,
                    fontWeight: 700,
                  }}
                >
                  {user.name}
                </Link>
              ) : (
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <button
                    type="button"
                    onClick={handleDemoSignIn}
                    className="type-small"
                    style={{
                      backgroundColor: "#f8f47c",
                      color: "#3d3c00",
                      padding: "6px 12px",
                      borderRadius: 999,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Quick Demo Sign-In
                  </button>
                  <Link
                    to="/auth"
                    className="type-small"
                    style={{
                      backgroundColor: "#f1f2f3",
                      color: "#030f2e",
                      padding: "6px 12px",
                      borderRadius: 999,
                      fontWeight: 700,
                    }}
                  >
                    Sign In / Up
                  </Link>
                </div>
              )}
            </div>

            <div style={{ height: 2, width: "100%", backgroundColor: "#ff742e", borderRadius: 2 }} />
          </div>

          {/* 3 Pipeline Highlights */}
          <div className="contact-info-rows">
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  backgroundColor: "#ff742e",
                  color: "#331608",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Cpu size={20} />
              </div>
              <div>
                <div className="type-small" style={{ color: "#596078" }}>
                  Orchestration
                </div>
                <div className="type-body" style={{ color: "#030f2e", fontSize: 16 }}>
                  Market, Competitor, Customer &amp; Opportunity Agents
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  backgroundColor: "#e5a0fa",
                  color: "#26132b",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <ShieldCheck size={20} />
              </div>
              <div>
                <div className="type-small" style={{ color: "#596078" }}>
                  Evidence Policy
                </div>
                <div className="type-body" style={{ color: "#030f2e", fontSize: 16 }}>
                  Live source URL verification &amp; unverified claim flags
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  backgroundColor: "#53c690",
                  color: "#133324",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <UserCheck size={20} />
              </div>
              <div>
                <div className="type-small" style={{ color: "#596078" }}>
                  Human Judgment
                </div>
                <div className="type-body" style={{ color: "#030f2e", fontSize: 16 }}>
                  Mandatory founder approval before finalizing report
                </div>
              </div>
            </div>
          </div>

          {error && (
            <div
              className="type-small"
              style={{
                backgroundColor: "#ff7373",
                color: "#331313",
                padding: "10px 14px",
                borderRadius: 12,
                fontWeight: 600,
              }}
            >
              {error}
            </div>
          )}

          {/* Startup Idea Form + Tall Vertical Blue Submit Button */}
          <form
            onSubmit={handleSubmit}
            className="contact-form-grid"
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 84px",
              gap: 12,
              alignItems: "stretch",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span className="type-small" style={{ color: "#596078", fontWeight: 600 }}>
                    Startup Name *
                  </span>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. ColdChain Guard"
                    style={{
                      backgroundColor: "#f1f2f3",
                      color: "#030f2e",
                      border: "none",
                      borderRadius: 12,
                      padding: "12px 14px",
                      fontFamily: "var(--font-sans)",
                      fontSize: 15,
                      outline: "none",
                    }}
                  />
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span className="type-small" style={{ color: "#596078", fontWeight: 600 }}>
                    Category
                  </span>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="e.g. HealthTech / FinTech"
                    style={{
                      backgroundColor: "#f1f2f3",
                      color: "#030f2e",
                      border: "none",
                      borderRadius: 12,
                      padding: "12px 14px",
                      fontFamily: "var(--font-sans)",
                      fontSize: 15,
                      outline: "none",
                    }}
                  />
                </label>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span className="type-small" style={{ color: "#596078", fontWeight: 600 }}>
                    Geography
                  </span>
                  <input
                    type="text"
                    value={geography}
                    onChange={(e) => setGeography(e.target.value)}
                    placeholder="e.g. Europe / North America"
                    style={{
                      backgroundColor: "#f1f2f3",
                      color: "#030f2e",
                      border: "none",
                      borderRadius: 12,
                      padding: "12px 14px",
                      fontFamily: "var(--font-sans)",
                      fontSize: 15,
                      outline: "none",
                    }}
                  />
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span className="type-small" style={{ color: "#596078", fontWeight: 600 }}>
                    Startup Stage
                  </span>
                  <select
                    value={startupStage}
                    onChange={(e) => setStartupStage(e.target.value)}
                    style={{
                      backgroundColor: "#f1f2f3",
                      color: "#030f2e",
                      border: "none",
                      borderRadius: 12,
                      padding: "12px 14px",
                      fontFamily: "var(--font-sans)",
                      fontSize: 15,
                      outline: "none",
                    }}
                  >
                    <option value="Idea">Idea</option>
                    <option value="Prototype">Prototype</option>
                    <option value="MVP / Pilot">MVP / Pilot</option>
                    <option value="Early Revenue">Early Revenue</option>
                  </select>
                </label>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span className="type-small" style={{ color: "#596078", fontWeight: 600 }}>
                    Target Market / Customers *
                  </span>
                  <input
                    type="text"
                    required
                    value={targetMarket}
                    onChange={(e) => setTargetMarket(e.target.value)}
                    placeholder="e.g. Independent pharmacies"
                    style={{
                      backgroundColor: "#f1f2f3",
                      color: "#030f2e",
                      border: "none",
                      borderRadius: 12,
                      padding: "12px 14px",
                      fontFamily: "var(--font-sans)",
                      fontSize: 15,
                      outline: "none",
                    }}
                  />
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span className="type-small" style={{ color: "#596078", fontWeight: 600 }}>
                    Business Model
                  </span>
                  <input
                    type="text"
                    value={businessModel}
                    onChange={(e) => setBusinessModel(e.target.value)}
                    placeholder="e.g. EUR 49/mo B2B SaaS"
                    style={{
                      backgroundColor: "#f1f2f3",
                      color: "#030f2e",
                      border: "none",
                      borderRadius: 12,
                      padding: "12px 14px",
                      fontFamily: "var(--font-sans)",
                      fontSize: 15,
                      outline: "none",
                    }}
                  />
                </label>
              </div>

              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span className="type-small" style={{ color: "#596078", fontWeight: 600 }}>
                  Problem Statement &amp; Idea *
                </span>
                <textarea
                  required
                  rows={3}
                  value={problemStatement}
                  onChange={(e) => setProblemStatement(e.target.value)}
                  placeholder="Describe the customer problem and your proposed solution..."
                  style={{
                    backgroundColor: "#f1f2f3",
                    color: "#030f2e",
                    border: "none",
                    borderRadius: 12,
                    padding: "12px 14px",
                    fontFamily: "var(--font-sans)",
                    fontSize: 15,
                    resize: "vertical",
                    outline: "none",
                  }}
                />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span className="type-small" style={{ color: "#596078", fontWeight: 600 }}>
                  Optional Founder Notes / Known Competitors
                </span>
                <input
                  type="text"
                  value={founderNotes}
                  onChange={(e) => setFounderNotes(e.target.value)}
                  placeholder="e.g. Interviewed 3 clinics; currently using paper logs"
                  style={{
                    backgroundColor: "#f1f2f3",
                    color: "#030f2e",
                    border: "none",
                    borderRadius: 12,
                    padding: "12px 14px",
                    fontFamily: "var(--font-sans)",
                    fontSize: 15,
                    outline: "none",
                  }}
                />
              </label>
            </div>

            <motion.button
              type="submit"
              disabled={submitting}
              whileHover={{ scale: submitting ? 1 : 1.03 }}
              whileTap={{ scale: submitting ? 1 : 0.97 }}
              aria-label="Launch Multi-Agent Research"
              style={{
                backgroundColor: "#529dff",
                color: "#030f2e",
                borderRadius: 16,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                cursor: submitting ? "wait" : "pointer",
                opacity: submitting ? 0.7 : 1,
                fontFamily: "var(--font-sans)",
                fontWeight: 700,
                fontSize: 13,
              }}
            >
              <Send size={22} />
              <span>{submitting ? "Running" : "Launch"}</span>
            </motion.button>
          </form>
        </motion.div>
      </div>

      <style>{`
        .contact-info-rows {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        @media (max-width: 960px) {
          .contact-split-grid {
            grid-template-columns: 1fr !important;
          }
          .contact-flank-sticker {
            display: none !important;
          }
        }
        @media (max-width: 600px) {
          .contact-form-grid {
            grid-template-columns: 1fr !important;
          }
          .contact-form-grid button[type="submit"] {
            height: 54px;
            flex-direction: row;
          }
        }
      `}</style>
    </div>
  );
}
