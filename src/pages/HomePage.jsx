import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useScroll, useTransform, useSpring } from "framer-motion";
import {
  HERO_MEDIA,
  ABOUT_HOME,
  WORKS_PROJECTS,
  HOME_SERVICES,
  SUPERPOWERS,
  HOME_PROCESS,
  TRUSTED_BRANDS,
  WHY_US_CARDS,
  METRICS,
  TESTIMONIALS,
} from "../data/siteData";
import { HeroCloudSvg, CloudScallopDivider, LoftyLogo } from "../components/SvgAssets";
import { RollingButton } from "../components/RollingButton";
import { CtaBanner } from "../components/CtaBanner";

/* 1. GSAP-style Continuous Orbital + Mouse-Reactive Cloud Background (Ct from Framer) */
function CloudParallaxBg() {
  const cloudWrapRef = useRef(null);

  useEffect(() => {
    const el = cloudWrapRef.current;
    if (!el) return;

    let s = 0;
    let u = 0;
    let d = 0;
    let f = 0;
    let p = 0;
    let mouseActive = false;
    let introDone = false;

    const startTime = performance.now();
    const introDur = 4500;

    const onMouseMove = (e) => {
      if (!introDone) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);
      const hoverRadius = 600;
      if (dist < hoverRadius) {
        const factor = (1 - dist / hoverRadius) * 0.16;
        f = -dx * factor;
        p = -dy * factor;
        mouseActive = true;
      } else {
        mouseActive = false;
      }
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });

    let rafId = 0;
    const tick = (now) => {
      s += 0.015;
      const elapsed = now - startTime;
      const tIntro = Math.min(1, elapsed / introDur);
      const easeOut = 1 - Math.pow(1 - tIntro, 2);
      if (tIntro >= 1) introDone = true;

      const introY = (1 - easeOut) * 140;
      const driftX = Math.sin(s * 1.3) * 45;
      const driftY = Math.cos(s * 0.9) * 27;
      const rot = Math.sin(s * 0.7) * 3;
      const sc = 1 + Math.sin(s * 0.5) * 0.03;

      u += (f - u) * 0.08;
      d += (p - d) * 0.08;
      if (!mouseActive) {
        f *= 0.94;
        p *= 0.94;
      }

      el.style.transform = `translate3d(${driftX + u}px, ${driftY + d + introY}px, 0) rotate(${rot}deg) scale(${sc})`;
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", onMouseMove);
    };
  }, []);

  return (
    <div
      ref={cloudWrapRef}
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        zIndex: 0,
        willChange: "transform",
      }}
      aria-hidden="true"
    >
      <img
        src={HERO_MEDIA.cloudBg}
        alt=""
        style={{
          position: "absolute",
          top: "80%",
          left: -696,
          right: -696,
          width: "calc(100% + 1392px)",
          height: "auto",
          transform: "translateY(-50%) rotate(-360deg)",
          objectFit: "cover",
        }}
      />
    </div>
  );
}

/* 2. Character-by-character Spring Overshoot Hero Text */
function AnimatedHeroLine({ text, startDelay = 0, color = "#030f2e", baseIndex = 0 }) {
  const chars = text.split("");
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", justifyContent: "center" }}>
      {chars.map((ch, i) => (
        <motion.span
          key={`${text}-${i}`}
          initial={{ opacity: 0.001, x: 100, rotate: 5 }}
          animate={{ opacity: 1, x: 0, rotate: 0 }}
          transition={{
            delay: startDelay + (baseIndex + i) * 0.03,
            duration: 0.7,
            ease: [0, 1.52, 0.59, 1.14],
          }}
          style={{
            display: "inline-block",
            color,
            whiteSpace: ch === " " ? "pre" : "normal",
            willChange: "transform, opacity",
          }}
        >
          {ch}
        </motion.span>
      ))}
    </span>
  );
}

/* 3. Scroll-Linked Work Card with ±180px, ±10deg, 0.8->1 Entrance & In-Card "View project" Pill */
function WorkCard({ work, idx }) {
  const ref = useRef(null);
  const [hovered, setHovered] = useState(false);
  const isLeft = idx % 2 === 0;

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "start 0.1"],
  });
  const smooth = useSpring(scrollYProgress, { stiffness: 500, damping: 60, mass: 1 });

  const x = useTransform(smooth, [0, 1], [isLeft ? -180 : 180, 0]);
  const scale = useTransform(smooth, [0, 1], [0.8, 1]);
  const rotate = useTransform(smooth, [0, 1], [isLeft ? -10 : 10, 0]);

  return (
    <motion.div
      ref={ref}
      className="work-card-motion"
      style={{ x, scale, rotate, willChange: "transform" }}
    >
      <Link
        to={`/works/${work.slug}`}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          gap: 16,
          borderRadius: 24,
          backgroundColor: "#ffffff",
        }}
      >
        <div
          className="work-cloud-mask"
          style={{
            width: "100%",
            aspectRatio: "1.04537 / 1",
            backgroundColor: "#f1f2f3",
            overflow: "hidden",
            position: "relative",
          }}
        >
          <motion.div
            animate={{ scale: hovered ? 1.1 : 1 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            style={{ width: "100%", height: "100%" }}
          >
            {work.type === "video" ? (
              <video
                src={work.media}
                autoPlay
                loop
                muted
                playsInline
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : (
              <img
                src={work.media}
                alt={work.title}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            )}
          </motion.div>

          {/* Top-Left White "View project" Pill on Hover */}
          <motion.div
            initial={false}
            animate={{
              opacity: hovered ? 1 : 0,
              scale: hovered ? 1 : 0.9,
              rotate: hovered ? 0 : 5,
            }}
            transition={{ type: "spring", stiffness: 500, damping: 28 }}
            className="type-btn"
            style={{
              position: "absolute",
              top: 16,
              left: 16,
              backgroundColor: "#ffffff",
              color: "#030f2e",
              padding: "16px 32px",
              borderRadius: 40,
              boxShadow: "0 10px 24px rgba(3, 15, 46, 0.14)",
              pointerEvents: "none",
              zIndex: 3,
            }}
          >
            View project
          </motion.div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 4, padding: "0 16px" }}>
          <span className="type-body" style={{ color: "#596078" }}>
            {work.category}
          </span>
          <h3 className="type-h3" style={{ color: "#030f2e" }}>
            {work.title}
          </h3>
        </div>
      </Link>
    </motion.div>
  );
}

