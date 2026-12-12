"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { inferProjectHref, queuePendingProject, readRecentProjects, type RecentProject } from "../lib/studioStorage";
import CommandPalette from "./CommandPalette";
import { markOnboarding } from "./OnboardingChecklist";
import RecentProjectsMenu from "./RecentProjectsMenu";
import SettingsPanel from "./SettingsPanel";
import ShortcutOverlay from "./ShortcutOverlay";
import { useTheme } from "./ThemeProvider";

const workspaces = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/", label: "GIF Creator" },
  { href: "/ascii", label: "ASCII" },
  { href: "/timeline", label: "Timeline" },
  { href: "/design", label: "Design" },
  { href: "/pixel", label: "Pixel" },
  { href: "/typography", label: "Typography" },
  { href: "/texture", label: "Texture" },
  { href: "/sound", label: "Sound" },
  { href: "/collage", label: "Collage" },
  { href: "/poster", label: "Poster" },
  { href: "/palette", label: "Palette" },
  { href: "/logo", label: "Logo" },
  { href: "/qr", label: "QR" },
  { href: "/wallpaper", label: "Wallpaper" },
  { href: "/convert", label: "Convert" },
  { href: "/projects", label: "Projects" },
  { href: "/sprites", label: "Sprites" },
  { href: "/colors", label: "Colors" },
  { href: "/batch", label: "Batch" },
  { href: "/fonts", label: "Fonts" },
  { href: "/assets", label: "Assets" },
  { href: "/ai-playground", label: "AI Playground" },
  { href: "/image-optimizer", label: "Optimizer" },
  { href: "/ocr", label: "OCR" },
  { href: "/patterns", label: "Patterns" },
  { href: "/effects", label: "Effects" },
  { href: "/eye-lab", label: "Eye Studio" },
  { href: "/glyph-lab", label: "Glyph Motion" },
  { href: "/open-data", label: "Open Data" },
  { href: "/ascii-3d", label: "ASCII 3D" },
  { href: "/mermaid-ascii", label: "Mermaid ASCII" },
  { href: "/video-ascii", label: "Video ASCII" },
  { href: "/media-lab", label: "Media Lab" },
  { href: "/creature-lab", label: "Creatures" },
  { href: "/cli", label: "CLI" },
  { href: "/templates", label: "Templates" },
  { href: "/help", label: "Help" },
  { href: "/changelog", label: "Changelog" },
];
const ONBOARDING_EXEMPT = new Set(["/help", "/templates", "/changelog", "/offline"]);

type AppShellProps = {
  title: string;
  badge?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  showNav?: boolean;
};

