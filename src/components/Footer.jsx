import React, { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { FOOTER_TILES } from "../data/siteData";
import { LoftyLogo, SocialIconSvg } from "./SvgAssets";
import { RollingButton } from "./RollingButton";

export function Footer() {
  const row1 = FOOTER_TILES.slice(0, 2);
  const row2 = FOOTER_TILES.slice(2, 5);
  const row3 = FOOTER_TILES.slice(5, 7);

  return (
    <footer
      style={{
        backgroundColor: "#030f2e",
        borderRadius: "24px 24px 0 0",
        padding: "150px 16px 16px",
        color: "#ffffff",
        position: "relative",
        zIndex: 10,
      }}
    >
      {/* Top Centered Info Block */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          gap: 16,
          marginBottom: 96,
        }}
      >
        <div
          style={{
            width: 117,
            height: 117,
            borderRadius: "50%",
            backgroundColor: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 4,
          }}
        >
          <LoftyLogo width={74} height={32} color="#030f2e" />
        </div>

        <h4 className="type-h4" style={{ color: "#ffffff" }}>
          Lofty Lab
        </h4>

        <a
          href="mailto:loftylab@email.com"
          className="type-body"
          style={{ color: "#596078", transition: "color 0.2s ease" }}
          onMouseEnter={(e) => (e.currentTarget.style.color = "#ffffff")}
          onMouseLeave={(e) => (e.currentTarget.style.color = "#596078")}
        >
          loftylab@email.com
        </a>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 12,
            marginTop: 12,
          }}
        >
          {[
            { name: "Facebook", url: "https://www.facebook.com/" },
            { name: "Linkedin", url: "https://www.linkedin.com/" },
            { name: "Tiktok", url: "https://www.tiktok.com/" },
          ].map((social) => (
            <RollingButton
              key={social.name}
              href={social.url}
              variant="social"
              icon={<SocialIconSvg name={social.name} size={18} color="#ffffff" />}
            >
              {social.name}
            </RollingButton>
          ))}
        </div>
      </div>

      {/* Bottom 2 / 3 / 2 Cloud-Blob Tile Grid */}
      <div className="footer-cloud-grid">
        <div className="footer-spacer" aria-hidden="true" />
        {row1.map((tile) => (
          <FooterCloudTile key={tile.label} tile={tile} />
        ))}
        <div className="footer-spacer" aria-hidden="true" />

        {row2.map((tile) => (
          <FooterCloudTile key={tile.label} tile={tile} />
        ))}

        <div className="footer-spacer" aria-hidden="true" />
        {row3.map((tile) => (
          <FooterCloudTile key={tile.label} tile={tile} />
        ))}
        <div className="footer-spacer" aria-hidden="true" />
      </div>

      <style>{`
        .footer-cloud-grid {
          display: grid;
          grid-template-columns: repeat(6, 1fr);
          gap: 14px 8px;
          width: 100%;
          max-width: 1408px;
          margin: 0 auto;
        }
        .footer-tile-wrap {
          grid-column: span 2;
        }
        .footer-spacer {
          grid-column: span 1;
        }
        @media (max-width: 1199.98px) {
          .footer-cloud-grid {
            grid-template-columns: repeat(2, 1fr);
          }
          .footer-tile-wrap {
            grid-column: span 1;
          }
          .footer-spacer {
            display: none;
          }
        }
        @media (max-width: 809.98px) {
          .footer-cloud-grid {
            grid-template-columns: 1fr;
            gap: 12px;
          }
        }
      `}</style>
    </footer>
  );
}

function FooterCloudTile({ tile }) {
  const [hovered, setHovered] = useState(false);

  return (
    <motion.div
      className="footer-tile-wrap"
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
      style={{ position: "relative" }}
    >
      <motion.div
        className="footer-cloud-mask"
        animate={{ scale: hovered ? 1.1 : 1 }}
        transition={{ type: "spring", stiffness: 360, damping: 24 }}
        style={{
          backgroundColor: tile.bg,
          color: tile.text,
          height: 214,
          position: "relative",
        }}
      >
        <Link
          to={tile.path}
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px 16px",
            textAlign: "center",
            position: "relative",
          }}
        >
          <span
            className="type-h2"
            style={{
              color: tile.text,
              fontSize: "clamp(64px, 8.5vw, 140px)",
              lineHeight: 0.82,
            }}
          >
            {tile.label}
          </span>
        </Link>
      </motion.div>

      {/* Centered Visit Pill on Hover (scales 0.1 rotate 20 -> 1 rotate 0) */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          pointerEvents: "none",
          zIndex: 3,
        }}
      >
        <motion.span
          initial={false}
          animate={{
            opacity: hovered ? 1 : 0,
            scale: hovered ? 1 : 0.1,
            rotate: hovered ? 0 : 20,
          }}
          transition={{ type: "spring", stiffness: 450, damping: 24 }}
          className="type-btn"
          style={{
            backgroundColor: "#ffffff",
            color: "#030f2e",
            borderRadius: 120,
            padding: "12px 28px",
            boxShadow: "0 12px 28px rgba(3, 15, 46, 0.25)",
            whiteSpace: "nowrap",
          }}
        >
          Visit
        </motion.span>
      </div>
    </motion.div>
  );
}
