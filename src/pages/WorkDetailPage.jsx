import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  MessageSquarePlus,
  ShieldAlert,
  Edit3,
  ThumbsUp,
  RotateCcw,
  XCircle,
  Lock,
  Download,
  RefreshCw,
  Upload,
} from "lucide-react";
import { RollingButton } from "../components/RollingButton";
import { CtaBanner } from "../components/CtaBanner";
import { useAuth } from "../context/AuthContext";
import { apiFetch, apiUrl } from "../lib/api";

const AGENT_COLORS = {
  coordinator: { bg: "#e5a0fa", text: "#26132b" },
  market: { bg: "#529dff", text: "#030f2e" },
  competitor: { bg: "#ff742e", text: "#331608" },
  customer: { bg: "#53c690", text: "#133324" },
  opportunity: { bg: "#f8f47c", text: "#3d3c00" },
};

const TABS = [
  { id: "agents", label: "Agent Execution" },
  { id: "market", label: "Market & Competitors" },
  { id: "customer", label: "Customer Discovery" },
  { id: "opportunity", label: "Business Opportunity" },
  { id: "evidence", label: "Evidence Explorer" },
  { id: "review", label: "Human Review & Report" },
];

export function WorkDetailPage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [liveEvents, setLiveEvents] = useState([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("agents");

  // Customer feedback form
  const [fbSegment, setFbSegment] = useState("");
  const [fbRole, setFbRole] = useState("");
  const [fbPain, setFbPain] = useState("");
  const [fbQuote, setFbQuote] = useState("");
  const [fbSubmitting, setFbSubmitting] = useState(false);

  // Finding edit state
  const [editingAgent, setEditingAgent] = useState(null);
  const [editDraft, setEditDraft] = useState("");
  const [actionMsg, setActionMsg] = useState("");

  // HITL review state
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [revisionAgent, setRevisionAgent] = useState("market");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  // Challenge claim state
  const [challengingId, setChallengingId] = useState(null);
  const [challengeNote, setChallengeNote] = useState("");

  const fetchWorkspace = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/projects/${slug}`);
      if (!res.ok) throw new Error("Startup validation project not found.");
      const json = await res.json();
      setData(json);
      setLoading(false);
    } catch (err) {
      setError(err.message || "Failed to load workspace.");
      setLoading(false);
    }
  }, [slug, user]);

  useEffect(() => {
    fetchWorkspace();
  }, [fetchWorkspace]);

  // Resume queued work when an earlier function invocation ended or a user
  // returns to a project created while the background worker was paused.
  const resumable = Boolean(
    data?.onDemandAvailable && user &&
    String(user.id) === String(data?.project?.user_id) &&
    ["queued", "retrying", "running"].includes(data?.jobs?.[0]?.status)
  );
  useEffect(() => {
    if (!resumable) return;
    const resume = () => apiFetch(`/api/research/${slug}/resume`, { method: "POST" }).catch(() => {});
    resume();
    const timer = setInterval(resume, 20000);
    return () => clearInterval(timer);
  }, [resumable, slug]);

  // Real-time SSE progress stream while job is queued or researching
  useEffect(() => {
    const status = data?.project?.status;
    const jobStatus = data?.jobs?.[0]?.status;
    if (!["queued", "researching"].includes(status) &&
        !["queued", "retrying", "running"].includes(jobStatus)) return;

    // A long-lived event stream consumes a function invocation on Vercel.
    if (data?.onDemandAvailable) {
      const poll = setInterval(fetchWorkspace, 8000);
      return () => clearInterval(poll);
    }

    const es = new EventSource(apiUrl(`/api/projects/${slug}/events`), {
      withCredentials: true,
    });
    es.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data);
        setLiveEvents((prev) => [...prev.slice(-15), parsed]);
        fetchWorkspace();
      } catch {
        // Ignore malformed event
      }
    };
    es.addEventListener("done", () => {
      fetchWorkspace();
      es.close();
    });
    const fallbackPoll = setInterval(fetchWorkspace, 2500);
    return () => {
      es.close();
      clearInterval(fallbackPoll);
    };
  }, [data?.project?.status, data?.jobs?.[0]?.status, data?.onDemandAvailable, slug, fetchWorkspace]);

  const handleDownloadPdf = async () => {
    try {
      const res = await apiFetch(`/api/projects/${slug}/report/download`);
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Unable to download PDF.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slug}-validation-report.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionMsg(err.message);
    }
  };

  const handleRetryResearch = async () => {
    const res = await apiFetch(`/api/research/${slug}/retry`, { method: "POST" });
    if (res.ok) {
      setActionMsg("New research run queued in background worker.");
      await fetchWorkspace();
    } else {
      const d = await res.json().catch(() => ({}));
      setActionMsg(d.error || "Sign in to retry research.");
    }
  };

  const handleUploadDocument = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDoc(true);
    try {
      const form = new FormData();
      form.append("document", file);
      const res = await apiFetch(`/api/projects/${slug}/documents`, {
        method: "POST",
        body: form,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Document upload failed.");
      setActionMsg(`Uploaded "${d.document.filename}" (${d.document.extraction_status}). Re-run agents to include it in research.`);
      await fetchWorkspace();
    } catch (err) {
      setActionMsg(err.message);
    } finally {
      setUploadingDoc(false);
      e.target.value = "";
    }
  };

  const handleAddFeedback = async (e) => {
    e.preventDefault();
    if (!fbSegment.trim() || !fbPain.trim() || !fbQuote.trim()) return;
    setFbSubmitting(true);
    try {
      const res = await apiFetch(`/api/projects/${slug}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_type: "founder_interview",
          segment: fbSegment,
          interviewee_role: fbRole || "Customer",
          pain_point: fbPain,
          quote_or_note: fbQuote,
        }),
      });
      if (res.ok) {
        setFbSegment("");
        setFbRole("");
        setFbPain("");
        setFbQuote("");
        setActionMsg("Real customer interview logged to database.");
        await fetchWorkspace();
      }
    } finally {
      setFbSubmitting(false);
    }
  };

  const handleSaveEdit = async (agentKey) => {
    if (!editDraft.trim()) return;
    const res = await apiFetch(`/api/projects/${slug}/findings`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentKey, editedSummary: editDraft }),
    });
    if (res.ok) {
      setEditingAgent(null);
      setActionMsg(`Saved founder edit for ${agentKey} agent.`);
      await fetchWorkspace();
    }
  };

  const handleChallenge = async (evidenceId) => {
    const res = await apiFetch(`/api/projects/${slug}/evidence/${evidenceId}/challenge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note: challengeNote || "Challenged by founder." }),
    });
    if (res.ok) {
      setChallengingId(null);
      setChallengeNote("");
      setActionMsg("Claim flagged as challenged by founder.");
      await fetchWorkspace();
    }
  };

  const handleReviewDecision = async (decision) => {
    setReviewSubmitting(true);
    try {
      const res = await apiFetch(`/api/projects/${slug}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          feedback: reviewFeedback,
          targetAgent: revisionAgent,
        }),
      });
      if (res.ok) {
        setActionMsg(
          decision === "revision_requested"
            ? `Revision requested for ${revisionAgent} agent. Re-running with your instructions...`
            : `Validation report marked as ${decision.toUpperCase()}.`
        );
        await fetchWorkspace();
      }
    } finally {
      setReviewSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ backgroundColor: "#ffffff", paddingTop: 160, paddingBottom: 120 }} className="page-wrapper">
        <div className="section-container">
          <p className="type-h4" style={{ color: "#030f2e" }}>
            Loading AI Research Workspace...
          </p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{ backgroundColor: "#ffffff", paddingTop: 160, paddingBottom: 120 }} className="page-wrapper">
        <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 20, alignItems: "flex-start" }}>
          <h1 className="type-h3" style={{ color: "#030f2e" }}>
            {error || "Workspace not found"}
          </h1>
          <RollingButton to="/works" variant="outline">
            Back to Ventures
          </RollingButton>
        </div>
      </div>
    );
  }

  const { project, latestRun, agentRuns, evidence, customerFeedback, reviewLogs, documents = [] } = data;
  const byKey = Object.fromEntries(agentRuns.map((r) => [r.agent_key, r]));
  const coord = byKey.coordinator?.human_edited || byKey.coordinator?.findings || {};
  const market = byKey.market?.human_edited || byKey.market?.findings || {};
  const comp = byKey.competitor?.human_edited || byKey.competitor?.findings || {};
  const cust = byKey.customer?.human_edited || byKey.customer?.findings || {};
  const opp = byKey.opportunity?.human_edited || byKey.opportunity?.findings || {};

  const measuredSec = ((latestRun?.duration_ms ?? project.measured_duration_ms ?? 0) / 1000).toFixed(1);
  const isApproved = project.human_decision === "approved";
  const isReadOnlyDemo = project.is_public_demo === 1;

  return (
    <div style={{ backgroundColor: "#ffffff", paddingTop: 148 }}>
      <section className="page-wrapper" style={{ paddingBottom: 80 }}>
        <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 36 }}>
          {/* Top Navigation & Status */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
            <RollingButton to="/works" variant="outline">
              ← All Ventures
            </RollingButton>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <span
                className="type-small"
                style={{
                  backgroundColor: isApproved ? "#53c690" : project.human_decision === "rejected" ? "#ff7373" : "#f8f47c",
                  color: "#030f2e",
                  padding: "8px 16px",
                  borderRadius: 999,
                  fontWeight: 700,
                }}
              >
                DECISION: {project.human_decision.toUpperCase()}
              </span>
              <span
                className="type-small"
                style={{
                  backgroundColor: "#f1f2f3",
                  color: "#030f2e",
                  padding: "8px 16px",
                  borderRadius: 999,
                  fontFamily: "var(--font-mono)",
                }}
              >
                Measured: {measuredSec}s{project.manual_baseline_minutes ? ` · Baseline: ${(project.manual_baseline_minutes / 60).toFixed(1)}h` : ""}
              </span>
              {isReadOnlyDemo ? (
                <span
                  className="type-small"
                  style={{
                    backgroundColor: "#e5a0fa",
                    color: "#26132b",
                    padding: "8px 14px",
                    borderRadius: 999,
                    fontWeight: 700,
                  }}
                >
                  ILLUSTRATIVE SAMPLE (READ-ONLY)
                </span>
              ) : (
                <>
                  <label
                    className="type-small"
                    style={{
                      backgroundColor: "#f1f2f3",
                      color: "#030f2e",
                      padding: "8px 14px",
                      borderRadius: 999,
                      fontWeight: 700,
                      cursor: uploadingDoc ? "wait" : "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <Upload size={14} /> {uploadingDoc ? "Uploading..." : "Upload Doc"}
                    <input
                      type="file"
                      accept=".txt,.md,.csv,.json,.pdf"
                      onChange={handleUploadDocument}
                      style={{ display: "none" }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleRetryResearch}
                    className="type-small"
                    style={{
                      backgroundColor: "#f1f2f3",
                      color: "#030f2e",
                      padding: "8px 14px",
                      borderRadius: 999,
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <RefreshCw size={14} /> Re-run Agents
                  </button>
                </>
              )}
              {isApproved && (
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="type-small"
                  style={{
                    backgroundColor: "#030f2e",
                    color: "#ffffff",
                    padding: "8px 16px",
                    borderRadius: 999,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Download size={14} /> Download PDF
                </button>
              )}
            </div>
          </div>

          {/* Title & Problem Statement */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            <span className="type-body" style={{ color: "#596078" }}>
              {project.category} · Target: {project.target_market}
            </span>
            <h1 className="type-h2" style={{ color: "#02091d" }}>
              {project.title}
            </h1>
            <p className="type-body" style={{ color: "#596078", maxWidth: 820 }}>
              {project.problem_statement}
            </p>
          </motion.div>

          {actionMsg && (
            <div
              className="type-small"
              style={{
                backgroundColor: "#53c690",
                color: "#133324",
                padding: "12px 18px",
                borderRadius: 16,
                fontWeight: 700,
              }}
            >
              {actionMsg}
            </div>
          )}

          {/* Workspace Tabs (styled with exact VenturePilot pill language) */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className="type-nav"
                  style={{
                    padding: "12px 20px",
                    borderRadius: 999,
                    cursor: "pointer",
                    backgroundColor: active ? "#030f2e" : "#f1f2f3",
                    color: active ? "#ffffff" : "#030f2e",
                    fontSize: 15,
                    fontWeight: 600,
                    transition: "all 0.2s ease",
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: MULTI-AGENT EXECUTION STATUS */}
          {activeTab === "agents" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
              {latestRun?.status === "failed" && !["queued", "retrying", "running"].includes(data?.jobs?.[0]?.status) && (
                <div
                  className="type-small"
                  style={{
                    backgroundColor: "#ff7373",
                    color: "#331313",
                    borderRadius: 20,
                    padding: 20,
                    fontWeight: 600,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 12,
                  }}
                >
                  <div>
                    <strong>Research Run #{latestRun.run_number} Failed:</strong>{" "}
                    {(() => {
                      const raw = latestRun.error_message || "";
                      if (/quota|rate limit|RESOURCE_EXHAUSTED|\b429\b/i.test(raw)) {
                        return "Gemini’s free-tier limit was reached. Please wait for the quota to reset before retrying.";
                      }
                      try {
                        const parsed = JSON.parse(raw);
                        return parsed?.error?.message || raw;
                      } catch {
                        return raw || "One or more AI agents failed. Please retry.";
                      }
                    })()}
                  </div>
                  {!isReadOnlyDemo && (
                    <button
                      type="button"
                      onClick={handleRetryResearch}
                      className="type-small"
                      style={{
                        backgroundColor: "#030f2e",
                        color: "#ffffff",
                        padding: "8px 16px",
                        borderRadius: 999,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      Retry Research
                    </button>
                  )}
                </div>
              )}

              {liveEvents.length > 0 && (project.status === "queued" || project.status === "researching") && (
                <div style={{ backgroundColor: "#f1f2f3", borderRadius: 18, padding: 18 }}>
                  <div className="type-small" style={{ fontWeight: 700, marginBottom: 6, color: "#030f2e" }}>
                    LIVE EXECUTION STREAM
                  </div>
                  {liveEvents.slice(-5).map((ev, i) => (
                    <div key={i} className="type-small" style={{ color: "#596078", fontFamily: "var(--font-mono)" }}>
                      [{ev.agent_key || "system"}] {ev.message}
                    </div>
                  ))}
                </div>
              )}

              {documents.length > 0 && (
                <div style={{ backgroundColor: "#f1f2f3", borderRadius: 18, padding: 18, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                  <span className="type-small" style={{ fontWeight: 700, color: "#030f2e" }}>Supporting Docs:</span>
                  {documents.map((doc) => (
                    <span key={doc.id} className="type-small" style={{ backgroundColor: "#ffffff", padding: "4px 12px", borderRadius: 999 }}>
                      {doc.filename} ({doc.extraction_status})
                    </span>
                  ))}
                </div>
              )}
              {/* Coordinator Summary Card */}
              <div
                style={{
                  backgroundColor: "#030f2e",
                  color: "#ffffff",
                  borderRadius: 24,
                  padding: 32,
                  display: "flex",
                  flexDirection: "column",
                  gap: 16,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                  <h2 className="type-h4" style={{ color: "#ffffff" }}>
                    AI Research Coordinator Synthesis
                  </h2>
                  <span
                    className="type-small"
                    style={{
                      backgroundColor: "#f8f47c",
                      color: "#3d3c00",
                      padding: "6px 14px",
                      borderRadius: 999,
                      fontWeight: 700,
                    }}
                  >
                    Readiness: {coord.readiness_score ?? "—"} / 100
                  </span>
                </div>
                <p className="type-body" style={{ color: "#f1f2f3" }}>
                  {coord.summary || "Coordinating specialized agents..."}
                </p>

                {Array.isArray(coord.contradictions) && coord.contradictions.length > 0 && (
                  <div style={{ backgroundColor: "#242c42", borderRadius: 16, padding: 18 }}>
                    <div className="type-small" style={{ color: "#ff742e", fontWeight: 700, marginBottom: 8 }}>
                      CONTRADICTION &amp; GAP DETECTION
                    </div>
                    <ul style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
                      {coord.contradictions.map((c, i) => (
                        <li key={i} className="type-small" style={{ color: "#ffffff" }}>
                          {c}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* 5 Agent Execution Cards */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
                {agentRuns.map((run) => {
                  const palette = AGENT_COLORS[run.agent_key] || { bg: "#f1f2f3", text: "#030f2e" };
                  const displayFindings = run.human_edited || run.findings || {};
                  return (
                    <div
                      key={run.id}
                      style={{
                        backgroundColor: palette.bg,
                        color: palette.text,
                        borderRadius: 24,
                        padding: 28,
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        gap: 14,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <span className="type-small" style={{ fontWeight: 700, textTransform: "uppercase" }}>
                          {run.status}
                        </span>
                        <span className="type-small" style={{ fontFamily: "var(--font-mono)" }}>
                          {run.duration_ms ? `${(run.duration_ms / 1000).toFixed(2)}s` : "—"}
                        </span>
                      </div>

                      <h3 className="type-h4" style={{ color: palette.text, fontSize: 28 }}>
                        {run.agent_name}
                      </h3>

                      <p className="type-body" style={{ color: palette.text, fontSize: 15 }}>
                        {displayFindings.summary || "Waiting for execution..."}
                      </p>

                      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
                        <div className="type-small" style={{ fontFamily: "var(--font-mono)", opacity: 0.85 }}>
                          Model: {run.model_used || project.model_used}
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {(run.tools_used || []).map((t, idx) => (
                            <span
                              key={idx}
                              className="type-small"
                              style={{
                                backgroundColor: "rgba(255,255,255,0.55)",
                                color: "#030f2e",
                                padding: "4px 10px",
                                borderRadius: 999,
                                fontSize: 12,
                              }}
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: MARKET & COMPETITORS */}
          {activeTab === "market" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
              <div style={{ backgroundColor: "#529dff", color: "#030f2e", borderRadius: 24, padding: 32, display: "flex", flexDirection: "column", gap: 16 }}>
                <h2 className="type-h4" style={{ color: "#030f2e" }}>
                  Market Research Agent Findings
                </h2>
                <p className="type-body" style={{ color: "#030f2e" }}>
                  {market.summary}
                </p>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
                  <div style={{ backgroundColor: "#ffffff", borderRadius: 16, padding: 20 }}>
                    <h4 className="type-small" style={{ fontWeight: 700, marginBottom: 8 }}>
                      OPPORTUNITIES
                    </h4>
                    <ul style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
                      {(market.opportunities || []).map((o, i) => (
                        <li key={i} className="type-small">{o}</li>
                      ))}
                    </ul>
                  </div>

                  <div style={{ backgroundColor: "#ffffff", borderRadius: 16, padding: 20 }}>
                    <h4 className="type-small" style={{ fontWeight: 700, marginBottom: 8 }}>
                      INDUSTRY TRENDS
                    </h4>
                    <ul style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
                      {(market.trends || []).map((t, i) => (
                        <li key={i} className="type-small">{t}</li>
                      ))}
                    </ul>
                  </div>

                  <div style={{ backgroundColor: "#f8f47c", color: "#3d3c00", borderRadius: 16, padding: 20 }}>
                    <h4 className="type-small" style={{ fontWeight: 700, marginBottom: 8 }}>
                      MISSING / UNVERIFIED DATA
                    </h4>
                    <ul style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
                      {(market.missing_data || []).map((m, i) => (
                        <li key={i} className="type-small">{m}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              {/* Competitor Intelligence */}
              <div style={{ backgroundColor: "#f1f2f3", borderRadius: 24, padding: 32, display: "flex", flexDirection: "column", gap: 18 }}>
                <h2 className="type-h4" style={{ color: "#030f2e" }}>
                  Competitor Intelligence Comparison
                </h2>
                <p className="type-body" style={{ color: "#596078" }}>
                  {comp.summary}
                </p>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
                  {(comp.competitors || []).map((c, idx) => (
                    <div
                      key={idx}
                      style={{
                        backgroundColor: "#ffffff",
                        borderRadius: 18,
                        padding: 22,
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                        border: "1px solid #d3d5d9",
                      }}
                    >
                      <h4 className="type-h4" style={{ fontSize: 24, color: "#030f2e" }}>
                        {c.name}
                      </h4>
                      <p className="type-small" style={{ color: "#596078" }}>
                        {c.positioning}
                      </p>
                      <div className="type-small" style={{ color: "#030f2e" }}>
                        <strong>Pricing:</strong> {c.pricing}
                      </div>
                      <div className="type-small" style={{ color: "#133324" }}>
                        <strong>Strengths:</strong> {c.strengths}
                      </div>
                      <div className="type-small" style={{ color: "#331313" }}>
                        <strong>Weaknesses:</strong> {c.weaknesses}
                      </div>
                      {c.source_url && (
                        <a
                          href={c.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="type-small"
                          style={{ color: "#529dff", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4, marginTop: 4 }}
                        >
                          Verify Source <ExternalLink size={14} />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: CUSTOMER DISCOVERY */}
          {activeTab === "customer" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 20 }}>
              <div style={{ backgroundColor: "#53c690", color: "#133324", borderRadius: 24, padding: 32, display: "flex", flexDirection: "column", gap: 16 }}>
                <h2 className="type-h4" style={{ color: "#133324" }}>
                  AI Segments &amp; Interview Guide
                </h2>
                <p className="type-body" style={{ color: "#133324" }}>
                  {cust.summary}
                </p>

                <div>
                  <div className="type-small" style={{ fontWeight: 700, marginBottom: 6 }}>TARGET SEGMENTS</div>
                  <ul style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                    {(cust.segments || []).map((s, i) => <li key={i} className="type-small">{s}</li>)}
                  </ul>
                </div>

                <div style={{ backgroundColor: "#f8f47c", color: "#3d3c00", borderRadius: 16, padding: 16 }}>
                  <div className="type-small" style={{ fontWeight: 700, marginBottom: 6 }}>
                    AI ASSUMPTIONS (NOT YET VALIDATED)
                  </div>
                  <ul style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                    {(cust.ai_assumptions || []).map((a, i) => <li key={i} className="type-small">{a}</li>)}
                  </ul>
                </div>

                <div style={{ backgroundColor: "#ffffff", color: "#030f2e", borderRadius: 16, padding: 16 }}>
                  <div className="type-small" style={{ fontWeight: 700, marginBottom: 6 }}>
                    RECOMMENDED INTERVIEW QUESTIONS
                  </div>
                  <ul style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
                    {(cust.interview_questions || []).map((q, i) => <li key={i} className="type-small">{q}</li>)}
                  </ul>
                </div>
              </div>

              {/* Real Founder-Logged Customer Feedback */}
              <div style={{ backgroundColor: "#f1f2f3", borderRadius: 24, padding: 32, display: "flex", flexDirection: "column", gap: 18 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <MessageSquarePlus size={22} color="#030f2e" />
                  <h2 className="type-h4" style={{ color: "#030f2e" }}>
                    Real Customer Feedback Log
                  </h2>
                </div>
                <p className="type-small" style={{ color: "#596078" }}>
                  Log actual founder interviews here. Kept strictly separate from AI assumptions.
                </p>

                <form onSubmit={handleAddFeedback} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <input
                      type="text"
                      required
                      placeholder="Segment (e.g. Pharmacies)"
                      value={fbSegment}
                      onChange={(e) => setFbSegment(e.target.value)}
                      style={{ backgroundColor: "#ffffff", border: "1px solid #d3d5d9", borderRadius: 12, padding: "10px 14px", fontSize: 14 }}
                    />
                    <input
                      type="text"
                      placeholder="Role (e.g. Owner)"
                      value={fbRole}
                      onChange={(e) => setFbRole(e.target.value)}
                      style={{ backgroundColor: "#ffffff", border: "1px solid #d3d5d9", borderRadius: 12, padding: "10px 14px", fontSize: 14 }}
                    />
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Observed pain point"
                    value={fbPain}
                    onChange={(e) => setFbPain(e.target.value)}
                    style={{ backgroundColor: "#ffffff", border: "1px solid #d3d5d9", borderRadius: 12, padding: "10px 14px", fontSize: 14 }}
                  />
                  <textarea
                    required
                    rows={2}
                    placeholder="Direct customer quote or interview note..."
                    value={fbQuote}
                    onChange={(e) => setFbQuote(e.target.value)}
                    style={{ backgroundColor: "#ffffff", border: "1px solid #d3d5d9", borderRadius: 12, padding: "10px 14px", fontSize: 14 }}
                  />
                  <button
                    type="submit"
                    disabled={fbSubmitting}
                    className="type-nav"
                    style={{
                      backgroundColor: "#030f2e",
                      color: "#ffffff",
                      borderRadius: 999,
                      padding: "12px 20px",
                      cursor: "pointer",
                      alignSelf: "flex-start",
                    }}
                  >
                    {fbSubmitting ? "Saving..." : "+ Add Real Interview"}
                  </button>
                </form>

                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {customerFeedback.length === 0 ? (
                    <div className="type-small" style={{ color: "#596078" }}>
                      No real customer interviews logged yet.
                    </div>
                  ) : (
                    customerFeedback.map((fb) => (
                      <div key={fb.id} style={{ backgroundColor: "#ffffff", borderRadius: 16, padding: 16, borderLeft: "4px solid #53c690" }}>
                        <div className="type-small" style={{ fontWeight: 700, color: "#030f2e" }}>
                          {fb.segment} · {fb.interviewee_role}
                        </div>
                        <div className="type-small" style={{ color: "#596078", marginTop: 4 }}>
                          Pain: {fb.pain_point}
                        </div>
                        <p className="type-small" style={{ color: "#030f2e", marginTop: 6, fontStyle: "italic" }}>
                          “{fb.quote_or_note}”
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: BUSINESS OPPORTUNITY */}
          {activeTab === "opportunity" && (
            <div style={{ backgroundColor: "#f8f47c", color: "#3d3c00", borderRadius: 24, padding: 32, display: "flex", flexDirection: "column", gap: 20 }}>
              <h2 className="type-h4" style={{ color: "#3d3c00" }}>
                Business Opportunity &amp; Viability Reasoning
              </h2>
              <p className="type-body" style={{ color: "#3d3c00" }}>
                {opp.summary}
              </p>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 16 }}>
                <div style={{ backgroundColor: "#ffffff", color: "#030f2e", borderRadius: 16, padding: 20 }}>
                  <h4 className="type-small" style={{ fontWeight: 700, marginBottom: 8 }}>POTENTIAL BUSINESS MODELS</h4>
                  <ul style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
                    {(opp.business_models || []).map((b, i) => <li key={i} className="type-small">{b}</li>)}
                  </ul>
                </div>
                <div style={{ backgroundColor: "#ffffff", color: "#030f2e", borderRadius: 16, padding: 20 }}>
                  <h4 className="type-small" style={{ fontWeight: 700, marginBottom: 8 }}>KEY RISKS</h4>
                  <ul style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
                    {(opp.risks || []).map((r, i) => <li key={i} className="type-small">{r}</li>)}
                  </ul>
                </div>
                <div style={{ backgroundColor: "#030f2e", color: "#ffffff", borderRadius: 16, padding: 20 }}>
                  <h4 className="type-small" style={{ fontWeight: 700, marginBottom: 8, color: "#53c690" }}>PRACTICAL EXPERIMENTS</h4>
                  <ul style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
                    {(opp.experiments || []).map((ex, i) => <li key={i} className="type-small">{ex}</li>)}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: EVIDENCE & SOURCE EXPLORER */}
          {activeTab === "evidence" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <h2 className="type-h4" style={{ color: "#030f2e" }}>
                Evidence &amp; Source Verification Explorer
              </h2>
              {evidence.map((ev) => {
                const isVerified = ev.verification_status === "verified_source" || ev.verification_status === "founder_validated";
                const isFlagged = ev.challenged_by_human === 1 || ev.verification_status === "contradiction_flagged";
                return (
                  <div
                    key={ev.id}
                    style={{
                      backgroundColor: "#f1f2f3",
                      borderRadius: 20,
                      padding: 24,
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                        <span
                          className="type-small"
                          style={{
                            backgroundColor: isFlagged ? "#ff7373" : isVerified ? "#53c690" : "#f8f47c",
                            color: "#030f2e",
                            padding: "4px 12px",
                            borderRadius: 999,
                            fontWeight: 700,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          {isFlagged ? <ShieldAlert size={14} /> : isVerified ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                          {ev.verification_status.toUpperCase()}
                        </span>
                        <span
                          className="type-small"
                          style={{
                            backgroundColor: "#ffffff",
                            color: "#030f2e",
                            padding: "4px 12px",
                            borderRadius: 999,
                            fontWeight: 700,
                          }}
                        >
                          TYPE: {ev.claim_type.toUpperCase()}
                        </span>
                        <span className="type-small" style={{ color: "#596078", fontFamily: "var(--font-mono)" }}>
                          Confidence: {ev.confidence_score}%
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setChallengingId(challengingId === ev.id ? null : ev.id)}
                        className="type-small"
                        style={{
                          padding: "6px 14px",
                          borderRadius: 999,
                          backgroundColor: "#ffffff",
                          color: "#030f2e",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {ev.challenged_by_human ? "Challenged ✓" : "Challenge Claim"}
                      </button>
                    </div>

                    <p className="type-body" style={{ color: "#030f2e" }}>
                      {ev.claim_text}
                    </p>
                    <p className="type-small" style={{ color: "#596078" }}>
                      <strong>Confidence Reason:</strong> {ev.confidence_reason}
                    </p>

                    {ev.human_challenge_note && (
                      <div className="type-small" style={{ backgroundColor: "#ff7373", color: "#331313", padding: "8px 12px", borderRadius: 10 }}>
                        <strong>Founder Challenge:</strong> {ev.human_challenge_note}
                      </div>
                    )}

                    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
                      {ev.source_url ? (
                        <a
                          href={ev.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="type-small"
                          style={{ color: "#529dff", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4 }}
                        >
                          {ev.source_name || ev.source_url} <ExternalLink size={14} />
                        </a>
                      ) : (
                        <span className="type-small" style={{ color: "#9a9da6" }}>
                          Source: {ev.source_name || "No external URL"}
                        </span>
                      )}
                      <span className="type-small" style={{ color: "#9a9da6", fontFamily: "var(--font-mono)" }}>
                        Checked: {ev.retrieved_at?.slice(0, 19).replace("T", " ")}
                      </span>
                    </div>

                    {challengingId === ev.id && (
                      <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                        <input
                          type="text"
                          placeholder="Why are you challenging this claim?"
                          value={challengeNote}
                          onChange={(e) => setChallengeNote(e.target.value)}
                          style={{ flex: 1, backgroundColor: "#ffffff", border: "1px solid #d3d5d9", borderRadius: 10, padding: "8px 12px" }}
                        />
                        <button
                          type="button"
                          onClick={() => handleChallenge(ev.id)}
                          className="type-small"
                          style={{ backgroundColor: "#030f2e", color: "#ffffff", padding: "8px 16px", borderRadius: 10, cursor: "pointer" }}
                        >
                          Flag Claim
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 6: HUMAN-IN-THE-LOOP REVIEW & FINAL REPORT */}
          {activeTab === "review" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
              {/* Edit Agent Findings Inline */}
              <div style={{ backgroundColor: "#f1f2f3", borderRadius: 24, padding: 32, display: "flex", flexDirection: "column", gap: 16 }}>
                <h2 className="type-h4" style={{ color: "#030f2e" }}>
                  1. Edit Agent Findings (Founder Override)
                </h2>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
                  {agentRuns
                    .filter((r) => r.agent_key !== "coordinator")
                    .map((r) => {
                      const currentSummary = (r.human_edited || r.findings || {}).summary || "";
                      const isEditing = editingAgent === r.agent_key;
                      return (
                        <div key={r.id} style={{ backgroundColor: "#ffffff", borderRadius: 16, padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <strong className="type-small" style={{ color: "#030f2e" }}>{r.agent_name}</strong>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingAgent(isEditing ? null : r.agent_key);
                                setEditDraft(currentSummary);
                              }}
                              className="type-small"
                              style={{ color: "#529dff", fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}
                            >
                              <Edit3 size={14} /> {isEditing ? "Cancel" : "Edit"}
                            </button>
                          </div>
                          {isEditing ? (
                            <>
                              <textarea
                                rows={3}
                                value={editDraft}
                                onChange={(e) => setEditDraft(e.target.value)}
                                style={{ width: "100%", borderRadius: 10, border: "1px solid #d3d5d9", padding: 10, fontSize: 14 }}
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveEdit(r.agent_key)}
                                className="type-small"
                                style={{ backgroundColor: "#030f2e", color: "#ffffff", padding: "8px 14px", borderRadius: 999, alignSelf: "flex-start", cursor: "pointer" }}
                              >
                                Save Founder Edit
                              </button>
                            </>
                          ) : (
                            <p className="type-small" style={{ color: "#596078" }}>{currentSummary}</p>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Human Approval Checkpoint */}
              <div style={{ backgroundColor: "#030f2e", color: "#ffffff", borderRadius: 24, padding: 32, display: "flex", flexDirection: "column", gap: 18 }}>
                <h2 className="type-h4" style={{ color: "#ffffff" }}>
                  2. Human Approval Checkpoint
                </h2>
                <p className="type-body" style={{ color: "#f1f2f3" }}>
                  Final validation reports remain locked until you explicitly approve the evidence and assumptions.
                </p>

                <textarea
                  rows={3}
                  value={reviewFeedback}
                  onChange={(e) => setReviewFeedback(e.target.value)}
                  placeholder="Add your approval rationale, rejection reason, or revision instructions for an agent..."
                  style={{ width: "100%", borderRadius: 14, padding: 14, fontSize: 15, border: "none" }}
                />

                <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
                  <button
                    type="button"
                    disabled={reviewSubmitting}
                    onClick={() => handleReviewDecision("approved")}
                    className="type-nav"
                    style={{
                      backgroundColor: "#53c690",
                      color: "#133324",
                      padding: "14px 24px",
                      borderRadius: 999,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <ThumbsUp size={18} /> Approve Report
                  </button>

                  <div style={{ display: "inline-flex", gap: 8, alignItems: "center", backgroundColor: "#242c42", padding: "6px 10px", borderRadius: 999 }}>
                    <select
                      value={revisionAgent}
                      onChange={(e) => setRevisionAgent(e.target.value)}
                      style={{ backgroundColor: "transparent", color: "#ffffff", border: "none", fontSize: 14, outline: "none" }}
                    >
                      <option value="market" style={{ color: "#030f2e" }}>Market Agent</option>
                      <option value="competitor" style={{ color: "#030f2e" }}>Competitor Agent</option>
                      <option value="customer" style={{ color: "#030f2e" }}>Customer Agent</option>
                      <option value="opportunity" style={{ color: "#030f2e" }}>Opportunity Agent</option>
                    </select>
                    <button
                      type="button"
                      disabled={reviewSubmitting}
                      onClick={() => handleReviewDecision("revision_requested")}
                      className="type-nav"
                      style={{
                        backgroundColor: "#f8f47c",
                        color: "#3d3c00",
                        padding: "10px 18px",
                        borderRadius: 999,
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <RotateCcw size={16} /> Request Revision
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={reviewSubmitting}
                    onClick={() => handleReviewDecision("rejected")}
                    className="type-nav"
                    style={{
                      backgroundColor: "#ff7373",
                      color: "#331313",
                      padding: "14px 24px",
                      borderRadius: 999,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <XCircle size={18} /> Reject Idea
                  </button>
                </div>
              </div>

              {/* Final Startup Validation Report (Gated by Human Approval) */}
              <div
                style={{
                  backgroundColor: isApproved ? "#53c690" : "#f1f2f3",
                  color: isApproved ? "#133324" : "#030f2e",
                  borderRadius: 24,
                  padding: 32,
                  display: "flex",
                  flexDirection: "column",
                  gap: 14,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {isApproved ? <CheckCircle2 size={24} /> : <Lock size={24} />}
                  <h2 className="type-h4" style={{ color: isApproved ? "#133324" : "#030f2e" }}>
                    {isApproved ? "Final Approved Startup Validation Report" : "Final Report Locked — Pending Human Approval"}
                  </h2>
                </div>

                {isApproved ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <p className="type-body">
                      <strong>Founder Sign-off:</strong> {project.human_feedback || "Approved by founder."}
                    </p>
                    <p className="type-small">
                      <strong>Market:</strong> {market.summary}
                    </p>
                    <p className="type-small">
                      <strong>Competitors:</strong> {comp.summary}
                    </p>
                    <p className="type-small">
                      <strong>Customer Discovery:</strong> {customerFeedback.length} real interview(s) logged. {cust.summary}
                    </p>
                    <p className="type-small">
                      <strong>Next Experiment:</strong> {(opp.experiments || [])[0] || opp.summary}
                    </p>
                  </div>
                ) : (
                  <p className="type-body" style={{ color: "#596078" }}>
                    Click “Approve Report” above after inspecting evidence and editing any assumptions to unlock the finalized report.
                  </p>
                )}
              </div>

              {/* Audit Trail */}
              {reviewLogs.length > 0 && (
                <div style={{ backgroundColor: "#ffffff", border: "1px solid #d3d5d9", borderRadius: 20, padding: 24 }}>
                  <h3 className="type-small" style={{ fontWeight: 700, marginBottom: 12, color: "#030f2e" }}>
                    HUMAN REVIEW AUDIT LOG
                  </h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {reviewLogs.map((log) => (
                      <div key={log.id} className="type-small" style={{ color: "#596078", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                        <span>
                          <strong style={{ color: "#030f2e" }}>{log.action.toUpperCase()}</strong> ({log.target_agent}) — {log.notes}
                        </span>
                        <span style={{ fontFamily: "var(--font-mono)" }}>{log.created_at.slice(0, 19).replace("T", " ")}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      <CtaBanner />
    </div>
  );
}
