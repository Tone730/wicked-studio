# Wicked Studio Creator Edition

A responsive, browser-based creative studio for GIFs, animation, ASCII art, posters, logos, collages, palettes, QR codes, wallpapers, pixel sprites, typography, textures, sound, timelines and compositing. Work is local-first: editing, rendering, autosave and exports run in your browser without an account or API key.

## Requirements

- Node.js 22 (the version used in CI) and npm
- A modern browser with Canvas, Web Audio and IndexedDB support; advanced codecs are feature-detected

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the Next.js development server on all interfaces |
| `npm run verify` | Run the pure-Node static checks (routes, shared shell, PWA assets, regressions) |
| `npm run build` | Produce the production build |
| `npm start` | Serve the production build locally |
| `npm run preview` | OpenNext Cloudflare build plus local preview |
| `npm run deploy` | OpenNext Cloudflare build plus deploy |
| `npm run cf-typegen` | Regenerate Wrangler environment types |

`npm run verify` needs no browser, no installed packages beyond the repository itself and no network access. CI runs it after type-checking and again after the build.

## Routes

All 28 routes are listed below and are reachable from the studio shell navigation or the command palette.

### Creative workspaces

| Route | Workspace |
|---|---|
| `/` | GIF Creator — image sequences, video-to-GIF, motion maker and sprite slicing |
| `/ascii` | ASCII Art & Video — character ramps, dithering, color modes and text/video export |
| `/timeline` | Multi-track Timeline — video, audio, image and text clips with trimming and fades |
| `/design` | Design & Compositing — artboard, layers, shapes, text, paths and PNG/project export |
| `/pixel` | Pixel Art Studio — grid drawing, fills, sprite frames and PNG export |
| `/typography` | Typography & Logo — styled text composition with outline, glow and alignment |
| `/texture` | Texture Studio — gradients, stripes, dots, checkerboards and noise |
| `/sound` | Sound Design — audio trimming, volume, rate, fades and WAV export |
| `/collage` | Collage Studio — layered image compositions |
| `/poster` | Poster Studio — typography and imagery layouts for print and social formats |
| `/logo` | Logo Maker — marks built from shapes, letters and local export |
| `/palette` | Palette Studio — coordinated color schemes |
| `/qr` | QR Code Studio — scannable QR codes with error correction and centered logos |
| `/wallpaper` | Wallpaper Studio — gradients and patterns at device-friendly sizes |
| `/sprites` | Sprite Sheet Studio — build sheets from frames or extract frames from sheets |
| `/colors` | Color Tools — contrast checker, blindness simulator, palette extractor, gradient builder |
| `/batch` | Batch Processor — pipeline resize, convert, rename, rotate, crop, watermark, adjust |
| `/fonts` | Font Viewer — load local fonts, preview, pair, browse glyphs, export CSS/HTML |
| `/assets` | Asset Browser — browse free images (Unsplash/Picsum), import local files, save assets, send to workspaces |
| `/ai-playground` | AI Playground — local LLM chat (Ollama), in-browser Transformers.js models, image classification, embeddings |
| `/image-optimizer` | Image Optimizer — WebP/AVIF/JPEG/PNG compression, responsive srcset, batch processing |
| `/ocr` | OCR Workspace — Tesseract.js text extraction, 100+ languages, PDF, confidence overlay |
| `/patterns` | Pattern Lab — 16 Meshic-inspired procedural patterns: ASCII, Bayer, halftone, hex, LEGO, weave, plaid, brick, cellular, mosaic & more |
| `/effects` | Effects Lab — 14 ReactDrops-inspired effects: liquid glass, topographic, physics, fractal shards, chromatic & depth |
| `/eye-lab` | Eye Studio — glyph-rendered procedural eyes with iris fibres, blinking, gaze, embers and bloom |
| `/glyph-lab` | Glyph Motion Studio — any image or camera frame as animated glyph art; exports PNG/JPG/WebP/SVG/TXT/HTML/WebM with an in-app gallery |
| `/cli` | Wicked CLI — Python companion for batch ASCII, folder watching and animated GIF/WebP export |
| `/open-data` | Open Data Studio — keyless public APIs (Wikimedia, NASA, Open Library, Hugging Face, GitHub, Wikipedia, Open-Meteo) |
| `/ascii-3d` | ASCII 3D Renderer — rotating torus, sphere, cube and helix drawn as characters with depth and lighting |
| `/mermaid-ascii` | Mermaid to ASCII — flowchart and sequence diagrams as portable box-drawing art |
| `/video-ascii` | Video to ASCII — live playback, loop points, colour modes, frame capture and WebM export |
| `/creature-lab` | Creature Lab — procedural 3D ASCII spider with animated legs, spin, swing and pointer tracking |

### Studio, guides and help

| Route | Purpose |
|---|---|
| `/dashboard` | Creator Dashboard — index of every workspace |
| `/templates` | Starter templates for posters, ASCII presets, pixel sprites, timelines, palettes and wallpapers |
| `/help` | Shortcuts, command palette tips, privacy notes, workspace links and troubleshooting |
| `/changelog` | Human-readable v0.2.x release notes |

The optional AI endpoint lives at `/api/ai/generate`; it is not a UI route.

## Studio shell, shortcuts and themes

