"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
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
    </main>
  );
}
