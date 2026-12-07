"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AppShell from "../../components/AppShell";
import "./offline.css";

const OFFLINE_TARGET_KEY = "wicked-offline-target";
const FALLBACK_TARGET = "/dashboard";

function readSafeTarget(value: string | null): string | null {
  if (!value) return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  return value;
}

export default function OfflinePage() {
  const router = useRouter();
  const [target, setTarget] = useState<string | null>(null);
  const [status, setStatus] = useState("You are offline. Retry when your connection returns.");

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.sessionStorage.getItem(OFFLINE_TARGET_KEY);
    } catch {
      stored = null;
    }
    const safe = readSafeTarget(stored);
    setTarget(safe);
    setStatus(
      safe
        ? `Ready to retry ${safe} when you are back online.`
        : "No saved page found — retry will open the dashboard.",
    );
  }, []);

  const retry = () => {
    const destination = readSafeTarget(target) ?? FALLBACK_TARGET;
    setStatus(`Retrying ${destination}…`);
    try {
      window.sessionStorage.removeItem(OFFLINE_TARGET_KEY);
    } catch {
      /* Storage may be unavailable; navigation still proceeds. */
    }
    router.push(destination);
  };

  return (
    <AppShell
      title="OFFLINE MODE"
      badge="LOCAL-FIRST · NO CONNECTION NEEDED"
      footer="Wicked Studio · Your projects stay in this browser · Optional AI needs a connection"
    >
      <section className="offlineHero">
        <p className="eyebrow">OFFLINE MODE</p>
        <h1>Keep creating <em>offline.</em></h1>
        <p className="offlineLead">
          Wicked Studio is built to work in your browser. Losing your connection does not
          lose your work — it only changes which extras are available.
        </p>
        <div className="offlineRetry" role="group" aria-label="Retry navigation">
          <button type="button" className="primary" onClick={retry}>
            Retry last page
          </button>
          <span className="offlineStatus" role="status" aria-live="polite">
            {status}
          </span>
        </div>
      </section>

      <div className="offlineGrid">
        <section className="offlineCard">
          <h2>Editing stays local</h2>
          <p>
            Your drafts, palettes, projects and exports are created in this browser. They
            are not uploaded just because you were online a moment ago, so you can keep
            editing and saving while disconnected.
          </p>
        </section>
        <section className="offlineCard">
          <h2>Cached workspaces still open</h2>
          <p>
            Screens and assets you have opened before may be stored in the local cache.
            Those workspaces and bundled tools can keep working offline; anything not
            cached yet will be there when you reconnect.
          </p>
        </section>
        <section className="offlineCard offlineCardMuted">
          <h2>AI generation needs a connection</h2>
          <p>
            Optional AI ideas and text generation call a cloud service, so they cannot run
            offline. Every creative workspace remains available until you are back online.
          </p>
        </section>
      </div>

      <nav className="offlineLinks" aria-label="Useful places while offline">
        <Link href="/dashboard">Dashboard</Link>
        <Link href="/templates">Templates</Link>
        <Link href="/help">Help &amp; shortcuts</Link>
      </nav>
    </AppShell>
  );
}
