import React, { useEffect, useRef, useState } from "react";
import { PRELOADER_STICKERS } from "../data/siteData";

// Exact Framer particle physics (vt + yt from PgKRpBwpooV)
function makePrng(seed) {
  if (!seed) return Math.random;
  let t = seed >>> 0;
  return () => {
    t = (t + 1831565813) | 0;
    let e = Math.imul(t ^ (t >>> 15), 1 | t);
    e = (e + Math.imul(e ^ (e >>> 7), 61 | e)) ^ e;
    return ((e ^ (e >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a, b, t) => a + (b - a) * t;
const backOut = (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;

const PRELOADER_CONFIG = {
  alternate: true,
  apexTime: 1.25,
  drag: 0.15,
  heightMax: 95,
  heightMin: 65,
  outward: 35,
  outwardJitter: 40,
  pop: true,
  seed: 0,
  spawnSpread: 20,
  spin: 90,
  stagger: 0.24,
  staggerJitter: 0.04,
  startDelay: 0.2,
  startSide: "left",
  tilt: 18,
  timeJitter: 5,
};

function spawnParticle(idx, widthPx, W, H, rand, cfg, baseTime) {
  const T = Math.max(0.15, cfg.apexTime * lerp(1 - cfg.timeJitter / 100, 1 + cfg.timeJitter / 100, rand()));
  const d = (lerp(cfg.heightMin, cfg.heightMax, rand()) / 100) * H;
  const dir = (idx % 2 === 0) === (cfg.startSide === "left") ? -1 : 1;
  const spread = dir * lerp(0.15, 1, rand()) * (cfg.spawnSpread / 200) * W;
  const x0 = W / 2 + spread;
  const outwardDist = (cfg.outward / 100) * W * lerp(1 - cfg.outwardJitter / 100, 1 + cfg.outwardJitter / 100, rand());
  const y0 = H + widthPx * 0.6;
  const apexY = H - d;
  const rise = y0 - apexY;
  const jitter = (rand() - 0.5) * 2 * cfg.staggerJitter;

  return {
    t0: baseTime + cfg.startDelay + Math.max(0, idx * cfg.stagger + jitter),
    T,
    x: x0,
    y: y0,
    vx: (dir * outwardDist) / T,
    vy: (-2 * rise) / T,
    g: (2 * rise) / (T * T),
    rot: (rand() - 0.5) * 2 * cfg.tilt,
    vr: dir * lerp(0.35, 1, rand()) * cfg.spin,
    w: widthPx,
    age: 0,
    alive: false,
    done: false,
  };
}

const STICKER_WIDTHS = [240, 160, 160, 160, 160, 160, 160, 200, 100, 160];

export function Preloader({ onComplete }) {
  const containerRef = useRef(null);
  const imgRefs = useRef([]);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const W = window.innerWidth;
    const H = window.innerHeight;
    const sizeScale = W < 810 ? 0.5 : W < 1200 ? 0.8 : 1;
    const rand = makePrng(PRELOADER_CONFIG.seed);

    const particles = PRELOADER_STICKERS.map((s, idx) =>
      spawnParticle(idx, (STICKER_WIDTHS[idx] || 160) * sizeScale, W, H, rand, PRELOADER_CONFIG, 0)
    );

    imgRefs.current.forEach((img) => {
      if (img) img.style.visibility = "hidden";
    });

    let elapsed = 0;
    let prev = performance.now();
    let rafId = 0;
    let completedFired = false;

    const tick = (now) => {
      const dt = Math.min((now - prev) / 1000, 1 / 30);
      prev = now;
      elapsed += dt;

      const dragFactor = Math.exp(-PRELOADER_CONFIG.drag * dt);
      let allDone = true;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const node = imgRefs.current[i];
        if (p.done || !node) continue;
        allDone = false;
        if (elapsed < p.t0) continue;

        if (!p.alive) {
          p.alive = true;
          node.style.visibility = "visible";
        }

        p.age += dt;
        p.vy += p.g * dt;
        p.vx *= dragFactor;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;

        const scale = PRELOADER_CONFIG.pop ? lerp(0.45, 1, backOut(Math.min(1, p.age / 0.35))) : 1;
        node.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) translate(-50%, -50%) rotate(${p.rot}deg) scale(${scale})`;

        if (p.vy > 0 && p.y > H + p.w * 1.2) {
          p.done = true;
          node.style.visibility = "hidden";
        }
      }

      if (allDone) {
        if (!completedFired) {
          completedFired = true;
          onComplete?.();
          setFinished(true);
        }
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [onComplete]);

  if (finished) return null;

  const sizeScale = typeof window !== "undefined" ? (window.innerWidth < 810 ? 0.5 : window.innerWidth < 1200 ? 0.8 : 1) : 1;

  return (
    <div
      ref={containerRef}
      data-framer-name="Preloader"
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 800,
        pointerEvents: "none",
        overflow: "visible",
      }}
    >
      {PRELOADER_STICKERS.map((sticker, idx) => (
        <img
          key={sticker.src}
          ref={(el) => (imgRefs.current[idx] = el)}
          src={sticker.src}
          alt=""
          draggable={false}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: (STICKER_WIDTHS[idx] || 160) * sizeScale,
            height: "auto",
            visibility: "hidden",
            willChange: "transform",
            zIndex: PRELOADER_STICKERS.length - idx,
            userSelect: "none",
          }}
        />
      ))}
    </div>
  );
}
