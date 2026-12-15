import React, { useRef } from "react";
import { motion, useScroll, useTransform, useSpring } from "framer-motion";
import { CTA_BANNER } from "../data/siteData";
import { RollingButton } from "./RollingButton";

export function CtaBanner() {
  const containerRef = useRef(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start end", "start 0.08"],
  });

  const smoothProgress = useSpring(scrollYProgress, { stiffness: 320, damping: 42, mass: 0.6 });
  const scale = useTransform(smoothProgress, [0, 1], [0.7, 1]);
  const rotateX = useTransform(smoothProgress, [0, 1], [30, 0]);
  const innerImgScale = useTransform(smoothProgress, [0, 1], [1.3, 1.08]);

  return (
    <section
      ref={containerRef}
      className="page-wrapper"
      style={{
        backgroundColor: "#ffffff",
        position: "relative",
        zIndex: 2,
        paddingTop: 100,
        paddingBottom: 140,
        perspective: 1200,
      }}
    >
      <motion.div
        style={{
          scale,
          rotateX,
          transformOrigin: "50% 0%",
          transformStyle: "preserve-3d",
          maxWidth: 1200,
          margin: "0 auto",
          borderRadius: 24,
          overflow: "hidden",
          position: "relative",
          height: "calc(100vh * 0.8)",
          minHeight: 540,
          maxHeight: 900,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "56px 24px",
        }}
      >
        <motion.img
          src={CTA_BANNER.image}
          alt="Creative agency studio"
          style={{
            scale: innerImgScale,
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "50% 15%",
            zIndex: 0,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "rgba(3, 15, 46, 0.3)",
            zIndex: 1,
          }}
        />

        <div
          style={{
            position: "relative",
            zIndex: 2,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: 16,
            width: "100%",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 0 }}>
            <h2 className="type-h2" style={{ color: "#ffffff", margin: 0 }}>
              READY TO BE
            </h2>
            <motion.div
              style={{
                position: "relative",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                rotate: 3,
              }}
            >
              <motion.img
                src={CTA_BANNER.letsGoSvg}
                alt=""
                className="cta-sticker-left"
                animate={{ rotate: [-6, 6, -6], y: [0, -5, 0] }}
                transition={{ duration: 3.5, repeat: Infinity, ease: "easeInOut" }}
                style={{
                  position: "absolute",
                  left: -96,
                  top: -22,
                  width: 94,
                  height: "auto",
                  pointerEvents: "none",
                }}
              />
              <span
                className="type-h2"
                style={{
                  backgroundColor: "#ffffff",
                  color: "#02091d",
                  padding: "16px 36px 8px",
                  borderRadius: 112,
                  display: "inline-block",
                }}
              >
                FAMOUS?
              </span>
              <motion.img
                src={CTA_BANNER.beCoolSvg}
                alt=""
                className="cta-sticker-right"
                animate={{ rotate: [6, -6, 6], y: [0, 5, 0] }}
                transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
                style={{
                  position: "absolute",
                  right: -96,
                  bottom: -16,
                  width: 96,
                  height: "auto",
                  pointerEvents: "none",
                }}
              />
            </motion.div>
          </div>

          <motion.div
            initial={{ opacity: 0, rotate: 10, y: 10 }}
            whileInView={{ opacity: 1, rotate: 0, y: 0 }}
            viewport={{ once: true, amount: 0.5 }}
            transition={{ duration: 0.7, ease: [0.44, 0, 0.56, 1] }}
            style={{ marginTop: 12 }}
          >
            <RollingButton to="/contact" variant="primary">
              Book a Strategy Call
            </RollingButton>
          </motion.div>
        </div>
      </motion.div>

      <style>{`
        @media (max-width: 809.98px) {
          .cta-sticker-left,
          .cta-sticker-right {
            display: none !important;
          }
        }
      `}</style>
    </section>
  );
}
