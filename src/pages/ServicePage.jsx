import React from "react";
import { motion } from "framer-motion";
import { SERVICE_PAGE } from "../data/siteData";
import { CtaBanner } from "../components/CtaBanner";

export function ServicePage() {
  return (
    <div style={{ backgroundColor: "#ffffff" }}>
      {/* Lavender Hero with Diagonal Purple Stripe */}
      <section
        style={{
          position: "relative",
          minHeight: 698,
          backgroundColor: "#f3d8fd",
          padding: "148px 16px 80px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          overflow: "hidden",
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: "-20%",
            background: "linear-gradient(155deg, transparent 38%, #e5a0fa 38%, #e5a0fa 64%, transparent 64%)",
            pointerEvents: "none",
          }}
        />

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          style={{
            position: "relative",
            zIndex: 2,
            maxWidth: 1120,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 24,
          }}
        >
          <div style={{ position: "relative" }}>
            <motion.img
              src={SERVICE_PAGE.thumbsUpSvg}
              alt=""
              className="service-hero-sticker"
              animate={{ rotate: [-8, 6, -8], y: [0, -6, 0] }}
              transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
              style={{
                position: "absolute",
                left: -92,
                top: -20,
                width: 112,
                height: 112,
                objectFit: "contain",
              }}
            />
            <h1 className="type-h1" style={{ color: "#26132b" }}>
              AGENTS THAT PROVE BUSINESS
            </h1>
            <motion.img
              src={SERVICE_PAGE.smileySvg}
              alt=""
              className="service-hero-sticker"
              animate={{ rotate: [6, -6, 6], y: [0, 6, 0] }}
              transition={{ duration: 4.2, repeat: Infinity, ease: "easeInOut" }}
              style={{
                position: "absolute",
                right: -86,
                bottom: -24,
                width: 118,
                height: 118,
                objectFit: "contain",
              }}
            />
          </div>

          <p className="type-body" style={{ color: "#26132b", maxWidth: 680 }}>
            Five specialized AI agents coordinate live market research, competitor intelligence,
            customer discovery, and viability experiments—gated by human approval.
          </p>
        </motion.div>
      </section>

      {/* Intro Section */}
      <section className="page-wrapper" style={{ paddingTop: 120, paddingBottom: 100 }}>
        <div
          className="section-container"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: 24,
          }}
        >
          <h2 className="type-h2" style={{ color: "#030f2e", maxWidth: 960 }}>
            MORE THAN A CHATBOT. REAL EVIDENCE
          </h2>
          <p className="type-body" style={{ color: "#596078", maxWidth: 680 }}>
            Generic AI chats invent market numbers and hide uncertainty. VenturePilot AI runs
            live public API checks, verifies source URLs, and flags every unverified assumption.
          </p>
          <p className="type-body" style={{ color: "#596078", maxWidth: 680 }}>
            Every agent output enters a Human-in-the-Loop Review Center where founders edit,
            challenge, and approve before finalizing.
          </p>
        </div>
      </section>

      {/* What We Do Best (6 Service Cards) */}
      <section className="page-wrapper" style={{ paddingBottom: 120 }}>
        <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 48 }}>
          <h2 className="type-h2" style={{ color: "#02091d", textAlign: "center" }}>
            THE 5 AI AGENTS &amp; ENGINE.
          </h2>

          <div className="service-6grid">
            {SERVICE_PAGE.services.map((srv, idx) => (
              <motion.div
                key={srv.title}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                whileHover={{ y: -5 }}
                viewport={{ once: true, amount: 0.18 }}
                transition={{ duration: 0.5, delay: idx * 0.04 }}
                style={{
                  backgroundColor: srv.bg,
                  color: srv.text,
                  borderRadius: 24,
                  padding: 36,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 28,
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <h4 className="type-h4" style={{ color: srv.text }}>
                    {srv.title}
                  </h4>
                  <p className="type-body" style={{ color: srv.text, opacity: 0.9 }}>
                    {srv.desc}
                  </p>
                  <ul
                    style={{
                      listStyle: "none",
                      display: "grid",
                      gridTemplateColumns: "repeat(2, 1fr)",
                      gap: "10px 16px",
                      marginTop: 8,
                    }}
                  >
                    {srv.items.map((it) => (
                      <li
                        key={it}
                        className="type-small"
                        style={{ color: srv.text, fontWeight: 700 }}
                      >
                        • {it}
                      </li>
                    ))}
                  </ul>
                </div>

                <div
                  style={{
                    borderRadius: 16,
                    overflow: "hidden",
                    height: 293,
                    border: "3px solid #ffffff",
                  }}
                >
                  <img
                    src={srv.image}
                    alt={srv.title}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Our Process (4 Cards) */}
      <section className="page-wrapper" style={{ paddingBottom: 120 }}>
        <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 48 }}>
          <div style={{ textAlign: "center" }}>
            <h2 className="type-h2" style={{ color: "#02091d" }}>
              OUR PROCESS
            </h2>
            <p className="type-body" style={{ color: "#596078", marginTop: 12 }}>
              A smarter approach to growth
            </p>
          </div>

          <div className="service-process-grid">
            {SERVICE_PAGE.process.map((step, idx) => (
              <motion.div
                key={step.num}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                whileHover={{ y: -5 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.5, delay: idx * 0.05 }}
                style={{
                  backgroundColor: step.bg,
                  color: step.text,
                  borderRadius: 24,
                  padding: 32,
                  minHeight: 380,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 24,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <span className="type-body" style={{ color: step.text, fontWeight: 700 }}>
                    {step.num}
                  </span>
                  <img
                    src={step.svg}
                    alt=""
                    style={{ width: 96, height: 96, objectFit: "contain" }}
                  />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <h4 className="type-h4" style={{ color: step.text }}>
                    {step.title}
                  </h4>
                  <p className="type-body" style={{ color: step.text, opacity: 0.9 }}>
                    {step.desc}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ (Static Open White Cards) */}
      <section className="page-wrapper" style={{ paddingBottom: 60 }}>
        <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 48 }}>
          <h2 className="type-h2" style={{ color: "#02091d", textAlign: "center" }}>
            BEFORE WE GET STARTED (FAQ)
          </h2>

          <div className="service-6grid">
            {SERVICE_PAGE.faqs.map((faq) => (
              <div
                key={faq.q}
                style={{
                  backgroundColor: "#ffffff",
                  border: "1.5px solid #d3d5d9",
                  borderRadius: 24,
                  padding: 36,
                  display: "flex",
                  flexDirection: "column",
                  gap: 16,
                }}
              >
                <h4 className="type-h4" style={{ color: "#02091d" }}>
                  {faq.q}
                </h4>
                <p className="type-body" style={{ color: "#596078" }}>
                  {faq.a}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <CtaBanner />

      <style>{`
        .service-6grid,
        .service-process-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 16px;
        }
        @media (max-width: 809.98px) {
          .service-6grid,
          .service-process-grid {
            grid-template-columns: 1fr;
          }
          .service-hero-sticker {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}
