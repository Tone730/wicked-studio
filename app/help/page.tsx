import Link from "next/link";
import AppShell from "../../components/AppShell";
import "./help.css";

const shortcuts = [
  { keys: ["Ctrl / ⌘", "K"], action: "Open or close the command palette from any workspace" },
  { keys: ["↑", "↓"], action: "Move through command palette results" },
  { keys: ["Enter"], action: "Run the highlighted command or open the highlighted workspace" },
  { keys: ["Esc"], action: "Close the palette or any open dialog" },
  { keys: ["Ctrl / ⌘", ","], action: "Open settings from any workspace" },
  { keys: ["Ctrl / ⌘", "/"], action: "Open the keyboard shortcuts panel" },
  { keys: ["?"], action: "Open the keyboard shortcuts panel when no dialog is open" },
  { keys: ["Tab", "Shift + Tab"], action: "Move focus forward or backward through controls" },
  { keys: ["Enter", "Space"], action: "Activate the focused control" },
  { keys: ["⇄ Files"], action: "Open the global file bridge to import projects, images or videos" },
];

const guides = [
  {
    label: "Start here",
    links: [
      { href: "/dashboard", label: "Creator Dashboard" },
      { href: "/", label: "GIF Creator" },
      { href: "/templates", label: "Starter Templates" },
    ],
  },
  {
    label: "Create",
    links: [
      { href: "/ascii", label: "ASCII Art & Video" },
      { href: "/poster", label: "Poster Studio" },
      { href: "/logo", label: "Logo Maker" },
      { href: "/collage", label: "Collage Studio" },
      { href: "/qr", label: "QR Code Studio" },
      { href: "/wallpaper", label: "Wallpaper Studio" },
    ],
  },
  {
    label: "Refine",
    links: [
      { href: "/pixel", label: "Pixel Art & Sprites" },
      { href: "/palette", label: "Palette Studio" },
      { href: "/typography", label: "Typography & Logo" },
      { href: "/texture", label: "Texture Studio" },
      { href: "/sound", label: "Sound Design" },
      { href: "/timeline", label: "Multi-track Timeline" },
      { href: "/design", label: "Design & Compositing" },
      { href: "/sprites", label: "Sprite Sheet Studio" },
      { href: "/colors", label: "Color Tools" },
      { href: "/batch", label: "Batch Processor" },
      { href: "/fonts", label: "Font Viewer" },
    ],
  },
  {
    label: "Manage",
    links: [
      { href: "/projects", label: "Project Library" },
      { href: "/assets", label: "Asset Browser" },
      { href: "/ai-playground", label: "AI Playground" },
      { href: "/image-optimizer", label: "Image Optimizer" },
      { href: "/ocr", label: "OCR Workspace" },
      { href: "/patterns", label: "Pattern Lab" },
      { href: "/effects", label: "Effects Lab" },
      { href: "/eye-lab", label: "Eye Studio" },
      { href: "/glyph-lab", label: "Glyph Motion Studio" },
      { href: "/cli", label: "Wicked CLI" },
      { href: "/open-data", label: "Open Data Studio" },
      { href: "/ascii-3d", label: "ASCII 3D Renderer" },
      { href: "/mermaid-ascii", label: "Mermaid to ASCII" },
      { href: "/video-ascii", label: "Video to ASCII" },
      { href: "/creature-lab", label: "Creature Lab" },
      { href: "/convert", label: "Image Converter" },
      { href: "/offline", label: "Offline Status" },
    ],
  },
  {
    label: "About",
    links: [
      { href: "/help", label: "Help & Shortcuts" },
      { href: "/changelog", label: "Changelog" },
    ],
  },
];

const troubleshooting = [
  {
    title: "The GIF encoder is still loading",
    body: "The encoder is a bundled local script. Wait a moment and try again; if it fails, reload the page. A service worker cache refresh loads a fresh copy on the next navigation.",
  },
  {
    title: "A video will not decode or export",
    body: "Codec support is browser-dependent. Try an H.264 MP4 or WebM file, a shorter clip, or another browser. Exports run on your device, so very large clips can run out of memory.",
  },
  {
    title: "My project disappeared",
    body: "Projects autosave in this browser's local storage where supported. Clearing site data removes them. Use Save Project to keep a portable JSON backup, then Open Project to restore it.",
  },
  {
    title: "A QR code will not scan",
    body: "Keep at least four quiet-zone modules around the code, use strong contrast, and choose H error correction when adding a centered logo. Reduce the logo size if scanning is unreliable.",
  },
  {
    title: "A recent project opened the workspace but not my settings",
    body: "Recent projects store the full project JSON up to about 1.5 MB. Very large projects are kept as navigation shortcuts; use the downloaded .wickedproject file to restore those exactly.",
  },
  {
    title: "AI generation says it is unavailable",
    body: "That is expected without an operator-supplied Replicate token. Every local workspace remains available; see the README for optional cloud AI setup.",
  },
  {
    title: "The app looks stale after an update",
    body: "Navigation is network-first, so a reload fetches the newest shell. If a cached asset persists, use your browser's hard reload option to clear it.",
  },
  {
    title: "A converted image has an unexpected size",
    body: "The converter never upscales beyond the source by default. Check the fit mode: contain preserves aspect ratio, cover crops to fill, and stretch ignores aspect ratio. JPEG flattening also applies the chosen background color.",
  },
  {
    title: "I am offline",
    body: "Previously cached workspaces still open. Failed navigations go to the Offline Status page and remember the attempted route; reconnect, then use Retry. Optional AI generation needs a connection.",
  },
  {
    title: "Sprite sheet export is empty or wrong size",
    body: "In Build mode, ensure you have at least one frame loaded. Check columns/rows and padding. In Extract mode, verify frame width/height and columns/rows match the sheet. The preview grid overlay shows the extraction cells.",
  },
  {
    title: "Color contrast shows unexpected ratio",
    body: "The contrast checker uses WCAG 2.1 relative luminance (sRGB). Ensure both colors are opaque; semi-transparent colors are composited against the background before calculation. Swap text/background if needed.",
  },
  {
    title: "Batch processing fails on some files",
    body: "Very large images (>8192px) or corrupt files are skipped with a status. Check the per-file status column. Unsupported formats (e.g., AVIF, HEIC) are not processed. Reduce image size or convert externally first.",
  },
  {
    title: "Font does not appear in preview",
    body: "Only .ttf, .otf, .woff, .woff2 are supported. The font must load successfully via FontFace API. Some fonts have restricted licenses that prevent loading. Check the status line for load errors.",
  },
];

