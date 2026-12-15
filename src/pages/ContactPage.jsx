import React, { useState } from "react";
import { motion } from "framer-motion";
import { MapPin, Phone, Mail, Send } from "lucide-react";
import { CONTACT_PAGE } from "../data/siteData";
import { SocialIconSvg } from "../components/SvgAssets";

export function ContactPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!email.trim() || !message.trim()) return;
    setSubmitted(true);
  };

  return (
    <div
      className="page-wrapper"
      style={{
        minHeight: "100vh",
        backgroundColor: "#529dff",
        paddingTop: 120,
        paddingBottom: 32,
        display: "flex",
        alignItems: "center",
      }}
    >
      <div
        className="section-container contact-split-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1.1fr",
          gap: 16,
          alignItems: "stretch",
        }}
      >
        {/* Left Dark Navy Card */}
        <motion.div
          initial={{ opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          style={{
            backgroundColor: "#030f2e",
            borderRadius: 24,
            padding: 48,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            gap: 16,
            minHeight: 540,
            position: "relative",
            overflow: "hidden",
          }}
        >
          <span className="type-hand" style={{ color: "#f8f47c" }}>
            say hi!
          </span>

          <h1 className="type-h2" style={{ color: "#f8f47c" }}>
            READY TO
          </h1>

          <div
            style={{
              position: "relative",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <motion.img
              src={CONTACT_PAGE.superbSvg}
              alt=""
              className="contact-flank-sticker"
              animate={{ rotate: [-6, 4, -6], y: [0, -5, 0] }}
              transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
              style={{
                position: "absolute",
                left: -120,
                top: -26,
                width: 112,
                height: "auto",
                pointerEvents: "none",
              }}
            />

            <span
              className="type-h2"
              style={{
                backgroundColor: "#ffffff",
                color: "#02091d",
                padding: "4px 26px 0px",
                borderRadius: 20,
                display: "inline-block",
              }}
            >
              GO VIRAL?
            </span>

            <motion.img
              src={CONTACT_PAGE.highVibeSvg}
              alt=""
              className="contact-flank-sticker"
              animate={{ rotate: [6, -4, 6], y: [0, 5, 0] }}
              transition={{ duration: 4.2, repeat: Infinity, ease: "easeInOut" }}
              style={{
                position: "absolute",
                right: -112,
                bottom: -24,
                width: 108,
                height: "auto",
                pointerEvents: "none",
              }}
            />
          </div>
        </motion.div>

        {/* Right White Contact Card */}
        <motion.div
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          style={{
            backgroundColor: "#ffffff",
            borderRadius: 24,
            padding: 36,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 24,
          }}
        >
          {/* Header Row */}
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
              <h2 className="type-h4" style={{ color: "#030f2e" }}>
                Contact Us
              </h2>

              <div style={{ display: "flex", gap: 8 }}>
                {[
                  { name: "Facebook", url: "https://www.facebook.com/" },
                  { name: "Linkedin", url: "https://www.linkedin.com/" },
                  { name: "Tiktok", url: "https://www.tiktok.com/" },
                ].map((s) => (
                  <a
                    key={s.name}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={s.name}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: "50%",
                      border: "1px solid #d3d5d9",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#030f2e",
                      transition: "background-color 0.2s ease",
                    }}
                  >
                    <SocialIconSvg name={s.name} size={18} color="#030f2e" />
                  </a>
                ))}
              </div>
            </div>

            <div style={{ height: 2, width: "100%", backgroundColor: "#ff742e", borderRadius: 2 }} />
          </div>

          {/* 3 Contact Rows */}
          <div className="contact-info-rows">
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  backgroundColor: "#ff742e",
                  color: "#331608",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <MapPin size={20} />
              </div>
              <div>
                <div className="type-small" style={{ color: "#596078" }}>
                  Office
                </div>
                <div className="type-body" style={{ color: "#030f2e", fontSize: 17 }}>
                  742 Maple Drive, Los Angeles, CA.
                </div>
              </div>
            </div>

            <a href="tel:(310) 555-0147" style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  backgroundColor: "#e5a0fa",
                  color: "#26132b",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Phone size={20} />
              </div>
              <div>
                <div className="type-small" style={{ color: "#596078" }}>
                  Phone
                </div>
                <div className="type-body" style={{ color: "#030f2e", fontSize: 17 }}>
                  (310) 555-0147
                </div>
              </div>
            </a>

            <a href="mailto:loftylab@support.com" style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  backgroundColor: "#53c690",
                  color: "#133324",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Mail size={20} />
              </div>
              <div>
                <div className="type-small" style={{ color: "#596078" }}>
                  Email
                </div>
                <div className="type-body" style={{ color: "#030f2e", fontSize: 17 }}>
                  loftylab@support.com
                </div>
              </div>
            </a>
          </div>

          {/* Form + Tall Vertical Blue Submit Button */}
          {submitted ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              style={{
                backgroundColor: "#53c690",
                color: "#133324",
                borderRadius: 20,
                padding: 32,
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <h3 className="type-h4" style={{ color: "#133324" }}>
                Message Received!
              </h3>
              <p className="type-body" style={{ color: "#133324" }}>
                Thanks for reaching out — our LA crew will hit you back shortly.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSubmitted(false);
                  setName("");
                  setEmail("");
                  setMessage("");
                }}
                className="type-nav"
                style={{
                  marginTop: 8,
                  alignSelf: "center",
                  padding: "10px 20px",
                  borderRadius: 999,
                  backgroundColor: "#ffffff",
                  color: "#030f2e",
                }}
              >
                Send another
              </button>
            </motion.div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="contact-form-grid"
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 84px",
                gap: 12,
                alignItems: "stretch",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <span className="type-small" style={{ color: "#596078", fontWeight: 600 }}>
                    Name
                  </span>
                  <input
                    type="text"
                    name="Name"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Johnny Huynh"
                    style={{
                      backgroundColor: "#f1f2f3",
                      color: "#030f2e",
                      border: "none",
                      borderRadius: 12,
                      padding: "14px 16px",
                      fontFamily: "var(--font-sans)",
                      fontSize: 16,
                      outline: "none",
                    }}
                  />
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <span className="type-small" style={{ color: "#596078", fontWeight: 600 }}>
                    Email
                  </span>
                  <input
                    type="email"
                    name="Email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="mail@gmail.com"
                    style={{
                      backgroundColor: "#f1f2f3",
                      color: "#030f2e",
                      border: "none",
                      borderRadius: 12,
                      padding: "14px 16px",
                      fontFamily: "var(--font-sans)",
                      fontSize: 16,
                      outline: "none",
                    }}
                  />
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <span className="type-small" style={{ color: "#596078", fontWeight: 600 }}>
                    Message
                  </span>
                  <textarea
                    name="Message"
                    required
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Tell me a story, or project idea..."
                    style={{
                      backgroundColor: "#f1f2f3",
                      color: "#030f2e",
                      border: "none",
                      borderRadius: 12,
                      padding: "14px 16px",
                      height: 100,
                      resize: "vertical",
                      fontFamily: "var(--font-sans)",
                      fontSize: 16,
                      outline: "none",
                    }}
                  />
                </label>
              </div>

              <motion.button
                type="submit"
                aria-label="Send Message"
                whileHover={{ scale: 1.03, y: -2 }}
                whileTap={{ scale: 0.97 }}
                style={{
                  backgroundColor: "#529dff",
                  color: "#030f2e",
                  border: "1.6px solid #030f2e",
                  borderRadius: 16,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Send size={24} />
              </motion.button>
            </form>
          )}
        </motion.div>
      </div>

      <style>{`
        .contact-info-rows {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 16px;
        }
        @media (max-width: 1024px) {
          .contact-split-grid {
            grid-template-columns: 1fr !important;
          }
        }
        @media (max-width: 809.98px) {
          .contact-info-rows {
            grid-template-columns: 1fr;
          }
          .contact-flank-sticker {
            display: none !important;
          }
          .contact-form-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}
