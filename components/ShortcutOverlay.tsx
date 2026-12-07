"use client";
import { useEffect } from "react";
import { useDialogFocus } from "./CommandPalette";

const SHORTCUTS = [
  ["Ctrl/Cmd + K", "Open command palette"],
  ["Ctrl/Cmd + ,", "Open settings"],
  ["Ctrl/Cmd + /", "Open keyboard shortcuts"],
  ["?", "Open keyboard shortcuts"],
  ["Esc", "Close dialogs and overlays"],
  ["Tab / Shift+Tab", "Move focus through controls"],
  ["Enter / Space", "Activate focused control"],
];

export default function ShortcutOverlay({ open, onOpenChange, exiting }: { open: boolean; onOpenChange: (v: boolean) => void; exiting?: boolean }) {
  const dialogRef = useDialogFocus<HTMLDivElement>(open, () => onOpenChange(false), "shortcuts");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      const typing = !!target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || !!target?.isContentEditable;
      if (!typing && e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Another dialog owns the keyboard; never stack overlays.
        const current = document.body.dataset.wsDialog;
        if (current === "settings" || current === "command") return;
        e.preventDefault(); onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);
  if (!open) return null;
  return (
    <div ref={dialogRef} tabIndex={-1} className="ws-overlay" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onClick={() => onOpenChange(false)}>
      <div className={`ws-dialog${exiting ? " exiting" : ""}`} onClick={(e) => e.stopPropagation()}>
        <div className="ws-dialog-head"><strong>Keyboard shortcuts</strong><button type="button" data-autofocus className="ws-icon-btn" onClick={() => onOpenChange(false)} aria-label="Close shortcuts">✕</button></div>
        <table className="ws-shortcuts"><tbody>{SHORTCUTS.map(([k, d]) => <tr key={k}><th scope="row"><kbd>{k}</kbd></th><td>{d}</td></tr>)}</tbody></table>
      </div>
    </div>
  );
}
