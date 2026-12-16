import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { RollingButton } from "../components/RollingButton";
import { CtaBanner } from "../components/CtaBanner";
import { useAuth } from "../context/AuthContext";

const STATUS_BADGE = {
  approved: { bg: "#53c690", text: "#133324", label: "APPROVED" },
  rejected: { bg: "#ff7373", text: "#331313", label: "REJECTED" },
  revision_requested: { bg: "#f8f47c", text: "#3d3c00", label: "REVISION REQUESTED" },
  awaiting_review: { bg: "#529dff", text: "#030f2e", label: "AWAITING HUMAN REVIEW" },
  researching: { bg: "#e5a0fa", text: "#26132b", label: "AGENTS RUNNING" },
  queued: { bg: "#b196ff", text: "#201a33", label: "QUEUED" },
};

export function WorksPage() {
  const { user, authHeaders, token } = useAuth();
  const [projects, setProjects] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const headers = authHeaders();
    Promise.all([
      fetch("/api/projects", { headers }).then((r) => {
        if (!r.ok) throw new Error("Failed to load validation projects.");
        return r.json();
      }),
      fetch("/api/analytics", { headers }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([projData, analyticsData]) => {
        setProjects(projData.projects || []);
        setSummary(analyticsData);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Could not connect to backend.");
        setLoading(false);
      });
  }, [token]);

  return (
    <div style={{ backgroundColor: "#ffffff", paddingTop: 148 }}>
      <section className="page-wrapper" style={{ paddingBottom: 80 }}>
        <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 40 }}>
          {/* Header */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
            <h1 className="type-h2" style={{ color: "#02091d" }}>
              OUR VENTURES
            </h1>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <RollingButton to="/auth" variant="outline">
                {user ? user.name : "Sign In"}
              </RollingButton>
              <RollingButton to="/contact" variant="primary">
                New Validation
              </RollingButton>
              <motion.div
                animate={{ y: [0, 6, 0] }}
                transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                className="type-small"
                style={{
                  padding: "10px 18px",
                  borderRadius: 999,
                  border: "1px solid #d3d5d9",
                  color: "#596078",
                  fontWeight: 600,
                }}
              >
                Scroll Down
              </motion.div>
            </div>
          </div>

          {/* Live Founder Dashboard Strip */}
          {summary && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
              <div style={{ backgroundColor: "#529dff", color: "#030f2e", borderRadius: 20, padding: 20 }}>
                <div className="type-h4" style={{ fontSize: 32 }}>{summary.totalProjects}</div>
                <div className="type-small" style={{ fontWeight: 700 }}>Total Ventures</div>
              </div>
              <div style={{ backgroundColor: "#e5a0fa", color: "#26132b", borderRadius: 20, padding: 20 }}>
                <div className="type-h4" style={{ fontSize: 32 }}>{summary.runningCount ?? 0}</div>
                <div className="type-small" style={{ fontWeight: 700 }}>Agents Running</div>
              </div>
              <div style={{ backgroundColor: "#f8f47c", color: "#3d3c00", borderRadius: 20, padding: 20 }}>
                <div className="type-h4" style={{ fontSize: 32 }}>{summary.awaitingCount}</div>
                <div className="type-small" style={{ fontWeight: 700 }}>Pending Approval</div>
              </div>
              <div style={{ backgroundColor: "#53c690", color: "#133324", borderRadius: 20, padding: 20 }}>
                <div className="type-h4" style={{ fontSize: 32 }}>{summary.approvedCount}</div>
                <div className="type-small" style={{ fontWeight: 700 }}>Approved Reports</div>
              </div>
            </div>
          )}

          {loading && (
            <div className="type-body" style={{ color: "#596078", padding: "32px 0" }}>
              Loading startup validation projects...
            </div>
          )}

          {error && (
            <div
              className="type-body"
              style={{ backgroundColor: "#ff7373", color: "#331313", borderRadius: 20, padding: 24 }}
            >
              {error}
            </div>
          )}

          {/* Interactive Project Rows */}
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            {projects.map((project, idx) => {
              const badge = STATUS_BADGE[project.status] || STATUS_BADGE.awaiting_review;
              const sec = project.measured_duration_ms
                ? `${(project.measured_duration_ms / 1000).toFixed(1)}s`
                : "Running";

              return (
                <motion.article
                  key={project.slug}
                  initial={{ opacity: 0, y: 32 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.55, delay: idx * 0.04, ease: [0.22, 1, 0.36, 1] }}
                  className="works-row-card"
                  style={{
                    backgroundColor: "#f1f2f3",
                    borderRadius: 24,
                    padding: 36,
                    display: "grid",
                    gridTemplateColumns: "1.1fr 379px",
                    gap: 36,
                    alignItems: "center",
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: 18, alignItems: "flex-start" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                      <span
                        className="type-small"
                        style={{
                          backgroundColor: badge.bg,
                          color: badge.text,
                          padding: "6px 14px",
                          borderRadius: 999,
                          fontWeight: 700,
                        }}
                      >
                        {badge.label}
                      </span>
                      <span style={{ color: "#9a9da6" }}>|</span>
                      <span className="type-body" style={{ color: "#596078" }}>
                        {project.category}
                      </span>
                      <span style={{ color: "#9a9da6" }}>|</span>
                      <span className="type-small" style={{ color: "#596078", fontFamily: "var(--font-mono)" }}>
                        AI Run: {sec}
                      </span>
                    </div>

                    <h2 className="type-h4" style={{ color: "#030f2e", fontSize: 48 }}>
                      {project.title}
                    </h2>

                    <p className="type-body" style={{ color: "#596078", maxWidth: 560 }}>
                      {project.problem_statement}
                    </p>

                    <div style={{ marginTop: 8 }}>
                      <RollingButton to={`/works/${project.slug}`} variant="primary">
                        Open Workspace
                      </RollingButton>
                    </div>
                  </div>

                  <motion.div
                    whileHover={{ scale: 1.03 }}
                    transition={{ duration: 0.3 }}
                    style={{
                      width: "100%",
                      height: 408,
                      borderRadius: 20,
                      overflow: "hidden",
                      backgroundColor: "#ffffff",
                    }}
                  >
                    <img
                      src={project.cover_image || "/images/agent-market.svg"}
                      alt={project.title}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  </motion.div>
                </motion.article>
              );
            })}
          </div>
        </div>
      </section>

      <CtaBanner />

      <style>{`
        @media (max-width: 960px) {
          .works-row-card {
            grid-template-columns: 1fr !important;
            padding: 24px !important;
          }
        }
      `}</style>
    </div>
  );
}
