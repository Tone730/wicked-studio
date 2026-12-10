import Link from "next/link";
import AppShell from "../../components/AppShell";
import "./changelog.css";

const releases = [
  {
    title: "Effects Lab fully wired + global file bridge",
    tag: "USABILITY",
    body: "The effects gallery became a working studio, and every tab gained a common import/export path.",
    items: [
      "Effects Lab now has 18 effects, search, favourites, presets, randomize, a clickable chromatic button, selectable fan cards and four new effects: Particle Wave, Starfield, Liquid Fill and Kinesis Tilt.",
      "Export an effect frame as PNG, export CSS variables as a .css file, copy CSS, open saved effect projects and save projects as plain JSON.",
      "Added a global ⇄ Files button in the shell: import JSON projects, images or videos into the right workspace, and export the saved project for the current tab.",
      "Video to ASCII projects can now embed a video up to 20 MB, so imported clips restore with their settings.",
    ],
  },
  {
    title: "More eye styles and a procedural creature",
    tag: "GENERATIVE",
    body: "Eye Studio gains four new palettes and anatomy controls, and a new Creature Lab renders an animated 3D ASCII spider.",
    items: [
      "Eye Studio: Gold, Void, Toxic and Blood palettes, plus pupil shape (round/slit/star), lid style, iris pattern, glow, gaze smoothing and particle density.",
      "Creature Lab: a 3D ASCII spider with animated legs, swing, spin, pointer tracking, body/eye colours, TXT/PNG export and portable projects.",
      "Inspired by open-source hanging-spider and animated ASCII creature projects, implemented locally with no model download or native build.",
    ],
  },
  {
    title: "Focused Video → ASCII studio",
    tag: "VIDEO",
    body: "A dedicated workspace for converting video to ASCII, informed by several open-source video-to-ASCII projects.",
    items: [
      "Drop any video and watch it render as live ASCII art with configurable columns, ramp, contrast, brightness and colour modes.",
      "Set loop in/out points, frame rate and playback speed; play and pause locally.",
      "Export a single frame as PNG or TXT, or record the ASCII result as WebM.",
      "Save settings as a portable project, or send the look directly into ASCII Studio.",
    ],
  },
  {
    title: "ASCII 3D and Mermaid diagrams",
    tag: "CREATIVE TOOLS",
    body: "Two open-source-inspired renderers join the studio: animated 3D shapes made of characters, and Mermaid diagrams as portable ASCII art.",
    items: [
      "ASCII 3D Renderer draws rotating torus, sphere, cube and helix shapes with a software depth buffer and directional lighting — no WebGL or external library.",
      "Live controls for shape, grid size, rotation axes, scale, light angle, character ramp, colours and FPS, with TXT/PNG export and portable projects.",
      "Mermaid to ASCII converts flowchart and sequence diagram source into box-drawing art with examples, ASCII-only mode, padding controls, copy and project save.",
      "Both workspaces are original browser implementations inspired by the shared open-source projects, avoiding heavy WASM or native toolchains.",
    ],
  },
  {
    title: "ASCII Studio: finer control and better output",
    tag: "QUALITY",
    body: "More dithering algorithms, posterization, vector export and one-click looks for higher-quality ASCII art.",
    items: [
      "Added Sierra, Burkes and Stucki error-diffusion dithering alongside Floyd–Steinberg and Atkinson.",
      "Added a posterize control (2–16 levels) for cleaner, graphic output, saved in portable projects.",
      "New Quick styles row: Newsprint, Terminal, Photo, Neon poster, Blueprint and Minimal.",
      "New SVG export produces scalable vector text with per-colour runs, so art stays sharp at any size.",
    ],
  },
  {
    title: "Open Data Studio: keyless public sources",
    tag: "OPEN SOURCES",
    body: "Bring real-world data into the studio from public APIs that need no key or account.",
    items: [
      "Search Wikimedia Commons, NASA Images, Open Library, Hugging Face models, GitHub repositories, Wikipedia and Open-Meteo weather.",
      "Preview image results, open the original source, export JSON, or save the whole search as a portable project.",
      "Send image results directly into Glyph Motion Studio to animate them as glyph art.",
      "Honest status when a public source is offline or blocks browser requests.",
    ],
  },
  {
    title: "Wicked CLI: batch ASCII, animation and every export format",
    tag: "COMMAND LINE",
    body: "A local Python companion brings the glyph engine to your terminal with folder automation and all the file formats you asked for.",
    items: [
      "New tools/wicked-cli: convert images to TXT, HTML, PNG, JPG, WebP, SVG, animated GIF and animated WebP.",
      "Twelve motion types turn a still picture into animated glyph art, with frame count and duration controls.",
      "Batch glob conversion and folder watching for hands-free processing.",
      "Project JSON is compatible with ASCII Studio in the browser app.",
      "Windows launcher wicked.cmd and an in-app /cli guide with copyable recipes.",
      "Single-file wicked-ascii.exe (~30 MB) bundles Python and Pillow so the CLI runs with no install; build_exe.cmd rebuilds it.",
    ],
  },
  {
    title: "Full wallpaper effect set + more motions",
    tag: "EFFECTS",
    body: "Eye Studio now has the complete motion vocabulary from the procedural eye wallpapers, and Glyph Motion Studio gained four more motion types.",
    items: [
      "Eye Studio: mouse-tracked gaze with adjustable speed, click-to-blink-and-widen, heartbeat pulse, timed blinks with adjustable rate, glitch bursts, falling tears, sclera veins, lash edges, flame and falling code glyphs.",
      "Every new eye effect is a toggle or slider, and all of them are saved in the portable JSON project.",
      "Glyph Motion Studio added Zoom, Shake, Kaleido and Flip motions alongside the existing nine.",
      "Both studios now save project files as plain .json that reopen inside the app.",
    ],
  },
  {
    title: "Viewable exports, in-app gallery and wider motion",
    tag: "USABILITY",
    body: "Exports are now normal files you can open anywhere, plus a gallery inside the app so you can always find and view what you made.",
    items: [
      "Glyph Motion Studio exports PNG, JPG, WebP, SVG, TXT, HTML and WebM — no more mystery project file when you want a picture.",
      "All exports are kept in an in-app 'My creations' gallery where you can view, reopen, download or delete them.",
      "Added an Open File button that reads images, saved JSON projects, ASCII text and viewable HTML back into the studio.",
      "Speed range extended to 0.1–8× and motion amount to 0–4, with seven one-click character ramp presets.",
      "ASCII Studio project files are now plain .json and clearly labelled as re-openable in the app.",
    ],
  },
  {
    title: "Glyph Motion Studio: animate any image or camera feed",
    tag: "GENERATIVE",
    body: "The glyph engine behind Eye Studio now works on any picture you load or capture, with real motion and video export.",
    items: [
      "Upload an image, paste one from the clipboard, use a demo study, or switch to a live camera and freeze a frame.",
      "Nine motion effects: still, drift, wave, ripple, glitch, pulse, scanline, swirl and rising embers.",
      "Full render controls: columns, speed, motion amount, contrast, saturation, bloom, character ramp, colour mode and palette colours.",
      "Snapshot PNG, WebM recording via MediaRecorder, and portable project save/restore via Recent Projects.",
    ],
  },
  {
    title: "Eye Studio: glyph-rendered generative eyes",
    tag: "GENERATIVE",
    body: "A new workspace that renders an animated eye entirely from characters on Canvas, inspired by the fire-eye and code-eye wallpapers.",
    items: [
      "Procedural iris fibres, pupil, eyelids, blinking and a gaze that follows an auto script or your pointer.",
      "Four palettes: fire, code, neon and ice, with rising embers/flame and adjustable bloom.",
      "Glyph atlas built locally from your own character ramp; every cell is a character, not an image.",
      "Snapshot PNG export and portable project save/restore via Recent Projects.",
    ],
  },
  {
    title: "ASCII quality & first-load fix",
    tag: "QUALITY",
    body: "Measured the real render path (11ms compute, 24ms full update), removed a hydration failure that forced a full client re-render, and raised the default tonal quality.",
    items: [
      "Fixed a React hydration mismatch: the measured glyph-density mode used canvas ink during SSR, so the character ramp chips rendered in a different order on server and client and React discarded the whole tree.",
      "ASCII now defaults to a 23-step fine ramp with Floyd-Steinberg dithering instead of a coarse 10-step ramp with no dithering — noticeably smoother gradients and less banding.",
      "Default contrast, sharpness and pattern strength were retuned for cleaner output, and Draft / Balanced / Fine / Reset quality shortcuts were added.",
      "Bumped the saved-state key so existing sessions pick up the better defaults instead of restoring stale settings.",
    ],
  },
  {
    title: "Bigger pattern & effect libraries + Video → ASCII",
    tag: "EXPANSION",
    body: "The Pattern Lab and Effects Lab grew substantially, and video-to-ASCII is now a first-class, discoverable workflow.",
    items: [
      "Pattern Lab now ships 16 procedural pattern types: ASCII, Bayer dither, halftone, hex matrix, LEGO mosaic, weave, stripes, dots, flannel plaid, checkerboard, bricks, triangles, cross stitch, waves, cellular/Voronoi and pixel mosaic.",
      "Effects Lab now ships 14 live effects: liquid glass orb, topographic flow, refracted text, chromatic button, bubbles, depth field, fluid typing, shape physics, topographic terrain, fan gallery, glass slab logo, liquid glass logo, showcase pointer and fractal glass.",
      "Both labs keep live colour/speed/intensity controls, copyable CSS and portable project save/restore.",
      "Video → ASCII button and a dedicated starter template make converting video to live ASCII and WebM export easy to find.",
    ],
  },
  {
    title: "Phase 4: Asset Browser & AI Playground",
    tag: "LIBRARY & AI",
    body: "Two major new workspaces extend the studio with a unified asset library and local-first AI capabilities.",
    items: [
      "Asset Browser (/assets) — browse free images from Unsplash Source and Lorem Picsum (no API keys), import local files, manage a persistent asset library in localStorage, preview full-size with metadata, and send assets directly to Collage, Design, Poster, Wallpaper, or Sprites via the pending-project queue.",
      "AI Playground (/ai-playground) — local LLM chat via Ollama (auto-detects models at localhost:11434), in-browser Transformers.js models for text generation (GPT-2, DistilGPT-2, TinyLlama), image classification (ViT), image captioning (GIT), and text embeddings (all-MiniLM-L6-v2) with semantic similarity — fully offline after initial model cache.",
      "Both workspaces save/load portable .wickedproject files and restore via Recent Projects.",
      "Shell navigation, command palette, dashboard, help guide, sitemap, PWA cache, and static verification updated for the new routes.",
    ],
  },
  {
    title: "Phase 3: Sprite sheets, color tools, batch processing & fonts",
    tag: "CREATIVE TOOLS",
    body: "Four new local-first creative utilities join the studio, each with portable project support and recent-project restore.",
    items: [
      "Sprite Sheet Studio builds sheets from frames or extracts frames from sheets with grid, padding, trim and live preview.",
      "Color Tools provides WCAG 2.1 contrast checking, color blindness simulation (protanopia/deuteranopia/tritanopia/achromatopsia), palette extraction from images, and gradient builder (linear/radial/conic with CSS/SVG/PNG export).",
      "Batch Processor queues images and applies a pipeline of resize, format convert, rename, rotate, crop, watermark, and adjust operations.",
      "Font Viewer loads local .ttf/.otf/.woff/.woff2 fonts via FontFace API, previews text, pairs fonts, browses glyphs, and exports @font-face CSS + sample HTML.",
      "All four workspaces save/load portable .wickedproject files and restore via Recent Projects.",
      "Shell navigation, command palette, dashboard, help guide, sitemap and PWA cache updated for the new routes.",
    ],
  },
  {
    title: "Studio utilities & production polish",
    tag: "EXPANSION",
    body: "The studio now includes a project manager, a local image converter, a real offline fallback and the routing metadata a production app needs.",
    items: [
      "Project Library opens, renames, exports, imports and removes saved local projects from one place.",
      "Image Converter resizes, crops and converts PNG, JPEG and WebP images locally with a batch queue and portable projects.",
      "Offline navigations now open a cached status page that remembers the attempted route for retry.",
      "Added root error and loading boundaries plus sitemap and robots routes.",
      "Command palette, shell navigation and the dashboard expose every new utility.",
    ],
  },
  {
    title: "Functional completion pass",
    tag: "RELIABILITY",
    body: "The Phase 2 features were tightened so the visible controls do real work: QR output is now genuinely scannable, recent projects restore their data, and saved projects keep their media.",
    items: [
      "QR codes are encoded locally with a vendored MIT encoder and support L/M/Q/H recovery, UTF-8 content, quiet zones and centered logos.",
      "Recent Projects stores restorable project JSON and opens the matching workspace with the saved state applied.",
      "Portable projects now embed their media: GIF/video frames, ASCII source frames, QR logos, wallpaper images, collage, pixel, sound, design and timeline.",
      "Recent restores expire after two minutes and invalid queued projects are discarded instead of replayed.",
      "Turning off recent-project memory clears saved entries and pending restores; the Recent menu can also clear its list.",
      "Starter templates now seed real editable projects in the matching workspace.",
      "Typography curved text matches canvas measurements; Texture tiles wrap cleanly; Sound previews render processed audio before playback.",
      "Pixel grid changes no longer erase artwork, and drawing is blocked during playback.",
      "The global shortcut panel no longer conflicts with the ASCII editor's own help key.",
      "Onboarding steps complete automatically when you open a workspace, use the palette, export and save.",
    ],
  },
  {
    title: "One global shell",
    tag: "NAVIGATION",
    body: "A shared app shell now frames every workspace with consistent branding, navigation and footer links, so moving between studios no longer means relearning the layout.",
    items: [
      "Unified header, workspace navigation and active-route highlighting.",
      "Command palette plus global shortcuts for jumping between tools and actions.",
      "Theme tokens and focus-visible states shared across the studio.",
      "A helpful not-found page and dedicated help, templates and changelog routes.",
    ],
  },
  {
    title: "Six new workspaces",
    tag: "CREATIVE TOOLS",
    body: "Phase 2 adds six focused studios beside the original editors. Each one is a local, key-free entry point with its own route in the shell.",
    items: [
      "Collage Studio — arrange layered imagery into a single composition.",
      "Logo Maker — build a mark with shapes, letters and local export.",
      "Palette Studio — explore and save coordinated color schemes.",
      "Poster Studio — lay out typography and imagery for print or social formats.",
      "QR Code Studio — generate scannable codes with error correction and centered logos.",
      "Wallpaper Studio — produce sized wallpapers from patterns and gradients.",
    ],
  },
  {
    title: "Deeper upgrades to the original editors",
    tag: "WORKFLOWS",
    body: "The established workspaces gained more control and clearer local project handling while keeping their existing, browser-only rendering paths.",
    items: [
      "GIF, video-to-GIF, motion and sprite workflows share frame editing and export conventions.",
      "ASCII Art & Video gained richer presets and editable text output.",
      "The multi-track timeline, design compositor, pixel art, typography, texture and sound editors continue to support local project files and exports.",
      "Navigation between related tools is available from each workspace header.",
    ],
  },
  {
    title: "Installable, offline-capable PWA",
    tag: "PLATFORM",
    body: "Wicked Studio can be installed as a standalone app with an app manifest, matching icons and a same-origin service worker.",
    items: [
      "Manifest with Wicked Studio branding, standalone display and theme color #0b0911.",
      "Network-first navigation keeps pages fresh; cache-first static assets make repeat loads fast.",
      "Shell routes, icons and bundled encoder assets are cached locally for offline startup.",
      "Safe service worker updates with skipWaiting, clients.claim and cache version cleanup.",
    ],
  },
  {
    title: "Hardened optional AI",
    tag: "PRIVACY",
    body: "AI generation remains the only remote feature and is still opt-in. The local-first path is unaffected when no key is configured.",
    items: [
      "Inputs and model choices are validated before a request is sent.",
      "Only approved Replicate image URLs are proxied back to the browser.",
      "Missing-token and provider failures surface as clear, non-blocking states.",
      "Credentials stay server-side as platform secrets; no keys live in the client.",
    ],
  },
];

