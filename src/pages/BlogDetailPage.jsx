import React from "react";
import { useParams, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { BLOG_POSTS } from "../data/siteData";
import { useCursor } from "../components/CustomCursor";

export function BlogDetailPage() {
  const { slug } = useParams();
  const { setCursorBadge } = useCursor();
  const post = BLOG_POSTS.find((p) => p.slug === slug) || BLOG_POSTS[0];
  const moreBlogs = BLOG_POSTS.filter((p) => p.slug !== post.slug).slice(0, 2);

  return (
    <div style={{ backgroundColor: "#ffffff", paddingTop: 156, paddingBottom: 120 }}>
      <article className="page-wrapper">
        <div
          className="section-container"
          style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 40 }}
        >
          {/* Header */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              gap: 18,
              maxWidth: 880,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span
                className="type-hand"
                style={{
                  padding: "6px 18px",
                  borderRadius: 999,
                  backgroundColor: post.tagBg,
                  color: post.tagText,
                  fontSize: 28,
                }}
              >
                {post.tag}
              </span>
              <span className="type-body" style={{ color: "#596078" }}>
                {post.category}
              </span>
            </div>

            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="type-h3"
              style={{ color: "#030f2e", fontSize: "clamp(38px, 5vw, 64px)" }}
            >
              {post.title}
            </motion.h1>

            <p className="type-body" style={{ color: "#596078", maxWidth: 640 }}>
              {post.summary}
            </p>
          </div>

          {/* Hero Image */}
          <div
            style={{
              width: "100%",
              maxWidth: 1092,
              height: 580,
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
          </div>

          {/* Content Paragraphs */}
          <div
            style={{
              width: "100%",
              maxWidth: 780,
              display: "flex",
              flexDirection: "column",
              gap: 24,
              paddingTop: 24,
            }}
          >
            <span className="type-small" style={{ color: "#596078", fontWeight: 700, letterSpacing: "0.08em" }}>
              CONTENT
            </span>
            {post.paragraphs.map((para, idx) => (
              <p
                key={idx}
                className="type-body"
                style={{ color: "#02091d", fontSize: 20, lineHeight: 1.6 }}
              >
                {para}
              </p>
            ))}
          </div>

          {/* More Blogs */}
          <div style={{ width: "100%", paddingTop: 96, display: "flex", flexDirection: "column", gap: 36 }}>
            <h2 className="type-h2" style={{ color: "#02091d" }}>
              More blogs
            </h2>

            <div className="more-blogs-grid">
              {moreBlogs.map((item) => (
                <Link
                  key={item.slug}
                  to={`/blog/${item.slug}`}
                  onMouseEnter={() => setCursorBadge("Read")}
                  onMouseLeave={() => setCursorBadge(null)}
                  style={{
                    backgroundColor: "#f1f2f3",
                    borderRadius: 24,
                    padding: 28,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: 20,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span
                      className="type-hand"
                      style={{
                        padding: "4px 16px",
                        borderRadius: 999,
                        backgroundColor: item.tagBg,
                        color: item.tagText,
                        fontSize: 28,
                      }}
                    >
                      {item.tag}
                    </span>
                    <span className="type-small" style={{ color: "#9a9da6" }}>
                      {item.date}
                    </span>
                  </div>

                  <div>
                    <h3 className="type-h4" style={{ color: "#030f2e", fontSize: 32 }}>
                      {item.title}
                    </h3>
                    <p className="type-body" style={{ color: "#596078", marginTop: 10 }}>
                      {item.summary}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </article>

      <style>{`
        .more-blogs-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 16px;
        }
        @media (max-width: 809.98px) {
          .more-blogs-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}
