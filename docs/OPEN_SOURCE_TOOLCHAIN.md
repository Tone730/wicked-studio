# Wicked Studio open-source toolchain

This project is being expanded as a local-first creative editor. Prefer browser-native APIs and libraries that do not require accounts, API keys, paid credits, or a hosted processing service.

## Working now

- The studio exposes 28 routes: 20 creative workspaces (including the root GIF studio), the dashboard, templates, help, changelog, the Image Converter, Project Library, Sprite Sheet Studio, Color Tools, Batch Processor, Font Viewer, Asset Browser, AI Playground, and Offline Status pages. `/dashboard` indexes them all and the command palette can open any of them.
- Phase 2 adds six focused studios alongside the original editors: Collage, Logo Maker, Palette Studio, Poster Studio, QR Code Studio and Wallpaper Studio.
- Phase 3 adds four utility studios: Sprite Sheet Studio, Color Tools, Batch Processor, and Font Viewer.
- Phase 4 adds library and AI studios: Asset Browser (keyless image sources + local file management) and AI Playground (Ollama local LLMs, in-browser Transformers.js models).
- The Design & Compositing workspace at `/design` is implemented with native SVG and Canvas/browser APIs.
- It provides an editable artboard, image import, text and shape objects, freehand paths, layer selection/order/visibility, transforms, opacity, undo/redo, editable project JSON, and PNG export.
- The GIF, pixel-art, typography, texture, sound, ASCII art, and multi-track timeline workspaces remain separate, key-free entry points with deeper local project and export workflows.
- A shared AppShell provides navigation, recent projects, command palette, shortcut panel, settings and theme controls to every routed page.
- Recent Projects stores restorable project JSON in browser storage when the setting is enabled (bounded to about 1.5 MB per entry) and queues the selected project for the target workspace; oversized projects remain navigation-only shortcuts. Queues expire after two minutes, and disabling the setting clears stored projects and pending restores.
- Media-bearing projects embed their source data in portable JSON: GIF/video frames, ASCII source frames, QR logos, wallpaper images, collage, pixel, sound, design and timeline. Saved work reopens without re-selecting source files.
- `/projects` manages saved local entries: open, rename, delete, export, import and clear, with portable files mapped back to their workspace by format.
- `/convert` performs local image resize/crop and PNG/JPEG/WebP encoding with Canvas, a batch queue, live preview and portable projects. No upload or image library is involved.
- `/sprites` builds sprite sheets from frames or extracts frames from sheets with grid, padding, trim and live preview.
- `/colors` provides WCAG contrast checking, color blindness simulation, palette extraction from images, and gradient building.
- `/batch` queues images and applies a pipeline of resize, convert, rename, rotate, crop, watermark, and adjust operations.
- `/fonts` loads local .ttf/.otf/.woff/.woff2 fonts, previews text, pairs fonts, browses glyphs, and exports CSS/HTML.
- `/assets` browses keyless image sources (Unsplash Source, Lorem Picsum), imports local files, manages a persistent asset library in localStorage, and sends assets to other workspaces via the pending-project queue.
- `/ai-playground` runs local LLMs via Ollama (if available), and in-browser Transformers.js models for text generation, image classification, captioning, and embeddings — fully offline after model cache.
- `/image-optimizer` compresses/converts images to WebP/AVIF/JPEG/PNG with responsive srcset generation and batch processing.
- `/ocr` extracts text from images/PDFs with Tesseract.js (100+ languages) using CDN-loaded WASM with graceful fallback.
- `/patterns` is inspired by Meshic (meshic.app) — 16 procedural patterns (ASCII, Bayer dither, halftone, hex, LEGO, weave, plaid, checker, brick, triangle, cross, wave, cellular, mosaic, stripes, dots) rendered with Canvas.
- `/effects` is inspired by ReactDrops (reactdrops.dev) — 14 effects (liquid glass orb, topographic flow, refracted text, chromatic button, bubbles, depth field, fluid typing, shape physics, terrain, fan gallery, glass slab, liquid logo, showcase pointer, fractal glass) implemented with plain CSS/Canvas (no copied source).
- `/eye-lab` is inspired by procedural glyph-eye wallpapers (fire_eye.html / eye.html) — an original Canvas implementation with a glyph atlas, procedural iris fibres, lids/blinking, gaze tracking, embers and bloom, written locally with no external assets.
- `/glyph-lab` applies the same glyph-atlas renderer to any uploaded image or a live camera feed, with nine motion effects (drift, wave, ripple, glitch, pulse, scanline, swirl, embers), colour modes, bloom and WebM recording via MediaRecorder. Camera frames stay in the browser.
- `/ascii` converts video to live ASCII art with seek-based frame capture and WebM recording; the Video → ASCII starter template queues the right settings.
- Production routes include an error boundary, loading skeleton, sitemap and robots file; failed offline navigations fall back to `/offline`, which remembers the attempted destination for retry.

