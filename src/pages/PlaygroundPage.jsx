import React from "react";
import { motion } from "framer-motion";
import { PLAYGROUND_DATA } from "../data/siteData";

export function PlaygroundPage() {
  return (
    <div style={{ backgroundColor: "#ffffff", paddingTop: 148, paddingBottom: 180 }}>
      <section className="page-wrapper">
        <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 96 }}>
          {/* (2026) Section */}
          <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
            <h1 className="type-h4" style={{ color: "#030f2e" }}>
              (2026)
            </h1>

            <div className="playground-3col">
              {PLAYGROUND_DATA.year2026.map((item, idx) => (
                <motion.div
                  key={item.src}
                  initial={{ opacity: 0, y: 24, rotate: item.tilt }}
                  whileInView={{ opacity: 1, y: 0, rotate: item.tilt }}
                  whileHover={{ scale: 1.03, rotate: 0, zIndex: 5 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ type: "spring", stiffness: 260, damping: 20 }}
                  style={{ position: "relative" }}
                >
                  <div
                    style={{
                      borderRadius: 24,
                      overflow: "hidden",
                      aspectRatio: "4 / 5",
                      boxShadow: "0 16px 32px rgba(3,15,46,0.08)",
                    }}
                  >
                    <img
                      src={item.src}
                      alt={`Playground 2026 memory ${idx + 1}`}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  </div>

                  {item.note && (
                    <div
                      className="type-small"
                      style={{
                        position: "absolute",
                        bottom: 18,
                        left: 18,
                        right: 18,
                        backgroundColor: "#529dff",
                        color: "#030f2e",
                        padding: "12px 18px",
                        borderRadius: 18,
                        fontWeight: 600,
                        boxShadow: "0 10px 24px rgba(3,15,46,0.16)",
                      }}
                    >
                      {item.note}
                    </div>
                  )}
                </motion.div>
              ))}
            </div>
          </div>

          {/* (2025) Section */}
          <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
            <h2 className="type-h4" style={{ color: "#030f2e" }}>
              (2025)
            </h2>

            <div className="playground-5col">
              {PLAYGROUND_DATA.year2025Top.map((item, idx) => (
                <motion.div
                  key={item.src}
                  initial={{ opacity: 0, y: 24, rotate: item.tilt }}
                  whileInView={{ opacity: 1, y: 0, rotate: item.tilt }}
                  whileHover={{ scale: 1.04, rotate: 0, zIndex: 5 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ type: "spring", stiffness: 260, damping: 20 }}
                  style={{
                    borderRadius: 20,
                    overflow: "hidden",
                    aspectRatio: "3 / 4",
                    boxShadow: "0 12px 26px rgba(3,15,46,0.08)",
                  }}
                >
                  <img
                    src={item.src}
                    alt={`Playground 2025 top ${idx + 1}`}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </motion.div>
              ))}
            </div>

            <div className="playground-3col" style={{ marginTop: 12 }}>
              {PLAYGROUND_DATA.year2025Bottom.map((item, idx) => (
                <motion.div
                  key={item.src}
                  initial={{ opacity: 0, y: 24, rotate: item.tilt }}
                  whileInView={{ opacity: 1, y: 0, rotate: item.tilt }}
                  whileHover={{ scale: 1.03, rotate: 0, zIndex: 5 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ type: "spring", stiffness: 260, damping: 20 }}
                  style={{ position: "relative" }}
                >
                  <div
                    style={{
                      borderRadius: 24,
                      overflow: "hidden",
                      aspectRatio: "4 / 5",
                      boxShadow: "0 16px 32px rgba(3,15,46,0.08)",
                    }}
                  >
                    <img
                      src={item.src}
                      alt={`Playground 2025 highlight ${idx + 1}`}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  </div>

                  {item.note && (
                    <div
                      className="type-small"
                      style={{
                        position: "absolute",
                        bottom: 18,
                        left: 18,
                        right: 18,
                        backgroundColor: "#529dff",
                        color: "#030f2e",
                        padding: "12px 18px",
                        borderRadius: 18,
                        fontWeight: 600,
                        boxShadow: "0 10px 24px rgba(3,15,46,0.16)",
                      }}
                    >
                      {item.note}
                    </div>
                  )}
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Fixed Bottom Playground Dock */}
      <div
        style={{
          position: "fixed",
          bottom: 20,
          left: 0,
          right: 0,
          zIndex: 400,
          display: "flex",
          justifyContent: "center",
          padding: "0 16px",
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            pointerEvents: "auto",
            backgroundColor: "#ffffff",
            border: "1.5px solid #030f2e",
            borderRadius: 999,
            padding: "10px 24px",
            boxShadow: "0px 20px 32px rgba(3, 15, 46, 0.14)",
            display: "flex",
            alignItems: "center",
            gap: 14,
            maxWidth: "100%",
            overflowX: "auto",
          }}
        >
          <div className="playground-dock-stickers" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {PLAYGROUND_DATA.dockStickers.slice(0, 3).map((src, i) => (
              <motion.img
                key={src}
                src={src}
                alt=""
                whileHover={{ scale: 1.25, rotate: i % 2 === 0 ? -12 : 12 }}
                style={{ width: 32, height: 32, objectFit: "contain" }}
              />
            ))}
          </div>

          <span
            className="type-hand"
            style={{ color: "#529dff", fontSize: 32, whiteSpace: "nowrap" }}
          >
            Playground - know more about us
          </span>

          <div className="playground-dock-stickers" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {PLAYGROUND_DATA.dockStickers.slice(3).map((src, i) => (
              <motion.img
                key={src}
                src={src}
                alt=""
                whileHover={{ scale: 1.25, rotate: i % 2 === 0 ? 12 : -12 }}
                style={{ width: 32, height: 32, objectFit: "contain" }}
              />
            ))}
          </div>
        </div>
      </div>

      <style>{`
        .playground-3col {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 20px;
        }
        .playground-5col {
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          gap: 16px;
        }
        @media (max-width: 1024px) {
          .playground-5col {
            grid-template-columns: repeat(2, 1fr);
          }
        }
        @media (max-width: 809.98px) {
          .playground-3col,
          .playground-5col {
            grid-template-columns: 1fr;
          }
          .playground-dock-stickers {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}
