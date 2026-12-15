import React from "react";
import { Link } from "react-router-dom";

export function RollingText({ text, className = "" }) {
  return (
    <span className={`rolling-text-clip ${className}`}>
      <span className="rolling-text-track">
        <span>{text}</span>
        <span aria-hidden="true">{text}</span>
      </span>
    </span>
  );
}

export function RollingButton({
  to,
  href,
  onClick,
  children,
  variant = "primary",
  icon = null,
  className = "",
  style = {},
  type = "button",
}) {
  const variantClass =
    variant === "primary"
      ? "rolling-btn--primary"
      : variant === "social"
      ? "rolling-btn--social"
      : "rolling-btn--outline";

  const sheenColor = variant === "outline" ? "#02091d" : "#ffffff";

  const content = (
    <>
      <span className="rolling-btn-sheen" style={{ backgroundColor: sheenColor }} aria-hidden="true" />
      <RollingText text={children} className="type-btn" />
      {icon && <span style={{ display: "inline-flex", alignItems: "center", position: "relative", zIndex: 2 }}>{icon}</span>}
    </>
  );

  if (to) {
    return (
      <Link to={to} className={`rolling-btn ${variantClass} ${className}`} style={style}>
        {content}
      </Link>
    );
  }

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={`rolling-btn ${variantClass} ${className}`}
        style={style}
      >
        {content}
      </a>
    );
  }

  return (
    <button type={type} onClick={onClick} className={`rolling-btn ${variantClass} ${className}`} style={style}>
      {content}
    </button>
  );
}