export default function HelpPage() {
  return (
    <AppShell
      title="HELP & SHORTCUTS"
      badge="LOCAL-FIRST · NO ACCOUNT REQUIRED"
      footer={
        <>
          Wicked Studio · Everything in this guide runs in your browser · See the{" "}
          <Link href="/changelog">changelog</Link> for release notes
        </>
      }
    >
      <section className="helpHero">
        <p className="eyebrow">STUDIO GUIDE</p>
        <h1>Work faster with <em>the basics.</em></h1>
        <p>
          Shortcuts, the command palette, local project handling and answers to the
          questions that come up most often — all without leaving the studio.
        </p>
        <div className="helpHeroLinks">
          <Link className="primary" href="/dashboard">Open the dashboard</Link>
          <Link href="/templates">Browse starters</Link>
        </div>
      </section>

      <div className="helpGrid">
        <section className="helpCard helpWide" id="shortcuts">
          <h2>Keyboard shortcuts</h2>
          <p className="helpLead">
            The shell handles global shortcuts; individual editors may add more. The
            command palette is the authoritative list for the workspace you are in.
          </p>
          <div className="helpTableWrap">
            <table className="helpTable">
              <thead>
                <tr><th scope="col">Keys</th><th scope="col">What it does</th></tr>
              </thead>
              <tbody>
                {shortcuts.map((shortcut) => (
                  <tr key={shortcut.action}>
                    <td>
                      {shortcut.keys.map((key) => <kbd key={key}>{key}</kbd>)}
                    </td>
                    <td>{shortcut.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="helpCard" id="palette">
          <h2>Command palette</h2>
          <p className="helpLead">
            Press <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>K</kbd> anywhere in the studio,
            type a workspace or command name, then press <kbd>Enter</kbd>. Use the
            arrow keys to change the selection and <kbd>Esc</kbd> to dismiss it.
          </p>
          <ul className="helpList">
            <li>Search by workspace name, tool name or action.</li>
            <li>Every workspace and studio action appears before you type.</li>
            <li>Palette results reflect the shortcuts supported by the current editor.</li>
          </ul>
        </section>

        <section className="helpCard" id="appearance">
          <h2>Themes &amp; settings</h2>
          <p className="helpLead">
            Use the <strong>Theme</strong> button in the header to cycle through Dark,
            Light and Neon. The Settings panel offers the same choice plus reduced
            motion and recent-project memory.
          </p>
          <ul className="helpList">
            <li>Theme choice is stored in this browser.</li>
            <li>Reduced motion quiets interface animation where supported.</li>
            <li>Turning recent-project memory off in Settings clears the Recent list and its saved project data.</li>
          </ul>
        </section>

        <section className="helpCard" id="recent">
          <h2>Recent projects</h2>
          <p className="helpLead">
            The <strong>Recent</strong> menu in the header restores projects you saved in
            this browser. Selecting an item opens its workspace and applies the stored
            project data automatically.
          </p>
          <ul className="helpList">
            <li>Save Project records the complete portable JSON for that workspace.</li>
            <li>Entries are kept locally and are limited to about 1.5 MB each.</li>
            <li>Larger projects are listed as navigation shortcuts; open their downloaded file instead.</li>
            <li>A queued restore expires after two minutes so a later visit does not replace your current work.</li>
          </ul>
        </section>

        <section className="helpCard" id="privacy">
          <h2>Local-first &amp; privacy</h2>
          <p className="helpLead">
            Your media stays on your device. Editing, rendering, project autosave and
            exports work without an account, key or hosted processing service.
          </p>
          <ul className="helpList">
            <li>Project autosave lives in browser storage on this device.</li>
            <li>Save Project and Open Project use portable local files.</li>
            <li>The service worker caches only same-origin shell routes and static assets.</li>
            <li>Optional AI generation is the only network feature and needs a server-side key.</li>
            <li>No usage accounts, telemetry keys or uploaded media are required.</li>
          </ul>
        </section>

        <section className="helpCard helpWide" id="workspaces">
          <h2>Workspace guide</h2>
          <p className="helpLead">
            Every route is available from the shell navigation. These links group the
            studios by what you are trying to make.
          </p>
          <div className="helpGuideGrid">
            {guides.map((group) => (
              <div className="helpGuideGroup" key={group.label}>
                <h3>{group.label}</h3>
                <ul>
                  {group.links.map((link) => (
                    <li key={`${group.label}-${link.href}`}>
                      <Link href={link.href}>{link.label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="helpCard helpWide" id="troubleshooting">
          <h2>Troubleshooting</h2>
          <div className="helpTroubleshoot">
            {troubleshooting.map((item) => (
              <details key={item.title}>
                <summary>{item.title}</summary>
                <p>{item.body}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
