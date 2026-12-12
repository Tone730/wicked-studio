"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

type Action = { id: string; label: string; href?: string; kind: "workspace" | "action"; run?: () => void };
const WORKSPACES: Action[] = [
  { id: "dashboard", label: "Dashboard", href: "/dashboard", kind: "workspace" },
  { id: "gif", label: "GIF Creator", href: "/", kind: "workspace" },
  { id: "ascii", label: "ASCII", href: "/ascii", kind: "workspace" },
  { id: "timeline", label: "Timeline", href: "/timeline", kind: "workspace" },
  { id: "design", label: "Design", href: "/design", kind: "workspace" },
  { id: "pixel", label: "Pixel", href: "/pixel", kind: "workspace" },
  { id: "typography", label: "Typography", href: "/typography", kind: "workspace" },
  { id: "texture", label: "Texture", href: "/texture", kind: "workspace" },
  { id: "sound", label: "Sound", href: "/sound", kind: "workspace" },
  { id: "collage", label: "Collage", href: "/collage", kind: "workspace" },
  { id: "poster", label: "Poster", href: "/poster", kind: "workspace" },
  { id: "palette", label: "Palette", href: "/palette", kind: "workspace" },
  { id: "logo", label: "Logo", href: "/logo", kind: "workspace" },
  { id: "qr", label: "QR", href: "/qr", kind: "workspace" },
  { id: "wallpaper", label: "Wallpaper", href: "/wallpaper", kind: "workspace" },
  { id: "convert", label: "Image Converter", href: "/convert", kind: "workspace" },
  { id: "projects", label: "Project Library", href: "/projects", kind: "workspace" },
  { id: "sprites", label: "Sprite Sheet Studio", href: "/sprites", kind: "workspace" },
  { id: "colors", label: "Color Tools", href: "/colors", kind: "workspace" },
  { id: "batch", label: "Batch Processor", href: "/batch", kind: "workspace" },
  { id: "fonts", label: "Font Viewer", href: "/fonts", kind: "workspace" },
  { id: "assets", label: "Asset Browser", href: "/assets", kind: "workspace" },
  { id: "ai-playground", label: "AI Playground", href: "/ai-playground", kind: "workspace" },
  { id: "image-optimizer", label: "Image Optimizer", href: "/image-optimizer", kind: "workspace" },
  { id: "ocr", label: "OCR Workspace", href: "/ocr", kind: "workspace" },
  { id: "patterns", label: "Pattern Lab", href: "/patterns", kind: "workspace" },
  { id: "effects", label: "Effects Lab", href: "/effects", kind: "workspace" },
  { id: "eye-lab", label: "Eye Studio", href: "/eye-lab", kind: "workspace" },
  { id: "glyph-lab", label: "Glyph Motion Studio", href: "/glyph-lab", kind: "workspace" },
  { id: "cli", label: "Wicked CLI (Python)", href: "/cli", kind: "workspace" },
  { id: "open-data", label: "Open Data Studio", href: "/open-data", kind: "workspace" },
  { id: "ascii-3d", label: "ASCII 3D Renderer", href: "/ascii-3d", kind: "workspace" },
  { id: "mermaid-ascii", label: "Mermaid to ASCII", href: "/mermaid-ascii", kind: "workspace" },
  { id: "video-ascii", label: "Video to ASCII", href: "/video-ascii", kind: "workspace" },
  { id: "media-lab", label: "Media Lab — Frames & Subtitles", href: "/media-lab", kind: "workspace" },
  { id: "creature-lab", label: "Creature Lab", href: "/creature-lab", kind: "workspace" },
  { id: "templates", label: "Templates", href: "/templates", kind: "workspace" },
  { id: "help", label: "Help", href: "/help", kind: "workspace" },
  { id: "changelog", label: "Changelog", href: "/changelog", kind: "workspace" },
  { id: "offline", label: "Offline status", href: "/offline", kind: "workspace" },
];

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Shared behaviour for the shell's aria-modal dialogs: initial focus, Tab
 * trap, Escape close, inert background and focus restoration. Kept here so
 * the three overlay components do not need a new shared module.
 */
