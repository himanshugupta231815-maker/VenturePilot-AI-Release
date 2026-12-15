import React from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { BLOG_POSTS } from "../data/siteData";
import { CtaBanner } from "../components/CtaBanner";
import { useCursor } from "../components/CustomCursor";

const BLOG_LETTERS = [
  { char: "B", bg: "#529dff", text: "#030f2e", tilt: -4 },
  { char: "L", bg: "#ff742e", text: "#030f2e", tilt: 3 },
  { char: "O", bg: "#f8f47c", text: "#030f2e", tilt: -2 },
  { char: "G", bg: "#e5a0fa", text: "#030f2e", tilt: 4 },
];

export function BlogPage() {
  const { setCursorBadge } = useCursor();

  return (
    <div style={{ backgroundColor: "#ffffff", paddingTop: 148 }}>
      {/* Hero B L O G Letter Tiles */}
      <section className="page-wrapper" style={{ paddingBottom: 80 }}>
        <div
          className="section-container blog-letters-row"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: 16,
          }}
        >
          {BLOG_LETTERS.map((tile, idx) => (
            <motion.div
              key={tile.char}
              initial={{ opacity: 0, y: 28, rotate: tile.tilt }}
              animate={{ opacity: 1, y: 0, rotate: 0 }}
              whileHover={{ rotate: tile.tilt, scale: 1.04, y: -6 }}
              transition={{ duration: 0.55, delay: idx * 0.06, ease: [0.22, 1, 0.36, 1] }}
              style={{
                backgroundColor: tile.bg,
                color: tile.text,
                borderRadius: 24,
                height: 260,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <span className="type-h1" style={{ color: tile.text }}>
                {tile.char}
              </span>
            </motion.div>
          ))}
        </div>
      </section>

      {/* 6 Blog Post Cards */}
      <section className="page-wrapper" style={{ paddingBottom: 60 }}>
        <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 64 }}>
          {BLOG_POSTS.map((post, idx) => (
            <motion.article
              key={post.slug}
              initial={{ opacity: 0, y: 28 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.18 }}
              transition={{ duration: 0.55, delay: idx * 0.04 }}
            >
              <Link
                to={`/blog/${post.slug}`}
                onMouseEnter={() => setCursorBadge("Read")}
                onMouseLeave={() => setCursorBadge(null)}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 24,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 20,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
                    <span
                      className="type-hand"
                      style={{
                        width: 68,
                        height: 68,
                        borderRadius: "50%",
                        backgroundColor: post.tagBg,
                        color: post.tagText,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 34,
                        flexShrink: 0,
                      }}
                    >
                      {post.tag}
                    </span>
                    <div>
                      <h2 className="type-h4" style={{ color: "#030f2e" }}>
                        {post.title}
                      </h2>
                      <p className="type-body" style={{ color: "#596078", marginTop: 6 }}>
                        {post.summary}
                      </p>
                    </div>
                  </div>

                  <span className="type-small" style={{ color: "#9a9da6", fontWeight: 600 }}>
                    {post.date}
                  </span>
                </div>

                <motion.div
                  whileHover={{ scale: 1.012 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  style={{
                    width: "100%",
                    height: 600,
                    borderRadius: 24,
                    overflow: "hidden",
                    backgroundColor: "#f1f2f3",
                  }}
                >
                  <img
                    src={post.image}
                    alt={post.title}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </motion.div>
              </Link>
            </motion.article>
          ))}
        </div>
      </section>

      <CtaBanner />

      <style>{`
        @media (max-width: 809.98px) {
          .blog-letters-row {
            grid-template-columns: repeat(2, 1fr) !important;
          }
        }
      `}</style>
    </div>
  );
}