export default function ChangelogPage() {
  return (
    <AppShell
      title="CHANGELOG"
      badge="v0.2.1 · COMPLETION PASS"
      footer={
        <>
          Wicked Studio Creator Edition · Need a hand? Read the <Link href="/help">help guide</Link>
        </>
      }
    >
      <section className="changelogHero">
        <p className="eyebrow">RELEASE NOTES</p>
        <h1>What shipped in <em>Phase 2 and the completion pass.</em></h1>
        <p>
          A plain-language summary of the v0.2.x work: a studio-wide shell, six new
          workspaces, deeper editor upgrades, installable offline support, a safer
          optional AI path and a pass that made the remaining placeholder behavior real.
          No dates or commit hashes are recorded here.
        </p>
        <div className="changelogHeroLinks">
          <Link className="primary" href="/dashboard">Explore the dashboard</Link>
          <Link href="/templates">Try a starter</Link>
        </div>
      </section>

      <ol className="changelogList">
        {releases.map((release, index) => (
          <li className="changelogEntry" key={release.title}>
            <div className="changelogMarker" aria-hidden="true">{String(index + 1).padStart(2, "0")}</div>
            <article className="changelogCard">
              <div className="changelogCardHead">
                <h2>{release.title}</h2>
                <span>{release.tag}</span>
              </div>
              <p>{release.body}</p>
              <ul>
                {release.items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </article>
          </li>
        ))}
      </ol>

      <section className="changelogNote">
        <h2>Still local-first</h2>
        <p>
          None of these additions require an account or API key. Your media is
          processed in the browser, projects are saved locally, and the optional
          cloud AI mode stays off until an operator configures it.
        </p>
      </section>
    </AppShell>
  );
}