/* 4. Sticky Stacking + Rotating Service Card (rotate 10deg, scale 0.7 as next card covers it) */
function ServiceStackCard({ srv, idx, selfRef, nextRef }) {
  const isSticky = idx < 4;

  const { scrollYProgress: inProgress } = useScroll({
    target: selfRef,
    offset: ["start end", "start 0.35"],
  });
  const smoothIn = useSpring(inProgress, { stiffness: 500, damping: 60, mass: 1 });
  const inScale = useTransform(smoothIn, [0, 1], [0.9, 1]);
  const inY = useTransform(smoothIn, [0, 1], [20, 0]);

  const { scrollYProgress: outProgress } = useScroll({
    target: nextRef || selfRef,
    offset: ["start end", "start 0.08"],
  });
  const smoothOut = useSpring(outProgress, { stiffness: 500, damping: 60, mass: 1 });
  const outScale = useTransform(smoothOut, [0, 1], [1, isSticky && nextRef ? 0.7 : 1]);
  const outRotate = useTransform(smoothOut, [0, 1], [0, isSticky && nextRef ? 10 : 0]);

  return (
    <div
      ref={selfRef}
      className={isSticky ? "service-sticky-slot" : "service-last-slot"}
      style={{
        width: "100%",
        perspective: 1200,
      }}
    >
      <motion.div
        className="service-card-row"
        style={{
          scale: outScale,
          rotate: outRotate,
          y: inY,
          transformStyle: "preserve-3d",
          backgroundColor: srv.bg,
          color: srv.text,
          borderRadius: 24,
          padding: 32,
          minHeight: 620,
          display: "grid",
          gridTemplateColumns: "2fr 1fr",
          gap: 16,
          alignItems: "stretch",
          willChange: "transform",
        }}
      >
        <motion.div
          style={{
            scale: inScale,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 32,
            transformOrigin: "left center",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h3 className="type-h3" style={{ color: srv.text }}>
              {srv.title}
            </h3>
            <p className="type-body" style={{ color: srv.text, maxWidth: 650, opacity: 0.92 }}>
              {srv.desc}
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", maxWidth: 420 }}>
            {srv.items.map((item, i) => (
              <div
                key={item}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 16,
                  padding: "14px 0",
                  borderBottom: i < srv.items.length - 1 ? "1px solid rgba(2, 9, 29, 0.22)" : "none",
                }}
              >
                <span className="type-small" style={{ color: srv.text, minWidth: 30, opacity: 0.75 }}>
                  0{i + 1}
                </span>
                <span className="type-body" style={{ color: srv.text }}>
                  {item}
                </span>
              </div>
            ))}
          </div>
        </motion.div>

        <div
          style={{
            borderRadius: 16,
            overflow: "hidden",
            border: "3px solid #ffffff",
            height: "calc(100vh * 0.65)",
            maxHeight: 620,
            minHeight: 340,
            alignSelf: "center",
          }}
        >
          <img
            src={srv.image}
            alt={srv.title}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        </div>
      </motion.div>
    </div>
  );
}

/* 5. Scroll-Scaled Card Wrapper (Process, Why Us, Metrics) */
function ScrollScaleCard({ children, style = {} }) {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "start 0.35"],
  });
  const smooth = useSpring(scrollYProgress, { stiffness: 500, damping: 60, mass: 1 });
  const scale = useTransform(smooth, [0, 1], [0.9, 1]);
  const y = useTransform(smooth, [0, 1], [30, 0]);

  return (
    <motion.div ref={ref} style={{ scale, y, willChange: "transform", ...style }}>
      {children}
    </motion.div>
  );
}

