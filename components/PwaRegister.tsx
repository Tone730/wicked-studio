"use client";

import { useEffect } from "react";

const MANIFEST_ID = "ws-manifest-link";

/**
 * Registers the local service worker after the initial page load so the app
 * shell, icons and bundled encoder assets can be served offline. Registration
 * failures only warn: the studio remains fully usable online.
 */
export default function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    if (!document.getElementById(MANIFEST_ID) && !document.querySelector('link[rel="manifest"]')) {
      const link = document.createElement("link");
      link.id = MANIFEST_ID;
      link.rel = "manifest";
      link.href = "/manifest.webmanifest";
      document.head.appendChild(link);
    }

    if (!("serviceWorker" in navigator)) return;

    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "SW_ACTIVATED") {
        document.documentElement.dataset.swReady = "true";
      } else if (event.data?.type === "OFFLINE_NAVIGATE") {
        const attempted = String(event.data.path || "");
        if (/^\/[A-Za-z0-9\-/_?=&%#]*$/.test(attempted) && !attempted.startsWith("//")) {
          try {
            window.sessionStorage.setItem("wicked-offline-target", attempted);
          } catch {
            /* Best effort: the offline page falls back to the dashboard. */
          }
        }
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);

    let cancelled = false;
    const register = () => {
      if (cancelled) return;
      void navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .catch((error: unknown) => {
          // Offline support is optional; never block the editor on it.
          console.warn("Wicked Studio: service worker registration failed; offline support is unavailable.", error);
        });
    };

    if (document.readyState === "complete") {
      register();
    } else {
      window.addEventListener("load", register, { once: true });
    }

    return () => {
      cancelled = true;
      window.removeEventListener("load", register);
      navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, []);

  return null;
}
