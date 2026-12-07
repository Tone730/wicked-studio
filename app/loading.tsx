"use client";

export default function Loading() {
  return (
    <div className="ws-route-loading page-transition-enter" role="status" aria-live="polite" aria-busy="true">
      <style jsx>{`
        .ws-route-loading{min-height:100vh;display:grid;place-items:center;padding:32px;background:var(--bg);color:var(--text);font-family:var(--font-sans)}
        .ws-route-loading-inner{width:min(420px,100%);text-align:center}
        .ws-route-loading-mark{display:grid;place-items:center;width:40px;height:40px;margin:0 auto 16px;border-radius:12px;background:linear-gradient(135deg,var(--violet-light),var(--violet-dark));color:#fff;font-weight:800;font-size:21px;animation:float 3s ease-in-out infinite}
        .ws-route-loading-label{margin:0 0 18px;color:var(--label);font-size:13px;letter-spacing:.3px}
        .ws-route-loading-skeleton{display:grid;gap:10px}
        .ws-route-loading-bar{display:block;height:12px;border-radius:6px;background:linear-gradient(90deg,var(--surface-raised) 25%,var(--surface-card) 50%,var(--surface-raised) 75%);background-size:200% 100%;animation:shimmer 1.5s infinite linear}
        .ws-route-loading-bar-title{height:18px;width:72%;margin:0 auto}
        .ws-route-loading-bar-long{width:100%}
        .ws-route-loading-bar-short{width:58%;margin:0 auto}
      `}</style>
      <div className="ws-route-loading-inner">
        <span className="ws-route-loading-mark" aria-hidden="true">W</span>
        <p className="ws-route-loading-label">Loading Wicked Studio…</p>
        <div className="ws-route-loading-skeleton" aria-hidden="true">
          <span className="ws-route-loading-bar ws-route-loading-bar-title" />
          <span className="ws-route-loading-bar ws-route-loading-bar-long" />
          <span className="ws-route-loading-bar ws-route-loading-bar-short" />
        </div>
      </div>
    </div>
  );
}
