import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { NAV_ITEMS } from "../data/siteData";
import { LoftyLogo } from "./SvgAssets";

export function Navbar({ initialDelay = 0 }) {
  const location = useLocation();
  const [hidden, setHidden] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const [navVisible, setNavVisible] = useState(initialDelay === 0);
  const lastScrollY = useRef(0);

  useEffect(() => {
    if (initialDelay <= 0) {
      setNavVisible(true);
      return;
    }
    const timer = setTimeout(() => setNavVisible(true), initialDelay * 1000);
    return () => clearTimeout(timer);
  }, [initialDelay]);

  const isActivePath = (itemPath) => {
    if (itemPath === "/") return location.pathname === "/";
    return location.pathname === itemPath || location.pathname.startsWith(`${itemPath}/`);
  };

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onScroll = () => {
      const currentY = window.scrollY;
      if (mobileOpen) {
        setHidden(false);
        return;
      }
      if (currentY <= 10) {
        setHidden(false);
      } else if (currentY > lastScrollY.current + 4) {
        setHidden(true);
      } else if (currentY < lastScrollY.current - 15) {
        setHidden(false);
      }
      lastScrollY.current = currentY;
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [mobileOpen]);

  return (
    <>
      <style>{`
        .nav-desktop-wrap {
          display: flex;
        }
        .nav-mobile-wrap {
          display: none;
        }
        @media (max-width: 809.98px) {
          .nav-desktop-wrap {
            display: none !important;
          }
          .nav-mobile-wrap {
            display: block !important;
          }
        }
      `}</style>

      {/* Desktop Floating Pill Navbar */}
      <motion.header
        className="nav-desktop-wrap"
        initial={{ opacity: 0, y: -12 }}
        animate={{
          opacity: navVisible ? 1 : 0,
          y: hidden ? -150 : 0,
          scale: hidden ? 0.8 : 1,
          rotate: hidden ? 10 : 0,
        }}
        transition={{
          opacity: { duration: 0.45 },
          y: { type: "spring", stiffness: 320, damping: 28 },
          scale: { type: "spring", stiffness: 320, damping: 28 },
          rotate: { type: "spring", stiffness: 320, damping: 28 },
        }}
        style={{
          position: "fixed",
          top: 16,
          left: 0,
          right: 0,
          zIndex: 500,
          justifyContent: "center",
          pointerEvents: "none",
          padding: "0 16px",
        }}
      >
        <nav
          aria-label="Primary Navigation"
          style={{
            pointerEvents: "auto",
            width: 630,
            maxWidth: "100%",
            height: 82,
            padding: "12px 16px 12px 24px",
            borderRadius: 16,
            backgroundColor: "#ffffff",
            boxShadow: "0px 20px 32px 0px rgba(3, 15, 46, 0.1)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <Link to="/" style={{ display: "inline-flex", alignItems: "center" }} aria-label="VenturePilot AI Home">
            <LoftyLogo width={72} height={31} color="#030f2e" />
          </Link>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {NAV_ITEMS.map((item, idx) => {
              const active = isActivePath(item.path);
              const hovered = hoveredIdx === idx;
              const filled = active || hovered;
              return (
                <motion.div
                  key={item.path}
                  onHoverStart={() => setHoveredIdx(idx)}
                  onHoverEnd={() => setHoveredIdx(null)}
                  animate={{
                    rotate: hovered ? 4 : 0,
                    scale: hovered ? 1.03 : 1,
                  }}
                  transition={{ type: "spring", stiffness: 450, damping: 24 }}
                >
                  <Link
                    to={item.path}
                    className="type-nav"
                    style={{
                      width: 60,
                      height: 58,
                      borderRadius: 12,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: filled ? item.bg : "transparent",
                      border: active ? "none" : `2px solid ${item.border}`,
                      color: item.text,
                      fontSize: 15,
                      transition: "background-color 0.2s ease",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {item.label}
                  </Link>
                </motion.div>
              );
            })}
          </div>
        </nav>
      </motion.header>

      {/* Mobile Header + Expandable Drawer */}
      <motion.header
        className="nav-mobile-wrap"
        initial={{ opacity: 0 }}
        animate={{
          opacity: navVisible ? 1 : 0,
          y: hidden && !mobileOpen ? -120 : 0,
          scale: hidden && !mobileOpen ? 0.9 : 1,
        }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        style={{
          position: "fixed",
          top: 12,
          left: 12,
          right: 12,
          zIndex: 500,
        }}
      >
        <motion.nav
          aria-label="Mobile Navigation"
          animate={{ height: mobileOpen ? 532 : 76 }}
          transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
          style={{
            backgroundColor: "#ffffff",
            borderRadius: 16,
            boxShadow: "0px 20px 32px 0px rgba(3, 15, 46, 0.1)",
            overflow: "hidden",
            padding: "14px 16px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              height: 48,
            }}
          >
            <Link to="/" aria-label="Lofty Lab Home">
              <LoftyLogo width={72} height={31} color="#030f2e" />
            </Link>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="type-nav"
              style={{
                padding: "12px 18px",
                borderRadius: 12,
                border: "1.5px solid #030f2e",
                color: "#030f2e",
                backgroundColor: mobileOpen ? "#f1f2f3" : "transparent",
              }}
            >
              {mobileOpen ? "Close" : "Menu"}
            </button>
          </div>

          <AnimatePresence>
            {mobileOpen && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  marginTop: 18,
                }}
              >
                {NAV_ITEMS.map((item) => {
                  const active = isActivePath(item.path);
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={() => setMobileOpen(false)}
                      className="type-nav"
                      style={{
                        height: 52,
                        borderRadius: 12,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: active ? item.bg : "transparent",
                        border: `2px solid ${item.border}`,
                        color: item.text,
                      }}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.nav>
      </motion.header>
    </>
  );
}
