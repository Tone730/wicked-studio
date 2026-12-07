"use client";

import Link from "next/link";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const digest = typeof error.digest === "string" && error.digest.trim() ? error.digest.trim() : null;

  return (
    <main
      role="alert"
      aria-labelledby="ws-error-title"
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: "40px 20px",
        background: "var(--bg)",
        color: "var(--text)",
        fontFamily: "var(--font-sans)",
      }}
    >
      <section
        style={{
          width: "min(560px, 100%)",
          padding: "32px",
          border: "1px solid var(--border)",
          borderRadius: "14px",
          background: "var(--surface)",
          textAlign: "center",
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: "grid",
            placeItems: "center",
            width: 44,
            height: 44,
            margin: "0 auto 14px",
            borderRadius: "12px",
            background: "linear-gradient(135deg, var(--violet-light), var(--violet-dark))",
            color: "#fff",
            fontSize: 22,
            fontWeight: 800,
          }}
        >
          W
        </span>
        <p style={{ margin: "0", color: "var(--muted)", fontSize: 10, letterSpacing: 2, fontWeight: 700 }}>
          WICKED STUDIO
        </p>
        <h1 id="ws-error-title" style={{ margin: "12px 0", fontSize: "clamp(26px, 5vw, 38px)", letterSpacing: "-1px" }}>
          Something went <em style={{ color: "var(--violet-light)", fontStyle: "normal" }}>sideways.</em>
        </h1>
        <p style={{ margin: "0 auto", color: "var(--muted)", fontSize: 14, lineHeight: 1.65, maxWidth: 420 }}>
          This screen hit an unexpected snag. Your saved projects are still in this browser —
          try again, or head back to the dashboard.
        </p>
        {digest && (
          <p style={{ margin: "18px 0 0", color: "var(--muted-dim)", fontSize: 11 }}>
            Reference: <code style={{ fontFamily: "var(--font-mono)", color: "var(--accent-text)" }}>{digest}</code>
          </p>
        )}
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 24 }}>
          <button type="button" className="primary" onClick={reset} style={{ fontSize: 13, padding: "10px 16px" }}>
            Try again
          </button>
          <Link
            href="/dashboard"
            style={{
              display: "inline-flex",
              alignItems: "center",
              padding: "10px 16px",
              border: "1px solid var(--border-strong)",
              borderRadius: "8px",
              color: "var(--accent-text)",
              textDecoration: "none",
              fontSize: 13,
            }}
          >
            Go to dashboard
          </Link>
        </div>
      </section>
    </main>
  );
}
