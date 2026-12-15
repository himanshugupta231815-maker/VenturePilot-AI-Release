import React, { createContext, useContext, useEffect, useState } from "react";
import { motion, useMotionValue, useSpring } from "framer-motion";
import { BluePixelCursorSvg } from "./SvgAssets";

const CursorContext = createContext({
  setCursorBadge: () => {},
});

export function useCursor() {
  return useContext(CursorContext);
}

export function CursorProvider({ children }) {
  const [badge, setBadge] = useState(null);
  const [visible, setVisible] = useState(false);
  const [isTouch, setIsTouch] = useState(false);

  const mouseX = useMotionValue(-100);
  const mouseY = useMotionValue(-100);

  const springX = useSpring(mouseX, { stiffness: 900, damping: 48, mass: 0.25 });
  const springY = useSpring(mouseY, { stiffness: 900, damping: 48, mass: 0.25 });

  useEffect(() => {
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!finePointer) {
      setIsTouch(true);
      return;
    }

    document.body.classList.add("custom-cursor-active");

    const onMove = (e) => {
      mouseX.set(e.clientX);
      mouseY.set(e.clientY);
      if (!visible) setVisible(true);
    };

    const onLeave = () => setVisible(false);
    const onEnter = () => setVisible(true);

    window.addEventListener("mousemove", onMove, { passive: true });
    document.addEventListener("mouseleave", onLeave);
    document.addEventListener("mouseenter", onEnter);

    return () => {
      document.body.classList.remove("custom-cursor-active");
      window.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseleave", onLeave);
      document.removeEventListener("mouseenter", onEnter);
    };
  }, [mouseX, mouseY, visible]);

  return (
    <CursorContext.Provider value={{ setCursorBadge: setBadge }}>
      {children}
      {!isTouch && visible && (
        <motion.div
          style={{
            position: "fixed",
            left: 0,
            top: 0,
            x: springX,
            y: springY,
            zIndex: 9999,
            pointerEvents: "none",
          }}
        >
          <div style={{ transform: "translate(-4px, -2px)" }}>
            <BluePixelCursorSvg />
          </div>
          {badge && (
            <motion.div
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.7, opacity: 0 }}
              transition={{ type: "spring", stiffness: 450, damping: 26 }}
              style={{
                position: "absolute",
                left: 22,
                top: 26,
                backgroundColor: "#ffffff",
                color: "#030f2e",
                border: "1.5px solid #030f2e",
                borderRadius: "999px",
                padding: "6px 14px",
                fontFamily: "var(--font-sans)",
                fontWeight: 700,
                fontSize: "13px",
                letterSpacing: "-0.03em",
                boxShadow: "0 8px 20px rgba(3,15,46,0.16)",
                whiteSpace: "nowrap",
              }}
            >
              {badge}
            </motion.div>
          )}
        </motion.div>
      )}
    </CursorContext.Provider>
  );
}
