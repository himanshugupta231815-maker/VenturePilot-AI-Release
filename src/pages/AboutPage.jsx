import React from "react";
import { motion } from "framer-motion";
import { ABOUT_PAGE } from "../data/siteData";
import { CtaBanner } from "../components/CtaBanner";

export function AboutPage() {
  return (
    <div style={{ backgroundColor: "#ffffff" }}>
      {/* Hero */}
      <section
        style={{
          position: "relative",
          minHeight: 698,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "128px 16px 64px",
          overflow: "hidden",
        }}
      >
        <img
          src={ABOUT_PAGE.heroImage}
          alt="Lofty Lab Creative Office"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            zIndex: 0,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: "rgba(3, 15, 46, 0.45)",
            zIndex: 1,
          }}
        />
        <motion.h1
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          className="type-h1"
          style={{
            position: "relative",
            zIndex: 2,
            color: "#ffffff",
            textAlign: "center",
            maxWidth: 1180,
          }}
        >
          EVIDENCE, JUDGMENT, &amp; RIGOR
        </motion.h1>
      </section>

      {/* Who We Are & 4 Pillars */}
      <section className="page-wrapper" style={{ paddingTop: 120, paddingBottom: 120 }}>
        <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 56 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              gap: 20,
            }}
          >
            <h2 className="type-h2" style={{ color: "#030f2e" }}>
              OUR MISSION
            </h2>
            <p className="type-body" style={{ color: "#596078", maxWidth: 680 }}>
              VenturePilot AI helps startup founders validate ideas without hallucinated stats.
              We combine 5 coordinated AI agents, live public source verification, and a mandatory
              human-in-the-loop approval gate so founders stay the final decision-maker.
            </p>
          </div>

          <div className="about-pillars-grid">
            {ABOUT_PAGE.pillars.map((pillar, idx) => (
              <motion.div
                key={pillar.num}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                whileHover={{ y: -6 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.5, delay: idx * 0.06 }}
                style={{
                  backgroundColor: pillar.bg,
                  color: pillar.text,
                  borderRadius: 24,
                  padding: 36,
                  minHeight: 420,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 24,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <span className="type-body" style={{ color: pillar.text, fontWeight: 700 }}>
                    {pillar.num}
                  </span>
                  <img
                    src={pillar.svg}
                    alt=""
                    style={{ width: 200, height: 180, objectFit: "contain" }}
                  />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <h4 className="type-h4" style={{ color: pillar.text }}>
                    {pillar.title}
                  </h4>
                  <p className="type-body" style={{ color: pillar.text, opacity: 0.9 }}>
                    {pillar.desc}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Our Story (Dark Navy Block) */}
      <section className="page-wrapper" style={{ paddingBottom: 120 }}>
        <div
          className="section-container about-story-grid"
          style={{
            backgroundColor: "#030f2e",
            borderRadius: 24,
            padding: "72px 48px",
            display: "grid",
            gridTemplateColumns: "1fr 0.95fr",
            gap: 48,
            alignItems: "center",
            overflow: "hidden",
            position: "relative",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 24, zIndex: 2 }}>
            <h2 className="type-h2" style={{ color: "#ffffff" }}>
              OUR STORY
            </h2>
            <p className="type-body" style={{ color: "#d3d5d9", maxWidth: 520 }}>
              Lofty Lab began as a small crew of social media lovers proving marketing doesn’t have
              to be boring. Our goal was simple: turn brands into storytellers people want to hear.
              From LA’s streets to global ambition, we blend humor, heart, and mischief into every
              campaign.
            </p>
          </div>

          <div
            style={{
              borderRadius: 24,
              overflow: "hidden",
              aspectRatio: "904 / 1100",
              maxHeight: 620,
              zIndex: 2,
            }}
          >
            <img
              src={ABOUT_PAGE.storyImage}
              alt="Lofty Lab Story"
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          </div>
        </div>
      </section>

      {/* Your New BFFs (Team Grid) */}
      <section className="page-wrapper" style={{ paddingBottom: 80 }}>
        <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 56 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              gap: 20,
            }}
          >
            <h2 className="type-h2" style={{ color: "#030f2e" }}>
              YOUR NEW BFFS
            </h2>
            <p className="type-body" style={{ color: "#596078", maxWidth: 680 }}>
              Lofty Lab started as a small crew of social media lovers who wanted to prove that
              marketing doesn’t have to be boring. From day one, our goal has been simple: to make
              your brand go viral.
            </p>
          </div>

          <div className="team-grid-3col">
            {ABOUT_PAGE.team.map((member, idx) => (
              <motion.div
                key={member.name}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                whileHover={{ y: -6 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.5, delay: idx * 0.05 }}
                style={{
                  backgroundColor: "#f1f2f3",
                  borderRadius: 24,
                  padding: 28,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  textAlign: "center",
                  gap: 20,
                }}
              >
                <div
                  style={{
                    width: 226,
                    height: 234,
                    borderRadius: 20,
                    overflow: "hidden",
                  }}
                >
                  <img
                    src={member.img}
                    alt={member.name}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </div>

                <span
                  className="type-small"
                  style={{
                    backgroundColor: member.bg,
                    color: member.text,
                    padding: "6px 16px",
                    borderRadius: 999,
                    fontWeight: 700,
                  }}
                >
                  {member.role}
                </span>

                <h4 className="type-h4" style={{ color: "#030f2e" }}>
                  {member.name}
                </h4>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      <CtaBanner />

      <style>{`
        .about-pillars-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 16px;
        }
        .team-grid-3col {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 16px;
        }
        @media (max-width: 1024px) {
          .about-story-grid {
            grid-template-columns: 1fr !important;
            padding: 40px 24px !important;
          }
          .team-grid-3col {
            grid-template-columns: repeat(2, 1fr);
          }
        }
        @media (max-width: 809.98px) {
          .about-pillars-grid,
          .team-grid-3col {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}
