"use client";

import { useEffect, useRef } from "react";
import { consumePendingProject, RECENT_PROJECT_EVENT, type RecentProject } from "./studioStorage";

export function usePendingProject(
  href: string,
  // Editors return a success flag from their loader; the hook ignores the value
  // but accepts it so a queued project can use the same function as file open.
  apply: (data: unknown, project: RecentProject) => unknown,
) {
  const applyRef = useRef(apply);
  applyRef.current = apply;

  useEffect(() => {
    let active = true;
    const restore = () => {
      const pending = consumePendingProject(href);
      if (!pending || pending.data === undefined) return;
      try {
        const result = applyRef.current(pending.data, pending);
        const maybePromise = result as PromiseLike<unknown> | null | undefined;
        if (maybePromise && typeof maybePromise.then === "function") {
          void Promise.resolve(maybePromise).catch(() => {
            // A bad queued project has already been consumed; never replay it.
            if (active) console.warn("Wicked Studio ignored an invalid queued project.");
          });
        }
      } catch {
        if (active) console.warn("Wicked Studio ignored an invalid queued project.");
      }
    };
    restore();
    window.addEventListener(RECENT_PROJECT_EVENT, restore);
    return () => {
      active = false;
      window.removeEventListener(RECENT_PROJECT_EVENT, restore);
    };
  }, [href]);
}