## Local toolchain boundaries

| Layer | Runs where | Boundary |
|---|---|---|
| Editing, rendering and preview | User's browser (Canvas, WebCodecs where available, Web Audio, SVG, IndexedDB) | No account, key, upload or hosted processing is required. Feature-detect advanced APIs and keep fallbacks. |
| Project files | User's device or browser storage | Portable JSON/export files are the escape hatch; clearing site data removes browser-only autosaves. |
| App hosting | Next.js App Router, deployed through the Cloudflare Workers/OpenNext adapter | The Worker serves routes and static assets only; heavy media work stays off the Worker. |
| Optional AI | Replicate, only with an operator-supplied server-side token | Requests are validated, image proxying is allow-listed, credentials never reach the client, and local workflows stay available when it is off. |
| Verification | Node 22 in CI plus `npm run verify` locally | Static checks run before and after the production build; no browser or network is needed for the static pass. |

Do not move local media processing behind an API route, and do not add a client-side secret or a hard dependency on a remote provider. Libraries should be integrated through documented APIs; reference repositories stay references, not copied source.

## Vendored local libraries

Reviewed, permissively licensed code may be vendored when it keeps a feature local and avoids a new package dependency. The notice and license header must remain in the vendored file.

- `lib/qrcode-generator.ts` is Kazuhiko Arase's `qrcode-generator` 1.4.4 (MIT), vendored from the published unpkg artifact. The UMD wrapper was removed in favor of an ES default export, a TypeScript `no-check` marker was added for the upstream JavaScript, and `lib/qr.ts` selects the library's UTF-8 byte mode before encoding. No QR service, CDN request or npm dependency is involved.

## Local CLI companion

`tools/wicked-cli/wicked_ascii.py` is a Python 3.10+ / Pillow companion that renders any image as glyph art, batches folders, watches a directory, animates still images with 12 motion types, and exports TXT/HTML/PNG/JPG/WebP/SVG/animated GIF/animated WebP. `dist/wicked-ascii.exe` is a single-file PyInstaller build (~30 MB) that bundles Python and Pillow, so Windows users need no Python install. `wicked.cmd` prefers the EXE and falls back to the script; `build_exe.cmd` rebuilds it. It writes `wicked-ascii-project` JSON that the browser app can reopen. No account, key or cloud service is involved.

The Effects Lab now adds four more effects inspired by open-source finds: particle waves (simeydotme/sparticles, Barrior/JParticles), a starfield (randomized-starfield-banner), liquid fill (filling-liquid-animation) and pointer tilt (Kinesis.js). It also ships presets, favourites, search, project import/export, CSS export and PNG frame export.

A global "⇄ Files" bridge in the shared shell accepts JSON projects, images and videos and queues them into the correct workspace; it also exports the saved project for the current tab. This gives every screen a common import/export path without duplicating file handling.

`/creature-lab` is an original browser implementation of the 3D ASCII creature idea (inspired by poornastechtalk/Hanging-spider-animation and GordenSun/asciivideo): sampled ellipsoids, animated leg segments, a software depth buffer, directional shading and pointer tracking, all in JavaScript.

`/video-ascii` is a focused browser implementation of the same idea explored by vietnh1009/ASCII-generator, joelibaceta/video-to-ascii, ryan4yin/video2chars and elijah0528/video2ascii: local video sampling, live glyph rendering, in/out loop points, colour modes and WebM export, with no OpenCV, ffmpeg or install required.

`/ascii-3d` is an original browser implementation of the terminal-donut idea (inspired by asherhe/ascii-render): a software depth buffer, per-character lighting and animated rotation with no WebGL. `/mermaid-ascii` is an original lightweight Mermaid-subset renderer for flowcharts and sequence diagrams, inspired by simonw/tools and AlexanderGrooff/mermaid-ascii; it avoids the 3.7 MB Go WASM dependency and runs entirely in JavaScript.

`/open-data` exposes seven keyless public endpoints directly from the browser: Wikimedia Commons, NASA Images, Open Library, Hugging Face models, GitHub repositories, Wikipedia and Open-Meteo. Results can be exported as JSON, saved as a portable project, or queued into Glyph Motion Studio. No keys, accounts or proxy required; a source that blocks browser requests reports an honest status.

## Keyless sources already integrated

- Unsplash Source and Lorem Picsum for keyless image browsing in `/assets`.
- Ollama local models (optional, `localhost:11434`) and Hugging Face Transformers.js via CDN for `/ai-playground` — no account keys.
- Tesseract.js and pdf.js via CDN for `/ocr`; models are cached in the browser after first use.
- Google Fonts CSS and the local FontFace API for `/fonts` and `/font-playground`.
- MCP (Model Context Protocol) is an agent-to-tool protocol, not a browser runtime dependency; it is intentionally not bundled into this app.

