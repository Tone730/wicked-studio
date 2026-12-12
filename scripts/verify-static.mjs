#!/usr/bin/env node
/**
 * Wicked Studio static verification.
 *
 * Pure Node, no browser and no installed dependencies. Run with `npm run verify`.
 * It checks that the expected route files exist, that workspace pages use the
 * shared shell, that the PWA assets stay local, and that a few known regressions
 * (alert dialogs, unbacked Inter fonts, phase placeholders) have not returned.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const failures = [];
let checks = 0;

const path = (...segments) => join(ROOT, ...segments);
const display = (file) => relative(ROOT, file).replace(/\\/g, "/");

function check(condition, message) {
  checks += 1;
  if (!condition) failures.push(message);
}

function text(file) {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

function walk(dir, skip = new Set([".git", ".next", "node_modules"])) {
  if (!existsSync(dir)) return [];
  const result = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) result.push(...walk(full, skip));
    else if (entry.isFile()) result.push(full);
  }
  return result;
}

const WORKSPACE_ROUTES = [
  "dashboard",
  "ascii",
  "timeline",
  "design",
  "pixel",
  "typography",
  "texture",
  "sound",
  "collage",
  "logo",
  "palette",
  "poster",
  "qr",
  "wallpaper",
  "sprites",
  "colors",
  "batch",
  "fonts",
  "assets",
  "ai-playground",
  "image-optimizer",
  "ocr",
  "patterns",
  "effects",
  "eye-lab",
  "glyph-lab",
  "open-data",
  "ascii-3d",
  "mermaid-ascii",
  "video-ascii",
  "media-lab",
  "creature-lab",
];

const DOC_ROUTES = ["help", "changelog", "templates", "convert", "projects", "offline", "cli"];
const ALL_ROUTES = ["/", ...WORKSPACE_ROUTES.map((r) => `/${r}`), ...DOC_ROUTES.map((r) => `/${r}`)];

// 1. Required route files.
const requiredFiles = [
  "app/layout.tsx",
  "app/globals.css",
  "app/page.tsx",
  "app/not-found.tsx",
  "app/error.tsx",
  "app/loading.tsx",
  "app/sitemap.ts",
  "app/robots.ts",
  "app/api/ai/generate/route.ts",
  "components/AppShell.tsx",
  "components/PwaRegister.tsx",
  "public/manifest.webmanifest",
  "public/sw.js",
  "public/icon.svg",
  "public/icon-192.svg",
  "public/icon-512.svg",
  "scripts/verify-static.mjs",
  "lib/qr.ts",
  "lib/qrcode-generator.ts",
  "lib/usePendingProject.ts",
  ".github/workflows/ci.yml",
  "README.md",
  "docs/OPEN_SOURCE_TOOLCHAIN.md",
];

for (const route of WORKSPACE_ROUTES) {
  requiredFiles.push(`app/${route}/page.tsx`);
  requiredFiles.push(`app/${route}/layout.tsx`);
}
for (const route of DOC_ROUTES) {
  requiredFiles.push(`app/${route}/page.tsx`);
  requiredFiles.push(`app/${route}/layout.tsx`);
  requiredFiles.push(`app/${route}/${route}.css`);
}

for (const file of requiredFiles) {
  check(existsSync(path(file)), `Missing required route/platform file: ${file}`);
}

// 2. Workspace and documentation pages must use AppShell; layouts export metadata.
const shellPages = [
  "app/not-found.tsx",
  ...WORKSPACE_ROUTES.map((route) => `app/${route}/page.tsx`),
  ...DOC_ROUTES.map((route) => `app/${route}/page.tsx`),
];

for (const file of shellPages) {
  const source = text(path(file));
  if (!source) continue; // Missing files are already reported above.
  const importsShell = /from\s+["'][^"']*components\/AppShell["']/.test(source);
  const rendersShell = /<AppShell[\s/>]/.test(source);
  check(importsShell, `${file} does not import components/AppShell`);
  check(rendersShell, `${file} does not render <AppShell>`);
}

const layoutFiles = [
  "app/layout.tsx",
  ...WORKSPACE_ROUTES.map((route) => `app/${route}/layout.tsx`),
  ...DOC_ROUTES.map((route) => `app/${route}/layout.tsx`),
];
for (const file of layoutFiles) {
  const source = text(path(file));
  if (!source) continue;
  check(/export\s+const\s+metadata\b/.test(source), `${file} does not export metadata`);
}

// 3. PWA manifest and service worker: local-only, branded, installable.
const manifestFile = path("public/manifest.webmanifest");
if (existsSync(manifestFile)) {
  let manifest;
  try {
    manifest = JSON.parse(text(manifestFile));
  } catch (error) {
    failures.push(`public/manifest.webmanifest is not valid JSON: ${error.message}`);
  }
  if (manifest) {
    check(/Wicked Studio/.test(String(manifest.name || "")), "Manifest name must contain Wicked Studio");
    check(manifest.start_url === "/dashboard", "Manifest start_url must be /dashboard");
    check(manifest.scope === "/", "Manifest scope must be /");
    check(manifest.display === "standalone", "Manifest display must be standalone");
    check(manifest.theme_color === "#0b0911", "Manifest theme_color must be #0b0911");
    check(manifest.background_color === "#0b0911", "Manifest background_color must be #0b0911");
    check(
      Array.isArray(manifest.icons) &&
        manifest.icons.some((icon) => /\.svg$/.test(icon.src || "") && icon.type === "image/svg+xml"),
      "Manifest must include an SVG icon with type image/svg+xml",
    );
  }
}

const swFile = path("public/sw.js");
if (existsSync(swFile)) {
  const sw = text(swFile);
  for (const route of ALL_ROUTES) {
    check(sw.includes(`"${route}"`), `Service worker shell routes must include ${route}`);
  }
  check(/caches\.open\(/.test(sw), "Service worker must open CacheStorage");
  check(/request\.mode\s*===\s*["']navigate["']/.test(sw), "Service worker needs a navigation handler");
  check(/await fetch\(request\)/.test(sw) || /fetch\(request\)/.test(sw), "Service worker must use the network for navigations");
  check(/cache\.match\(request\)/.test(sw), "Service worker must serve cached responses");
  check(/skipWaiting\(\)/.test(sw), "Service worker must skipWaiting on updates");
  check(/clients\.claim\(\)/.test(sw), "Service worker must clients.claim on activation");
  check(
    !/https?:\/\/|(?<![\w:/])\/\//.test(sw),
    "Service worker must not reference external URLs",
  );
}

if (existsSync(manifestFile)) {
  check(
    !/https?:\/\//.test(text(manifestFile)),
    "Manifest must not reference external URLs",
  );
}

for (const icon of ["icon-192.svg", "icon-512.svg"]) {
  const file = path("public", icon);
  if (existsSync(file)) check(/<svg[\s>]/.test(text(file)), `public/${icon} must be an SVG document`);
}

// 4. No blocking alert dialogs in the app tree.
for (const file of walk(path("app")).filter((f) => /\.(tsx?|jsx?|mjs|cjs)$/.test(f))) {
  check(!text(file).includes("window.alert("), `${display(file)} uses window.alert(`);
}

// 5. No Inter font declarations without a bundled font.
function firstFontFamily(declaration) {
  let tokens = declaration.replace(/\/\*[\s\S]*?\*\//g, "").trim().split(/\s+/);
  const ignorable = /^(normal|italic|oblique|[1-9]00|bold|bolder|lighter|smaller|larger|xx-small|x-small|small|medium|large|x-large|xx-large|inherit|initial|unset|caption|icon|menu|message-box|small-caption|status-bar)$/i;
  const size = /^\d+(?:\.\d+)?(?:px|rem|em|%|pt|vw|vh)?(?:\/\d+(?:\.\d+)?)?$/;
  while (tokens.length && (ignorable.test(tokens[0]) || size.test(tokens[0]))) tokens.shift();
  return (tokens.join(" ").split(",")[0] || "").trim().replace(/^["']|["']$/g, "").toLowerCase();
}

for (const file of walk(path("app")).filter((f) => /\.(css|tsx?|jsx?)$/.test(f))) {
  const source = text(file);
  for (const match of source.matchAll(/\bfont(?:-family)?\s*:\s*([^;}'"]+|'[^']*'|"[^"]*")/gi)) {
    if (firstFontFamily(match[1]) !== "inter") continue;
    const backed =
      /@font-face[\s\S]*?font-family\s*:\s*["']?Inter[\s\S]*?url\(/i.test(source) ||
      /next\/font[\s\S]*?Inter/i.test(source) ||
      existsSync(path("public/fonts/Inter.woff2"));
    check(backed, `${display(file)} declares Inter without a bundled font (use the system stack instead)`);
  }
}

// 6. No phase placeholders left in shipped text sources.
const phaseMarker = `TODO_${"PHASE2"}`;
const textExtensions = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css", ".json", ".md", ".yml", ".yaml", ".webmanifest", ".html", ".svg"]);
for (const file of walk(ROOT)) {
  if (!textExtensions.has(file.slice(file.lastIndexOf(".")).toLowerCase())) continue;
  check(!text(file).includes(phaseMarker), `${display(file)} still contains ${phaseMarker}`);
}

// 7. Package script wiring.
try {
  const pkg = JSON.parse(text(path("package.json")));
  check(pkg.scripts?.verify === "node scripts/verify-static.mjs", 'package.json must define "verify": "node scripts/verify-static.mjs"');
} catch (error) {
  failures.push(`package.json is not valid JSON: ${error.message}`);
}

// 8. Functional completion pass: real QR, restorable recent projects, embedded media.
const qrPage = text(path("app/qr/page.tsx"));
const qrWrapper = text(path("lib/qr.ts"));
const qrVendor = text(path("lib/qrcode-generator.ts"));
check(qrPage.includes("encodeQr("), "QR page must use the local QR encoder");
check(!/makeDecorativeMatrix|Decorative QR-style|Not scannable/i.test(qrPage), "QR page still contains decorative placeholder behavior");
check(qrWrapper.includes("stringToBytesFuncs[\"UTF-8\"]"), "QR wrapper must encode text as UTF-8");
check(qrWrapper.includes("qr.addData(") && qrWrapper.includes("qr.make()"), "QR wrapper must add data and build the matrix");
check(/Copyright \(c\) 2009 Kazuhiko Arase/.test(qrVendor), "Vendored QR encoder must retain its MIT notice");
check(qrVendor.includes("export default qrcode;"), "Vendored QR encoder must export for the local app");
check(/logoImg:\s*logoImg\s*\|\|\s*undefined/.test(qrPage), "QR projects must embed the logo image");
check(qrPage.includes("Math.floor((x + quiet) * cell)"), "QR modules must use aligned integer boundaries");
check(/min=\{4\}/.test(qrPage), "QR quiet zone must enforce the four-module minimum");
check(/imageData:\s*imageData\s*\|\|\s*undefined/.test(text(path("app/wallpaper/page.tsx"))), "Wallpaper projects must embed the source image");

const asciiPage = text(path("app/ascii/page.tsx"));
check(asciiPage.includes("sourceFrames"), "ASCII projects must embed their source frames");
check(!/images are not embedded/i.test(asciiPage), "ASCII copy still claims source images are external");

const storageSource = text(path("lib/studioStorage.ts"));
const recentSource = text(path("components/RecentProjectsMenu.tsx"));
const shellSource = text(path("components/AppShell.tsx"));
check(storageSource.includes("export function addRecentProject"), "Recent project storage must expose addRecentProject");
check(storageSource.includes("export function consumePendingProject"), "Recent project storage must expose consumePendingProject");
check(storageSource.includes("MAX_RECENT_BYTES"), "Recent project storage must bound stored project size");
check(recentSource.includes("queuePendingProject("), "Recent projects menu must queue project data for restore");
check(recentSource.includes("announceRecentProject()"), "Recent projects menu must notify the active workspace for same-route restore");
check(recentSource.includes("restorable"), "Recent projects menu must distinguish restorable projects");
check(storageSource.includes("ONBOARDING_EVENT"), "Onboarding progress must broadcast changes to mounted checklists");
check(text(path("components/OnboardingChecklist.tsx")).includes("ONBOARDING_EVENT"), "Onboarding checklist must listen for progress events");
check(shellSource.includes('markOnboarding("open")'), "AppShell must complete the open-workspace onboarding step");
check(shellSource.includes('markOnboarding("palette")'), "AppShell must complete the command-palette onboarding step");

const settingsSource = text(path("components/SettingsPanel.tsx"));
const pwaSource = text(path("components/PwaRegister.tsx"));
const templatesSource = text(path("app/templates/page.tsx"));
const apiSource = text(path("app/api/ai/generate/route.ts"));
const pixelSource = text(path("app/pixel/page.tsx"));
check(storageSource.includes("MAX_PENDING_AGE_MS"), "Queued project restores must expire");
check(storageSource.includes("export function clearRecentProjects"), "Recent projects must be clearable");
check(storageSource.includes("export function clearPendingProject"), "Pending restores must be clearable");
check(storageSource.includes("export function removeRecentProject"), "Project library must be able to delete one entry");
check(storageSource.includes("export function renameRecentProject"), "Project library must be able to rename an entry");
check(storageSource.includes("export function inferProjectHref"), "Imported project files must map to their workspace");
check(recentSource.includes("readRecentProjects()") && recentSource.includes("clearRecentProjects()"), "Recent menu must use the hardened storage helpers");
check(settingsSource.includes("clearRecentProjects()"), "Disabling recent memory must clear stored projects");
check(/clears the Recent list/i.test(settingsSource), "Settings copy must explain that disabling recent memory clears data");
check(pwaSource.includes('"SW_ACTIVATED"'), "PWA registration must listen for service worker activation");
check(templatesSource.includes("queuePendingProject("), "Starter templates must seed real queued projects");
for (const format of ["wicked-poster-project", "wicked-ascii-project", "wicked-pixel-project", "wicked-timeline-project", "wicked-palette-project", "wicked-wallpaper-project"]) {
  check(templatesSource.includes(`"${format}"`), `Starter templates must include a ${format} payload`);
}
check(apiSource.includes("bounded.ok === false"), "AI API must narrow the bounded body result before reading its reason");
check(/Initialise once so changing cell size never destroys artwork/.test(pixelSource), "Pixel grid changes must not reset the canvas");
check(pixelSource.includes("if(playing){setStatus(\"Pause the animation before drawing\");return}"), "Pixel canvas must reject drawing during playback");

const projectPages = [
  "app/page.tsx",
  ...WORKSPACE_ROUTES.filter((route) => route !== "dashboard" && route !== "media-lab").map((route) => `app/${route}/page.tsx`),
];
for (const file of projectPages) {
  const source = text(path(file));
  if (!source) continue;
  check(source.includes("addRecentProject("), `${file} does not record recent projects`);
  check(source.includes("usePendingProject("), `${file} does not restore recent projects`);
}

const settingsCopy = [
  "components/SettingsPanel.tsx",
  "app/help/page.tsx",
  "README.md",
  "docs/OPEN_SOURCE_TOOLCHAIN.md",
].map((file) => text(path(file))).join("\n");
check(!/exportFormat|Export quality|export defaults/i.test(settingsCopy), "Settings and docs must not advertise a nonfunctional export default");

// 9. Expanded studio utilities and production boundaries.
const swSource = text(path("public/sw.js"));
const commandSource = text(path("components/CommandPalette.tsx"));
const dashboardSource = text(path("app/dashboard/page.tsx"));
const shellNav = text(path("components/AppShell.tsx"));
check(swSource.includes('"OFFLINE_NAVIGATE"'), "Service worker must report failed navigations to the offline page");
check(swSource.includes('cache.match("/offline")'), "Offline navigations must use the cached offline page");
check(text(path("components/PwaRegister.tsx")).includes("wicked-offline-target"), "PWA client must store the attempted offline destination");
check(shellNav.includes('href: "/projects"') && shellNav.includes('href: "/convert"'), "Shell navigation must expose the new utility workspaces");
check(shellNav.includes('href: "/sprites"') && shellNav.includes('href: "/colors"') && shellNav.includes('href: "/batch"') && shellNav.includes('href: "/fonts"'), "Shell navigation must expose the new creative workspaces");
check(shellNav.includes('href: "/assets"') && shellNav.includes('href: "/ai-playground"'), "Shell navigation must expose the new library/AI workspaces");
check(shellNav.includes('href: "/image-optimizer"') && shellNav.includes('href: "/ocr"') && shellNav.includes('href: "/patterns"') && shellNav.includes('href: "/effects"'), "Shell navigation must expose the optimization/OCR/pattern/effect workspaces");
check(commandSource.includes('href: "/projects"') && commandSource.includes('href: "/convert"'), "Command palette must expose the new utility workspaces");
check(commandSource.includes('href: "/sprites"') && commandSource.includes('href: "/colors"') && commandSource.includes('href: "/batch"') && commandSource.includes('href: "/fonts"'), "Command palette must expose the new creative workspaces");
check(commandSource.includes('href: "/assets"') && commandSource.includes('href: "/ai-playground"'), "Command palette must expose the new library/AI workspaces");
check(commandSource.includes('href: "/image-optimizer"') && commandSource.includes('href: "/ocr"') && commandSource.includes('href: "/patterns"') && commandSource.includes('href: "/effects"'), "Command palette must expose the latest workspaces");
check(text(path("components/RecentProjectsMenu.tsx")).includes('href="/projects"'), "Recent menu must link to the project library");
check(text(path("components/ShortcutOverlay.tsx")).includes('Ctrl/Cmd + ,'), "Shortcut overlay must document the settings shortcut");
check(/href:\s*"\/projects"/.test(dashboardSource) && /href:\s*"\/convert"/.test(dashboardSource), "Dashboard must list the new utility workspaces");
check(/href:\s*"\/sprites"/.test(dashboardSource) && /href:\s*"\/colors"/.test(dashboardSource) && /href:\s*"\/batch"/.test(dashboardSource) && /href:\s*"\/fonts"/.test(dashboardSource), "Dashboard must list the new creative workspaces");
check(/href:\s*"\/assets"/.test(dashboardSource) && /href:\s*"\/ai-playground"/.test(dashboardSource), "Dashboard must list the new library/AI workspaces");
check(/href:\s*"\/image-optimizer"/.test(dashboardSource) && /href:\s*"\/ocr"/.test(dashboardSource) && /href:\s*"\/patterns"/.test(dashboardSource) && /href:\s*"\/effects"/.test(dashboardSource), "Dashboard must list the latest workspaces");
check(!/still under development/i.test(dashboardSource), "Dashboard must not claim shipped workspaces are under development");
const projectLibrary = text(path("app/projects/page.tsx"));
check(projectLibrary.includes("queuePendingProject("), "Project library must queue restorable projects");
check(projectLibrary.includes("inferProjectHref("), "Project library must import portable project files");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(projectLibrary), "Project library must not use blocking browser dialogs");
const converter = text(path("app/convert/page.tsx"));
check(converter.includes("toBlob("), "Image converter must encode images locally");
check(converter.includes("usePendingProject(\"/convert\""), "Image converter must restore queued projects");
check(/wicked-convert-project/.test(converter), "Image converter must save its own portable project format");
const sprites = text(path("app/sprites/page.tsx"));
check(sprites.includes("toBlob("), "Sprite sheet studio must encode images locally");
check(sprites.includes("usePendingProject(\"/sprites\""), "Sprite sheet studio must restore queued projects");
check(/wicked-sprites-project/.test(sprites), "Sprite sheet studio must save its own portable project format");
const colors = text(path("app/colors/page.tsx"));
check(colors.includes("usePendingProject(\"/colors\""), "Color tools must restore queued projects");
check(/wicked-colors-project/.test(colors), "Color tools must save its own portable project format");
const batch = text(path("app/batch/page.tsx"));
check(batch.includes("usePendingProject(\"/batch\""), "Batch processor must restore queued projects");
check(/wicked-batch-project/.test(batch), "Batch processor must save its own portable project format");
const fonts = text(path("app/fonts/page.tsx"));
check(fonts.includes("usePendingProject(\"/fonts\""), "Font viewer must restore queued projects");
check(/wicked-fonts-project/.test(fonts), "Font viewer must save its own portable project format");
const assets = text(path("app/assets/page.tsx"));
check(assets.includes("usePendingProject(\"/assets\""), "Asset browser must restore queued projects");
check(/wicked-assets-project/.test(assets), "Asset browser must save its own portable project format");
const aiPlayground = text(path("app/ai-playground/page.tsx"));
check(aiPlayground.includes("usePendingProject(\"/ai-playground\""), "AI playground must restore queued projects");
check(/wicked-ai-project/.test(aiPlayground), "AI playground must save its own portable project format");
const imageOptimizer = text(path("app/image-optimizer/page.tsx"));
check(/wicked-imgopt-project/.test(imageOptimizer), "Image optimizer must save its own portable project format");
const ocrPage = text(path("app/ocr/page.tsx"));
check(/wicked-ocr-project/.test(ocrPage), "OCR workspace must save its own portable project format");
const patternsPage = text(path("app/patterns/page.tsx"));
check(patternsPage.includes("usePendingProject(\"/patterns\""), "Pattern lab must restore queued projects");
check(/wicked-patterns-project/.test(patternsPage), "Pattern lab must save its own portable project format");
const effectsPage = text(path("app/effects/page.tsx"));
check(/wicked-effects-project/.test(effectsPage), "Effects lab must save its own portable project format");
const eyeLab = text(path("app/eye-lab/page.tsx"));
check(eyeLab.includes("usePendingProject(\"/eye-lab\""), "Eye studio must restore queued projects");
check(/wicked-eye-project/.test(eyeLab), "Eye studio must save its own portable project format");
check(eyeLab.includes("putImageData(") && eyeLab.includes("buildAtlas("), "Eye studio must render glyphs locally on canvas");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(eyeLab), "Eye studio must not use blocking browser dialogs");
check(eyeLab.includes("gazeSpeed") && eyeLab.includes("blinkRate") && eyeLab.includes("codeRain") && eyeLab.includes("tears") && eyeLab.includes("glitch") && eyeLab.includes("beat"), "Eye studio must include the full wallpaper effect set");
check(eyeLab.includes("onPointerMove") && eyeLab.includes("onPointerDown"), "Eye studio must support mouse tracking and click reactions");
check(eyeLab.includes('"gold"') && eyeLab.includes('"void"') && eyeLab.includes('"toxic"') && eyeLab.includes('"blood"'), "Eye studio must include the expanded colour palettes");
check(eyeLab.includes("pupilShape") && eyeLab.includes("lidStyle") && eyeLab.includes("irisPattern") && eyeLab.includes("gazeSmooth"), "Eye studio must include the expanded anatomy controls");
const glyphLab = text(path("app/glyph-lab/page.tsx"));
check(glyphLab.includes('id: "zoom"') && glyphLab.includes('id: "shake"') && glyphLab.includes('id: "kaleido"') && glyphLab.includes('id: "flip"'), "Glyph studio must include the expanded motion set");
const openData = text(path("app/open-data/page.tsx"));
check(openData.includes("usePendingProject(\"/open-data\""), "Open Data must restore queued projects");
check(/wicked-open-data-project/.test(openData), "Open Data must save its own portable project format");
check(openData.includes("commons.wikimedia.org") && openData.includes("images-api.nasa.gov") && openData.includes("api.github.com") && openData.includes("api.open-meteo.com"), "Open Data must use keyless public APIs");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(openData), "Open Data must not use blocking browser dialogs");
const ascii3d = text(path("app/ascii-3d/page.tsx"));
check(ascii3d.includes("usePendingProject(\"/ascii-3d\""), "ASCII 3D must restore queued projects");
check(/wicked-ascii-3d-project/.test(ascii3d) && ascii3d.includes("depth.fill"), "ASCII 3D must save projects and use a depth buffer");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(ascii3d), "ASCII 3D must not use blocking browser dialogs");
const mermaidAscii = text(path("app/mermaid-ascii/page.tsx"));
check(mermaidAscii.includes("usePendingProject(\"/mermaid-ascii\""), "Mermaid ASCII must restore queued projects");
check(/wicked-mermaid-ascii-project/.test(mermaidAscii) && mermaidAscii.includes("renderSequence"), "Mermaid ASCII must save projects and render diagrams");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(mermaidAscii), "Mermaid ASCII must not use blocking browser dialogs");
const videoAscii = text(path("app/video-ascii/page.tsx"));
check(videoAscii.includes("usePendingProject(\"/video-ascii\""), "Video ASCII must restore queued projects");
check(/wicked-video-ascii-project/.test(videoAscii) && videoAscii.includes("captureStream("), "Video ASCII must save projects and record video");
check(videoAscii.includes("loopStart") && videoAscii.includes("loopEnd"), "Video ASCII must support loop points");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(videoAscii), "Video ASCII must not use blocking browser dialogs");
const creatureLab = text(path("app/creature-lab/page.tsx"));
check(creatureLab.includes("usePendingProject(\"/creature-lab\""), "Creature Lab must restore queued projects");
check(/wicked-creature-project/.test(creatureLab) && creatureLab.includes("buildCreature"), "Creature Lab must save projects and render procedural creatures");
check(creatureLab.includes("trackPointer") && creatureLab.includes("depth"), "Creature Lab must support pointer tracking and depth buffering");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(creatureLab), "Creature Lab must not use blocking browser dialogs");
const cliSource = text(path("tools/wicked-cli/wicked_ascii.py"));
check(cliSource.includes("animated") || cliSource.includes("--animate"), "CLI must support animation");
check(cliSource.includes('"gif"') && cliSource.includes('"webp"') && cliSource.includes('"svg"'), "CLI must export GIF, WebP and SVG formats");
check(cliSource.includes("watch") && cliSource.includes("floyd"), "CLI must support folder watching and dithering");
check(existsSync(path("tools/wicked-cli/wicked.cmd")) && existsSync(path("tools/wicked-cli/README.md")), "CLI must ship a launcher and documentation");
check(existsSync(path("tools/wicked-cli/dist/wicked-ascii.exe")) && existsSync(path("tools/wicked-cli/build_exe.cmd")), "CLI must ship a Windows EXE and build script");
check(glyphLab.includes("usePendingProject(\"/glyph-lab\""), "Glyph studio must restore queued projects");
check(/wicked-glyph-project/.test(glyphLab), "Glyph studio must save its own portable project format");
check(glyphLab.includes("getUserMedia(") && glyphLab.includes("captureStream("), "Glyph studio must support camera capture and WebM recording");
check(glyphLab.includes("buildAtlas(") && glyphLab.includes("putImageData("), "Glyph studio must render any source locally on canvas");
check(glyphLab.includes('exportPicture("png")') && glyphLab.includes('exportPicture("txt")') && glyphLab.includes('exportPicture("html")'), "Glyph studio must export viewable image, text and HTML files");
check(glyphLab.includes("My creations") && glyphLab.includes("wicked-glyph-gallery"), "Glyph studio must keep an in-app gallery of creations");
check(/max=\{8\}/.test(glyphLab) && /max=\{4\}/.test(glyphLab), "Glyph studio must offer extended speed and motion amounts");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(glyphLab), "Glyph studio must not use blocking browser dialogs");
check(effectsPage.includes('id: "shape"') && effectsPage.includes('id: "terrain"') && effectsPage.includes('id: "fractal"') && effectsPage.includes('id: "fluid"') && effectsPage.includes('id: "fan"'), "Effects lab must include the expanded ReactDrops-inspired effects");
check(effectsPage.includes('id: "particles"') && effectsPage.includes('id: "starfield"') && effectsPage.includes('id: "liquidfill"') && effectsPage.includes('id: "tilt"'), "Effects lab must include the open-source-inspired new effects");
check(effectsPage.includes("exportFrame") && effectsPage.includes("exportCss") && effectsPage.includes("openProjectFile") && effectsPage.includes("savePreset"), "Effects lab must support export, import and presets");
const patternsPageCount = (patternsPage.match(/id: "[a-z]+", label:/g) || []).length;
check(patternsPageCount >= 16, "Pattern lab must include at least 16 procedural pattern types");
check(asciiPage.includes("Video → ASCII") && asciiPage.includes("exportWebm"), "ASCII studio must support video-to-ASCII capture and WebM export");
check(asciiPage.includes('dither: "floyd"') && asciiPage.includes('enabled: ["fine"]'), "ASCII defaults must use smooth dithering and a fine tonal ramp");
check(asciiPage.includes('densityMode: "manual"') && asciiPage.includes('typeof document === "undefined"'), "ASCII ramp must be hydration-safe on first load");
check(asciiPage.includes("posterize") && asciiPage.includes('value="sierra"') && asciiPage.includes('value="burkes"') && asciiPage.includes('value="stucki"'), "ASCII must include posterize and advanced dithering");
check(asciiPage.includes("exportSvg") && asciiPage.includes("Quick styles"), "ASCII must include SVG export and quick styles");
check(text(path("app/templates/page.tsx")).includes("Video → ASCII"), "Templates must include a video-to-ASCII starter");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(sprites), "Sprite sheet studio must not use blocking browser dialogs");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(colors), "Color tools must not use blocking browser dialogs");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(batch), "Batch processor must not use blocking browser dialogs");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(fonts), "Font viewer must not use blocking browser dialogs");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(assets), "Asset browser must not use blocking browser dialogs");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(aiPlayground), "AI playground must not use blocking browser dialogs");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(patternsPage), "Pattern lab must not use blocking browser dialogs");
check(!/\bwindow\.(prompt|confirm|alert)\(/.test(effectsPage), "Effects lab must not use blocking browser dialogs");
check(text(path("components/AppShell.tsx")).includes("Open / export files"), "Shell must provide a global file bridge");
const sitemap = text(path("app/sitemap.ts"));
check(sitemap.includes('"/projects"') && sitemap.includes('"/convert"') && sitemap.includes('"/offline"'), "Sitemap must include the new routes");
check(sitemap.includes('"/image-optimizer"') && sitemap.includes('"/ocr"') && sitemap.includes('"/patterns"') && sitemap.includes('"/effects"'), "Sitemap must include the latest workspaces");
const robots = text(path("app/robots.ts"));
check(robots.includes("/api/") && robots.includes("sitemap.xml"), "Robots must block API routes and expose the sitemap");
check(/export default function Error\(/.test(text(path("app/error.tsx"))), "Root error boundary must be present");
check(/aria-live="polite"/.test(text(path("app/loading.tsx"))), "Loading boundary must announce route loading");

if (failures.length) {
  console.error(`[verify] FAILED (${failures.length} problem${failures.length === 1 ? "" : "s"}):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`[verify] OK — ${checks} static checks passed across ${ALL_ROUTES.length} routes.`);
}
