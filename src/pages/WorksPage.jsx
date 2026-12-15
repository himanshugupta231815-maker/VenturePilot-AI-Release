import React from "react";
import { motion } from "framer-motion";
import { WORKS_PROJECTS } from "../data/siteData";
import { RollingButton } from "../components/RollingButton";
import { CtaBanner } from "../components/CtaBanner";

export function WorksPage() {
  return (
    <div style={{ backgroundColor: "#ffffff", paddingTop: 148 }}>
      <section className="page-wrapper" style={{ paddingBottom: 80 }}>
        <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 40 }}>
          {/* Scroll Down Pill Header */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
            <h1 className="type-h2" style={{ color: "#02091d" }}>
              OUR WORKS
            </h1>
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

          {/* 6 Interactive Project Rows */}
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            {WORKS_PROJECTS.map((project, idx) => (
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
                <div style={{ display: "flex", flexDirection: "column", gap: 20, alignItems: "flex-start" }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 14,
                    }}
                  >
                    <img
                      src={project.clientLogo}
                      alt=""
                      style={{ height: 28, width: "auto", objectFit: "contain" }}
                    />
                    <span style={{ color: "#9a9da6" }}>|</span>
                    <span className="type-body" style={{ color: "#596078" }}>
                      {project.category}
                    </span>
                  </div>

                  <h2 className="type-h4" style={{ color: "#030f2e", fontSize: 48 }}>
                    {project.title}
                  </h2>

                  <p className="type-body" style={{ color: "#596078", maxWidth: 560 }}>
                    {project.summary}
                  </p>

                  <div style={{ marginTop: 8 }}>
                    <RollingButton to={`/works/${project.slug}`} variant="primary">
                      More Detail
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
                  {project.type === "video" ? (
                    <video
                      src={project.media}
                      autoPlay
                      loop
                      muted
                      playsInline
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  ) : (
                    <img
                      src={project.media}
                      alt={project.title}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  )}
                </motion.div>
              </motion.article>
            ))}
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