## Open-source projects to learn from

These are reference implementations, not code copied into this repository:

- [brainCUT](https://github.com/swimmingbrain/braincut): local-first multi-track editor architecture using Mediabunny, WebCodecs, PixiJS, Web Audio, IndexedDB and undoable document operations. Its repository describes an MIT license.
- [Viz](https://github.com/zrnge/viz): browser-local editing with FFmpeg.wasm, multi-track timeline, project import/export and no server-side media uploads. Verify the exact license and current maintenance status before reusing code.
- [ClipForge](https://github.com/cloudgrids/clipforge): MIT-licensed Next.js/React editor reference for timeline editing, transitions, waveform display and FFmpeg.wasm export.
- [FreeCut](https://github.com/walterlow/freecut): MIT-licensed local-first browser editor reference using WebCodecs, WebGPU and Mediabunny.

Do not copy source files, UI assets, templates, transition packs or branding without reviewing each repository's license and notices. Prefer integrating libraries through their documented APIs.

## Proposed library integrations

| Library / API | Planned use | License / constraint |
|---|---|---|
| [Mediabunny](https://github.com/Vanilagy/mediabunny) | Browser-native media probing, decoding, trimming, muxing and MP4/WebM export | MPL-2.0; preserve notices and publish modifications to MPL-covered files if distributed |
| [WebCodecs](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API) | Hardware-accelerated decode/encode where supported | Browser API; feature-detect and retain fallback paths |
| [Web Audio API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API) | Audio graph, mixing, fades, effects and offline rendering | Browser API; no API key |
| [WaveSurfer.js](https://github.com/katspaugh/wavesurfer.js) | Interactive audio waveform and region selection | BSD-3-Clause; include required notices |
| [Konva](https://github.com/konvajs/konva) | Optional richer canvas object transforms and hit testing | MIT; evaluate before replacing the native SVG editor |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | Optional local AI inference for background removal/upscaling/classification | MIT runtime; model weights have separate licenses and can be large |
| [FFmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) | Compatibility fallback for media formats not handled by WebCodecs/Mediabunny | Wrapper and core have distinct licenses; some cores are GPL. Do not bundle until the exact core build and obligations are reviewed |

## Optional AI policy

AI generation is opt-in, not part of the local-first editing path. The Replicate-backed endpoint is disabled unless a server-side `REPLICATE_API_TOKEN` is configured; the `.env.example` and `.dev.vars.example` templates document that it is optional and only used for cloud AI mode. Remote providers therefore require an explicit key supplied by the operator, while every local workspace remains key-free and usable without an account or token.

Prefer optional local models (for example ONNX Runtime Web with properly licensed model weights) for AI features and explain device-memory/download requirements when they apply.

## No-key API policy

Core editing must never depend on a remote API. User media should stay in the browser by default. Any optional remote provider must be clearly marked as requiring a user-supplied key and must not block normal editing.

## PWA and offline notes

- `public/manifest.webmanifest` declares Wicked Studio, standalone display, the `#0b0911` theme and SVG icons; it references only same-origin paths.
- `components/PwaRegister.tsx` registers `/sw.js` after page load and treats registration failure as optional, so the editor is never blocked by offline support.
- `public/sw.js` precaches shell routes, the manifest and bundled local assets. Navigations are network-first with a cached shell fallback; static assets are cache-first. It uses `skipWaiting`, `clients.claim` and versioned caches, and ignores non-GET and cross-origin requests. Failed uncached navigations message clients with `OFFLINE_NAVIGATE` and serve the cached `/offline` page.
- Cache names are versioned with the release. Bump the version when cached shell or asset payloads change so stale instances are cleaned up on activation.
- Offline mode covers previously visited app screens and bundled assets. Optional Replicate generation, live remote data and browser APIs with unavailable codecs are not made offline-capable by the service worker.
- Keep external URLs out of the manifest and service worker: the point of this cache is a local-only, auditable shell, not third-party fetching.

## Compatibility and deployment notes

- Safari/iOS support is a first-class requirement. Do not assume SharedArrayBuffer, File System Access API, WebGPU or every WebCodecs codec is available.
- Feature-detect advanced browser APIs and offer a slower fallback where practical.
- Large video exports can exceed mobile memory. Use worker-based processing, streaming/segmented output where supported, and clear limits instead of freezing the page.
- Keep Cloudflare Workers as the app host only; heavy media processing should happen on the user's device, not inside the Worker.
- Every integration must be tested on the actual target browsers before being marked complete.