/* 6. Exact Chat-Bubble Testimonial Row */
function TestimonialRow({ t }) {
  const ref = useRef(null);
  const isLeft = t.align === "left";

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "start 0.35"],
  });
  const smooth = useSpring(scrollYProgress, { stiffness: 500, damping: 60, mass: 1 });
  const x = useTransform(smooth, [0, 1], [isLeft ? -50 : 50, 0]);
  const scale = useTransform(smooth, [0, 1], [0.9, 1]);
  const opacity = useTransform(smooth, [0, 0.35, 1], [0, 0.7, 1]);

  return (
    <div
      ref={ref}
      style={{
        width: "100%",
        display: "flex",
        justifyContent: isLeft ? "flex-start" : "flex-end",
      }}
    >
      <motion.div
        className="testimonial-row-inner"
        style={{
          x,
          scale,
          opacity,
          width: "80%",
          display: "flex",
          flexDirection: isLeft ? "row" : "row-reverse",
          alignItems: "flex-end",
          gap: 32,
          willChange: "transform, opacity",
        }}
      >
        {/* Avatar OUTSIDE beside the chat bubble */}
        <img
          src={t.avatar}
          alt={t.name}
          className="testimonial-avatar"
          style={{
            width: 64,
            height: 64,
            borderRadius: 32,
            objectFit: "cover",
            flexShrink: 0,
          }}
        />

        {/* Bubble + Author below */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: isLeft ? "flex-start" : "flex-end",
            gap: 16,
          }}
        >
          <div
            style={{
              position: "relative",
              backgroundColor: t.bg,
              borderRadius: isLeft ? "24px 24px 24px 4px" : "24px 24px 4px 24px",
              padding: 24,
              width: "100%",
            }}
          >
            <h4 className="type-h4" style={{ color: "#02091d" }}>
              {t.quote}
            </h4>

            {/* Sticker on outer bottom corner with Framer hover spin (rotate 40deg, scale 1.1, y -10) */}
            <motion.img
              src={t.sticker}
              alt=""
              initial={{ opacity: 0, scale: 0.6, rotate: 30 }}
              whileInView={{ opacity: 1, scale: 1, rotate: -15 }}
              whileHover={{ rotate: 40, scale: 1.15, y: -10 }}
              viewport={{ once: true, amount: 0.5 }}
              transition={{ type: "spring", stiffness: 400, damping: 24 }}
              style={{
                position: "absolute",
                bottom: -16,
                right: isLeft ? -36 : "unset",
                left: isLeft ? "unset" : -44,
                width: "auto",
                height: 50,
                maxWidth: 136,
                objectFit: "contain",
                zIndex: 4,
                pointerEvents: "auto",
              }}
            />
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: isLeft ? "flex-start" : "flex-end",
              gap: 4,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span className="type-body" style={{ color: "#02091d", fontWeight: 700 }}>
                {t.name}
              </span>
              <span style={{ width: 4, height: 4, borderRadius: "50%", backgroundColor: "#02091d" }} />
              <span className="type-body" style={{ color: "#02091d" }}>
                {t.role}
              </span>
            </div>
            <span className="type-body" style={{ color: "#596078" }}>
              {t.company}
            </span>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