export default function AppShell({ title, badge, children, footer, className, showNav = true }: AppShellProps) {
  const pathname = usePathname() ?? "";
  const { theme, cycleTheme } = useTheme();
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandExiting, setCommandExiting] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsExiting, setSettingsExiting] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [shortcutsExiting, setShortcutsExiting] = useState(false);
  const [skipVisible, setSkipVisible] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTarget, setTransferTarget] = useState("/glyph-lab");
  const [transferStatus, setTransferStatus] = useState("Choose a file to open it in the right workspace.");
  const transferInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  useEffect(() => {
    const path = pathname.replace(/\/+$/, "") || "/";
    if (path !== "/dashboard" && !ONBOARDING_EXEMPT.has(path)) markOnboarding("open");
  }, [pathname]);
  useEffect(() => {
    if (commandOpen) markOnboarding("palette");
  }, [commandOpen]);

  const openSettings = () => { setCommandOpen(false); setShortcutsOpen(false); setSettingsOpen(true); };
  const openShortcuts = () => { if (settingsOpen) return; setCommandOpen(false); setSettingsOpen(false); setShortcutsOpen(true); };

  const closeWithAnimation = (
    setOpen: React.Dispatch<React.SetStateAction<boolean>>,
    setExiting: React.Dispatch<React.SetStateAction<boolean>>,
    onComplete: () => void
  ) => {
    setExiting(true);
    // Wait for exit animation before actually closing
    const timer = window.setTimeout(() => {
      setOpen(false);
      setExiting(false);
      onComplete();
    }, 200); // matches dialogExit animation duration
    return () => window.clearTimeout(timer);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)) return;
      if (!e.ctrlKey && !e.metaKey) return;
      // Never stack a second dialog on top of an open one.
      if (document.body.dataset.wsDialog) return;
      if (e.key === ",") { e.preventDefault(); openSettings(); }
      else if (e.key === "/") { e.preventDefault(); openShortcuts(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [settingsOpen]);

  const openTransfer = () => {
    setCommandOpen(false);
    setSettingsOpen(false);
    setShortcutsOpen(false);
    setTransferStatus("Choose a JSON project, image or video. Files stay in your browser.");
    setTransferOpen(true);
  };

  const exportCurrent = () => {
    const path = pathname.replace(/\/+$/, "") || "/";
    const projects = readRecentProjects().filter((p) => p.href === path);
    const project = projects[projects.length - 1];
    if (!project) {
      setTransferStatus("No saved project for this tab yet. Use Save Project in the workspace first.");
      return;
    }
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${path.replace(/^\/+|\/+$/g, "").replace(/\//g, "-") || "studio"}-project.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    setTransferStatus(`Exported the saved project for ${title}.`);
  };

  const handleTransferFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.type === "application/json" || file.name.toLowerCase().endsWith(".json")) {
        const raw = JSON.parse(await file.text()) as unknown;
        const candidate = raw && typeof raw === "object" && "data" in raw
          ? (raw as { data: unknown }).data
          : raw;
        const href = inferProjectHref(candidate);
        if (!href) { setTransferStatus("That JSON is not a Wicked Studio project."); return; }
        const wrapper: RecentProject = {
          id: `imported-${Date.now()}`,
          name: file.name.replace(/\.json$/i, ""),
          href,
          kind: "imported project",
          ts: Date.now(),
          restorable: true,
          data: candidate,
        };
        queuePendingProject(wrapper);
        setTransferStatus(`Opening ${file.name} in ${href}…`);
        setTransferOpen(false);
        router.push(href);
        return;
      }
      if (file.type.startsWith("image/")) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Could not read image"));
          reader.readAsDataURL(file);
        });
        const href = transferTarget === "/ascii" ? "/ascii" : transferTarget === "/assets" ? "/assets" : "/glyph-lab";
        const data = href === "/ascii"
          ? { format: "wicked-ascii-project", version: 2, settings: { width: 110, colorMode: "off", dither: "floyd" }, sourceFrames: [{ src: dataUrl, delay: 80 }] }
          : href === "/assets"
            ? { format: "wicked-assets-project", version: 1, assets: [{ id: `asset-${Date.now()}`, name: file.name, source: "local", url: dataUrl, dataUrl, width: 0, height: 0, type: file.type, tags: [] }] }
            : { format: "wicked-glyph-project", version: 1, settings: { cols: 110, speed: 1, bloom: 0.4, ramp: " .:-=+*#%@", motion: "wave", amount: 0.6, contrast: 1.15, saturate: 1, invert: false, colorMode: "source", foreground: "#e8dcff", background: "#08060c", colorA: "#b69aff", colorB: "#7c3aed" }, source: { kind: "image", name: file.name, dataUrl } };
        queuePendingProject({ id: `imported-${Date.now()}`, name: file.name, href, kind: "imported media", ts: Date.now(), restorable: true, data });
        setTransferStatus(`Opening ${file.name} in ${href}…`);
        setTransferOpen(false);
        router.push(href);
        return;
      }
      if (file.type.startsWith("video/") && file.size <= 20 * 1024 * 1024) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Could not read video"));
          reader.readAsDataURL(file);
        });
        const data = { format: "wicked-video-ascii-project", version: 1, settings: { cols: 100, ramp: " .:-=+*#%@", colorMode: "source", contrast: 1.2, fps: 24 }, videoName: file.name, videoDataUrl: dataUrl };
        queuePendingProject({ id: `imported-${Date.now()}`, name: file.name, href: "/video-ascii", kind: "imported media", ts: Date.now(), restorable: true, data });
        setTransferStatus(`Opening ${file.name} in Video to ASCII…`);
        setTransferOpen(false);
        router.push("/video-ascii");
        return;
      }
      setTransferStatus("Use a JSON project, an image, or a video under 20 MB.");
    } catch {
      setTransferStatus("That file could not be opened.");
    }
    event.target.value = "";
  };

  const handleCommandClose = () => closeWithAnimation(setCommandOpen, setCommandExiting, () => {});
  const handleSettingsClose = () => closeWithAnimation(setSettingsOpen, setSettingsExiting, () => {});
  const handleShortcutsClose = () => closeWithAnimation(setShortcutsOpen, setShortcutsExiting, () => {});

  return (
    <main className={["app", className].filter(Boolean).join(" ")}>
      <a
        href="#main-content"
        onFocus={() => setSkipVisible(true)}
        onBlur={() => setSkipVisible(false)}
        style={{
          position: "absolute",
          left: skipVisible ? 8 : -9999,
          top: 8,
          zIndex: 2000,
          padding: "8px 12px",
          borderRadius: 8,
          background: "var(--surface)",
          color: "var(--text)",
        }}
      >
        Skip to content
      </a>
      <header className="appHeader">
        <div className="appBar">
          <Link className="appBrand" href="/dashboard" aria-label="Wicked Studio dashboard">
            <span className="appBrandMark" aria-hidden="true">W</span>
            <span className="appBrandText">
              WICKED STUDIO
              <small>{title}</small>
            </span>
          </Link>
          <div className="appBadge">
            {badge}
            <div className="ws-shell-actions" role="group" aria-label="Studio controls">
              <button type="button" className="ws-icon-btn" onClick={() => { setShortcutsOpen(false); setSettingsOpen(false); setCommandOpen(true); }} aria-label="Open command palette" title="Command palette (Ctrl/Cmd+K)">⌘K</button>
              <button type="button" className="ws-icon-btn" onClick={openTransfer} aria-label="Open or export files" title="Open / export files">⇄ Files</button>
              <RecentProjectsMenu />
              <button type="button" className="ws-icon-btn" onClick={cycleTheme} aria-label={`Cycle theme, current ${theme}`} title={`Theme: ${theme}`}>Theme</button>
              <button type="button" className="ws-icon-btn" onClick={openShortcuts} disabled={settingsOpen} aria-label="Open keyboard shortcuts" title="Keyboard shortcuts (?)">?</button>
              <button type="button" className="ws-icon-btn" onClick={openSettings} aria-label="Open settings" title="Settings">Settings</button>
            </div>
          </div>
        </div>
        {showNav && (
          <nav className="appNav" aria-label="Studio workspaces">
            <ul className="appNavList">
              {workspaces.map(({ href, label }) => (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={isActive(href) ? "page" : undefined}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>
      <div className="appContent" id="main-content" tabIndex={-1}>{children}</div>
      {footer != null && <footer className="appFooter">{footer}</footer>}
      <CommandPalette open={commandOpen} onOpenChange={handleCommandClose} onOpenSettings={openSettings} onOpenShortcuts={openShortcuts} exiting={commandExiting} />
      <ShortcutOverlay open={shortcutsOpen} onOpenChange={handleShortcutsClose} exiting={shortcutsExiting} />
      <SettingsPanel open={settingsOpen} onOpenChange={handleSettingsClose} exiting={settingsExiting} />
      {transferOpen && (
        <div className="ws-overlay" role="dialog" aria-modal="true" aria-label="Open or export files" onClick={() => setTransferOpen(false)}>
          <div className="ws-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="ws-dialog-head"><strong>Open / export files</strong><button type="button" className="ws-icon-btn" onClick={() => setTransferOpen(false)} aria-label="Close file bridge">✕</button></div>
            <p className="ws-muted">Import a saved project, image or video into the right workspace, or export the saved project for the current tab.</p>
            <div className="ws-form">
              <label className="ws-field">
                <span>Image destination</span>
                <select className="ws-input" value={transferTarget} onChange={(e) => setTransferTarget(e.target.value)}>
                  <option value="/glyph-lab">Glyph Motion Studio</option>
                  <option value="/ascii">ASCII Studio</option>
                  <option value="/assets">Asset Browser</option>
                </select>
              </label>
              <input ref={transferInputRef} type="file" accept=".json,application/json,image/*,video/*" className="ws-input" onChange={(e) => void handleTransferFile(e)} aria-label="Choose project, image or video" />
              <div className="ws-command-item" role="presentation" style={{ justifyContent: "flex-start" }}>
                <button type="button" className="ws-icon-btn" onClick={exportCurrent}>Export current tab project</button>
                <small>JSON</small>
              </div>
              <p className="ws-muted" role="status" aria-live="polite">{transferStatus}</p>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