- **Navigation:** the shared shell shows the active workspace and links to every route above.
- **Command palette:** press `Ctrl/⌘ + K`, type a workspace or action, use `↑`/`↓`, then press `Enter`. `Esc` closes it. The palette also opens Settings and the shortcuts panel.
- **Keyboard shortcuts:** press `?` for the in-app list. Global keys cover the palette, focus movement (`Tab` / `Shift+Tab`), activation (`Enter` / `Space`) and closing dialogs (`Esc`). Individual editors add their own shortcuts.
- **Themes:** the header's Theme button cycles Dark, Light and Neon. The Settings panel also controls reduced motion and recent-project memory; preferences are stored in this browser.
- **Recent projects:** with recent-project memory enabled in Settings, saving a project records its full JSON in this browser (up to about 1.5 MB per entry). The header menu reopens the matching workspace and restores the project data automatically; oversized files remain quick navigation links. Queued restores expire after two minutes, and turning the setting off clears the list and its saved project data.
- **Project Library:** `/projects` opens, renames, exports, imports and removes saved local projects. It accepts both Recent-project backups and portable `.wickedproject` files, mapping each format to its workspace.
- **Image Converter:** `/convert` resizes, crops and converts images to PNG, JPEG or WebP entirely in the browser, with a batch queue, live preview and portable projects.
- **Sprite Sheet Studio:** `/sprites` builds sprite sheets from frames or extracts frames from sheets with grid, padding, trim and live preview.
- **Color Tools:** `/colors` provides WCAG contrast checking, color blindness simulation, palette extraction from images, and gradient building.
- **Batch Processor:** `/batch` queues images and applies a pipeline of resize, convert, rename, rotate, crop, watermark, and adjust operations.
- **Font Viewer:** `/fonts` loads local .ttf/.otf/.woff/.woff2 fonts, previews text, pairs fonts, browses glyphs, and exports CSS/HTML.
- **Asset Browser:** `/assets` browses free images from Unsplash Source and Lorem Picsum, imports local files, manages a saved asset library, and sends assets to Collage, Design, Poster, Wallpaper, or Sprites.
- **AI Playground:** `/ai-playground` runs local LLMs via Ollama, in-browser Transformers.js models (text generation, image classification, captioning, embeddings) — no API keys required.
- **Image Optimizer:** `/image-optimizer` compresses and converts images with responsive srcset generation and batch processing.
- **OCR Workspace:** `/ocr` extracts text from images and PDFs using Tesseract.js with 100+ languages and confidence overlays.
- **Pattern Lab:** `/patterns` generates 16 Meshic-inspired procedural patterns (ASCII, Bayer dither, halftone, hex, LEGO, weave, plaid, brick, cellular, mosaic...) locally.
- **Effects Lab:** `/effects` showcases 14 ReactDrops-inspired interactive CSS/Canvas effects with live controls.
- **Video → ASCII:** `/ascii` converts video to live ASCII art with frame capture and WebM export; a dedicated starter is on `/templates`.

## Installable PWA / offline behavior

The app ships a web manifest, SVG icons and a same-origin service worker (`public/sw.js`, registered by `components/PwaRegister.tsx`). Install it from your browser's app menu for standalone display. Navigation is network-first so updates arrive promptly; static assets are cache-first, and previously visited shell routes, icons and bundled GIF encoder files remain available offline. Failed navigations fall back to `/offline`, which remembers the attempted route so you can retry it when connected. No external URLs are precached. Error, loading, sitemap and robots routes ship with the production build.

## Local-first, no key required

All local workspaces run in the browser. Editing, rendering, project autosave and exports do not need an account, API key or hosted processing service. Project files stay on your device or in browser storage; clearing site data removes browser-stored projects, so use **Save Project** for a portable JSON backup. Media-bearing projects embed their source data: GIF/video frames, ASCII source frames, QR logos, wallpaper images, collage, pixel, sound, design and timeline.

## Optional AI generation (Replicate)

AI generation is the only remote feature and is disabled unless an operator supplies a server-side `REPLICATE_API_TOKEN`. Without that token the endpoint returns an unavailable response and every local workspace keeps working.

For local development, copy `.env.example` to `.env.local` and set the token there. For Wrangler/OpenNext preview, use `.dev.vars.example`. In production, set the value as a platform secret. Never commit a real token.

The endpoint accepts `POST { model, prompt, aspect_ratio, ... }` to start a prediction, `GET ?id=...` to check it, and `GET ?imageUrl=...` to proxy an approved Replicate image. Supported models include `flux-schnell`, `flux-dev` and `bytedance/seedance-1-pro` (qualified FLUX IDs are also accepted). Inputs and proxy URLs are validated; credentials are never sent to the browser.

## Cloudflare Workers deployment

The repository includes the OpenNext Cloudflare adapter configuration (`open-next.config.ts`) and `wrangler.jsonc`. The package scripts are the canonical commands:

```bash
npm run preview
npm run deploy
```

Keep heavy media processing on the user's device; the Worker hosts the app and the optional AI endpoint.

## Documentation and verification

- [docs/OPEN_SOURCE_TOOLCHAIN.md](docs/OPEN_SOURCE_TOOLCHAIN.md) — local toolchain boundaries, library/license notes and PWA/offline constraints.
- `npm run verify` — static checks for required route files, shared-shell usage, PWA assets, no blocking `window.alert(`, no unbacked `Inter` declaration and no phase placeholder markers.
- See `/changelog` for the v0.2.x feature summary and `/help` for usage guidance.