export function useDialogFocus<T extends HTMLElement>(open: boolean, onClose: () => void, name: string) {
  const ref = useRef<T>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const dialog = ref.current;
    if (!dialog) return;
    const doc = dialog.ownerDocument;
    const previousFocus = doc.activeElement as HTMLElement | null;
    const previousDialog = doc.body.dataset.wsDialog;
    doc.body.dataset.wsDialog = name;

    const focusables = () =>
      Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null || el === doc.activeElement,
      );
    (dialog.querySelector<HTMLElement>("[data-autofocus]") ?? focusables()[0] ?? dialog).focus();

    // Keep keyboard and pointer focus out of everything behind the dialog.
    const inertTargets: HTMLElement[] = [];
    let node: HTMLElement | null = dialog;
    while (node && node !== doc.body) {
      const parent = node.parentElement;
      if (!parent) break;
      for (const sibling of Array.from(parent.children)) {
        if (!(sibling instanceof HTMLElement) || sibling === node || sibling.hasAttribute("inert") || sibling.classList.contains("ws-toast-viewport")) continue;
        sibling.setAttribute("inert", "");
        inertTargets.push(sibling);
      }
      node = parent === doc.body ? null : parent;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables();
      const current = doc.activeElement as HTMLElement | null;
      if (!items.length) { e.preventDefault(); dialog.focus(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (current === first || !dialog.contains(current))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (current === last || !dialog.contains(current))) { e.preventDefault(); first.focus(); }
    };
    doc.addEventListener("keydown", onKeyDown, true);
    return () => {
      doc.removeEventListener("keydown", onKeyDown, true);
      inertTargets.forEach((el) => el.removeAttribute("inert"));
      if (previousDialog === undefined) delete doc.body.dataset.wsDialog;
      else doc.body.dataset.wsDialog = previousDialog;
      if (previousFocus && previousFocus.isConnected) previousFocus.focus();
    };
  }, [open, name]);

  return ref;
}

export default function CommandPalette({ open, onOpenChange, onOpenSettings, onOpenShortcuts, exiting }: {
  open: boolean; onOpenChange: (v: boolean) => void; onOpenSettings: () => void; onOpenShortcuts: () => void; exiting?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const dialogRef = useDialogFocus<HTMLDivElement>(open, () => onOpenChange(false), "command");
  const actions: Action[] = useMemo(() => [
    ...WORKSPACES,
    { id: "settings", label: "Open settings", kind: "action", run: onOpenSettings },
    { id: "shortcuts", label: "Open keyboard shortcuts", kind: "action", run: onOpenShortcuts },
  ], [onOpenSettings, onOpenShortcuts]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return actions;
    return actions.filter((a) => a.label.toLowerCase().includes(s) || a.href?.toLowerCase().includes(s));
  }, [q, actions]);
  useEffect(() => { setActive(0); }, [q, open]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "k") {
        // Another modal owns the keyboard; do not stack dialogs.
        const current = document.body.dataset.wsDialog;
        if (current && current !== "command") return;
        e.preventDefault(); onOpenChange(!open); return;
      }
      if (!open) return;
      if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (filtered.length ? (i + 1) % filtered.length : 0)); }
      if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0)); }
      if (e.key === "Enter") {
        e.preventDefault();
        const item = filtered[active];
        if (!item) return;
        if (item.run) item.run(); else if (item.href) router.push(item.href);
        onOpenChange(false); setQ("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, filtered, active, onOpenChange, router]);
  if (!open) return null;
  return (
    <div ref={dialogRef} tabIndex={-1} className="ws-overlay" role="dialog" aria-modal="true" aria-label="Command palette" onClick={() => onOpenChange(false)}>
      <div className={`ws-dialog ws-command${exiting ? " exiting" : ""}`} onClick={(e) => e.stopPropagation()}>
        <div className="ws-dialog-head"><strong>Command palette</strong><span className="ws-muted">Ctrl/Cmd+K</span></div>
        <input
          className="ws-input"
          data-autofocus
          role="combobox"
          aria-expanded="true"
          aria-controls="ws-command-results"
          aria-activedescendant={filtered[active] ? `ws-command-option-${filtered[active].id}` : undefined}
          aria-label="Search commands and workspaces"
          placeholder="Search workspaces or actions…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <ul className="ws-command-list" id="ws-command-results" role="listbox" aria-label="Results">
          {filtered.map((a, i) => (
            <li key={a.id} role="presentation">
              <button type="button" id={`ws-command-option-${a.id}`} role="option" aria-selected={i === active} className={`ws-command-item${i === active ? " active" : ""}${a.href && (a.href === "/" ? pathname === "/" : pathname.startsWith(a.href)) ? " current" : ""}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => { if (a.run) a.run(); else if (a.href) router.push(a.href); onOpenChange(false); setQ(""); }}>
                <span>{a.label}</span><small>{a.kind}</small>
              </button>
            </li>
          ))}
          {!filtered.length && <li className="ws-muted" role="presentation" style={{ padding: 12 }}>No matches.</li>}
        </ul>
      </div>
    </div>
  );
}
