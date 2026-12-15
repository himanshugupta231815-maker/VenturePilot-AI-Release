import React from "react";
import { useParams, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { WORKS_PROJECTS } from "../data/siteData";
import { useCursor } from "../components/CustomCursor";
import { RollingButton } from "../components/RollingButton";

export function WorkDetailPage() {
  const { slug } = useParams();
  const { setCursorBadge } = useCursor();
  const project = WORKS_PROJECTS.find((p) => p.slug === slug) || WORKS_PROJECTS[0];
  const related = WORKS_PROJECTS.filter((p) => p.slug !== project.slug).slice(0, 2);

  return (
    <div style={{ backgroundColor: "#ffffff", paddingTop: 156, paddingBottom: 120 }}>
      <article className="page-wrapper">
        <div
          className="section-container"
          style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 40 }}
        >
          {/* Centered Eyebrow + Title + Subtitle */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              gap: 20,
              maxWidth: 960,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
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

            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="type-h1"
              style={{ color: "#030f2e" }}
            >
              {project.title}
            </motion.h1>

            <p className="type-body" style={{ color: "#596078", maxWidth: 680 }}>
              {project.summary}
            </p>
          </div>

          {/* Hero Media */}
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.65 }}
            style={{
              width: "100%",
              maxWidth: 1092,
              borderRadius: 24,
              overflow: "hidden",
              maxHeight: 680,
              backgroundColor: "#f1f2f3",
            }}
          >
            {project.type === "video" ? (
              <video
                src={project.media}
                autoPlay
                loop
                muted
                playsInline
                style={{ width: "100%", height: 640, objectFit: "cover" }}
              />
            ) : (
              <img
                src={project.media}
                alt={project.title}
                style={{ width: "100%", height: 640, objectFit: "cover" }}
              />
            )}
          </motion.div>

          {/* ABOUT Narrative */}
          <div
            style={{
              width: "100%",
              maxWidth: 820,
              display: "flex",
              flexDirection: "column",
              gap: 20,
              paddingTop: 32,
              paddingBottom: 24,
            }}
          >
            <span className="type-small" style={{ color: "#596078", fontWeight: 700, letterSpacing: "0.08em" }}>
              ABOUT
            </span>
            {project.aboutParagraphs.map((para, i) => (
              <p key={i} className="type-body" style={{ color: "#02091d", fontSize: 22, lineHeight: 1.55 }}>
                {para}
              </p>
            ))}
          </div>

          {/* 3-Image Project Gallery */}
          <div
            style={{
              width: "100%",
              maxWidth: 1092,
              display: "flex",
              flexDirection: "column",
              gap: 20,
            }}
          >
            {project.gallery.map((imgUrl, idx) => (
              <motion.div
                key={imgUrl}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.55, delay: idx * 0.05 }}
                style={{ borderRadius: 24, overflow: "hidden", width: "100%" }}
              >
                <img
                  src={imgUrl}
                  alt={`${project.title} frame ${idx + 1}`}
                  style={{ width: "100%", maxHeight: 720, objectFit: "cover" }}
                />
              </motion.div>
            ))}
          </div>

          {/* MORE PROJECTS */}
          <div style={{ width: "100%", paddingTop: 96, display: "flex", flexDirection: "column", gap: 40 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 20,
              }}
            >
              <h2 className="type-h2" style={{ color: "#02091d" }}>
                MORE PROJECTS
              </h2>
              <RollingButton to="/works" variant="outline">
                See All Works
              </RollingButton>
            </div>

            <div className="more-projects-grid">
              {related.map((item) => (
                <Link
                  key={item.slug}
                  to={`/works/${item.slug}`}
                  onMouseEnter={() => setCursorBadge("View project")}
                  onMouseLeave={() => setCursorBadge(null)}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    textAlign: "center",
                    gap: 18,
                  }}
                >
                  <motion.div
                    whileHover={{ scale: 1.02 }}
                    className="work-cloud-mask"
                    style={{
                      width: "100%",
                      height: 460,
                      backgroundColor: "#f1f2f3",
                      overflow: "hidden",
                    }}
                  >
                    {item.type === "video" ? (
                      <video
                        src={item.media}
                        autoPlay
                        loop
                        muted
                        playsInline
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      />
                    ) : (
                      <img
                        src={item.media}
                        alt={item.title}
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      />
                    )}
                  </motion.div>

                  <div>
                    <span className="type-body" style={{ color: "#596078" }}>
                      {item.category}
                    </span>
                    <h3 className="type-h3" style={{ color: "#030f2e", fontSize: 44 }}>
                      {item.title}
                    </h3>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </article>

      <style>{`
        .more-projects-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 32px 16px;
        }
        @media (max-width: 809.98px) {
          .more-projects-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}