export function HomePage({ heroDelay = 0.05 }) {
  const homeWorks = WORKS_PROJECTS.slice(0, 4);
  const allChips = [...SUPERPOWERS.row1, ...SUPERPOWERS.row2];

  // Scroll refs for scroll-linked transforms
  const heroAboutWrapRef = useRef(null);
  const teamPhotoRef = useRef(null);
  const superpowersPhotoRef = useRef(null);
  const whyUsWrapRef = useRef(null);

  const serviceRef0 = useRef(null);
  const serviceRef1 = useRef(null);
  const serviceRef2 = useRef(null);
  const serviceRef3 = useRef(null);
  const serviceRef4 = useRef(null);
  const serviceRefs = [serviceRef0, serviceRef1, serviceRef2, serviceRef3, serviceRef4];

  // Hero text scroll-linked shrink & drift
  const { scrollYProgress: heroScroll } = useScroll({
    target: heroAboutWrapRef,
    offset: ["start start", "end end"],
  });
  const heroSmooth = useSpring(heroScroll, { stiffness: 500, damping: 60 });
  const heroTextScale = useTransform(heroSmooth, [0, 1], [1, 0.8]);
  const heroTextY = useTransform(heroSmooth, [0, 1], [0, 200]);

  // Team photo scroll-linked zoom (outer 0.7->1, inner 1.3->1)
  const { scrollYProgress: teamScroll } = useScroll({
    target: teamPhotoRef,
    offset: ["start end", "center center"],
  });
  const teamSmooth = useSpring(teamScroll, { stiffness: 500, damping: 60 });
  const teamOuterScale = useTransform(teamSmooth, [0, 1], [0.7, 1]);
  const teamInnerScale = useTransform(teamSmooth, [0, 1], [1.3, 1]);

  // Superpowers photo scroll-linked zoom (outer 0.7->1, inner 1.3 y:50 -> 1 y:0)
  const { scrollYProgress: superScroll } = useScroll({
    target: superpowersPhotoRef,
    offset: ["start end", "center center"],
  });
  const superSmooth = useSpring(superScroll, { stiffness: 500, damping: 60 });
  const superOuterScale = useTransform(superSmooth, [0, 1], [0.7, 1]);
  const superInnerScale = useTransform(superSmooth, [0, 1], [1.3, 1]);
  const superInnerY = useTransform(superSmooth, [0, 1], [50, 0]);

  // Trusted By sticky scale-down as Why Us cloud covers it
  const { scrollYProgress: trustedScroll } = useScroll({
    target: whyUsWrapRef,
    offset: ["start end", "start start"],
  });
  const trustedSmooth = useSpring(trustedScroll, { stiffness: 500, damping: 60 });
  const trustedScale = useTransform(trustedSmooth, [0, 1], [1, 0.8]);

  return (
    <div style={{ backgroundColor: "#ffffff", position: "relative", overflowX: "clip" }}>
      {/* HERO + ABOUT STICKY STACK */}
      <div ref={heroAboutWrapRef} style={{ position: "relative" }}>
        {/* 1. STICKY HERO */}
        <section
          className="hero-sticky-section"
          style={{
            position: "sticky",
            top: 0,
            height: "100vh",
            minHeight: 680,
            backgroundColor: "#529dff",
            padding: "100px 16px 0",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
            zIndex: 1,
          }}
        >
          {/* GSAP-style Orbital + Mouse-Reactive Cloud Background */}
          <CloudParallaxBg />

          {/* 2 Opposed Drifting White Cloud SVGs */}
          <motion.div
            className="hero-floating-cloud"
            animate={{ x: [0, 33, 0], y: [0, 13, 0], rotate: [0, 1.33, 0] }}
            transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
            style={{ position: "absolute", top: "22%", left: "15%", zIndex: 1, pointerEvents: "none" }}
          >
            <HeroCloudSvg />
          </motion.div>
          <motion.div
            className="hero-floating-cloud"
            animate={{ x: [0, -33, 0], y: [0, -13, 0], rotate: [0, 1.34, 0] }}
            transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
            style={{ position: "absolute", top: "19%", right: "15%", zIndex: 1, pointerEvents: "none" }}
          >
            <HeroCloudSvg />
          </motion.div>

          {/* Hero Centerpiece with Scroll-Linked Scale/Drift */}
          <motion.div
            style={{
              scale: heroTextScale,
              y: heroTextY,
              position: "relative",
              zIndex: 2,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              maxWidth: 1440,
              width: "100%",
              gap: 16,
              willChange: "transform",
            }}
          >
            <h1 className="type-h1" style={{ color: "#030f2e", margin: 0 }}>
              <AnimatedHeroLine text="WE CREATE" startDelay={heroDelay} baseIndex={0} />
            </h1>

            {/* Line 2 with rocking Eye & Rainbow stickers */}
            <div
              style={{
                position: "relative",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <motion.img
                src={HERO_MEDIA.eyeSticker}
                alt=""
                className="hero-flank-sticker"
                initial={{ opacity: 0, scale: 0, rotate: 21 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  rotate: [0, 18, 0],
                }}
                transition={{
                  opacity: { delay: heroDelay + 0.35, duration: 0.4 },
                  scale: { delay: heroDelay + 0.35, duration: 1.1, ease: [0, 1.52, 0.59, 1.14] },
                  rotate: { delay: heroDelay + 0.9, duration: 2, repeat: Infinity, ease: "easeInOut" },
                }}
                style={{
                  position: "absolute",
                  left: -108,
                  width: 90,
                  height: 90,
                  objectFit: "contain",
                  pointerEvents: "none",
                }}
              />
              <span className="type-h1" style={{ color: "#030f2e" }}>
                <AnimatedHeroLine text="CONTENT PEOPLE" startDelay={heroDelay} baseIndex={9} />
              </span>
              <motion.img
                src={HERO_MEDIA.rainbowSticker}
                alt=""
                className="hero-flank-sticker"
                initial={{ opacity: 0, scale: 0, rotate: 21 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  rotate: [0, 18, 0],
                }}
                transition={{
                  opacity: { delay: heroDelay + 0.35, duration: 0.4 },
                  scale: { delay: heroDelay + 0.35, duration: 1.1, ease: [0, 1.52, 0.59, 1.14] },
                  rotate: { delay: heroDelay + 0.9, duration: 2, repeat: Infinity, ease: "easeInOut" },
                }}
                style={{
                  position: "absolute",
                  right: -108,
                  width: 96,
                  height: 90,
                  objectFit: "contain",
                  pointerEvents: "none",
                }}
              />
            </div>

            {/* Line 3: CRAVE + Clean Borderless Rounded Video */}
            <div
              className="hero-crave-row"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 16,
                flexWrap: "wrap",
              }}
            >
              <span className="type-h1" style={{ color: "#ff742e" }}>
                <AnimatedHeroLine text="CRAVE" startDelay={heroDelay} color="#ff742e" baseIndex={23} />
              </span>
              <motion.div
                initial={{ opacity: 0, scale: 0.7, x: -50 }}
                animate={{ opacity: 1, scale: 1, x: 0 }}
                whileHover={{ scale: 1.04 }}
                transition={{
                  delay: heroDelay + 0.15,
                  duration: 0.65,
                  ease: [0, 1.52, 0.59, 1.14],
                }}
                style={{
                  width: 278,
                  height: 160,
                  borderRadius: 16,
                  overflow: "hidden",
                  backgroundColor: "#eaeaea",
                  flexShrink: 0,
                }}
              >
                <video
                  src={HERO_MEDIA.reelVideo}
                  autoPlay
                  loop
                  muted
                  playsInline
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              </motion.div>
            </div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: heroDelay + 0.4, duration: 0.7, ease: [0.44, 0, 0.56, 1] }}
              style={{ marginTop: 12 }}
            >
              <RollingButton to="/contact" variant="primary">
                Contact Us
              </RollingButton>
            </motion.div>
          </motion.div>
        </section>

        {/* Scalloped Cloud Divider transitioning Hero -> About (starts at y=100vh below fold) */}
        <div style={{ position: "relative", zIndex: 3, marginTop: 0 }}>
          <CloudScallopDivider color="#ffffff" direction="up" showBorder={true} />
        </div>

        {/* 2. ABOUT SECTION */}
        <section
          className="page-wrapper"
          style={{
            position: "relative",
            zIndex: 3,
            backgroundColor: "#ffffff",
            paddingTop: 56,
            paddingBottom: 140,
          }}
        >
          <div
            className="section-container"
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              gap: 40,
            }}
          >
            <motion.h4
              initial={{ opacity: 0.001, scale: 0.9, rotate: 2, y: 10 }}
              whileInView={{ opacity: 1, scale: 1, rotate: 0, y: 0 }}
              viewport={{ once: true, amount: 0.5 }}
              transition={{ duration: 0.6, ease: [0.44, 0, 0.56, 1] }}
              className="type-h4"
              style={{ color: "#596078" }}
            >
              {ABOUT_HOME.eyebrow}
            </motion.h4>

            <motion.h3
              initial={{ opacity: 0, scale: 0.9, rotate: 2, y: 20 }}
              whileInView={{ opacity: 1, scale: 1, rotate: 0, y: 0 }}
              viewport={{ once: true, amount: 0.35 }}
              transition={{ duration: 1.1, ease: [0, 1.52, 0.59, 1.14] }}
              className="type-h3"
              style={{ color: "#02091d", maxWidth: 1080 }}
            >
              An LA social media agency{" "}
              <motion.img
                src={ABOUT_HOME.rainbowSvg}
                alt=""
                animate={{ rotate: [-5, 5] }}
                transition={{ duration: 1.5, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" }}
                style={{
                  display: "inline-block",
                  verticalAlign: "middle",
                  width: 96,
                  height: 68,
                  margin: "0 4px",
                }}
              />{" "}
              turning brands into the ones everyone's talking about. Think of us{" "}
              <motion.img
                src={ABOUT_HOME.ninetiesSvg}
                alt=""
                animate={{ rotate: [5, -5] }}
                transition={{ duration: 1.5, delay: 0.3, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" }}
                style={{
                  display: "inline-block",
                  verticalAlign: "middle",
                  width: 81,
                  height: 66,
                  margin: "0 4px",
                }}
              />{" "}
              as your hype team, content factory, and strategy brain in one{" "}
              <motion.img
                src={ABOUT_HOME.heartSvg}
                alt=""
                animate={{ rotate: [-5, 5] }}
                transition={{ duration: 1.5, delay: 0.6, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" }}
                style={{
                  display: "inline-block",
                  verticalAlign: "middle",
                  width: 71,
                  height: 65,
                  margin: "0 4px",
                }}
              />{" "}
              sleek package.
            </motion.h3>

            <motion.div
              initial={{ opacity: 0, rotate: 10, y: 10 }}
              whileInView={{ opacity: 1, rotate: 0, y: 0 }}
              viewport={{ once: true, amount: 0.5 }}
              transition={{ duration: 0.7, ease: [0.44, 0, 0.56, 1] }}
            >
              <RollingButton to="/about" variant="outline">
                About Us
              </RollingButton>
            </motion.div>

            {/* Team Photo with Scroll-Linked Zoom & In-Photo Handwritten Pills */}
            <motion.div
              ref={teamPhotoRef}
              style={{
                scale: teamOuterScale,
                position: "relative",
                width: "100%",
                maxWidth: 1200,
                borderRadius: 24,
                overflow: "hidden",
                marginTop: 24,
                willChange: "transform",
              }}
            >
              <motion.div
                style={{
                  scale: teamInnerScale,
                  width: "100%",
                  aspectRatio: "1.55667 / 1",
                  maxHeight: 820,
                  willChange: "transform",
                }}
              >
                <img
                  src={ABOUT_HOME.teamPhoto}
                  alt="Lofty Lab Creative Team"
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              </motion.div>

              {/* Pill 1: top: 121px, left: 16%, rotate: -11deg, border-radius: 32px 8px */}
              <motion.div
                initial={{ opacity: 0, scale: 0.6, rotate: 30 }}
                whileInView={{ opacity: 1, scale: 1, rotate: -11 }}
                whileHover={{ scale: 1.08, rotate: -4 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ duration: 1.1, ease: [0, 1.52, 0.59, 1.14] }}
                className="type-hand photo-pill-left"
                style={{
                  position: "absolute",
                  top: "15.7%",
                  left: "16%",
                  transform: "translateX(-50%)",
                  backgroundColor: "#e5a0fa",
                  color: "#26132b",
                  padding: "12px 16px 12px 12px",
                  borderRadius: "32px 8px",
                  zIndex: 3,
                  whiteSpace: "nowrap",
                }}
              >
                here's our team
              </motion.div>

              {/* Pill 2: top: 179px, left: 86%, rotate: 14deg, border-radius: 32px 8px */}
              <motion.div
                initial={{ opacity: 0, scale: 0.6, rotate: -30 }}
                whileInView={{ opacity: 1, scale: 1, rotate: 14 }}
                whileHover={{ scale: 1.08, rotate: 4 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ duration: 1.1, delay: 0.15, ease: [0, 1.52, 0.59, 1.14] }}
                className="type-hand photo-pill-right"
                style={{
                  position: "absolute",
                  top: "23.2%",
                  left: "82%",
                  transform: "translateX(-50%)",
                  backgroundColor: "#f8f47c",
                  color: "#3d3c00",
                  padding: "12px 17px 12px 12px",
                  borderRadius: "32px 8px",
                  zIndex: 3,
                  whiteSpace: "nowrap",
                }}
              >
                let's say hi!
              </motion.div>
            </motion.div>
          </div>
        </section>
      </div>

      {/* FOREGROUND SECTIONS */}
      <div style={{ position: "relative", zIndex: 3, backgroundColor: "#ffffff" }}>
        {/* 3. OUR WORKS SECTION */}
        <section
          className="page-wrapper"
          style={{ backgroundColor: "#ffffff", paddingTop: 60, paddingBottom: 140, overflowX: "clip" }}
        >
          <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 56 }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 24,
              }}
            >
              <h2 className="type-h2" style={{ color: "#02091d" }}>
                OUR WORKS
              </h2>
              <RollingButton to="/works" variant="outline">
                See All Works
              </RollingButton>
            </div>

            <div className="works-grid-2x2">
              {homeWorks.map((work, idx) => (
                <WorkCard key={work.slug} work={work} idx={idx} />
              ))}
            </div>
          </div>
        </section>

        {/* 4. OUR SERVICES SECTION (Sticky Stacking + 10deg Rotate / 0.7 Scale) */}
        <section
          className="page-wrapper"
          style={{ backgroundColor: "#ffffff", paddingTop: 60, paddingBottom: 160 }}
        >
          <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 56 }}>
            <h2 className="type-h2" style={{ color: "#02091d", textAlign: "center" }}>
              OUR SERVICES
            </h2>

            <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
              {HOME_SERVICES.map((srv, idx) => (
                <ServiceStackCard
                  key={srv.title}
                  srv={srv}
                  idx={idx}
                  selfRef={serviceRefs[idx]}
                  nextRef={idx < 4 ? serviceRefs[idx + 1] : null}
                />
              ))}
            </div>
          </div>
        </section>

        {/* 5. OUR SUPERPOWERS SECTION (Single-Row Bobbing Marquee + Edge Fade) */}
        <section
          className="page-wrapper"
          style={{
            backgroundColor: "#ffffff",
            paddingTop: 60,
            paddingBottom: 140,
            overflow: "hidden",
          }}
        >
          <div
            className="section-container"
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 56,
            }}
          >
            <h2 className="type-h2" style={{ color: "#02091d", textAlign: "center" }}>
              OUR SUPERPOWERS
            </h2>

            {/* Center Cloud-Masked Photo + Rocking Flanking Stickers */}
            <div
              style={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "100%",
                maxWidth: 960,
              }}
            >
              <motion.img
                src={HERO_MEDIA.eyeSticker}
                alt=""
                className="superpower-flank-sticker"
                initial={{ opacity: 0, scale: 0, rotate: 21 }}
                whileInView={{ opacity: 1, scale: 1, rotate: [0, 18, 0] }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{
                  opacity: { duration: 0.4 },
                  scale: { duration: 1.2, ease: [0, 1.52, 0.59, 1.14] },
                  rotate: { delay: 0.6, duration: 2, repeat: Infinity, ease: "easeInOut" },
                }}
                style={{
                  position: "absolute",
                  left: 16,
                  top: "50%",
                  transform: "translateY(-50%)",
                  width: 96,
                  height: 96,
                  objectFit: "contain",
                  zIndex: 3,
                }}
              />

              <motion.div
                ref={superpowersPhotoRef}
                style={{
                  scale: superOuterScale,
                  width: "100%",
                  maxWidth: 720,
                  willChange: "transform",
                }}
              >
                <div
                  className="superpowers-cloud-mask"
                  style={{
                    width: "100%",
                    aspectRatio: "1.75439 / 1",
                    overflow: "hidden",
                  }}
                >
                  <motion.img
                    src={SUPERPOWERS.photo}
                    alt="Lofty Lab Creative Team Superpowers"
                    style={{
                      scale: superInnerScale,
                      y: superInnerY,
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      willChange: "transform",
                    }}
                  />
                </div>
              </motion.div>

              <motion.img
                src={HERO_MEDIA.rainbowSticker}
                alt=""
                className="superpower-flank-sticker"
                initial={{ opacity: 0, scale: 0, rotate: 21 }}
                whileInView={{ opacity: 1, scale: 1, rotate: [0, 18, 0] }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{
                  opacity: { duration: 0.4 },
                  scale: { delay: 0.15, duration: 1.2, ease: [0, 1.52, 0.59, 1.14] },
                  rotate: { delay: 0.75, duration: 2, repeat: Infinity, ease: "easeInOut" },
                }}
                style={{
                  position: "absolute",
                  right: 16,
                  top: "50%",
                  transform: "translateY(-50%)",
                  width: 104,
                  height: 96,
                  objectFit: "contain",
                  zIndex: 3,
                }}
              />
            </div>

            {/* Single-Row Continuous Edge-Faded Marquee with Alternating Vertical Bob */}
            <div
              style={{
                width: "100%",
                height: 110,
                display: "flex",
                alignItems: "flex-start",
                overflow: "hidden",
                WebkitMaskImage: "linear-gradient(90deg, rgba(0,0,0,0) 0%, #000 10%, #000 90%, rgba(0,0,0,0) 100%)",
                maskImage: "linear-gradient(90deg, rgba(0,0,0,0) 0%, #000 10%, #000 90%, rgba(0,0,0,0) 100%)",
              }}
            >
              <div className="marquee-track-left" style={{ alignItems: "flex-start", paddingTop: 12 }}>
                {[...allChips, ...allChips, ...allChips].map((pill, i) => {
                  const bobs = i % 2 === 0;
                  return (
                    <motion.div
                      key={`chip-${i}`}
                      animate={bobs ? { y: [0, 34, 0] } : { y: [34, 0, 34] }}
                      transition={{
                        duration: 4.5,
                        repeat: Infinity,
                        ease: [0.44, 0, 0.56, 1],
                        delay: (i % 4) * 0.4,
                      }}
                      whileHover={{ scale: 1.05 }}
                      className="type-small"
                      style={{
                        backgroundColor: pill.bg,
                        color: pill.text,
                        borderRadius: 24,
                        padding: "6px 14px",
                        fontWeight: 500,
                        whiteSpace: "nowrap",
                        marginRight: 24,
                      }}
                    >
                      {pill.label}
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 6. OUR PROCESS SECTION (Center-Aligned Cards + Rocking Centered Icons) */}
        <section
          className="page-wrapper"
          style={{ backgroundColor: "#ffffff", paddingTop: 60, paddingBottom: 140 }}
        >
          <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 56 }}>
            <h2 className="type-h2" style={{ color: "#02091d", textAlign: "center" }}>
              OUR PROCESS
            </h2>

            <div className="process-3col">
              {HOME_PROCESS.map((step, idx) => (
                <ScrollScaleCard key={step.num}>
                  <motion.div
                    whileHover={{ y: -6 }}
                    transition={{ type: "spring", stiffness: 360, damping: 24 }}
                    style={{
                      backgroundColor: step.bg,
                      color: step.text,
                      borderRadius: 24,
                      padding: 24,
                      height: 432,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "space-between",
                      textAlign: "center",
                    }}
                  >
                    <span className="type-body" style={{ color: step.text, fontWeight: 500 }}>
                      {step.num}
                    </span>

                    <motion.img
                      src={step.svg}
                      alt=""
                      initial={{ opacity: 0, scale: 0, rotate: 21 }}
                      whileInView={{ opacity: 1, scale: 1, rotate: [0, 18, 0] }}
                      viewport={{ once: true, amount: 0.4 }}
                      transition={{
                        opacity: { duration: 0.4 },
                        scale: { delay: idx * 0.1, duration: 1.1, ease: [0, 1.52, 0.59, 1.14] },
                        rotate: { delay: 0.5, duration: 2.2, repeat: Infinity, ease: "easeInOut" },
                      }}
                      style={{ width: 150, height: 150, objectFit: "contain" }}
                    />

                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <h4 className="type-h4" style={{ color: step.text }}>
                        {step.title}
                      </h4>
                      <p className="type-body" style={{ color: step.text, opacity: 0.92 }}>
                        {step.desc}
                      </p>
                    </div>
                  </motion.div>
                </ScrollScaleCard>
              ))}
            </div>
          </div>
        </section>

        {/* 7. TRUSTED BY (STICKY + SCALE DOWN) + WHY US (BLUE CLOUD OVERLAY) */}
        <div style={{ position: "relative", backgroundColor: "#ffffff" }}>
          <section
            className="page-wrapper trusted-sticky-section"
            style={{
              position: "sticky",
              top: 0,
              backgroundColor: "#ffffff",
              paddingTop: 180,
              paddingBottom: 240,
              zIndex: 1,
              overflowX: "clip",
            }}
          >
            <motion.div
              className="section-container trusted-row"
              style={{
                scale: trustedScale,
                display: "grid",
                gridTemplateColumns: "auto 1fr",
                alignItems: "center",
                gap: 32,
                willChange: "transform",
              }}
            >
              <h2 className="type-h2" style={{ color: "#02091d", whiteSpace: "nowrap" }}>
                TRUSTED BY
              </h2>

              <div
                style={{
                  overflow: "hidden",
                  width: "100%",
                  WebkitMaskImage: "linear-gradient(90deg, rgba(0,0,0,0) 0%, #000 10%, #000 90%, rgba(0,0,0,0) 100%)",
                  maskImage: "linear-gradient(90deg, rgba(0,0,0,0) 0%, #000 10%, #000 90%, rgba(0,0,0,0) 100%)",
                }}
              >
                <div className="marquee-track-left" style={{ alignItems: "center" }}>
                  {[...TRUSTED_BRANDS, ...TRUSTED_BRANDS, ...TRUSTED_BRANDS].map((brand, idx) => (
                    <motion.div
                      key={`${brand.name}-${idx}`}
                      whileHover={{ scale: 1.08, rotate: 4 }}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 12,
                        marginRight: 28,
                        flexShrink: 0,
                      }}
                    >
                      <div
                        style={{
                          width: 90,
                          height: 90,
                          borderRadius: "50%",
                          border: `3px solid ${brand.border}`,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          padding: 18,
                          backgroundColor: "#ffffff",
                        }}
                      >
                        <img
                          src={brand.logo}
                          alt={brand.name}
                          style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
                        />
                      </div>
                      <span className="type-body" style={{ color: "#02091d", fontSize: 18 }}>
                        {brand.name}
                      </span>
                    </motion.div>
                  ))}
                </div>
              </div>
            </motion.div>
          </section>

          {/* Blue Scalloped Why Us Overlay */}
          <div ref={whyUsWrapRef} style={{ position: "relative", zIndex: 2, marginTop: -120 }}>
            <CloudScallopDivider color="#529dff" direction="up" showBorder={true} />

            <section
              className="page-wrapper"
              style={{
                backgroundColor: "#529dff",
                paddingTop: 64,
                paddingBottom: 96,
              }}
            >
              <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 56 }}>
                <h2 className="type-h2" style={{ color: "#030f2e", textAlign: "center" }}>
                  WHY US?
                </h2>

                <div className="whyus-grid-2x2">
                  {WHY_US_CARDS.map((card, idx) => (
                    <ScrollScaleCard key={card.num}>
                      <motion.div
                        whileHover={{ y: -5 }}
                        style={{
                          backgroundColor: "#ffffff",
                          borderRadius: 24,
                          padding: 28,
                          height: 392,
                          position: "relative",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                          gap: 24,
                        }}
                      >
                        <span
                          className="type-body"
                          style={{
                            position: "absolute",
                            right: 24,
                            top: 24,
                            color: "#596078",
                            fontWeight: 500,
                          }}
                        >
                          {card.num}
                        </span>

                        <motion.img
                          src={card.svg}
                          alt=""
                          initial={{ opacity: 0, scale: 0, rotate: 21 }}
                          whileInView={{ opacity: 1, scale: 1, rotate: [0, 14, 0] }}
                          viewport={{ once: true, amount: 0.4 }}
                          transition={{
                            opacity: { duration: 0.4 },
                            scale: { delay: idx * 0.08, duration: 1.1, ease: [0, 1.52, 0.59, 1.14] },
                            rotate: { delay: 0.5, duration: 2.2, repeat: Infinity, ease: "easeInOut" },
                          }}
                          style={{ width: 150, height: 150, objectFit: "contain" }}
                        />

                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                          <h4 className="type-h4" style={{ color: "#02091d" }}>
                            {card.title}
                          </h4>
                          <p className="type-body" style={{ color: "#596078" }}>
                            {card.desc}
                          </p>
                        </div>
                      </motion.div>
                    </ScrollScaleCard>
                  ))}
                </div>
              </div>
            </section>

            <CloudScallopDivider color="#529dff" direction="down" showBorder={false} />
          </div>
        </div>

        {/* 8. METRICS SECTION */}
        <section
          className="page-wrapper"
          style={{ backgroundColor: "#ffffff", paddingTop: 100, paddingBottom: 140 }}
        >
          <div className="section-container" style={{ display: "flex", flexDirection: "column", gap: 56 }}>
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              whileInView={{ opacity: 1, scale: 1, y: 0 }}
              viewport={{ once: true, amount: 0.5 }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexWrap: "wrap",
                gap: 16,
              }}
            >
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: "50%",
                  backgroundColor: "#529dff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <LoftyLogo width={42} height={18} color="#ffffff" />
              </div>
              <h4 className="type-h4" style={{ color: "#02091d" }}>
                LOFTY LAB
              </h4>
              <span className="type-body" style={{ color: "#9a9da6" }}>
                (SINCE 2025)
              </span>
            </motion.div>

            <div className="process-3col">
              {METRICS.map((m) => (
                <ScrollScaleCard key={m.label}>
                  <motion.div
                    whileHover={{ scale: 1.02 }}
                    style={{
                      backgroundColor: m.bg,
                      color: m.text,
                      borderRadius: 24,
                      height: 258,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      textAlign: "center",
                      padding: "56px 24px",
                      gap: 8,
                    }}
                  >
                    <span className="type-h2" style={{ color: m.text }}>
                      {m.value}
                    </span>
                    <span className="type-body" style={{ color: m.text }}>
                      {m.label}
                    </span>
                  </motion.div>
                </ScrollScaleCard>
              ))}
            </div>
          </div>
        </section>

        {/* 9. TESTIMONIALS SECTION */}
        <section
          className="page-wrapper"
          style={{ backgroundColor: "#ffffff", paddingTop: 40, paddingBottom: 80, overflowX: "clip" }}
        >
          <div
            className="section-container"
            style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 56 }}
          >
            <h2
              className="type-h2"
              style={{ color: "#02091d", textAlign: "center", maxWidth: 850 }}
            >
              DON'T JUST TAKE OUR WORDS FOR IT
            </h2>

            <div
              style={{
                width: "100%",
                display: "flex",
                flexDirection: "column",
                gap: 44,
              }}
            >
              {TESTIMONIALS.map((t) => (
                <TestimonialRow key={t.name} t={t} />
              ))}
            </div>
          </div>
        </section>

        {/* 10. FINAL CTA BANNER */}
        <CtaBanner />
      </div>

      {/* Responsive Overrides */}
      <style>{`
        .works-grid-2x2 {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 56px 16px;
        }
        .process-3col {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 16px;
        }
        .whyus-grid-2x2 {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 16px;
        }
        .service-sticky-slot {
          position: sticky;
          top: 56px;
          z-index: 1;
        }
        .service-last-slot {
          position: relative;
          z-index: 1;
        }
        @media (max-width: 1024px) {
          .service-card-row {
            grid-template-columns: 1fr !important;
          }
          .trusted-row {
            grid-template-columns: 1fr !important;
            text-align: center;
          }
        }
        @media (max-width: 809.98px) {
          .hero-sticky-section {
            height: auto !important;
            min-height: 620px !important;
            position: relative !important;
            padding: 132px 16px 64px !important;
          }
          .service-sticky-slot {
            position: relative !important;
            top: unset !important;
          }
          .trusted-sticky-section {
            position: relative !important;
            padding-top: 64px !important;
            padding-bottom: 100px !important;
          }
          .hero-flank-sticker,
          .hero-floating-cloud,
          .superpower-flank-sticker {
            display: none !important;
          }
          .works-grid-2x2,
          .process-3col,
          .whyus-grid-2x2 {
            grid-template-columns: 1fr !important;
          }
          .photo-pill-left {
            left: 24% !important;
            top: 10% !important;
          }
          .photo-pill-right {
            left: 74% !important;
            top: 14% !important;
          }
          .testimonial-row-inner {
            width: 100% !important;
            gap: 16px !important;
          }
          .testimonial-avatar {
            width: 40px !important;
            height: 40px !important;
          }
        }
      `}</style>
    </div>
  );
}
