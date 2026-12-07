"use client";
import { useEffect, useState } from "react";
import { SETTINGS_KEY, type AppSettings, clearRecentProjects, readSettings, writeStorage } from "../lib/studioStorage";
import { useDialogFocus } from "./CommandPalette";
import { useTheme } from "./ThemeProvider";

export { readSettings };

export default function SettingsPanel({ open, onOpenChange, exiting }: { open: boolean; onOpenChange: (v: boolean) => void; exiting?: boolean }) {
  const { theme, setTheme } = useTheme();
  const [settings, setSettings] = useState<AppSettings>(() => readSettings());
  const dialogRef = useDialogFocus<HTMLDivElement>(open, () => onOpenChange(false), "settings");
  useEffect(() => { setSettings(readSettings()); }, [open]);
  useEffect(() => {
    document.documentElement.dataset.reducedMotion = settings.reducedMotion ? "reduce" : "no-preference";
  }, [settings.reducedMotion]);
  const update = <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => {
    setSettings((prev) => { const next = { ...prev, [k]: v }; writeStorage(SETTINGS_KEY, next); return next; });
    if (k === "autosave" && v === false) clearRecentProjects();
  };
  if (!open) return null;
  return (
    <div ref={dialogRef} tabIndex={-1} className="ws-overlay" role="dialog" aria-modal="true" aria-label="Settings" onClick={() => onOpenChange(false)}>
      <div className={`ws-dialog${exiting ? " exiting" : ""}`} onClick={(e) => e.stopPropagation()}>
        <div className="ws-dialog-head"><strong>Settings</strong><button type="button" data-autofocus className="ws-icon-btn" onClick={() => onOpenChange(false)} aria-label="Close settings">✕</button></div>
        <div className="ws-form">
          <label className="ws-field"><span>Theme</span>
            <select className="ws-input" value={theme} onChange={(e) => setTheme(e.target.value as "dark" | "light" | "neon")}>
              <option value="dark">Dark</option><option value="light">Light</option><option value="neon">Neon</option>
            </select>
          </label>
          <label className="ws-check"><input type="checkbox" checked={settings.reducedMotion} onChange={(e) => update("reducedMotion", e.target.checked)} /><span>Reduced motion</span></label>
          <label className="ws-check"><input type="checkbox" checked={settings.autosave} onChange={(e) => update("autosave", e.target.checked)} /><span>Remember recent projects</span></label>
          <p className="ws-muted">Turning this off clears the Recent list and its saved project data. New saves become download-only.</p>
          <p className="ws-muted">Exports use each workspace’s native format, so no global conversion is applied to your files.</p>
        </div>
      </div>
    </div>
  );
}
