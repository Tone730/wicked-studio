"use client";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import {
  RECENT_PROJECT_EVENT,
  addRecentProject,
  announceRecentProject,
  clearRecentProjects,
  queuePendingProject,
  readRecentProjects,
  type RecentProject,
} from "../lib/studioStorage";

export type { RecentProject };
export { addRecentProject };

export default function RecentProjectsMenu() {
  const [items, setItems] = useState<RecentProject[]>([]);
  const [open, setOpen] = useState(false);
  const [exiting, setExiting] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const closeMenu = () => {
    setExiting(true);
    const timer = window.setTimeout(() => {
      setOpen(false);
      setExiting(false);
    }, 120); // matches scaleOut duration
    return () => window.clearTimeout(timer);
  };

  useEffect(() => {
    setItems(readRecentProjects());
    const onRecent = () => setItems(readRecentProjects());
    window.addEventListener(RECENT_PROJECT_EVENT, onRecent);
    return () => window.removeEventListener(RECENT_PROJECT_EVENT, onRecent);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>(".ws-menu-item")?.focus();
  }, [open]);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest(".ws-recent")) closeMenu();
    };
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      closeMenu();
      triggerRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const onMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const links = Array.from(menuRef.current?.querySelectorAll<HTMLElement>(".ws-menu-item") ?? []);
    if (!links.length) return;
    e.preventDefault();
    const index = links.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "Home" ? 0
      : e.key === "End" ? links.length - 1
      : e.key === "ArrowDown" ? (index + 1) % links.length
      : (index - 1 + links.length) % links.length;
    links[next].focus();
  };

  return (
    <div className="ws-recent">
      <button
        ref={triggerRef}
        type="button"
        className="ws-icon-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? "ws-recent-menu" : undefined}
        aria-label="Recent projects"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); setOpen(true); } }}
      >Recent</button>
      {(open || exiting) && (
        <div ref={menuRef} id="ws-recent-menu" className={`ws-menu${exiting ? " exiting" : ""}`} role="menu" aria-label="Recent projects" onKeyDown={onMenuKeyDown}>
          {items.length > 0 && <button type="button" role="menuitem" className="ws-menu-item" onClick={() => { clearRecentProjects(); setItems([]); closeMenu(); triggerRef.current?.focus(); }}>Clear recent list</button>}
          {items.length ? items.map((i) => (
            <Link
              key={`${i.href}-${i.id}`}
              role="menuitem"
              className="ws-menu-item"
              href={i.href}
              onClick={() => {
                queuePendingProject(i);
                announceRecentProject();
                closeMenu();
              }}
            >
              <span>{i.name}</span><small>{i.restorable ? `↺ ${i.kind}` : `${i.kind} · link only`}</small>
            </Link>
          )) : <div className="ws-muted" style={{ padding: 10 }}>No recent projects yet.</div>}
          <Link
            role="menuitem"
            className="ws-menu-item"
            href="/projects"
            onClick={() => closeMenu()}
          >
            <span>Manage all projects</span><small>Project Library · import, rename, export</small>
          </Link>
        </div>
      )}
    </div>
  );
}
