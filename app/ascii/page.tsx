"use client";

import "./ascii-v17.css";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type ReactNode,
} from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../components/RecentProjectsMenu";
import { markOnboarding } from "../../components/OnboardingChecklist";
import { usePendingProject } from "../../lib/usePendingProject";

type RGB = [number, number, number];
type Cell = { ch: string; col: RGB; set: string };
type RampItem = { ch: string; d: number; key: string; set: string; ink: number };
type ComputeResult = {
  cells: Cell[][];
  ramp: RampItem[];
  cols: number;
  rows: number;
  empty: boolean;
};
type Frame = { src: HTMLCanvasElement | HTMLImageElement; delay: number };
type QueueItem = { file: File; name: string; url: string; thumb: string; active: boolean };
type SourceInfo = { url: string; kind: "image" | "video"; name: string };
type Transform = {
  rot: number;
  flipH: boolean;
  flipV: boolean;
  cropL: number;
  cropR: number;
  cropT: number;
  cropB: number;
};
type PaletteMap = Record<string, string[]>;
type PresetMap = Record<string, Record<string, unknown>>;

interface StudioState {
  width: number;
  cellAspect: number;
  brightness: number;
  contrast: number;
  gamma: number;
  invert: boolean;
  dither: string;
  colorMode: string;
  colorSource: string;
  palette: string;
  paletteStops: string;
  duoDark: string;
  duoLight: string;
  splitShadow: string;
  splitHighlight: string;
  glowColor: string;
  hue: number;
  pattern: string;
  patternStrength: number;
  reverseRamp: boolean;
  sharpness: number;
  supersample: number;
  autoLevels: boolean;
  posterize: number;
  densityMode: string;
  saturate: boolean;
  format: string;
  fontSize: number;
  bg: string;
  fg: string;
  gradientStart: string;
  gradientEnd: string;
  enabled: string[];
  excluded: string[];
  custom: string;
  dedupe: boolean;
  speed: number;
  motionEffect: string;
  motionFrames: number;
  motionAmount: number;
  motionDelay: number;
  gifWidth: string;
  theme: "dark" | "light" | "neon";
  focus: boolean;
  compare: boolean;
  transform: Transform;
  edgeMode: boolean;
  fit: string;
  font: string;
  overlayText: string;
  overlayMode: string;
  overlayColor: string;
  playbackRate: number;
}

const DEFAULT_STATE: StudioState = {
  width: 100,
  cellAspect: 0.6,
  brightness: 0,
  contrast: 1.15,
  gamma: 1,
  invert: false,
  dither: "floyd",
  colorMode: "off",
  colorSource: "original",
  palette: "vaporwave",
  paletteStops: "#0b0430,#5b2a86,#ff5fa2,#ffd166,#f7f7ff",
  duoDark: "#1b0033",
  duoLight: "#00f0ff",
  splitShadow: "#2b5cff",
  splitHighlight: "#ffb347",
  glowColor: "#00ffcc",
  hue: 0,
  pattern: "smooth",
  patternStrength: 0.4,
  reverseRamp: false,
  sharpness: 25,
  supersample: 2,
  autoLevels: true,
  posterize: 0,
  // "measured" uses canvas glyph ink, unavailable during SSR, which caused a
  // hydration mismatch in the ramp chips. Stable "manual" order is the default.
  densityMode: "manual",
  saturate: false,
  format: "text",
  fontSize: 10,
  bg: "#000000",
  fg: "#e8dcff",
  gradientStart: "#7c3aed",
  gradientEnd: "#22d3ee",
  // A 23-step ramp gives far smoother tonality than the 10-step classic ramp.
  enabled: ["fine"],
  excluded: [],
  custom: "",
  dedupe: true,
  speed: 1,
  motionEffect: "none",
  motionFrames: 24,
  motionAmount: 0.5,
  motionDelay: 80,
  gifWidth: "720",
  theme: "dark",
  focus: false,
  compare: false,
  transform: { rot: 0, flipH: false, flipV: false, cropL: 0, cropR: 0, cropT: 0, cropB: 0 },
  edgeMode: false,
  fit: "contain",
  font: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  overlayText: "",
  overlayMode: "static",
  overlayColor: "#ffffff",
  playbackRate: 1,
};

const CHARSETS = [
  { id: "classic", name: "Classic", group: "Text", chars: " .:-=+*#%@" },
  { id: "fine", name: "Fine", group: "Text", chars: " .,:;irsXA253hMHGS#9B&@" },
  { id: "dense", name: "Dense 70", group: "Text", chars: " .'`^\",:;Il!i~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$" },
  { id: "minimal", name: "Minimal", group: "Text", chars: " .:+#" },
  { id: "binary", name: "Binary", group: "Text", chars: " 01" },
  { id: "hex", name: "Hex", group: "Text", chars: " 0123456789ABCDEF" },
  { id: "letters", name: "Alphabet", group: "Text", chars: " ABCDEFGHIJKLMNOPQRSTUVWXYZ" },
  { id: "roman", name: "Roman", group: "Text", chars: " IVXLCDM" },
  { id: "blocks", name: "Blocks", group: "Blocks & dots", chars: " ░▒▓█" },
  { id: "shades", name: "Shade ramp", group: "Blocks & dots", chars: " ·░▒▓█" },
  { id: "retro", name: "Retro CP437", group: "Blocks & dots", chars: " ░▒▓█▀▄▌▐" },
  { id: "braille", name: "Braille", group: "Blocks & dots", chars: " ⠀⠂⠆⠖⠶⠷⠿⣿" },
  { id: "dots", name: "Dots", group: "Blocks & dots", chars: " ·•∙●" },
  { id: "squares", name: "Squares", group: "Blocks & dots", chars: " ▫▪◾◼⬛" },
  { id: "triangles", name: "Triangles", group: "Blocks & dots", chars: " ◢◣◤◥▲" },
  { id: "quad", name: "Quadrants", group: "Blocks & dots", chars: " ▘▝▖▗▙▟▜▛▀▄▌▐■" },
  { id: "half", name: "Half blocks", group: "Blocks & dots", chars: " ▀▄▌▐■" },
  { id: "ascii-art", name: "ASCII art", group: "Symbols", chars: " ▁▂▃▄▅▆▇█" },
  { id: "arrows", name: "Arrows", group: "Symbols", chars: " ←↖↑↗→↘↓↙" },
  { id: "math", name: "Math", group: "Symbols", chars: " ·+×÷=≡" },
  { id: "boxdraw", name: "Box drawing", group: "Symbols", chars: " ╱╲│─┼╳" },
  { id: "circuit", name: "Circuit", group: "Symbols", chars: " ─│┌┐└┘├┤┬┴┼" },
  { id: "stars", name: "Stars", group: "Symbols", chars: " ·✧✦✩✪✫✬✭✮✯✰★" },
  { id: "music", name: "Music", group: "Symbols", chars: " ♩♪♫♬" },
  { id: "suits", name: "Suits", group: "Symbols", chars: " ♤♡♧♢" },
  { id: "katakana", name: "Katakana", group: "Symbols", chars: " ｦｧｨｩｪｫｬｭｮｯｰｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿ" },
  { id: "currency", name: "Currency", group: "Symbols", chars: " ¢$€£¥₩₿" },
  { id: "waves", name: "Waves", group: "Symbols", chars: " ~≈≋〰" },
  { id: "morse", name: "Morse", group: "Symbols", chars: " ·−" },
  { id: "runes", name: "Runes", group: "Symbols", chars: " ᚠᚢᚦᚨᚱᚲᚷᚹ" },
  { id: "emoji-shade", name: "Shade emoji", group: "Emoji", chars: "⬛🟫🟪🟦🟩🟨🟧🟥⬜" },
  { id: "emoji-moon", name: "Moon phases", group: "Emoji", chars: "🌑🌒🌓🌔🌕" },
  { id: "emoji-face", name: "Faces", group: "Emoji", chars: "😶😐🙂😀😃" },
  { id: "emoji-heart", name: "Hearts", group: "Emoji", chars: "🖤🤍" },
  { id: "emoji-fruit", name: "Fruit", group: "Emoji", chars: "🍇🍒🍑🍊🍋🍏" },
  { id: "snow", name: "Snow", group: "Emoji", chars: " ❄❅❆☃" },
  { id: "weather", name: "Weather", group: "Emoji", chars: " ☀☁☂☃" },
];

const GROUP_ORDER = ["Text", "Blocks & dots", "Symbols", "Emoji", "Custom"];

const PALETTES: PaletteMap = {
  vaporwave: ["#0b0430", "#5b2a86", "#ff5fa2", "#ffd166", "#f7f7ff"],
  synthwave: ["#080018", "#3b0d65", "#b5179e", "#f72585", "#ffd60a", "#ffffff"],
  matrix: ["#001a0d", "#004b23", "#00b341", "#7dff9b", "#e8ffe8"],
  fire: ["#100000", "#5c0a00", "#d62828", "#f77f00", "#fcbf49", "#fff3b0"],
  ice: ["#00121f", "#003049", "#0077b6", "#48cae4", "#caf0f8", "#ffffff"],
  candy: ["#2b0a3d", "#7b2cbf", "#ff70a6", "#ffd670", "#ffffff"],
  sunset: ["#150e2b", "#4a2a6d", "#c9184a", "#ff758f", "#ffb703", "#fff3b0"],
  aurora: ["#020b1a", "#023047", "#2a9d8f", "#8ac926", "#e9c46a", "#f8f9fa"],
  circuit: ["#001a1a", "#004d40", "#00e5ff", "#b2ff59", "#ffffff"],
  mono: ["#000000", "#3a3a3a", "#808080", "#c8c8c8", "#ffffff"],
  cyberpunk: ["#05010f", "#2d0b4e", "#7b2cbf", "#ff2a6d", "#05d9e8", "#e0fbfc"],
  toxic: ["#020a00", "#1b3a00", "#4d7c0f", "#a3e635", "#ecfccb", "#ffffff"],
  berry: ["#14001f", "#4a0e4e", "#9d2235", "#e85d75", "#ffb3a7", "#fff2e8"],
  gold: ["#0d0700", "#3d2400", "#92600a", "#e0a526", "#ffd970", "#fff6d8"],
  ocean: ["#00060f", "#03223d", "#0a5f8f", "#22a7c4", "#8fe3e8", "#f0ffff"],
  lava: ["#0a0000", "#3d0400", "#9b1c00", "#e85400", "#ffab24", "#fff0b8"],
  nord: ["#2e3440", "#3b4252", "#5e81ac", "#88c0d0", "#a3be8c", "#eceff4"],
  gruvbox: ["#282828", "#504945", "#b57614", "#d79921", "#ebdbb2", "#fbf1c7"],
  pastel: ["#2b2d42", "#6d6875", "#b56576", "#e5989b", "#ffcdb2", "#fff8f0"],
  vintage: ["#1c1210", "#4a2c20", "#8a5a3b", "#c99b6a", "#e8cfa8", "#faf0df"],
  amber: ["#0a0500", "#2b1500", "#6b3700", "#c26a00", "#ffb000", "#ffe6a8"],
  verdant: ["#00120a", "#003b22", "#0b7a45", "#38b000", "#a7d86b", "#f0ffe0"],
  dracula: ["#282a36", "#44475a", "#6272a4", "#8be9fd", "#50fa7b", "#f1fa8c"],
  monokai: ["#272822", "#3e3d32", "#75715e", "#f92672", "#a6e22e", "#f8f8f2"],
  "neon-noir": ["#03010a", "#190b33", "#5c1a66", "#ff1f8f", "#00e5ff", "#f2f7ff"],
  desert: ["#1a0f08", "#4a2c14", "#a65b2a", "#d99a4e", "#f2d2a0", "#fff8ea"],
  "rose-gold": ["#1a0d12", "#4d2030", "#9c4a63", "#d98a9b", "#f5c6c9", "#fff3f0"],
  "deep-sea": ["#000814", "#001d3d", "#003566", "#0077b6", "#48cae4", "#caf0f8"],
};

const PRESETS: PresetMap = {
  terminal: { width: 80, cellAspect: 0.5, dither: "none", colorMode: "off", colorSource: "original", pattern: "smooth", enabled: ["classic"], contrast: 1.1 },
  poster: { width: 140, cellAspect: 0.6, dither: "floyd", colorMode: "off", colorSource: "original", pattern: "smooth", enabled: ["classic", "blocks"], contrast: 1.2 },
  retro: { width: 110, cellAspect: 0.6, dither: "bayer4", colorMode: "ansi256", colorSource: "original", pattern: "scanline", enabled: ["retro", "blocks"], contrast: 1.15 },
  sketch: { width: 120, cellAspect: 0.6, dither: "atkinson", colorMode: "off", colorSource: "original", pattern: "grain", enabled: ["fine"], contrast: 1.35, gamma: 0.9 },
  emoji: { width: 54, cellAspect: 0.9, dither: "none", colorMode: "off", colorSource: "original", pattern: "smooth", enabled: ["emoji-shade"], contrast: 1.2 },
  neon: { width: 120, cellAspect: 0.6, dither: "floyd", colorMode: "truecolor", colorSource: "palette", palette: "synthwave", pattern: "weave", enabled: ["blocks", "classic"], contrast: 1.25 },
  matrix: { width: 130, cellAspect: 0.6, dither: "bayer4", colorMode: "truecolor", colorSource: "palette", palette: "matrix", pattern: "scanline", enabled: ["katakana", "binary", "classic"], contrast: 1.2 },
  rainbow: { width: 110, cellAspect: 0.6, dither: "none", colorMode: "truecolor", colorSource: "rainbow", pattern: "diagonal", enabled: ["shades", "classic"], contrast: 1.15 },
  blueprint: { width: 130, cellAspect: 0.6, dither: "atkinson", colorMode: "truecolor", colorSource: "palette", palette: "ice", pattern: "smooth", enabled: ["boxdraw", "braille"], contrast: 1.3 },
  sunset: { width: 120, cellAspect: 0.6, dither: "floyd", colorMode: "truecolor", colorSource: "palette", palette: "sunset", pattern: "ripple", enabled: ["classic", "stars"], contrast: 1.2 },
  ultra: { width: 150, cellAspect: 0.6, dither: "floyd", colorMode: "truecolor", colorSource: "original", pattern: "smooth", enabled: ["classic", "blocks", "shades", "fine"], sharpness: 55, supersample: 3, contrast: 1.18 },
  cyberpunk: { width: 130, cellAspect: 0.6, dither: "floyd", colorMode: "truecolor", colorSource: "palette", palette: "cyberpunk", pattern: "weave", enabled: ["blocks", "classic"], contrast: 1.25 },
  lava: { width: 120, cellAspect: 0.6, dither: "atkinson", colorMode: "truecolor", colorSource: "palette", palette: "lava", pattern: "ripple", enabled: ["shades", "classic"], contrast: 1.2 },
  glow: { width: 120, cellAspect: 0.6, dither: "none", colorMode: "truecolor", colorSource: "edge-glow", glowColor: "#00ffcc", pattern: "smooth", enabled: ["blocks", "shades"], contrast: 1.3 },
  noir: { width: 130, cellAspect: 0.6, dither: "atkinson", colorMode: "truecolor", colorSource: "palette", palette: "mono", pattern: "grain", enabled: ["dense", "shades", "blocks"], contrast: 1.4, patternStrength: 0.8 },
  circuit: { width: 140, cellAspect: 0.6, dither: "none", colorMode: "truecolor", colorSource: "palette", palette: "circuit", pattern: "weave", enabled: ["circuit", "boxdraw", "binary"], contrast: 1.25, patternStrength: 1.4 },
  aurora: { width: 120, cellAspect: 0.6, dither: "floyd", colorMode: "truecolor", colorSource: "palette", palette: "aurora", pattern: "ripple", enabled: ["stars", "shades", "classic"], contrast: 1.2, patternStrength: 0.7 },
  candy: { width: 110, cellAspect: 0.7, dither: "bayer8", colorMode: "truecolor", colorSource: "palette", palette: "candy", pattern: "diagonal", enabled: ["squares", "dots", "classic"], contrast: 1.15, patternStrength: 1.2 },
  "amber-crt": { width: 120, cellAspect: 0.55, dither: "bayer4", colorMode: "truecolor", colorSource: "palette", palette: "amber", pattern: "scanline", enabled: ["retro", "blocks", "classic"], contrast: 1.3, patternStrength: 1.3 },
};

// Bumped v2: old stored states used a coarse 10-glyph ramp with no dithering
// and a measured ramp that broke hydration. Let those users get the new defaults.
const STATE_KEY = "wicked-ascii.state.v2";
const PRESET_KEY = "wicked-ascii.custom-presets";
const PALETTE_KEY = "wicked-ascii.custom-palettes";
const MAX_FRAMES = 150;
const MAX_SRC_W = 480;
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Courier New", monospace';
const BAYER4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
const BAYER8 = [
  [0, 32, 8, 40, 2, 34, 10, 42], [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44, 4, 36, 14, 46, 6, 38], [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41], [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47, 7, 39, 13, 45, 5, 37], [63, 31, 55, 23, 61, 29, 53, 21],
];
const inkCache = new Map<string, number>();
const paletteCache = new Map<string, RGB[]>();

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const escapeHtml = (s: unknown) =>
  String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const fontStr = (px: number) => `${px}px ${MONO}`;
const hexRgb = (hex: string): RGB => {
  const value = parseInt(String(hex || "#000000").slice(1), 16);
  if (Number.isNaN(value)) return [0, 0, 0];
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};
const lerpRgb = (a: RGB, b: RGB, t: number): RGB => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];
const hslToRgb = (h: number, s: number, l: number): RGB => {
  const hue = (((h % 360) + 360) % 360) / 360;
  let r = l;
  let g = l;
  let b = l;
  if (s !== 0) {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const f = (t: number) => {
      let v = (t + 1) % 1;
      if (v < 1 / 6) return p + (q - p) * 6 * v;
      if (v < 1 / 2) return q;
      if (v < 2 / 3) return p + (q - p) * (2 / 3 - v) * 6;
      return p;
    };
    r = f(hue + 1 / 3);
    g = f(hue);
    b = f(hue - 1 / 3);
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
};
const hashHue = (str: string) => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return (h >>> 0) % 360;
};
const rotateHue = (rgb: RGB, deg: number): RGB => {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const [r, g, b] = rgb;
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const i = 0.596 * r - 0.274 * g - 0.322 * b;
  const q = 0.211 * r - 0.523 * g + 0.312 * b;
  const i2 = i * c - q * s;
  const q2 = i * s + q * c;
  return [
    clamp(Math.round(y + 0.956 * i2 + 0.621 * q2), 0, 255),
    clamp(Math.round(y - 0.272 * i2 - 0.647 * q2), 0, 255),
    clamp(Math.round(y - 1.106 * i2 + 1.703 * q2), 0, 255),
  ];
};
const srcSize = (src: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement) => {
  const anySrc = src as HTMLCanvasElement & HTMLImageElement & HTMLVideoElement;
  return {
    w: anySrc.width || anySrc.naturalWidth || anySrc.videoWidth || 1,
    h: anySrc.height || anySrc.naturalHeight || anySrc.videoHeight || 1,
  };
};

function glyphInk(ch: string) {
  const cached = inkCache.get(ch);
  if (cached !== undefined) return cached;
  let value = 0.5;
  // Canvas glyph measurement is client-only. During SSR return a stable value
  // so the character-ramp chips hydrate in the same order on both sides.
  if (typeof document === "undefined") return value;
  try {
    const w = 30;
    const h = 50;
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const g = cv.getContext("2d", { willReadFrequently: true });
    if (g) {
      g.fillStyle = "#000";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#fff";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = fontStr(Math.floor(h * 0.78));
      g.fillText(ch, w / 2, h / 2);
      const data = g.getImageData(0, 0, w, h).data;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) {
        sum += Math.max(data[i], data[i + 1], data[i + 2]) / 255;
      }
      value = sum / (w * h);
    }
  } catch {
    value = 0.5;
  }
  const out = clamp(value, 0, 1);
  inkCache.set(ch, out);
  return out;
}

function allSets(cfg: StudioState) {
  const list = CHARSETS.slice();
  if (cfg.custom.length) {
    list.push({ id: "custom", name: "Custom", group: "Custom", chars: cfg.custom });
  }
  return list;
}

function buildRamp(cfg: StudioState): RampItem[] {
  const items: RampItem[] = [];
  const enabled = new Set(cfg.enabled);
  const excluded = new Set(cfg.excluded);
  for (const set of allSets(cfg)) {
    if (!enabled.has(set.id)) continue;
    const arr = Array.from(set.chars);
    const n = arr.length;
    arr.forEach((ch, i) => {
      const key = `${set.id}:${i}`;
      if (excluded.has(key)) return;
      items.push({ ch, d: n <= 1 ? 0.5 : i / (n - 1), key, set: set.id, ink: 0.5 });
    });
  }
  if (cfg.densityMode === "measured") {
    for (const item of items) item.ink = glyphInk(item.ch);
    items.sort((a, b) => a.ink - b.ink || a.d - b.d || a.key.localeCompare(b.key));
  } else {
    items.sort((a, b) => a.d - b.d || a.key.localeCompare(b.key));
  }
  if (!cfg.dedupe) return items;
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.ch)) return false;
    seen.add(item.ch);
    return true;
  });
}

function autoLevels(buf: Float32Array, clip = 0.012) {
  if (buf.length < 8) return;
  const sorted = Float32Array.from(buf);
  sorted.sort();
  const lo = sorted[Math.floor(sorted.length * clip)];
  const hi = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * (1 - clip)))];
  if (!(hi - lo > 0.08)) return;
  const k = 1 / (hi - lo);
  for (let i = 0; i < buf.length; i++) buf[i] = clamp((buf[i] - lo) * k, 0, 1);
}

function unsharp(buf: Float32Array, w: number, h: number, amount: number) {
  if (!(amount > 0)) return buf;
  const blur = new Float32Array(buf.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          sum += buf[yy * w + xx];
          count++;
        }
      }
      blur[y * w + x] = sum / count;
    }
  }
  const out = new Float32Array(buf.length);
  for (let i = 0; i < buf.length; i++) {
    out[i] = clamp(buf[i] + amount * (buf[i] - blur[i]), 0, 1);
  }
  return out;
}

function applyDither(lum: Float32Array, w: number, h: number, levels: number, mode: string) {
  const maxIdx = Math.max(1, levels - 1);
  if (mode === "none" || levels < 2) return lum;
  const KERNELS: Record<string, { k: [number, number, number][]; div: number }> = {
    floyd: { k: [[1, 0, 7], [-1, 1, 3], [0, 1, 5], [1, 1, 1]], div: 16 },
    atkinson: { k: [[1, 0, 2], [2, 0, 1], [-1, 1, 1], [0, 1, 2], [1, 1, 1], [0, 2, 1]], div: 8 },
    sierra: { k: [[1, 0, 5], [2, 0, 3], [-2, 1, 2], [-1, 1, 4], [0, 1, 5], [1, 1, 4], [2, 1, 2], [-1, 2, 1], [0, 2, 2], [1, 2, 1]], div: 32 },
    burkes: { k: [[1, 0, 8], [2, 0, 4], [-2, 1, 2], [-1, 1, 4], [0, 1, 8], [1, 1, 4], [2, 1, 2]], div: 32 },
    stucki: { k: [[1, 0, 8], [2, 0, 4], [-2, 1, 2], [-1, 1, 4], [0, 1, 8], [1, 1, 4], [2, 1, 2], [-2, 2, 1], [-1, 2, 2], [0, 2, 4], [1, 2, 2], [2, 2, 1]], div: 42 },
  };
  const kernel = KERNELS[mode];
  if (kernel) {
    const buf = Float32Array.from(lum);
    const out = new Float32Array(lum.length);
    const snap = (v: number) => Math.round(clamp(v, 0, 1) * maxIdx) / maxIdx;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const old = buf[i];
        const next = snap(old);
        out[i] = next;
        const err = old - next;
        for (const [dx, dy, weight] of kernel.k) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) buf[ny * w + nx] += (err * weight) / kernel.div;
        }
      }
    }
    return out;
  }
  const matrix = mode === "bayer4" ? BAYER4 : BAYER8;
  const size = matrix.length;
  const out = new Float32Array(lum.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let v = lum[i];
      if (mode === "noise") v += (Math.random() - 0.5) / levels;
      else v += (matrix[y % size][x % size] / (size * size) - 0.5) / maxIdx;
      out[i] = clamp(v, 0, 1);
    }
  }
  return out;
}

function patternIndex(idx: number, x: number, y: number, cols: number, rows: number, n: number, mode: string, strength: number) {
  const amount = clamp(strength, 0, 2);
  if (amount === 0) return idx;
  if (mode === "weave") {
    const d = Math.max(1, Math.round(n * 0.04 * amount));
    return clamp(idx + ((x + y) & 1 ? d : -d), 0, n - 1);
  }
  if (mode === "scanline") {
    const d = Math.max(1, Math.round(n * 0.07 * amount));
    return clamp(idx + (y & 1 ? d : -d), 0, n - 1);
  }
  if (mode === "diagonal") {
    const d = Math.max(1, Math.round(n * 0.08 * amount));
    return clamp(Math.round(idx + Math.sin((x + y) * 0.32) * d), 0, n - 1);
  }
  if (mode === "ripple") {
    const d = Math.max(1, Math.round(n * 0.09 * amount));
    const dx = x - cols / 2;
    const dy = y - rows / 2;
    return clamp(Math.round(idx + Math.sin(Math.sqrt(dx * dx + dy * dy) * 0.55) * d), 0, n - 1);
  }
  if (mode === "grain") {
    let hash = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(idx + 1, 2246822519);
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
    return clamp(Math.round(idx + (((hash >>> 0) % 5) - 2) * amount), 0, n - 1);
  }
  return idx;
}

function customStops(text: string): string[] {
  const parts = String(text || "")
    .split(/[\s,]+/)
    .filter((v) => /^#[0-9a-fA-F]{6}$/.test(v));
  return parts.length >= 2 ? parts : PALETTES.vaporwave;
}

function paletteStopsFor(cfg: StudioState, extra: PaletteMap): string[] {
  if (cfg.palette.startsWith("cp:")) return extra[cfg.palette.slice(3)] || PALETTES.vaporwave;
  if (cfg.palette === "custom") return customStops(cfg.paletteStops);
  return PALETTES[cfg.palette] || PALETTES.vaporwave;
}

function paletteLut(id: string, customText: string, extra: PaletteMap): RGB[] {
  const named = id.startsWith("cp:") ? extra[id.slice(3)] : undefined;
  const key = named ? `named:${named.join(",")}` : id === "custom" ? `custom:${customStops(customText).join(",")}` : id;
  const cached = paletteCache.get(key);
  if (cached) return cached;
  const stops = (named || (id === "custom" ? customStops(customText) : PALETTES[id] || PALETTES.vaporwave)).map(hexRgb);
  const lut = new Array<RGB>(256);
  for (let i = 0; i < 256; i++) {
    const t = (i / 255) * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(t));
    lut[i] = lerpRgb(stops[k], stops[k + 1], t - k);
  }
  paletteCache.set(key, lut);
  return lut;
}

function renderTransformedSource(cfg: StudioState, src: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement) {
  const t = cfg.transform;
  const active = t.rot || t.flipH || t.flipV || t.cropL || t.cropR || t.cropT || t.cropB;
  if (!active) return null;
  const { w, h } = srcSize(src);
  const left = clamp((t.cropL || 0) / 100, 0, 0.45);
  const right = clamp((t.cropR || 0) / 100, 0, 0.45);
  const top = clamp((t.cropT || 0) / 100, 0, 0.45);
  const bottom = clamp((t.cropB || 0) / 100, 0, 0.45);
  const sx = Math.round(w * left);
  const sy = Math.round(h * top);
  const sw = Math.max(1, w - Math.round(w * right) - sx);
  const sh = Math.max(1, h - Math.round(h * bottom) - sy);
  const rot = (((t.rot || 0) % 360) + 360) % 360;
  const swapped = rot === 90 || rot === 270;
  const ow = swapped ? sh : sw;
  const oh = swapped ? sw : sh;
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, ow);
  cv.height = Math.max(1, oh);
  const g = cv.getContext("2d");
  if (!g) return null;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.translate(ow / 2, oh / 2);
  g.rotate((rot * Math.PI) / 180);
  if (t.flipH) g.scale(-1, 1);
  if (t.flipV) g.scale(1, -1);
  g.drawImage(src, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
  return cv;
}

function compute(cfg: StudioState, src: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement, extra: PaletteMap): ComputeResult | null {
  const prepared = renderTransformedSource(cfg, src) || src;
  const size = srcSize(prepared);
  if (!size.w || !size.h) return null;
  const cols = clamp(Math.round(cfg.width), 16, 320);
  const rows = Math.max(1, Math.round(cols * (size.h / size.w) * cfg.cellAspect));
  const ss = clamp(Math.round(cfg.supersample) || 1, 1, 3);
  const cw = cols * ss;
  const ch = rows * ss;
  const cv = document.createElement("canvas");
  cv.width = cw;
  cv.height = ch;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  if (cfg.fit === "stretch") {
    ctx.drawImage(prepared, 0, 0, cw, ch);
  } else {
    ctx.fillStyle = cfg.bg;
    ctx.fillRect(0, 0, cw, ch);
    const scale = cfg.fit === "cover" ? Math.max(cw / size.w, ch / size.h) : Math.min(cw / size.w, ch / size.h);
    const dw = size.w * scale;
    const dh = size.h * scale;
    ctx.drawImage(prepared, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
  }
  const hi = ctx.getImageData(0, 0, cw, ch).data;
  const data = new Uint8ClampedArray(cols * rows * 4);
  const k = ss * ss;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const p = ((y * ss + sy) * cw + (x * ss + sx)) << 2;
          r += hi[p];
          g += hi[p + 1];
          b += hi[p + 2];
        }
      }
      const q = (y * cols + x) << 2;
      data[q] = r / k;
      data[q + 1] = g / k;
      data[q + 2] = b / k;
    }
  }

  const raw = new Float32Array(cols * rows);
  const baseLum = new Float32Array(cols * rows);
  for (let i = 0, p = 0; i < raw.length; i++, p += 4) {
    let r = data[p];
    let g = data[p + 1];
    let b = data[p + 2];
    if (cfg.saturate) {
      const avg = (r + g + b) / 3;
      r = clamp(avg + (r - avg) * 1.45, 0, 255);
      g = clamp(avg + (g - avg) * 1.45, 0, 255);
      b = clamp(avg + (b - avg) * 1.45, 0, 255);
      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
    }
    raw[i] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  }
  if (cfg.autoLevels) autoLevels(raw);
  const lum = new Float32Array(cols * rows);
  for (let i = 0; i < raw.length; i++) {
    let v = (raw[i] - 0.5) * cfg.contrast + 0.5 + cfg.brightness;
    v = clamp(v, 0, 1);
    if (cfg.gamma !== 1) v = Math.pow(v, cfg.gamma);
    if (cfg.invert) v = 1 - v;
    if (cfg.posterize >= 2) v = Math.round(v * (cfg.posterize - 1)) / (cfg.posterize - 1);
    lum[i] = baseLum[i] = v;
  }
  if (cfg.edgeMode) {
    const edges = new Float32Array(lum.length);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const left = lum[y * cols + Math.max(0, x - 1)];
        const right = lum[y * cols + Math.min(cols - 1, x + 1)];
        const up = lum[Math.max(0, y - 1) * cols + x];
        const down = lum[Math.min(rows - 1, y + 1) * cols + x];
        edges[i] = clamp(Math.hypot(right - left, down - up) * 2.2, 0, 1);
      }
    }
    lum.set(edges);
  }
  const sharpened = unsharp(lum, cols, rows, (cfg.sharpness / 100) * 1.4);
  const ramp = buildRamp(cfg);
  const n = ramp.length;
  if (!n) return { cells: [], ramp, cols, rows, empty: true };
  const quantized = applyDither(sharpened, cols, rows, n, cfg.dither);

  const source = cfg.colorSource;
  const palLut = source === "palette" ? paletteLut(cfg.palette, cfg.paletteStops, extra) : null;
  const setHues = new Map<string, number>();
  const duoA = hexRgb(cfg.duoDark);
  const duoB = hexRgb(cfg.duoLight);
  const splitA = hexRgb(cfg.splitShadow);
  const splitB = hexRgb(cfg.splitHighlight);
  const glowC = hexRgb(cfg.glowColor);
  const monoC = hexRgb(cfg.fg);
  const gradA = hexRgb(cfg.gradientStart);
  const gradB = hexRgb(cfg.gradientEnd);
  const cells: Cell[][] = new Array(rows);
  for (let y = 0; y < rows; y++) {
    const row: Cell[] = new Array(cols);
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      let idx = patternIndex(
        clamp(Math.round(quantized[i] * (n - 1)), 0, n - 1),
        x, y, cols, rows, n, cfg.pattern, cfg.patternStrength,
      );
      if (cfg.reverseRamp) idx = n - 1 - idx;
      const t = clamp(baseLum[i], 0, 1);
      const p = i * 4;
      let col: RGB;
      if (source === "palette" && palLut) col = palLut[clamp(Math.round(t * 255), 0, 255)];
      else if (source === "set") {
        const sid = ramp[idx].set;
        let hue = setHues.get(sid);
        if (hue === undefined) {
          hue = hashHue(sid);
          setHues.set(sid, hue);
        }
        col = hslToRgb(hue, 0.82, 0.16 + 0.66 * t);
      } else if (source === "rainbow") col = hslToRgb((x / cols) * 300 + (y / rows) * 90, 0.85, 0.18 + 0.64 * t);
      else if (source === "duotone") col = lerpRgb(duoA, duoB, t);
      else if (source === "split-tone") {
        const gray = Math.round(t * 255);
        const weight = Math.min(0.85, Math.abs(t - 0.5) * 1.7);
        col = lerpRgb([gray, gray, gray], t < 0.5 ? splitA : splitB, weight);
      } else if (source === "edge-glow") {
        const at = (xx: number, yy: number) => baseLum[clamp(yy, 0, rows - 1) * cols + clamp(xx, 0, cols - 1)];
        const mag = clamp(Math.hypot(at(x + 1, y) - at(x - 1, y), at(x, y + 1) - at(x, y - 1)) * 2.6, 0, 1);
        const gray = Math.round(t * 255);
        col = lerpRgb([gray, gray, gray], glowC, mag);
      } else if (source === "gradient") {
        const g = (x / Math.max(1, cols - 1) + y / Math.max(1, rows - 1)) / 2;
        col = lerpRgb(gradA, gradB, g);
      } else if (source === "mono") col = monoC;
      else col = [data[p], data[p + 1], data[p + 2]];
      if (cfg.hue) col = rotateHue(col, cfg.hue);
      row[x] = { ch: ramp[idx].ch, col, set: ramp[idx].set };
    }
    cells[y] = row;
  }
  return { cells, ramp, cols, rows, empty: false };
}

const A16: RGB[] = [
  [0, 0, 0], [128, 0, 0], [0, 128, 0], [128, 128, 0],
  [0, 0, 128], [128, 0, 128], [0, 128, 128], [192, 192, 192],
  [128, 128, 128], [255, 0, 0], [0, 255, 0], [255, 255, 0],
  [0, 0, 255], [255, 0, 255], [0, 255, 255], [255, 255, 255],
];

function nearest16(r: number, g: number, b: number) {
  let best = 0;
  let distance = Infinity;
  for (let i = 0; i < A16.length; i++) {
    const p = A16[i];
    const d = (p[0] - r) ** 2 * 0.3 + (p[1] - g) ** 2 * 0.59 + (p[2] - b) ** 2 * 0.11;
    if (d < distance) {
      distance = d;
      best = i;
    }
  }
  return best;
}

function ansi16Code(r: number, g: number, b: number) {
  const i = nearest16(r, g, b);
  return i < 8 ? 30 + i : 90 + (i - 8);
}

function ansi256Code(r: number, g: number, b: number) {
  if (r === g && g === b) {
    if (r < 8) return 16;
    if (r > 248) return 231;
    return 232 + Math.round(((r - 8) / 247) * 24);
  }
  return 16 + 36 * Math.round((r / 255) * 5) + 6 * Math.round((g / 255) * 5) + Math.round((b / 255) * 5);
}

function plainLines(cells: Cell[][]) {
  return cells.map((row) => row.map((cell) => cell.ch).join(""));
}

function ansiLines(cells: Cell[][], colorMode: string) {
  if (colorMode === "off") return plainLines(cells);
  return cells.map((row) => {
    let out = "";
    let last = "";
    for (const cell of row) {
      const [r, g, b] = cell.col;
      const code = colorMode === "ansi16" ? String(ansi16Code(r, g, b))
        : colorMode === "ansi256" ? `38;5;${ansi256Code(r, g, b)}`
          : `38;2;${r};${g};${b}`;
      if (code !== last) {
        out += `\x1b[${code}m`;
        last = code;
      }
      out += cell.ch;
    }
    return `${out}\x1b[0m`;
  });
}

function htmlDoc(cells: Cell[][], cfg: StudioState) {
  const color = cfg.colorMode === "html" || cfg.colorMode === "truecolor";
  const body: string[] = [];
  for (const row of cells) {
    if (!color) {
      body.push(`${escapeHtml(row.map((cell) => cell.ch).join(""))}\n`);
      continue;
    }
    let buffer = "";
    let last: string | null = null;
    for (const cell of row) {
      const key = cell.col.join(",");
      if (key !== last) {
        if (buffer) body.push(`<span style="color:rgb(${last})">${escapeHtml(buffer)}</span>`);
        buffer = "";
        last = key;
      }
      buffer += cell.ch;
    }
    if (buffer) body.push(`<span style="color:rgb(${last})">${escapeHtml(buffer)}</span>`);
    body.push("\n");
  }
  const fg = cfg.invert ? "#111111" : cfg.fg;
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>Wicked ASCII art</title>\n</head>\n` +
    `<body style="margin:0;background:${cfg.bg};display:flex;justify-content:center;align-items:center;min-height:100vh">\n` +
    `<pre style="font-family:${MONO};font-size:14px;line-height:1;letter-spacing:0;color:${fg}">${body.join("")}</pre>\n</body>\n</html>\n`;
}

function pythonSrc(cells: Cell[][], colorMode: string) {
  const body = ansiLines(cells, colorMode).map((line) => `    ${JSON.stringify(`${line}\n`)}`).join("\n");
  return `# Generated by Wicked ASCII\n# Run: python art.py\nART = (\n${body}\n)\n\nif __name__ == "__main__":\n    print(ART, end="")\n`;
}

function jsSrc(cells: Cell[][], colorMode: string) {
  const body = ansiLines(cells, colorMode).map((line) => `  ${JSON.stringify(line)}`).join(",\n");
  return `// Generated by Wicked ASCII\nconst art = [\n${body}\n].join("\\n");\n\nconsole.log(art);\n`;
}

function jsonSrc(cells: Cell[][], cfg: StudioState) {
  const lines = plainLines(cells);
  return JSON.stringify({
    generator: "Wicked ASCII",
    version: "1.7",
    width: cells[0]?.length || 0,
    height: cells.length,
    characters: buildRamp(cfg).map((item) => item.ch).join(""),
    colorMode: cfg.colorMode,
    colorSource: cfg.colorSource,
    palette: cfg.palette,
    pattern: cfg.pattern,
    patternStrength: cfg.patternStrength,
    reverseRamp: cfg.reverseRamp,
    sharpness: cfg.sharpness,
    supersample: cfg.supersample,
    autoLevels: cfg.autoLevels,
    posterize: cfg.posterize,
    densityMode: cfg.densityMode,
    text: lines.join("\n"),
    rows: lines,
  }, null, 2);
}

function svgDoc(cells: Cell[][], cfg: StudioState) {
  const color = cfg.colorMode === "html" || cfg.colorMode === "truecolor";
  const fs = 12;
  const cw = fs * 0.6;
  const ch = fs * 1.05;
  const width = Math.max(1, Math.ceil(cells[0]?.length * cw + 8 || 8));
  const height = Math.max(1, Math.ceil(cells.length * ch + 8));
  const lines: string[] = [];
  cells.forEach((row, y) => {
    let out = "";
    let buffer = "";
    let last: string | null = null;
    const flush = () => {
      if (!buffer) return;
      out += color && last !== null ? `<tspan fill="rgb(${last})">${escapeHtml(buffer)}</tspan>` : escapeHtml(buffer);
      buffer = "";
    };
    for (const cell of row) {
      const key = color ? cell.col.join(",") : null;
      if (key !== last) {
        flush();
        last = key;
      }
      buffer += cell.ch;
    }
    flush();
    lines.push(`<text x="4" y="${(4 + fs + y * ch).toFixed(2)}" xml:space="preserve">${out}</text>`);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n` +
    `<rect width="100%" height="100%" fill="${escapeHtml(cfg.bg)}"/>\n` +
    `<g font-family="${MONO}" font-size="${fs}">${lines.join("\n")}</g>\n</svg>\n`;
}

function buildOutput(cells: Cell[][], cfg: StudioState) {
  switch (cfg.format) {
    case "ansi": return ansiLines(cells, cfg.colorMode).join("\n");
    case "html": return htmlDoc(cells, cfg);
    case "python": return pythonSrc(cells, cfg.colorMode);
    case "js": return jsSrc(cells, cfg.colorMode);
    case "json": return jsonSrc(cells, cfg);
    case "svg": return svgDoc(cells, cfg);
    case "markdown": return `\`\`\`\n${plainLines(cells).join("\n")}\n\`\`\`\n`;
    default: return plainLines(cells).join("\n");
  }
}

function stateData(cfg: StudioState): Record<string, unknown> {
  const settings: Record<string, unknown> = {
    width: cfg.width,
    cellAspect: cfg.cellAspect,
    aspect: cfg.cellAspect,
    brightness: cfg.brightness,
    contrast: cfg.contrast,
    gamma: cfg.gamma,
    invert: cfg.invert,
    dither: cfg.dither,
    colorMode: cfg.colorMode === "off" ? "none" : cfg.colorMode,
    color: cfg.colorMode === "off" ? "none" : cfg.colorMode,
    colorSource: cfg.colorSource,
    palette: cfg.palette,
    paletteStops: cfg.paletteStops,
    duoDark: cfg.duoDark,
    duoLight: cfg.duoLight,
    splitShadow: cfg.splitShadow,
    splitHighlight: cfg.splitHighlight,
    glowColor: cfg.glowColor,
    hue: cfg.hue,
    pattern: cfg.pattern,
    patternStrength: cfg.patternStrength,
    reverseRamp: cfg.reverseRamp,
    sharpness: cfg.sharpness,
    supersample: cfg.supersample,
    autoLevels: cfg.autoLevels,
    posterize: cfg.posterize,
    densityMode: cfg.densityMode,
    saturate: cfg.saturate,
    format: cfg.format,
    fontSize: cfg.fontSize,
    fontPx: cfg.fontSize,
    bg: cfg.bg,
    fg: cfg.fg,
    gradientStart: cfg.gradientStart,
    gradientEnd: cfg.gradientEnd,
    enabled: [...cfg.enabled],
    charsets: cfg.enabled.join(","),
    excluded: [...cfg.excluded],
    custom: cfg.custom,
    chars: cfg.custom,
    dedupe: cfg.dedupe,
    speed: cfg.speed,
    motionEffect: cfg.motionEffect,
    motion: cfg.motionEffect,
    motionFrames: cfg.motionFrames,
    frames: cfg.motionFrames,
    motionAmount: cfg.motionAmount,
    motionDelay: cfg.motionDelay,
    gifWidth: cfg.gifWidth,
    theme: cfg.theme,
    focus: cfg.focus,
    compare: cfg.compare,
    transform: { ...cfg.transform },
    rotate: cfg.transform.rot,
    flip: cfg.transform.flipH && cfg.transform.flipV ? "both" : cfg.transform.flipH ? "h" : cfg.transform.flipV ? "v" : "none",
    edgeMode: cfg.edgeMode,
    fit: cfg.fit,
    font: cfg.font,
    overlayText: cfg.overlayText,
    overlayMode: cfg.overlayMode,
    overlayColor: cfg.overlayColor,
    playbackRate: cfg.playbackRate,
  };
  return settings;
}

function normalizeSettings(input: unknown): Partial<StudioState> & { gifWidth?: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const src = input as Record<string, unknown>;
  const out: Record<string, unknown> = { ...src };
  const take = <T,>(key: string, fallback: T): T => (out[key] === undefined ? fallback : (out[key] as T));

  if (out.cellAspect === undefined && out.aspect !== undefined) out.cellAspect = out.aspect;
  if (out.enabled === undefined) {
    if (Array.isArray(out.charsets)) out.enabled = out.charsets.filter((v): v is string => typeof v === "string");
    else if (typeof out.charsets === "string") out.enabled = out.charsets.split(/[\s,]+/).filter(Boolean);
  }
  if (out.custom === undefined && typeof out.chars === "string") out.custom = out.chars;
  if (out.motionEffect === undefined && out.motion !== undefined) out.motionEffect = out.motion;
  if (out.motionFrames === undefined && out.frames !== undefined) out.motionFrames = out.frames;
  if (out.fontSize === undefined && out.fontPx !== undefined) out.fontSize = out.fontPx;
  if (out.colorMode === undefined && out.color !== undefined) out.colorMode = out.color;
  if (!out.transform && (out.rotate || out.flip)) {
    const flip = String(out.flip || "none");
    out.transform = {
      rot: Number(out.rotate) || 0,
      flipH: /^(h|both)$/.test(flip),
      flipV: /^(v|both)$/.test(flip),
    };
  }

  const transformRaw = out.transform && typeof out.transform === "object"
    ? out.transform as Partial<Transform>
    : {};
  const transform: Transform = {
    rot: Number(transformRaw.rot ?? 0) || 0,
    flipH: !!transformRaw.flipH,
    flipV: !!transformRaw.flipV,
    cropL: Number(transformRaw.cropL ?? 0) || 0,
    cropR: Number(transformRaw.cropR ?? 0) || 0,
    cropT: Number(transformRaw.cropT ?? 0) || 0,
    cropB: Number(transformRaw.cropB ?? 0) || 0,
  };
  const themeValue = take("theme", DEFAULT_STATE.theme);
  const rawColorMode = String(take("colorMode", DEFAULT_STATE.colorMode));
  const hasEnabledInput = Array.isArray(out.enabled) || typeof out.enabled === "string"
    || Array.isArray(out.charsets) || typeof out.charsets === "string";
  const rawEnabled = Array.isArray(out.enabled)
    ? out.enabled.filter((v): v is string => typeof v === "string")
    : typeof out.enabled === "string"
      ? out.enabled.split(/[\s,]+/).filter(Boolean)
      : DEFAULT_STATE.enabled;
  const rawExcluded = Array.isArray(out.excluded)
    ? out.excluded.filter((v): v is string => typeof v === "string")
    : [];
  const width = clamp(Number(take("width", DEFAULT_STATE.width)) || DEFAULT_STATE.width, 16, 320);
  const rawBrightness = Number(take("brightness", 0)) || 0;
  const rawPatternStrength = Number(take("patternStrength", 1));
  const rawMotionAmount = Number(take("motionAmount", DEFAULT_STATE.motionAmount));
  const rawPlaybackRate = Number(take("playbackRate", 1));
  return {
    width,
    cellAspect: clamp(Number(take("cellAspect", DEFAULT_STATE.cellAspect)) || DEFAULT_STATE.cellAspect, 0.3, 1),
    brightness: clamp(Math.abs(rawBrightness) > 1 ? rawBrightness / 255 : rawBrightness, -0.6, 0.6),
    contrast: clamp(Number(take("contrast", DEFAULT_STATE.contrast)) || DEFAULT_STATE.contrast, 0.2, 2.5),
    gamma: clamp(Number(take("gamma", DEFAULT_STATE.gamma)) || DEFAULT_STATE.gamma, 0.3, 2.5),
    invert: !!take("invert", false),
    dither: String(take("dither", DEFAULT_STATE.dither)),
    colorMode: rawColorMode === "none" ? "off" : rawColorMode,
    colorSource: String(take("colorSource", DEFAULT_STATE.colorSource)),
    palette: String(take("palette", DEFAULT_STATE.palette)),
    paletteStops: String(take("paletteStops", DEFAULT_STATE.paletteStops)),
    duoDark: String(take("duoDark", DEFAULT_STATE.duoDark)),
    duoLight: String(take("duoLight", DEFAULT_STATE.duoLight)),
    splitShadow: String(take("splitShadow", DEFAULT_STATE.splitShadow)),
    splitHighlight: String(take("splitHighlight", DEFAULT_STATE.splitHighlight)),
    glowColor: String(take("glowColor", DEFAULT_STATE.glowColor)),
    hue: clamp(Number(take("hue", 0)) || 0, 0, 360),
    pattern: String(take("pattern", DEFAULT_STATE.pattern)),
    patternStrength: clamp(Number.isFinite(rawPatternStrength) ? rawPatternStrength : 1, 0, 2),
    reverseRamp: !!take("reverseRamp", false),
    sharpness: clamp(Number(take("sharpness", DEFAULT_STATE.sharpness)) || 0, 0, 100),
    supersample: clamp(Math.round(Number(take("supersample", 2)) || 2), 1, 3),
    autoLevels: take<boolean>("autoLevels", true) !== false,
    posterize: clamp(Math.round(Number(take("posterize", 0)) || 0), 0, 16),
    densityMode: String(take("densityMode", DEFAULT_STATE.densityMode)),
    saturate: !!take("saturate", false),
    format: String(take("format", DEFAULT_STATE.format)),
    fontSize: clamp(Number(take("fontSize", DEFAULT_STATE.fontSize)) || DEFAULT_STATE.fontSize, 4, 26),
    bg: String(take("bg", DEFAULT_STATE.bg)),
    fg: String(take("fg", DEFAULT_STATE.fg)),
    gradientStart: String(take("gradientStart", DEFAULT_STATE.gradientStart)),
    gradientEnd: String(take("gradientEnd", DEFAULT_STATE.gradientEnd)),
    enabled: hasEnabledInput ? rawEnabled : DEFAULT_STATE.enabled,
    excluded: rawExcluded,
    custom: String(take("custom", DEFAULT_STATE.custom)),
    dedupe: take<boolean>("dedupe", true) !== false,
    speed: clamp(Number(take("speed", 1)) || 1, 0.25, 4),
    motionEffect: String(take("motionEffect", DEFAULT_STATE.motionEffect)),
    motionFrames: clamp(Number(take("motionFrames", DEFAULT_STATE.motionFrames)) || 24, 4, 72),
    motionAmount: clamp(Number.isFinite(rawMotionAmount) ? rawMotionAmount : DEFAULT_STATE.motionAmount, 0, 1),
    motionDelay: clamp(Number(take("motionDelay", DEFAULT_STATE.motionDelay)) || 80, 30, 300),
    gifWidth: String(take("gifWidth", DEFAULT_STATE.gifWidth)),
    theme: themeValue === "light" || themeValue === "neon" ? themeValue : "dark",
    focus: !!take("focus", false),
    compare: !!take("compare", false),
    transform,
    edgeMode: !!take("edgeMode", false),
    fit: String(take("fit", DEFAULT_STATE.fit)),
    font: String(take("font", DEFAULT_STATE.font)),
    overlayText: String(take("overlayText", DEFAULT_STATE.overlayText)),
    overlayMode: String(take("overlayMode", DEFAULT_STATE.overlayMode)),
    overlayColor: String(take("overlayColor", DEFAULT_STATE.overlayColor)),
    playbackRate: clamp(Number.isFinite(rawPlaybackRate) ? rawPlaybackRate : 1, 0.25, 2),
  };
}

function encodeSettings(value: Record<string, unknown>) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeSettings(value: string) {
  const raw = value.replace(/-/g, "+").replace(/_/g, "/");
  const base64 = raw + "=".repeat((4 - (raw.length % 4)) % 4);
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
}

function projectData(cfg: StudioState, presets: PresetMap, palettes: PaletteMap) {
  return {
    app: "Wicked ASCII",
    version: "1.7.0",
    savedAt: new Date().toISOString(),
    settings: stateData(cfg),
    customPresets: presets,
    customPalettes: palettes,
  };
}

function downloadBlob(blob: Blob, name: string, opts?: { markExport?: boolean }) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  if (opts?.markExport !== false) markOnboarding("export");
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function validPaletteMap(value: unknown): PaletteMap {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: PaletteMap = {};
  for (const [name, stops] of Object.entries(value as Record<string, unknown>)) {
    if (Array.isArray(stops) && stops.length >= 2 && stops.every((v) => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v))) {
      out[name] = (stops as string[]).slice(0, 16);
    }
  }
  return out;
}

function parseGpl(text: string): PaletteMap {
  const out: PaletteMap = {};
  let name = "Imported";
  const stops: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const nameMatch = line.match(/^Name:\s*(.+)$/i);
    if (nameMatch) name = nameMatch[1].trim() || "Imported";
    const colors = line.match(/^\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})/);
    if (colors) {
      stops.push(`#${colors.slice(1, 4).map((v) => clamp(Number(v), 0, 255).toString(16).padStart(2, "0")).join("")}`);
    }
  }
  if (stops.length >= 2) out[name] = stops.slice(0, 16);
  return out;
}

function Panel({ title, badge, children }: { title: string; badge?: string; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <section className={`panel${collapsed ? " collapsed" : ""}`}>
      <button className="phead" type="button" onClick={() => setCollapsed((v) => !v)} aria-expanded={!collapsed}>
        <h3>{title}</h3>
        {badge && <span className="badge">{badge}</span>}
        <span className="caret">▾</span>
      </button>
      <div className="pbody">{children}</div>
    </section>
  );
}

function Slider({ label, value, min, max, step = 1, format, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format?: (value: number) => string;
  onChange: (value: number) => void;
}) {
  const percent = ((value - min) / (max - min)) * 100;
  return (
    <div className="slider-block">
      <div className="top">
        <span>{label}</span>
        <span>{format ? format(value) : value}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        style={{ "--p": `${clamp(percent, 0, 100)}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="chk">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="box" />
      <span>{label}</span>
    </label>
  );
}

type GifInstance = {
  addFrame: (image: HTMLCanvasElement | ImageData, options?: { copy?: boolean; delay?: number }) => void;
  render: () => void;
  on: {
    (event: "finished", callback: (blob: Blob) => void): void;
    (event: "abort" | "error", callback: () => void): void;
    (event: "progress", callback: (progress: number) => void): void;
  };
};
type GifConstructor = new (options: {
  workers?: number;
  quality?: number;
  width?: number;
  height?: number;
  workerScript?: string;
  repeat?: number;
  background?: string;
}) => GifInstance;

let gifScriptPromise: Promise<GifConstructor | null> | null = null;
function loadGifLibrary() {
  if (gifScriptPromise) return gifScriptPromise;
  gifScriptPromise = new Promise((resolve) => {
    const gif = (window as unknown as { GIF?: GifConstructor }).GIF;
    if (gif) {
      resolve(gif);
      return;
    }
    const script = document.createElement("script");
    script.src = "/gif.js";
    script.onload = () => resolve((window as unknown as { GIF?: GifConstructor }).GIF || null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
  return gifScriptPromise;
}

function canvasFromSource(src: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement, maxWidth = MAX_SRC_W) {
  const { w, h } = srcSize(src);
  const scale = Math.min(1, maxWidth / Math.max(1, w));
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w * scale));
  cv.height = Math.max(1, Math.round(h * scale));
  const g = cv.getContext("2d");
  if (!g) return cv;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, cv.width, cv.height);
  return cv;
}

function decodeImageUrl(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image could not be opened"));
    img.src = url;
  });
}

async function extractAnimatedFrames(file: File, delayFallback: number): Promise<Frame[]> {
  type DecoderImage = ImageBitmap & { duration?: number };
  type Decoder = {
    tracks: {
      ready: Promise<void>;
      selectedTrack?: { frameCount?: number };
    };
    decode: (options?: { frameIndex?: number }) => Promise<{ image: DecoderImage }>;
    close: () => void;
  };
  const DecoderCtor = (window as unknown as {
    ImageDecoder?: new (options: { data: Blob; type: string }) => Decoder;
  }).ImageDecoder;
  if (!DecoderCtor) return [];
  let decoder: Decoder | null = null;
  try {
    decoder = new DecoderCtor({ data: file, type: file.type || "image/gif" });
    await decoder.tracks.ready;
    const count = Math.min(decoder.tracks.selectedTrack?.frameCount || 1, MAX_FRAMES);
    if (count < 2) {
      decoder.close();
      return [];
    }
    const frames: Frame[] = [];
    for (let i = 0; i < count; i++) {
      const decoded = await decoder.decode({ frameIndex: i });
      const durationUs = decoded.image.duration || delayFallback * 1000;
      frames.push({
        src: canvasFromSource(decoded.image as unknown as HTMLCanvasElement),
        delay: clamp(Math.round(durationUs / 1000), 20, 2000),
      });
      decoded.image.close?.();
    }
    decoder.close();
    return frames;
  } catch {
    decoder?.close();
    return [];
  }
}

function drawOverlay(g: CanvasRenderingContext2D, cfg: StudioState, width: number, height: number, time: number) {
  if (!cfg.overlayText.trim()) return;
  const pulse = cfg.overlayMode === "pulse" ? 0.82 + 0.18 * Math.sin(time * 4) : 1;
  const scroll = cfg.overlayMode === "scroll" ? ((time * 90) % (width + 300)) - 150 : 0;
  g.save();
  g.fillStyle = cfg.overlayColor;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `700 ${Math.max(12, cfg.fontSize * 2 * pulse)}px ${cfg.font}`;
  g.shadowColor = "#000000";
  g.shadowBlur = 8;
  g.fillText(cfg.overlayText, width / 2 + scroll, height * 0.88, Math.max(40, width - 16));
  g.restore();
}

function renderArt(cells: Cell[][], cfg: StudioState, options: {
  width?: number;
  height?: number;
  fontPx?: number;
  offsetX?: number;
  offsetY?: number;
  time?: number;
  overlay?: boolean;
} = {}) {
  const cols = cells[0]?.length || 0;
  const rows = cells.length;
  const probe = document.createElement("canvas").getContext("2d");
  const fontPx = options.fontPx ?? cfg.fontSize;
  if (probe) probe.font = fontStr(fontPx);
  const charW = (probe?.measureText("M").width || fontPx * 0.6);
  const charH = fontPx;
  const width = options.width ?? Math.max(1, Math.round(cols * charW));
  const height = options.height ?? Math.max(1, Math.round(rows * charH));
  const cv = document.createElement("canvas");
  cv.width = width;
  cv.height = height;
  const g = cv.getContext("2d", { willReadFrequently: true });
  if (!g) return cv;
  g.fillStyle = cfg.bg;
  g.fillRect(0, 0, width, height);
  g.font = fontStr(fontPx);
  g.textBaseline = "middle";
  g.textAlign = "left";
  const color = cfg.colorMode !== "off";
  const fg = cfg.invert ? "#111111" : cfg.fg;
  const yOff = charH / 2 + fontPx * 0.04;
  const offsetX = options.offsetX ?? 0;
  const offsetY = options.offsetY ?? 0;
  for (let y = 0; y < rows; y++) {
    const row = cells[y];
    let x = 0;
    while (x < cols) {
      const first = row[x];
      const key = color ? first.col.join(",") : "-";
      let text = first.ch;
      let next = x + 1;
      while (next < cols && (color ? row[next].col.join(",") : "-") === key) {
        text += row[next].ch;
        next++;
      }
      g.fillStyle = color ? `rgb(${key})` : fg;
      g.fillText(text, offsetX + x * charW, offsetY + y * charH + yOff);
      x = next;
    }
  }
  if (options.overlay !== false) drawOverlay(g, cfg, width, height, options.time ?? performance.now() / 1000);
  return cv;
}

function drawTextArt(text: string, cfg: StudioState) {
  const lines = text.replace(/\n$/, "").split("\n");
  const fontPx = Math.max(4, cfg.fontSize);
  const charW = fontPx * 0.6;
  const lineH = fontPx * 1.1;
  const width = Math.max(1, Math.ceil(Math.max(1, ...lines.map((line) => Array.from(line).length)) * charW));
  const height = Math.max(1, lines.length * lineH);
  const cv = document.createElement("canvas");
  cv.width = width;
  cv.height = height;
  const g = cv.getContext("2d");
  if (!g) return cv;
  g.fillStyle = cfg.bg;
  g.fillRect(0, 0, width, height);
  g.fillStyle = cfg.invert ? "#111111" : cfg.fg;
  g.font = fontStr(fontPx);
  g.textBaseline = "top";
  lines.forEach((line, i) => g.fillText(line, 0, i * lineH));
  drawOverlay(g, cfg, width, height, performance.now() / 1000);
  return cv;
}

function previewMarkup(cells: Cell[][], cfg: StudioState, colorize: boolean) {
  if (!colorize) return null;
  const parts: string[] = [];
  for (const row of cells) {
    let buffer = "";
    let last: string | null = null;
    for (const cell of row) {
      const key = cell.col.join(",");
      if (key !== last) {
        if (buffer) parts.push(`<span style="color:rgb(${last})">${escapeHtml(buffer)}</span>`);
        buffer = "";
        last = key;
      }
      buffer += cell.ch;
    }
    if (buffer) parts.push(`<span style="color:rgb(${last})">${escapeHtml(buffer)}</span>`);
    parts.push("\n");
  }
  return parts.join("");
}

export default function AsciiStudio() {
  const [cfg, setCfg] = useState<StudioState>(DEFAULT_STATE);
  const [source, setSource] = useState<SourceInfo | null>(null);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [activeFrame, setActiveFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState("");
  const [status, setStatus] = useState("Local processing · no AI key. Drop an image or video to begin.");
  const [toastText, setToastText] = useState("");
  const [copied, setCopied] = useState(false);
  const [editingText, setEditingText] = useState(false);
  const [editedAscii, setEditedAscii] = useState("");
  const [hasText, setHasText] = useState(false);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [modal, setModal] = useState<"" | "help" | "project" | "palettes" | "presets">("");
  const [modalName, setModalName] = useState("");
  const [presetSearch, setPresetSearch] = useState("");
  const [customPresets, setCustomPresets] = useState<PresetMap>({});
  const [customPalettes, setCustomPalettes] = useState<PaletteMap>({});
  const [stats, setStats] = useState({ ramp: 10, grid: "0×0", colors: 0, chars: 0 });
  const [dropHot, setDropHot] = useState(false);
  const [compareSrc, setCompareSrc] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [historyState, setHistoryState] = useState({ undo: false, redo: false });

  const cfgRef = useRef(cfg);
  const sourceRef = useRef(source);
  const framesRef = useRef(frames);
  const activeFrameRef = useRef(activeFrame);
  const palettesRef = useRef(customPalettes);
  const presetsRef = useRef(customPresets);
  const editingRef = useRef(editingText);
  cfgRef.current = cfg;
  sourceRef.current = source;
  framesRef.current = frames;
  activeFrameRef.current = activeFrame;
  palettesRef.current = customPalettes;
  presetsRef.current = customPresets;
  editingRef.current = editingText;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const paletteInputRef = useRef<HTMLInputElement>(null);
  const presetInputRef = useRef<HTMLInputElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const previewWrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const toastTimerRef = useRef(0);
  const historyTimerRef = useRef(0);
  const historyRef = useRef<Record<string, unknown>[]>([stateData(DEFAULT_STATE)]);
  const historyIndexRef = useRef(0);
  const applyingHistoryRef = useRef(false);
  const manualEditRef = useRef(false);
  const textRef = useRef("");
  const lastOutRef = useRef("");
  const liveCellsRef = useRef<Cell[][] | null>(null);
  const rafRef = useRef(0);
  const overlayRafRef = useRef(0);
  const playTimerRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sourceUrlRef = useRef<string | null>(null);
  const queueUrlsRef = useRef<string[]>([]);

  const notify = useCallback((message: string) => {
    setStatus(message);
    setToastText(message);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastText(""), 1800);
  }, []);

  const updateHistoryButtons = useCallback(() => {
    setHistoryState({
      undo: historyIndexRef.current > 0,
      redo: historyIndexRef.current < historyRef.current.length - 1,
    });
  }, []);

  const scheduleHistory = useCallback((current: StudioState) => {
    if (applyingHistoryRef.current) return;
    window.clearTimeout(historyTimerRef.current);
    historyTimerRef.current = window.setTimeout(() => {
      const snap = stateData(current);
      const last = historyRef.current[historyIndexRef.current];
      if (last && JSON.stringify(last) === JSON.stringify(snap)) return;
      historyRef.current = historyRef.current.slice(0, historyIndexRef.current + 1);
      historyRef.current.push(snap);
      if (historyRef.current.length > 40) historyRef.current.shift();
      historyIndexRef.current = historyRef.current.length - 1;
      updateHistoryButtons();
    }, 450);
  }, [updateHistoryButtons]);

  useEffect(() => {
    cfgRef.current = cfg;
    scheduleHistory(cfg);
  }, [cfg, scheduleHistory]);

  const patch = useCallback((part: Partial<StudioState> & { gifWidth?: string }) => {
    setCfg((previous) => ({ ...previous, ...part } as StudioState));
  }, []);

  const applyState = useCallback((raw: unknown, message?: string) => {
    const normalized = normalizeSettings(raw);
    const merged = { ...cfgRef.current, ...normalized } as StudioState;
    applyingHistoryRef.current = true;
    setCfg(merged);
    window.setTimeout(() => {
      applyingHistoryRef.current = false;
      updateHistoryButtons();
    }, 0);
    if (message) notify(message);
  }, [notify, updateHistoryButtons]);

  const undo = useCallback(() => {
    if (historyIndexRef.current <= 0) {
      notify("Nothing to undo");
      return;
    }
    window.clearTimeout(historyTimerRef.current);
    applyingHistoryRef.current = true;
    historyIndexRef.current -= 1;
    applyState(historyRef.current[historyIndexRef.current]);
    window.setTimeout(() => {
      applyingHistoryRef.current = false;
      updateHistoryButtons();
    }, 0);
    notify("Undo");
  }, [applyState, notify, updateHistoryButtons]);

  const redo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) {
      notify("Nothing to redo");
      return;
    }
    window.clearTimeout(historyTimerRef.current);
    applyingHistoryRef.current = true;
    historyIndexRef.current += 1;
    applyState(historyRef.current[historyIndexRef.current]);
    window.setTimeout(() => {
      applyingHistoryRef.current = false;
      updateHistoryButtons();
    }, 0);
    notify("Redo");
  }, [applyState, notify, updateHistoryButtons]);

  const currentSource = useCallback(() => {
    if (sourceRef.current?.kind === "video" && videoRef.current) return videoRef.current;
    const frame = framesRef.current[activeFrameRef.current] || framesRef.current[0];
    return frame?.src || null;
  }, []);

  const drawLive = useCallback((time?: number) => {
    const cells = liveCellsRef.current;
    const canvas = liveCanvasRef.current;
    if (!cells || !canvas || !cells.length) return;
    const art = renderArt(cells, cfgRef.current, { time });
    canvas.width = art.width;
    canvas.height = art.height;
    canvas.getContext("2d")?.drawImage(art, 0, 0);
  }, []);

  const paint = useCallback(() => {
    const config = cfgRef.current;
    if (manualEditRef.current) {
      const text = editedAscii;
      textRef.current = text;
      lastOutRef.current = text;
      setPreviewHtml(null);
      setPreviewText(text);
      setHasText(text.trim().length > 0);
      setStats((previous) => ({ ...previous, chars: text.length }));
      const art = drawTextArt(text, config);
      const canvas = liveCanvasRef.current;
      if (canvas) {
        canvas.width = art.width;
        canvas.height = art.height;
        canvas.getContext("2d")?.drawImage(art, 0, 0);
      }
      return;
    }
    const src = currentSource();
    if (!src) return;
    const result = compute(config, src, palettesRef.current);
    if (!result) return;
    if (result.empty) {
      liveCellsRef.current = null;
      setPreviewHtml(null);
      setPreviewText("No characters selected. Turn on a character set in the sidebar.");
      setStats({ ramp: 0, grid: `${result.cols}×${result.rows}`, colors: 0, chars: 0 });
      lastOutRef.current = "";
      textRef.current = "";
      setHasText(false);
      return;
    }
    liveCellsRef.current = result.cells;
    const colorize = config.colorMode !== "off";
    const allowColor = colorize && result.cols * result.rows <= 45000;
    setPreviewHtml(allowColor ? previewMarkup(result.cells, config, true) : null);
    setPreviewText(plainLines(result.cells).join("\n"));
    const output = buildOutput(result.cells, config);
    lastOutRef.current = output;
    textRef.current = plainLines(result.cells).join("\n");
    setHasText(true);
    const colors = new Set<string>();
    for (const row of result.cells) for (const cell of row) colors.add(cell.col.join(","));
    setStats({
      ramp: result.ramp.length,
      grid: `${result.cols}×${result.rows}`,
      colors: colors.size,
      chars: output.length,
    });
    drawLive();
  }, [currentSource, drawLive, editedAscii]);

  useEffect(() => {
    paint();
  }, [cfg, source, frames, activeFrame, customPalettes, editingText, editedAscii, paint]);

  useEffect(() => {
    if (cfg.overlayMode === "static" || !hasText) return;
    const tick = () => {
      drawLive(performance.now() / 1000);
      overlayRafRef.current = requestAnimationFrame(tick);
    };
    overlayRafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(overlayRafRef.current);
  }, [cfg.overlayMode, hasText, drawLive]);

  useEffect(() => {
    if (!playing || sourceRef.current?.kind !== "video") return;
    const tick = () => {
      paint();
      const video = videoRef.current;
      if (video) setVideoTime(video.currentTime);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [playing, paint]);

  useEffect(() => {
    if (!playing || sourceRef.current?.kind === "video" || framesRef.current.length < 2) return;
    let cancelled = false;
    let index = activeFrameRef.current;
    const schedule = (delay: number) => {
      if (cancelled) return;
      playTimerRef.current = window.setTimeout(() => {
        const list = framesRef.current;
        if (!list.length) return;
        index = (index + 1) % list.length;
        setActiveFrame(index);
        const nextDelay = list[index]?.delay || cfgRef.current.motionDelay;
        schedule(nextDelay / Math.max(0.25, cfgRef.current.speed));
      }, Math.max(30, delay));
    };
    const firstDelay = framesRef.current[activeFrameRef.current]?.delay || cfgRef.current.motionDelay;
    schedule(firstDelay / Math.max(0.25, cfgRef.current.speed));
    return () => {
      cancelled = true;
      window.clearTimeout(playTimerRef.current);
    };
  }, [playing]);

  useEffect(() => {
    if (!cfg.compare) return;
    const src = currentSource();
    if (!src) return;
    try {
      const image = canvasFromSource(src, 720).toDataURL("image/png");
      setCompareSrc(image);
    } catch {
      setCompareSrc("");
    }
  }, [cfg.compare, activeFrame, frames, source, currentSource]);

    useEffect(() => {
    const stored = readJson<Record<string, unknown> | null>(STATE_KEY, null);
    let initial = normalizeSettings(stored);
    const hashMatch = String(window.location.hash || "").match(/(?:#|&)s=([A-Za-z0-9_-]+)/);
    if (hashMatch) {
      try {
        initial = normalizeSettings(decodeSettings(hashMatch[1]));
      } catch {
        notify("That share link could not be read");
      }
    }
    setCustomPresets(readJson<PresetMap>(PRESET_KEY, {}));
    setCustomPalettes(validPaletteMap(readJson<unknown>(PALETTE_KEY, {})));
    if (Object.keys(initial).length) {
      const merged = { ...DEFAULT_STATE, ...initial } as StudioState;
      applyingHistoryRef.current = true;
      setCfg(merged);
      historyRef.current = [stateData(merged)];
      historyIndexRef.current = 0;
      window.setTimeout(() => {
        applyingHistoryRef.current = false;
        updateHistoryButtons();
        if (hashMatch) notify("Shared look loaded");
      }, 60);
    } else {
      historyRef.current = [stateData(DEFAULT_STATE)];
      historyIndexRef.current = 0;
      updateHistoryButtons();
    }
  }, [notify, updateHistoryButtons]);

  useEffect(() => {
    if (applyingHistoryRef.current) return;
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(stateData(cfg)));
    } catch {
      /* localStorage may be unavailable; the studio still works in memory. */
    }
  }, [cfg]);

  useEffect(() => () => {
    window.clearTimeout(toastTimerRef.current);
    window.clearTimeout(historyTimerRef.current);
    window.clearTimeout(playTimerRef.current);
    cancelAnimationFrame(rafRef.current);
    cancelAnimationFrame(overlayRafRef.current);
    recorderRef.current?.stop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    const sourceUrl = sourceUrlRef.current;
    if (sourceUrl) setTimeout(() => URL.revokeObjectURL(sourceUrl), 4000);
    queueUrlsRef.current.forEach((url) => setTimeout(() => URL.revokeObjectURL(url), 4000));
  }, []);

  const swapSource = useCallback((next: SourceInfo | null) => {
    const previous = sourceUrlRef.current;
    if (previous && previous !== next?.url) {
      setTimeout(() => URL.revokeObjectURL(previous), 4000);
    }
    sourceUrlRef.current = next?.url || null;
    setSource(next);
  }, []);

  const setFramesSafe = useCallback((list: Frame[]) => {
    setFrames(list.slice(0, MAX_FRAMES));
    setActiveFrame(0);
  }, []);

  const loadImages = useCallback(async (files: File[]) => {
    if (!files.length) return;
    const nextFrames: Frame[] = [];
    const nextQueue: QueueItem[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const url = URL.createObjectURL(file);
      queueUrlsRef.current.push(url);
      try {
        const img = await decodeImageUrl(url);
        const canvas = canvasFromSource(img);
        const thumb = canvas.toDataURL("image/png");
        nextQueue.push({ file, name: file.name, url, thumb, active: i === 0 });
        if (i === 0) {
          const animated = await extractAnimatedFrames(file, cfgRef.current.motionDelay);
          if (animated.length > 1) nextFrames.push(...animated);
          else nextFrames.push({ src: canvas, delay: cfgRef.current.motionDelay });
        } else {
          nextFrames.push({ src: canvas, delay: cfgRef.current.motionDelay });
        }
      } catch {
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        notify(`${file.name} could not be opened`);
      }
    }
    if (!nextFrames.length) return;
    manualEditRef.current = false;
    setEditingText(false);
    setEditedAscii("");
    setFramesSafe(nextFrames);
    swapSource({ url: nextQueue[0]?.url || "", kind: "image", name: files[0].name });
    setQueue((previous) => [...previous.filter((item) => !nextQueue.some((n) => n.name === item.name)), ...nextQueue]);
    notify(`Loaded ${files.length === 1 ? files[0].name : `${files.length} images`} · ${nextFrames.length} frame${nextFrames.length === 1 ? "" : "s"}`);
  }, [notify, setFramesSafe, swapSource]);

  const loadVideo = useCallback((file: File) => {
    const url = URL.createObjectURL(file);
    manualEditRef.current = false;
    setEditingText(false);
    setEditedAscii("");
    setFramesSafe([]);
    swapSource({ url, kind: "video", name: file.name });
    setPlaying(false);
    setVideoTime(0);
    setVideoDuration(0);
    notify(`Loaded ${file.name} · press Play for live ASCII video`);
  }, [notify, setFramesSafe, swapSource]);

  const loadTextFile = useCallback(async (file?: File) => {
    if (!file) return;
    try {
      const value = await file.text();
      manualEditRef.current = true;
      textRef.current = value;
      lastOutRef.current = value;
      setEditedAscii(value);
      setEditingText(true);
      setHasText(value.trim().length > 0);
      notify(`Loaded editable ASCII text · ${file.name}`);
    } catch {
      notify(`${file.name} could not be read`);
    }
  }, [notify]);

  const handleFiles = useCallback((files: File[]) => {
    const images = files.filter((file) => file.type.startsWith("image/"));
    const videos = files.filter((file) => file.type.startsWith("video/"));
    const texts = files.filter((file) => /\.txt$/i.test(file.name) || file.type === "text/plain");
    if (texts.length) void loadTextFile(texts[0]);
    if (images.length) void loadImages(images);
    if (videos.length) loadVideo(videos[0]);
    if (!images.length && !videos.length && !texts.length) notify("Choose an image, video or TXT file");
  }, [loadImages, loadVideo, loadTextFile, notify]);

  const loadDemo = useCallback(() => {
    const cv = document.createElement("canvas");
    cv.width = 640;
    cv.height = 400;
    const g = cv.getContext("2d");
    if (!g) return;
    const gradient = g.createLinearGradient(0, 0, 640, 400);
    gradient.addColorStop(0, "#12002e");
    gradient.addColorStop(0.45, "#7c3aed");
    gradient.addColorStop(1, "#22d3ee");
    g.fillStyle = gradient;
    g.fillRect(0, 0, 640, 400);
    g.fillStyle = "rgba(255,255,255,.92)";
    g.beginPath();
    g.arc(320, 200, 105, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#08090e";
    g.font = "700 74px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("WICKED", 320, 200);
    manualEditRef.current = false;
    setEditingText(false);
    setEditedAscii("");
    setFramesSafe([{ src: cv, delay: cfgRef.current.motionDelay }]);
    swapSource({ url: "", kind: "image", name: "Wicked demo" });
    notify("Demo loaded · local canvas, no upload");
  }, [notify, setFramesSafe, swapSource]);

  const clearAll = useCallback(() => {
    manualEditRef.current = false;
    setEditingText(false);
    setEditedAscii("");
    setFramesSafe([]);
    setQueue((previous) => {
      previous.forEach((item) => setTimeout(() => URL.revokeObjectURL(item.url), 4000));
      return [];
    });
    queueUrlsRef.current = [];
    swapSource(null);
    setPlaying(false);
    setHasText(false);
    textRef.current = "";
    lastOutRef.current = "";
    setPreviewHtml(null);
    setPreviewText("");
    setStats({ ramp: 10, grid: "0×0", colors: 0, chars: 0 });
    const canvas = liveCanvasRef.current;
    if (canvas) canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    notify("Cleared · choose a new source");
  }, [notify, setFramesSafe, swapSource]);

  const selectQueueItem = useCallback((index: number) => {
    const item = queue[index];
    if (!item) return;
    setQueue((previous) => previous.map((entry, i) => ({ ...entry, active: i === index })));
    void (async () => {
      const url = URL.createObjectURL(item.file);
      try {
        const img = await decodeImageUrl(url);
        const canvas = canvasFromSource(img);
        const animated = await extractAnimatedFrames(item.file, cfgRef.current.motionDelay);
        manualEditRef.current = false;
        setEditingText(false);
        setEditedAscii("");
        setFramesSafe(animated.length > 1 ? animated : [{ src: canvas, delay: cfgRef.current.motionDelay }]);
        swapSource({ url, kind: "image", name: item.name });
        notify(`Loaded ${item.name}`);
      } catch {
        URL.revokeObjectURL(url);
        notify(`${item.name} could not be opened`);
      }
    })();
  }, [queue, notify, setFramesSafe, swapSource]);

  const buildMotionLoop = useCallback(() => {
    const src = currentSource();
    if (!src) {
      notify("Load an image before building a motion loop");
      return;
    }
    const config = cfgRef.current;
    const base = canvasFromSource(src);
    const { w, h } = srcSize(base);
    const total = clamp(Math.round(config.motionFrames), 4, 72);
    const amount = config.motionAmount;
    const framesOut: Frame[] = [];
    for (let i = 0; i < total; i++) {
      const phase = (i / total) * Math.PI * 2;
      const cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      const g = cv.getContext("2d");
      if (!g) break;
      g.fillStyle = config.bg;
      g.fillRect(0, 0, w, h);
      const scale = config.motionEffect === "zoom" || config.motionEffect === "pulse"
        ? 1 + Math.sin(phase) * amount * 0.18
        : 1;
      const rotation = config.motionEffect === "rotate" ? (i / total) * 360 * amount : 0;
      const dx = config.motionEffect === "pan" ? Math.sin(phase) * amount * w * 0.08 : 0;
      const dy = config.motionEffect === "pan" ? Math.cos(phase) * amount * h * 0.08 : 0;
      g.save();
      g.translate(w / 2 + dx, h / 2 + dy);
      g.rotate((rotation * Math.PI) / 180);
      g.scale(scale, scale);
      g.drawImage(base, -w / 2, -h / 2);
      g.restore();
      if (config.motionEffect === "wave") {
        const strip = document.createElement("canvas");
        strip.width = w;
        strip.height = h;
        const sg = strip.getContext("2d");
        if (sg) {
          sg.drawImage(cv, 0, 0);
          g.clearRect(0, 0, w, h);
          for (let y = 0; y < h; y += 4) {
            const shift = Math.sin(phase + y / 28) * amount * 12;
            g.drawImage(strip, 0, y, w, 4, shift, y, w, 4);
          }
        }
      }
      framesOut.push({ src: cv, delay: config.motionDelay });
    }
    setFramesSafe(framesOut);
    notify(`Built ${framesOut.length} motion frames from this image`);
  }, [currentSource, notify, setFramesSafe]);

  const captureVideoFrames = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !sourceRef.current || sourceRef.current.kind !== "video") return [];
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (!duration) return [];
    const wasPaused = video.paused;
    const original = video.currentTime;
    const estimated = clamp(Math.round(Math.min(duration * 8, 60)), 8, 60);
    const delays = Math.max(30, Math.round((duration / estimated) * 1000));
    const result: Frame[] = [];
    for (let i = 0; i < estimated; i++) {
      const time = (i / estimated) * Math.max(0, duration - 0.05);
      video.currentTime = time;
      await new Promise<void>((resolve) => {
        let timer = 0;
        const done = () => {
          window.clearTimeout(timer);
          video.removeEventListener("seeked", done);
          resolve();
        };
        video.addEventListener("seeked", done, { once: true });
        timer = window.setTimeout(done, 350);
      });
      result.push({ src: canvasFromSource(video), delay: delays });
    }
    video.currentTime = original;
    if (!wasPaused) await video.play().catch(() => undefined);
    return result;
  }, []);

  const downloadCurrent = useCallback(() => {
    if (!lastOutRef.current) {
      notify("Nothing to download yet");
      return;
    }
    const extensions: Record<string, string> = {
      text: "txt", ansi: "ans", html: "html", python: "py", js: "js",
      json: "json", svg: "svg", markdown: "md",
    };
    const mime: Record<string, string> = {
      text: "text/plain", ansi: "text/plain", html: "text/html", python: "text/x-python",
      js: "text/javascript", json: "application/json", svg: "image/svg+xml", markdown: "text/markdown",
    };
    const ext = extensions[cfgRef.current.format] || "txt";
    downloadBlob(new Blob([lastOutRef.current], { type: `${mime[cfgRef.current.format] || "text/plain"};charset=utf-8` }), `wicked-ascii.${ext}`);
    notify(`Saved wicked-ascii.${ext}`);
  }, [notify]);

  const copyOutput = useCallback(async () => {
    if (!lastOutRef.current) {
      notify("Nothing to copy yet");
      return;
    }
    try {
      await navigator.clipboard.writeText(lastOutRef.current);
    } catch {
      const area = document.createElement("textarea");
      area.value = lastOutRef.current;
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
      } catch {
        notify("Clipboard unavailable · use Download instead");
        area.remove();
        return;
      }
      area.remove();
    }
    setCopied(true);
    notify("Output copied to clipboard");
    window.setTimeout(() => setCopied(false), 1600);
  }, [notify]);

  const openOutput = useCallback(() => {
    if (!lastOutRef.current) {
      notify("Nothing to open yet");
      return;
    }
    if (cfgRef.current.format !== "html" && cfgRef.current.format !== "svg") {
      notify("Open is available for HTML and SVG output");
      return;
    }
    const mime = cfgRef.current.format === "svg" ? "image/svg+xml" : "text/html";
    const url = URL.createObjectURL(new Blob([lastOutRef.current], { type: mime }));
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }, [notify]);

  const exportPng = useCallback(() => {
    const cells = liveCellsRef.current;
    const manual = manualEditRef.current && !!lastOutRef.current.trim();
    if (!manual && (!cells || !cells.length)) {
      notify("Nothing to export yet");
      return;
    }
    const art = manual
      ? drawTextArt(lastOutRef.current, cfgRef.current)
      : renderArt(cells || [], cfgRef.current);
    art.toBlob((blob) => {
      if (!blob) {
        notify("PNG export failed in this browser");
        return;
      }
      downloadBlob(blob, "wicked-ascii.png");
      notify("PNG exported");
    }, "image/png");
  }, [notify]);

  const exportSvg = useCallback(() => {
    const cells = liveCellsRef.current;
    const config = cfgRef.current;
    if (!cells?.length) { notify("Nothing to export yet"); return; }
    const escapeXml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const rows = cells.length;
    const cols = cells[0]?.length || 1;
    const fontPx = Math.max(4, config.fontSize);
    const charW = fontPx * 0.6;
    const lineH = fontPx * 1.15;
    const width = Math.round(cols * charW);
    const height = Math.round(rows * lineH);
    const colored = config.colorMode !== "off";
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="ASCII art">`;
    svg += `<rect width="100%" height="100%" fill="${escapeXml(config.bg)}"/>`;
    svg += `<g font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="${fontPx}" xml:space="preserve">`;
    for (let y = 0; y < rows; y += 1) {
      const row = cells[y];
      let x = 0;
      while (x < row.length) {
        const first = row[x];
        const key = colored ? `rgb(${first.col[0]},${first.col[1]},${first.col[2]})` : "-";
        let text = first.ch;
        let next = x + 1;
        while (next < row.length) {
          const value = row[next];
          const nextKey = colored ? `rgb(${value.col[0]},${value.col[1]},${value.col[2]})` : "-";
          if (nextKey !== key) break;
          text += value.ch;
          next += 1;
        }
        const fill = colored ? key : (config.invert ? "#111111" : escapeXml(config.fg));
        svg += `<text x="${(x * charW).toFixed(2)}" y="${((y + 1) * lineH - fontPx * 0.2).toFixed(2)}" fill="${fill}">${escapeXml(text)}</text>`;
        x = next;
      }
    }
    svg += "</g></svg>";
    downloadBlob(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }), "wicked-ascii.svg");
    notify("Vector SVG exported");
  }, [notify]);

  const exportWallpaper = useCallback((targetWidth: number, targetHeight: number) => {
    const cells = liveCellsRef.current;
    const config = cfgRef.current;
    if (manualEditRef.current && !lastOutRef.current.trim()) {
      notify("Nothing to export yet");
      return;
    }
    const manual = manualEditRef.current && !!lastOutRef.current;
    if (!manual && (!cells || !cells.length)) {
      notify("Nothing to export yet");
      return;
    }
    const lines = manual ? lastOutRef.current.replace(/\n$/, "").split("\n") : [];
    const cols = manual ? Math.max(1, ...lines.map((line) => Array.from(line).length)) : cells?.[0]?.length || 1;
    const rows = manual ? lines.length : cells?.length || 1;
    const probe = document.createElement("canvas").getContext("2d");
    if (probe) probe.font = fontStr(100);
    const ratio = (probe?.measureText("M").width || 60) / 100;
    const fontPx = Math.max(4, Math.min(targetWidth / (cols * ratio), targetHeight / (rows * (manual ? 1.1 : 1))));
    if (probe) probe.font = fontStr(fontPx);
    const charW = probe?.measureText("M").width || fontPx * ratio;
    const artWidth = Math.round(cols * charW);
    const artHeight = Math.round(rows * fontPx * (manual ? 1.1 : 1));
    const offsetX = Math.max(0, Math.round((targetWidth - artWidth) / 2));
    const offsetY = Math.max(0, Math.round((targetHeight - artHeight) / 2));
    let art: HTMLCanvasElement;
    if (manual) {
      const textArt = drawTextArt(lastOutRef.current, { ...config, fontSize: fontPx });
      art = document.createElement("canvas");
      art.width = targetWidth;
      art.height = targetHeight;
      const g = art.getContext("2d");
      if (!g) {
        notify("Wallpaper export failed in this browser");
        return;
      }
      g.fillStyle = config.bg;
      g.fillRect(0, 0, targetWidth, targetHeight);
      g.drawImage(textArt, offsetX, offsetY);
    } else {
      art = renderArt(cells || [], config, {
        width: targetWidth,
        height: targetHeight,
        fontPx,
        offsetX,
        offsetY,
      });
    }
    art.toBlob((blob) => {
      if (!blob) {
        notify("Wallpaper export failed in this browser");
        return;
      }
      downloadBlob(blob, `wicked-ascii-${targetWidth}x${targetHeight}.png`);
      notify(`${targetWidth}×${targetHeight} wallpaper exported`);
    }, "image/png");
  }, [notify]);

  const exportWebm = useCallback(() => {
    const canvas = liveCanvasRef.current;
    const capture = canvas as (HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }) | null;
    if (!capture?.captureStream || typeof MediaRecorder === "undefined") {
      notify("Video recording is not supported in this browser");
      return;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
      notify("Finishing video export…");
      return;
    }
    const stream = capture.captureStream(15);
    streamRef.current = stream;
    const mime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]
      .find((type) => MediaRecorder.isTypeSupported(type)) || "";
    try {
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onstop = () => {
        downloadBlob(new Blob(chunks, { type: recorder.mimeType || "video/webm" }), "wicked-ascii-video.webm");
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setRecording(false);
        notify("ASCII video exported");
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
      notify("Recording ASCII canvas · press again to stop");
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      setRecording(false);
      notify("Video recording could not start on this device");
    }
  }, [notify]);

  const exportGif = useCallback(async () => {
    if (busy) return;
    const config = cfgRef.current;
    if (manualEditRef.current && !lastOutRef.current.trim()) {
      notify("Nothing to export yet");
      return;
    }
    const manual = manualEditRef.current && !!lastOutRef.current;
    const sourceFrames = manual ? [] : framesRef.current.length ? framesRef.current : await captureVideoFrames();
    if (!manual && !sourceFrames.length) {
      notify("Load an animated source, build a motion loop, or queue images first");
      return;
    }
    const Gif = await loadGifLibrary();
    if (!Gif) {
      notify("GIF encoder could not load from /gif.js");
      return;
    }
    setBusy(true);
    notify("Rendering GIF frames locally…");
    try {
      const first = manual ? null : compute(config, sourceFrames[0].src, palettesRef.current);
      if (!manual && (!first || first.empty)) throw new Error("empty");
      const manualLines = manual ? lastOutRef.current.replace(/\n$/, "").split("\n") : [];
      const cols = manual ? Math.max(1, ...manualLines.map((line) => Array.from(line).length)) : first?.cols || 1;
      const rows = manual ? manualLines.length : first?.rows || 1;
      const probe = document.createElement("canvas").getContext("2d");
      if (probe) probe.font = fontStr(100);
      const ratio = (probe?.measureText("M").width || 60) / 100;
      const targetWidth = clamp(Number(config.gifWidth) || 720, 160, 2000);
      const fontPx = Math.max(4, targetWidth / (cols * ratio));
      if (probe) probe.font = fontStr(fontPx);
      const charW = probe?.measureText("M").width || fontPx * ratio;
      const width = Math.max(1, Math.round(cols * charW));
      const height = Math.max(1, Math.round(rows * fontPx * (manual ? 1.1 : 1)));
      const count = manual ? 1 : sourceFrames.length;
      const gif = new Gif({
        workers: 2,
        quality: 10,
        width,
        height,
        workerScript: "/gif.worker.js",
        repeat: 0,
        background: config.bg,
      });
      for (let i = 0; i < count; i++) {
        let art: HTMLCanvasElement;
        if (manual) {
          const textArt = drawTextArt(lastOutRef.current, { ...config, fontSize: fontPx });
          art = document.createElement("canvas");
          art.width = width;
          art.height = height;
          const g = art.getContext("2d");
          if (!g) continue;
          g.fillStyle = config.bg;
          g.fillRect(0, 0, width, height);
          g.drawImage(textArt, 0, 0, width, height);
          gif.addFrame(art, { copy: true, delay: config.motionDelay });
          continue;
        }
        const frame = sourceFrames[i];
        const result = compute(config, frame.src, palettesRef.current) || first;
        if (!result) continue;
        art = renderArt(result.cells, config, {
          fontPx,
          width,
          height,
          time: (i * frame.delay) / 1000,
          overlay: true,
        });
        gif.addFrame(art, { copy: true, delay: frame.delay || config.motionDelay });
      }
      gif.on("finished", (blob) => {
        downloadBlob(blob, "wicked-ascii.gif");
        setBusy(false);
        notify(`GIF exported · ${count} frame${count === 1 ? "" : "s"}`);
      });
      gif.on("abort", () => {
        setBusy(false);
        notify("GIF export cancelled");
      });
      gif.on("error", () => {
        setBusy(false);
        notify("GIF export could not be completed");
      });
      gif.render();
    } catch {
      setBusy(false);
      notify("GIF export could not be completed");
    }
  }, [busy, captureVideoFrames, notify]);

  const exportGallery = useCallback(async () => {
    if (!queue.length) {
      notify("Queue a few images to build a gallery");
      return;
    }
    const config = cfgRef.current;
    const bg = /^#[0-9a-fA-F]{6}$/.test(config.bg) ? config.bg : "#08090e";
    const cards: string[] = [];
    for (const item of queue) {
      const url = URL.createObjectURL(item.file);
      try {
        const img = await decodeImageUrl(url);
        const result = compute(config, img, palettesRef.current);
        const text = result && !result.empty ? plainLines(result.cells).join("\n") : "No characters selected.";
        cards.push(`<div class="card"><h2>${escapeHtml(item.name)}</h2><pre>${escapeHtml(text)}</pre></div>`);
      } catch {
        cards.push(`<div class="card"><h2>${escapeHtml(item.name)}</h2><pre>Could not render this image.</pre></div>`);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Wicked ASCII gallery</title>` +
      `<style>body{margin:0;padding:28px;background:${bg};color:#e7eaf3;font:13px/1.5 system-ui,sans-serif}` +
      `h1{font-size:20px;margin:0 0 4px}.sub{color:#8b93a9;margin-bottom:24px}` +
      `.card{border:1px solid #242a3a;border-radius:12px;background:#11141d;padding:18px;margin-bottom:18px}` +
      `.card h2{font-size:13px;margin:0 0 10px;color:#22d3ee;word-break:break-all}` +
      `pre{margin:0;font:12px/1 ui-monospace,Consolas,monospace;white-space:pre;overflow:auto;color:#dfe4ef}` +
      `</style></head><body><h1>Wicked ASCII gallery</h1>` +
      `<div class="sub">${queue.length} image${queue.length === 1 ? "" : "s"} · local processing · no AI key</div>` +
      `${cards.join("\n")}</body></html>`;
    downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), "wicked-ascii-gallery.html");
    notify("Gallery exported");
  }, [notify, queue]);

  const fitPreview = useCallback(() => {
    const wrap = previewWrapRef.current;
    const cells = liveCellsRef.current;
    if (!wrap || !cells?.length) return;
    const cols = cells[0]?.length || 1;
    const rows = cells.length;
    const size = Math.max(3, Math.min(26, Math.floor(Math.min(
      (wrap.clientWidth - 56) / Math.max(1, cols * cfgRef.current.cellAspect),
      (wrap.clientHeight - 56) / Math.max(1, rows),
    ))));
    patch({ fontSize: size });
    notify(`Preview fitted at ${size}px`);
  }, [notify, patch]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await previewWrapRef.current?.requestFullscreen();
      notify("Fullscreen preview toggled");
    } catch {
      notify("Fullscreen is not available in this browser");
    }
  }, [notify]);

  const saveProject = useCallback(async () => {
    const payload = projectData(cfgRef.current, presetsRef.current, palettesRef.current) as Record<string, unknown>;
    try {
      const frameList = framesRef.current.length ? framesRef.current : [];
      payload.sourceFrames = await Promise.all(frameList.map(async (frame) => ({
        dataUrl: canvasFromSource(frame.src, MAX_SRC_W).toDataURL("image/png"),
        delay: frame.delay,
      })));
    } catch {
      payload.sourceFrames = [];
    }
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), "wicked-ascii-project.json", { markExport: false });
    addRecentProject({ id: "ascii-project", name: source?.name ? `${source.name} ASCII` : "ASCII project", href: "/ascii", kind: "ascii-project", data: payload });
    markOnboarding("save");
    notify("Project saved as JSON — opens in this app");
  }, [notify, source?.name]);

  const applyProjectData = useCallback((data: unknown) => {
    try {
      const parsed = data as Record<string, unknown>;
      const settings = parsed?.settings;
      if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error("format");
      applyState(settings, "Project loaded");
      if (parsed.customPresets && typeof parsed.customPresets === "object" && !Array.isArray(parsed.customPresets)) {
        const merged = { ...presetsRef.current, ...(parsed.customPresets as PresetMap) };
        presetsRef.current = merged;
        setCustomPresets(merged);
        try { localStorage.setItem(PRESET_KEY, JSON.stringify(merged)); } catch { notify("Project loaded, but presets could not be saved locally"); }
      }
      if (parsed.customPalettes && typeof parsed.customPalettes === "object" && !Array.isArray(parsed.customPalettes)) {
        const merged = { ...palettesRef.current, ...validPaletteMap(parsed.customPalettes) };
        palettesRef.current = merged;
        setCustomPalettes(merged);
        try { localStorage.setItem(PALETTE_KEY, JSON.stringify(merged)); } catch { notify("Project loaded, but palettes could not be saved locally"); }
        paletteCache.clear();
      }
      if (Array.isArray(parsed.sourceFrames)) {
        void (async () => {
          try {
            const rebuilt: Frame[] = [];
            for (const item of parsed.sourceFrames as Array<Record<string, unknown>>) {
              const dataUrl = typeof item?.dataUrl === "string" ? item.dataUrl : "";
              if (!dataUrl) continue;
              const img = await decodeImageUrl(dataUrl);
              rebuilt.push({ src: canvasFromSource(img, MAX_SRC_W), delay: Math.max(20, Number(item.delay) || cfgRef.current.motionDelay) });
            }
            if (rebuilt.length) {
              framesRef.current = rebuilt.slice(0, MAX_FRAMES);
              setFrames(rebuilt.slice(0, MAX_FRAMES));
              setActiveFrame(0);
              setPlaying(false);
              setStatus("Project loaded with embedded source frames");
            }
          } catch {
            notify("Project loaded, but embedded source frames could not be restored");
          }
        })();
      }
      return true;
    } catch {
      notify("Could not read that project file");
      return false;
    }
  }, [applyState, notify]);

  const loadProjectFile = useCallback(async (file?: File) => {
    if (!file) return;
    try {
      const text = await file.text();
      applyProjectData(JSON.parse(text));
    } catch {
      notify("That project file is not valid JSON.");
    }
  }, [applyProjectData, notify]);

  usePendingProject("/ascii", applyProjectData);

  const copyShareLink = useCallback(async () => {
    const url = `${window.location.href.split("#")[0]}#s=${encodeSettings(stateData(cfgRef.current))}`;
    try {
      await navigator.clipboard.writeText(url);
      notify("Share link copied · settings only, no image");
    } catch {
      notify("Clipboard unavailable · share link shown below");
      window.setTimeout(() => setStatus(`Share this link: ${url}`), 0);
    }
  }, [notify]);

  const applyPreset = useCallback((name: string) => {
    const data = PRESETS[name] || presetsRef.current[name];
    if (!data) {
      notify("Preset not found");
      return;
    }
    applyState(data, `Preset: ${name}`);
  }, [applyState, notify]);

  const savePreset = useCallback((name: string) => {
    const trimmed = name.trim();
    if (!trimmed) {
      notify("Enter a preset name first");
      return;
    }
    const next = { ...presetsRef.current, [trimmed]: stateData(cfgRef.current) };
    presetsRef.current = next;
    setCustomPresets(next);
    let message = `Preset saved: ${trimmed}`;
    try {
      localStorage.setItem(PRESET_KEY, JSON.stringify(next));
    } catch {
      message += " · local save unavailable";
    }
    notify(message);
  }, [notify]);

  const deletePreset = useCallback((name: string) => {
    const next = { ...presetsRef.current };
    delete next[name];
    presetsRef.current = next;
    setCustomPresets(next);
    try {
      localStorage.setItem(PRESET_KEY, JSON.stringify(next));
      notify(`Deleted preset: ${name}`);
    } catch {
      notify("Preset removed here, but could not be saved locally");
    }
  }, [notify]);

  const savePalette = useCallback((name: string) => {
    const trimmed = name.trim();
    if (!trimmed) {
      notify("Enter a palette name first");
      return;
    }
    const config = cfgRef.current;
    const stops = paletteStopsFor(config, palettesRef.current);
    const next = { ...palettesRef.current, [trimmed]: stops.slice(0, 16) };
    palettesRef.current = next;
    setCustomPalettes(next);
    paletteCache.clear();
    patch({ palette: `cp:${trimmed}`, colorSource: "palette", colorMode: "truecolor" });
    let message = `Palette saved: ${trimmed}`;
    try {
      localStorage.setItem(PALETTE_KEY, JSON.stringify(next));
    } catch {
      message += " · local save unavailable";
    }
    notify(message);
  }, [notify, patch]);

  const deletePalette = useCallback((name: string) => {
    const next = { ...palettesRef.current };
    delete next[name];
    palettesRef.current = next;
    setCustomPalettes(next);
    try {
      localStorage.setItem(PALETTE_KEY, JSON.stringify(next));
      notify(`Deleted palette: ${name}`);
    } catch {
      notify("Palette removed here, but could not be saved locally");
    }
    paletteCache.clear();
  }, [notify]);

  const applyPalette = useCallback((name: string) => {
    patch({ palette: `cp:${name}`, colorSource: "palette", colorMode: "truecolor" });
    notify(`Palette: ${name}`);
  }, [notify, patch]);

  const importPalettes = useCallback(async (file?: File) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = /GIMP Palette/i.test(text) ? parseGpl(text) : JSON.parse(text);
      const valid = validPaletteMap(parsed);
      if (!Object.keys(valid).length) throw new Error("empty");
      const next = { ...palettesRef.current, ...valid };
      palettesRef.current = next;
      setCustomPalettes(next);
      let message = `Imported ${Object.keys(valid).length} palette${Object.keys(valid).length === 1 ? "" : "s"}`;
      try {
        localStorage.setItem(PALETTE_KEY, JSON.stringify(next));
      } catch {
        message += " · not saved locally";
      }
      paletteCache.clear();
      notify(message);
    } catch {
      notify("Could not read that palette file");
    }
  }, [notify]);

  const exportPalettes = useCallback(() => {
    if (!Object.keys(palettesRef.current).length) {
      notify("No custom palettes to export");
      return;
    }
    downloadBlob(new Blob([JSON.stringify(palettesRef.current, null, 2)], { type: "application/json" }), "wicked-ascii-palettes.json");
    notify("Custom palettes exported");
  }, [notify]);

  const randomizeLook = useCallback(() => {
    const pick = <T,>(values: T[]): T => values[Math.floor(Math.random() * values.length)];
    patch({
      width: pick([64, 80, 100, 120, 140, 160]),
      dither: pick(["none", "floyd", "atkinson", "bayer4", "bayer8", "noise"]),
      pattern: pick(["smooth", "weave", "scanline", "diagonal", "ripple", "grain"]),
      patternStrength: Number((0.5 + Math.random() * 1.2).toFixed(2)),
      colorSource: pick(["original", "palette", "set", "rainbow", "duotone", "split-tone", "edge-glow"]),
      colorMode: "truecolor",
      palette: pick(Object.keys(PALETTES)),
      hue: Math.floor(Math.random() * 360),
      reverseRamp: Math.random() < 0.25,
      contrast: Number((0.9 + Math.random() * 0.5).toFixed(2)),
      enabled: [...new Set(Array.from({ length: 1 + Math.floor(Math.random() * 3) }, () => pick(CHARSETS).id))],
      excluded: [],
    });
    notify("Random look generated locally");
  }, [notify, patch]);

  const cycleTheme = useCallback(() => {
    const order: StudioState["theme"][] = ["dark", "light", "neon"];
    const next = order[(order.indexOf(cfgRef.current.theme) + 1) % order.length];
    patch({ theme: next });
    notify(`Theme: ${next}`);
  }, [notify, patch]);

  const toggleFocus = useCallback(() => {
    const next = !cfgRef.current.focus;
    patch({ focus: next });
    notify(next ? "Focus mode on" : "Focus mode off");
  }, [notify, patch]);

  const toggleCompare = useCallback(() => {
    const next = !cfgRef.current.compare;
    patch({ compare: next });
    notify(next ? "Compare with source" : "Compare off");
  }, [notify, patch]);

  const toggleTextEdit = useCallback(() => {
    if (!editingText) {
      setEditedAscii(textRef.current || lastOutRef.current);
      manualEditRef.current = true;
      setEditingText(true);
      notify("Editing ASCII text · changes stay local");
    } else if (sourceRef.current) {
      manualEditRef.current = false;
      setEditingText(false);
      notify("Regenerated from source");
      paint();
    } else {
      setEditingText(false);
      notify("Text editor closed · edited text kept");
    }
  }, [editingText, notify, paint]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (modifier && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (modifier && event.key.toLowerCase() === "s") {
        event.preventDefault();
        downloadCurrent();
        return;
      }
      if (modifier && event.key.toLowerCase() === "o") {
        event.preventDefault();
        fileInputRef.current?.click();
        return;
      }
      if (modifier && event.key.toLowerCase() === "c" && !typing) {
        event.preventDefault();
        void copyOutput();
        return;
      }
      if (event.key === "Escape") {
        if (modal) setModal("");
        else if (cfgRef.current.focus) toggleFocus();
        return;
      }
      if (typing || modifier) return;
      if (event.key.toLowerCase() === "r") randomizeLook();
      else if (event.key.toLowerCase() === "t") cycleTheme();
      else if (event.key.toLowerCase() === "f") toggleFocus();
      else if (event.key.toLowerCase() === "c") toggleCompare();
      else if (event.key.toLowerCase() === "p") setModal("project");
      else if (event.key.toLowerCase() === "l") void copyShareLink();
      else if (event.key === "?") { event.preventDefault(); setModal("help"); }
      else if (event.key === "[") patch({ width: clamp(cfgRef.current.width - 10, 16, 320) });
      else if (event.key === "]") patch({ width: clamp(cfgRef.current.width + 10, 16, 320) });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    copyOutput, copyShareLink, cycleTheme, downloadCurrent, modal, patch,
    randomizeLook, redo, toggleCompare, toggleFocus, undo,
  ]);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const files = Array.from(event.clipboardData?.files || []);
      if (!files.length) return;
      event.preventDefault();
      handleFiles(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleFiles]);

  const onDrop = useCallback((event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDropHot(false);
    handleFiles(Array.from(event.dataTransfer.files));
  }, [handleFiles]);

  const presetNames = useMemo(() => {
    const names = [...new Set([...Object.keys(PRESETS), ...Object.keys(customPresets).sort()])];
    return names.filter((name) => name.toLowerCase().includes(presetSearch.trim().toLowerCase()));
  }, [customPresets, presetSearch]);

  const setList = useMemo(() => {
    const groups = new Map<string, typeof CHARSETS>();
    for (const set of allSets(cfg)) {
      if (!groups.has(set.group)) groups.set(set.group, []);
      groups.get(set.group)?.push(set);
    }
    return [...groups.entries()].sort((a, b) => GROUP_ORDER.indexOf(a[0]) - GROUP_ORDER.indexOf(b[0]));
  }, [cfg.custom]);

  const rampItems = useMemo(() => buildRamp(cfg), [cfg.enabled, cfg.excluded, cfg.custom, cfg.dedupe, cfg.densityMode]);
  const paletteOptions = useMemo(() => [
    ...Object.keys(PALETTES).sort(),
    ...Object.keys(customPalettes).sort().map((name) => `cp:${name}`),
    "custom",
  ], [customPalettes]);

  const togglePlay = useCallback(() => {
    if (sourceRef.current?.kind === "video") {
      const video = videoRef.current;
      if (!video) return;
      if (video.paused) {
        void video.play().catch(() => {
          notify("Video playback was blocked by the browser");
          setPlaying(false);
        });
        setPlaying(true);
      } else {
        video.pause();
        setPlaying(false);
      }
      return;
    }
    setPlaying((value) => !value);
  }, [notify]);

  const seekFrame = useCallback((value: number) => {
    if (sourceRef.current?.kind === "video" && videoRef.current) {
      const video = videoRef.current;
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      if (duration) video.currentTime = clamp(value / 100, 0, 1) * duration;
      return;
    }
    setActiveFrame(clamp(value, 0, Math.max(0, framesRef.current.length - 1)));
  }, []);

  const exportPresets = useCallback(() => {
    if (!Object.keys(presetsRef.current).length) {
      notify("No saved presets to export");
      return;
    }
    downloadBlob(new Blob([JSON.stringify(presetsRef.current, null, 2)], { type: "application/json" }), "wicked-ascii-presets.json");
    notify("Presets exported");
  }, [notify]);

  const clearPresets = useCallback(() => {
    presetsRef.current = {};
    setCustomPresets({});
    try {
      localStorage.removeItem(PRESET_KEY);
      notify("Custom presets cleared");
    } catch {
      notify("Could not clear presets in this browser");
    }
  }, [notify]);

  const importPresets = useCallback(async (file?: File) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("format");
      const next = { ...presetsRef.current };
      let count = 0;
      for (const [name, value] of Object.entries(parsed)) {
        if (value && typeof value === "object" && !Array.isArray(value)) {
          next[name] = value as Record<string, unknown>;
          count++;
        }
      }
      if (!count) throw new Error("empty");
      presetsRef.current = next;
      setCustomPresets(next);
      let message = `Imported ${count} preset${count === 1 ? "" : "s"}`;
      try {
        localStorage.setItem(PRESET_KEY, JSON.stringify(next));
      } catch {
        message += " · not saved locally";
      }
      notify(message);
    } catch {
      notify("Could not read that preset file");
    }
  }, [notify]);

  const sourceThumb = useMemo(() => {
    const queued = queue.find((item) => item.active) || queue[activeFrame];
    if (queued?.thumb) return queued.thumb;
    const src = frames[activeFrame]?.src || frames[0]?.src;
    if (!src) return "";
    const maybeCanvas = src as HTMLCanvasElement;
    if (typeof maybeCanvas.toDataURL === "function") {
      try {
        return maybeCanvas.toDataURL("image/png");
      } catch {
        return "";
      }
    }
    const maybeImage = src as HTMLImageElement;
    if (typeof maybeImage.src === "string") return maybeImage.src;
    return "";
  }, [queue, activeFrame, frames]);

  const sourceDimensions = useMemo(() => {
    const src = frames[activeFrame]?.src || frames[0]?.src;
    if (!src) return "0 × 0";
    const { w, h } = srcSize(src);
    return `${w} × ${h}`;
  }, [frames, activeFrame]);

  const paletteGradient = useMemo(
    () => `linear-gradient(90deg,${paletteStopsFor(cfg, customPalettes).join(",")})`,
    [cfg.palette, cfg.paletteStops, customPalettes],
  );

  useEffect(() => {
    if (modal !== "project") return;
    setShareUrl(`${window.location.href.split("#")[0]}#s=${encodeSettings(stateData(cfg))}`);
  }, [modal, cfg]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) video.playbackRate = cfg.playbackRate;
  }, [cfg.playbackRate, source]);

  return (
    <AppShell title="ASCII Studio" className="ascii-shell" showNav>
          <div className="wa17" data-theme={cfg.theme}>
        <a className="skip" href="#preview">Skip to preview</a>
        <div className={`app${cfg.focus ? " focus" : ""}`}>
          <header className="topbar">
            <div className="brand">
              <span className="logo">A</span>
              <span>Wicked ASCII <small>studio</small></span>
              <span className="vtag">v1.7</span>
            </div>
            <div className="q-group" style={{ marginLeft: 10 }}>
              <button className="qbtn" type="button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!historyState.undo} onClick={undo}>↶</button>
              <button className="qbtn" type="button" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!historyState.redo} onClick={redo}>↷</button>
              <button className="qbtn" type="button" title="Randomize look (R)" aria-label="Randomize look" onClick={randomizeLook}>🎲</button>
              <button className="qbtn" type="button" title="Project: save, load or share (P)" aria-label="Project menu" onClick={() => setModal("project")}>💾</button>
              <button className="qbtn" type="button" title="Copy a shareable settings link (L)" aria-label="Copy share link" onClick={() => void copyShareLink()}>🔗</button>
              <button className="qbtn" type="button" title="Manage colour palettes" aria-label="Manage palettes" onClick={() => setModal("palettes")}>🎨</button>
              <button className="qbtn" type="button" title="Change theme (T)" aria-label="Change theme" onClick={cycleTheme}>◐</button>
              <button className="qbtn" type="button" title="Shortcuts & help (?)" aria-label="Help" onClick={() => setModal("help")}>?</button>
              <button className={`qbtn${cfg.focus ? " on" : ""}`} type="button" title="Focus mode (F)" aria-label="Focus mode" onClick={toggleFocus}>⛶</button>
            </div>
            <div className="top-spacer" />
            <span className="pill"><span className="dot" /> <span>{source?.name || "no source"}</span></span>
            <span className="pill">ramp <b>{stats.ramp}</b></span>
            <span className="pill">grid <b>{stats.grid}</b></span>
          </header>

          <aside className="sidebar">
            <Panel title="Source" badge={source ? source.kind : "empty"}>
              <button
                type="button"
                className={`drop${dropHot ? " hot" : ""}`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(event) => { event.preventDefault(); setDropHot(true); }}
                onDragLeave={() => setDropHot(false)}
                onDrop={onDrop}
              >
                <div className="big">🖼️</div>
                <div className="t">Drop an image, click to browse</div>
                <div className="s">or paste with Ctrl+V · PNG · JPG · WEBP · GIF · TXT</div>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                hidden
                accept="image/*,.txt,text/plain"
                onChange={(event) => {
                  handleFiles(Array.from(event.target.files || []));
                  event.target.value = "";
                }}
              />
              <input
                ref={videoInputRef}
                type="file"
                hidden
                accept="video/*"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) loadVideo(file);
                  event.target.value = "";
                }}
              />
              <input
                ref={textInputRef}
                type="file"
                hidden
                accept=".txt,text/plain"
                onChange={(event) => {
                  void loadTextFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              {source?.kind === "image" && sourceThumb && (
                <div className="thumb-row">
                  <img className="thumb" src={sourceThumb} alt="" />
                  <div className="thumb-meta">
                    <div className="n">{source.name}</div>
                    <div className="d">{sourceDimensions}</div>
                  </div>
                </div>
              )}
              <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                <button className="mini" type="button" style={{ flex: 1 }} onClick={loadDemo}>✨ Load demo</button>
                <button className="mini" type="button" style={{ flex: 1 }} title="Load a video and convert it to live ASCII art; export as WebM" onClick={() => videoInputRef.current?.click()}>🎬 Video → ASCII</button>
                <button className="mini" type="button" style={{ flex: 1 }} onClick={() => textInputRef.current?.click()}>TXT</button>
                <button className="mini" type="button" style={{ flex: 1 }} onClick={clearAll}>Clear</button>
              </div>

              <details className="adjust">
                <summary>Adjust source · crop / rotate / flip</summary>
                <div className="xform">
                  <button className="mini" type="button" title="Rotate 90° left" onClick={() => patch({ transform: { ...cfg.transform, rot: cfg.transform.rot - 90 } })}>↺ Left</button>
                  <button className="mini" type="button" title="Rotate 90° right" onClick={() => patch({ transform: { ...cfg.transform, rot: cfg.transform.rot + 90 } })}>↻ Right</button>
                  <button className="mini" type="button" title="Flip horizontally" onClick={() => patch({ transform: { ...cfg.transform, flipH: !cfg.transform.flipH } })}>⇋ H</button>
                  <button className="mini" type="button" title="Flip vertically" onClick={() => patch({ transform: { ...cfg.transform, flipV: !cfg.transform.flipV } })}>⇅ V</button>
                </div>
                <Slider label="Crop left" value={cfg.transform.cropL} min={0} max={45} format={(v) => `${v}%`} onChange={(v) => patch({ transform: { ...cfg.transform, cropL: v } })} />
                <Slider label="Crop right" value={cfg.transform.cropR} min={0} max={45} format={(v) => `${v}%`} onChange={(v) => patch({ transform: { ...cfg.transform, cropR: v } })} />
                <Slider label="Crop top" value={cfg.transform.cropT} min={0} max={45} format={(v) => `${v}%`} onChange={(v) => patch({ transform: { ...cfg.transform, cropT: v } })} />
                <Slider label="Crop bottom" value={cfg.transform.cropB} min={0} max={45} format={(v) => `${v}%`} onChange={(v) => patch({ transform: { ...cfg.transform, cropB: v } })} />
                <div className="row">
                  <label htmlFor="fitMode">Canvas fit</label>
                  <select id="fitMode" style={{ width: 126 }} value={cfg.fit} onChange={(event) => patch({ fit: event.target.value })}>
                    <option value="contain">Contain</option>
                    <option value="cover">Cover</option>
                    <option value="stretch">Stretch</option>
                  </select>
                </div>
                <button className="mini wide" type="button" onClick={() => patch({ transform: { rot: 0, flipH: false, flipV: false, cropL: 0, cropR: 0, cropT: 0, cropB: 0 } })}>Reset adjustments</button>
              </details>

              <div className={`queue-strip${queue.length ? " on" : ""}`}>
                <div className="queue-meta">
                  <span>{queue.length} image{queue.length === 1 ? "" : "s"} queued</span>
                  <span>
                    <button className="mini" type="button" onClick={() => void exportGallery()}>Gallery</button>{" "}
                    <button className="mini" type="button" onClick={clearAll}>Clear</button>
                  </span>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", width: "100%" }}>
                  {queue.map((item, index) => (
                    <button
                      className={`qthumb${item.active ? " active" : ""}`}
                      type="button"
                      key={`${item.name}-${index}`}
                      title={item.name}
                      onClick={() => selectQueueItem(index)}
                    >
                      <img src={item.thumb} alt={item.name} />
                    </button>
                  ))}
                </div>
              </div>
            </Panel>

            <Panel title="Animation" badge={frames.length > 1 ? `${frames.length} frames` : "still"}>
              <div className="row" style={{ marginBottom: 10 }}>
                <label>Source frames</label>
                <span className="val">{frames.length || 1}</span>
              </div>
              <div className="group-label" style={{ marginTop: 0 }}>Motion from a still image</div>
              <select style={{ marginBottom: 10 }} value={cfg.motionEffect} onChange={(event) => patch({ motionEffect: event.target.value })}>
                <option value="none">None</option>
                <option value="pan">Pan / orbit</option>
                <option value="zoom">Zoom breathing</option>
                <option value="pulse">Pulse</option>
                <option value="rotate">Slow rotate</option>
                <option value="wave">Wave ripple</option>
              </select>
              <Slider label="Frames" value={cfg.motionFrames} min={4} max={72} onChange={(v) => patch({ motionFrames: v })} />
              <Slider label="Amount" value={Math.round(cfg.motionAmount * 100)} min={0} max={100} format={(v) => (v / 100).toFixed(2)} onChange={(v) => patch({ motionAmount: v / 100 })} />
              <Slider label="Frame delay" value={cfg.motionDelay} min={30} max={300} format={(v) => `${v}ms`} onChange={(v) => patch({ motionDelay: v })} />
              <button className="mini wide" type="button" disabled={!source} onClick={buildMotionLoop}>▶ Build motion loop</button>
              <div className="motion-note">
                Generates a looping animation from the current image. Load a <b>GIF / animated WebP</b> to edit its real frames instead.
              </div>
              <div className="group-label" style={{ marginTop: 14 }}>GIF export</div>
              <div className="row">
                <label htmlFor="gifWidth">Output width</label>
                <select id="gifWidth" style={{ width: 104 }} value={cfg.gifWidth} onChange={(event) => patch({ gifWidth: event.target.value })}>
                  <option value="480">480 px</option>
                  <option value="720">720 px</option>
                  <option value="1080">1080 px</option>
                  <option value="1440">1440 px</option>
                </select>
              </div>
              <div className="motion-note">Exports the current frame loop as a real animated GIF, processed locally in the browser.</div>
            </Panel>

            <Panel title="Render">
              <div className="group-label" style={{ marginTop: 0 }}>Presets</div>
              <div className="search">
                <input type="text" value={presetSearch} placeholder="Find a preset…" spellCheck={false} aria-label="Find a preset" onChange={(event) => setPresetSearch(event.target.value)} />
              </div>
              <div className="chipbar" style={{ marginBottom: 14 }}>
                {presetNames.map((name) => (
                  <button className="mini" type="button" key={name} onClick={() => applyPreset(name)}>{name.replace(/-/g, " ")}</button>
                ))}
                {!presetNames.length && <span style={{ font: "11px var(--mono)", color: "var(--dim)" }}>No preset matches that search</span>}
              </div>
              <div className="chipbar" style={{ marginBottom: 14 }}>
                <button className="mini" type="button" title="Save current settings as a preset" onClick={() => setModal("presets")}>+ Save preset</button>
                <button className="mini" type="button" title="Apply, export or import saved presets" onClick={() => setModal("presets")}>Manage</button>
                <button className="mini" type="button" title="Create and share named colour palettes" onClick={() => setModal("palettes")}>Palettes</button>
              </div>

              <div className="group-label" style={{ marginTop: 0 }}>Quality</div>
              <div className="chipbar" style={{ marginBottom: 14 }}>
                <button className="mini" type="button" title="Fast preview, lighter detail" onClick={() => patch({ width: 80, supersample: 1, dither: "bayer4", sharpness: 15 })}>Draft</button>
                <button className="mini" type="button" title="Balanced detail and speed" onClick={() => patch({ width: 110, supersample: 2, dither: "floyd", sharpness: 25, contrast: 1.15 })}>Balanced</button>
                <button className="mini" type="button" title="Highest detail, slower render" onClick={() => patch({ width: 150, supersample: 3, dither: "floyd", sharpness: 45, contrast: 1.2 })}>Fine</button>
                <button className="mini" type="button" title="Restore recommended quality settings" onClick={() => patch({ ...DEFAULT_STATE })}>Reset</button>
              </div>

              <div className="group-label">Quick styles</div>
              <div className="chipbar" style={{ marginBottom: 14 }}>
                <button className="mini" type="button" title="Crisp black and white newsprint" onClick={() => patch({ enabled: ["fine"], dither: "sierra", colorMode: "off", invert: false, contrast: 1.3, posterize: 0, sharpness: 30, edgeMode: false })}>Newsprint</button>
                <button className="mini" type="button" title="Classic terminal look" onClick={() => patch({ enabled: ["classic"], dither: "bayer4", colorMode: "off", fg: "#33ff66", bg: "#020604", contrast: 1.2, posterize: 0 })}>Terminal</button>
                <button className="mini" type="button" title="Dense photographic detail" onClick={() => patch({ enabled: ["dense"], dither: "stucki", colorMode: "off", contrast: 1.25, sharpness: 40, supersample: 3, posterize: 0 })}>Photo</button>
                <button className="mini" type="button" title="Neon poster colours" onClick={() => patch({ enabled: ["blocks", "classic"], dither: "floyd", colorMode: "truecolor", colorSource: "palette", palette: "neon", contrast: 1.3, posterize: 6 })}>Neon poster</button>
                <button className="mini" type="button" title="Blueprint style" onClick={() => patch({ enabled: ["braille"], dither: "bayer8", colorMode: "truecolor", colorSource: "palette", palette: "ice", invert: true, contrast: 1.4, posterize: 8 })}>Blueprint</button>
                <button className="mini" type="button" title="Minimal high-contrast poster" onClick={() => patch({ enabled: ["minimal"], dither: "burkes", colorMode: "off", contrast: 1.6, posterize: 4, sharpness: 20 })}>Minimal</button>
              </div>

              <Slider label="Columns" value={cfg.width} min={16} max={320} onChange={(v) => patch({ width: v })} />
              <Slider label="Char aspect" value={Math.round(cfg.cellAspect * 100)} min={30} max={100} format={(v) => (v / 100).toFixed(2)} onChange={(v) => patch({ cellAspect: v / 100 })} />
              <Slider label="Brightness" value={Math.round(cfg.brightness * 100)} min={-60} max={60} onChange={(v) => patch({ brightness: v / 100 })} />
              <Slider label="Contrast" value={Math.round(cfg.contrast * 100)} min={20} max={250} format={(v) => (v / 100).toFixed(2)} onChange={(v) => patch({ contrast: v / 100 })} />
              <Slider label="Gamma" value={Math.round(cfg.gamma * 100)} min={30} max={250} format={(v) => (v / 100).toFixed(2)} onChange={(v) => patch({ gamma: v / 100 })} />

              <div className="group-label" style={{ marginTop: 14 }}>Quality boost</div>
              <Slider label="Posterize levels" value={cfg.posterize} min={0} max={16} format={(v) => (v < 2 ? "off" : String(v))} onChange={(v) => patch({ posterize: v })} />
              <Slider label="Sharpness / detail" value={cfg.sharpness} min={0} max={100} onChange={(v) => patch({ sharpness: v })} />
              <div className="row">
                <label htmlFor="supersample">Super-sampling</label>
                <select id="supersample" style={{ width: 126 }} value={cfg.supersample} onChange={(event) => patch({ supersample: Number(event.target.value) })}>
                  <option value={1}>1× fast</option>
                  <option value={2}>2× crisp</option>
                  <option value={3}>3× finest</option>
                </select>
              </div>
              <div className="row">
                <label>Auto levels</label>
                <Check label="" checked={cfg.autoLevels} onChange={(v) => patch({ autoLevels: v })} />
              </div>
              <div className="row">
                <label htmlFor="densityMode">Glyph density</label>
                <select id="densityMode" style={{ width: 126 }} value={cfg.densityMode} onChange={(event) => patch({ densityMode: event.target.value })}>
                  <option value="manual">Ordered (stable)</option>
                  <option value="measured">Measured (client)</option>
                </select>
              </div>
              <div className="field-note">
                Ordered keeps the ramp consistent on first load. Measured sorts glyphs by real ink coverage for finer tonality, but is applied after load. Sharpness restores detail lost when downscaling.
              </div>

              <div className="group-label">Dithering</div>
              <select style={{ marginBottom: 10 }} value={cfg.dither} onChange={(event) => patch({ dither: event.target.value })}>
                <option value="none">None (clean)</option>
                <option value="floyd">Floyd–Steinberg</option>
                <option value="atkinson">Atkinson</option>
                <option value="sierra">Sierra (smooth)</option>
                <option value="burkes">Burkes (soft)</option>
                <option value="stucki">Stucki (sharp)</option>
                <option value="bayer4">Ordered 4×4</option>
                <option value="bayer8">Ordered 8×8</option>
                <option value="noise">Random noise</option>
              </select>

              <div className="group-label">Pattern mapping</div>
              <select style={{ marginBottom: 10 }} value={cfg.pattern} onChange={(event) => patch({ pattern: event.target.value })}>
                <option value="smooth">Smooth density ramp</option>
                <option value="weave">Weave / checker</option>
                <option value="scanline">Scanlines</option>
                <option value="diagonal">Diagonal drift</option>
                <option value="ripple">Radial ripple</option>
                <option value="grain">Film grain</option>
              </select>
              <Slider label="Pattern strength" value={Math.round(cfg.patternStrength * 100)} min={0} max={200} format={(v) => `${v}%`} onChange={(v) => patch({ patternStrength: v / 100 })} />

              <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
                <Check label="Invert (light background)" checked={cfg.invert} onChange={(v) => patch({ invert: v })} />
                <Check label="Reverse character ramp" checked={cfg.reverseRamp} onChange={(v) => patch({ reverseRamp: v })} />
                <Check label="Edge detail boost" checked={cfg.edgeMode} onChange={(v) => patch({ edgeMode: v })} />
              </div>
            </Panel>

            <Panel title="Character palette" badge={`${cfg.enabled.length} set${cfg.enabled.length === 1 ? "" : "s"}`}>
              {setList.map(([group, sets]) => (
                <div key={group}>
                  <div className="group-label" style={{ marginTop: 0 }}>{group}</div>
                  <div className="sets" role="group" aria-label={`${group} character sets`}>
                    {sets.map((set) => (
                      <button
                        className={`set${cfg.enabled.includes(set.id) ? " on" : ""}`}
                        type="button"
                        key={set.id}
                        aria-pressed={cfg.enabled.includes(set.id)}
                        onClick={() => patch({
                          enabled: cfg.enabled.includes(set.id)
                            ? cfg.enabled.filter((id) => id !== set.id)
                            : [...cfg.enabled, set.id],
                        })}
                      >
                        <div className="nm">{set.name}</div>
                        <div className="pv">{Array.from(set.chars).slice(0, 18).join("")}</div>
                        <div className="ct">{Array.from(set.chars).length}</div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="group-label" style={{ marginTop: 14 }}>Custom characters</div>
              <input type="text" value={cfg.custom} placeholder="e.g.  .·:*#@  or  🌑🌓🌕" spellCheck={false} aria-label="Custom characters" onChange={(event) => patch({ custom: event.target.value })} />
              <div className="group-label" style={{ marginTop: 14 }}>Your ramp</div>
              <div className="chipbar">
                <button className="mini" type="button" onClick={() => patch({ enabled: allSets(cfg).map((set) => set.id) })}>All</button>
                <button className="mini" type="button" onClick={() => patch({ enabled: [] })}>None</button>
                <button className="mini" type="button" onClick={() => patch({
                  enabled: allSets(cfg).map((set) => set.id).filter((id) => !cfg.enabled.includes(id)),
                })}>Invert</button>
                <button className="mini" type="button" onClick={() => patch({ dedupe: !cfg.dedupe })}>Dedupe {cfg.dedupe ? "✓" : ""}</button>
              </div>
              <div className="chips" role="group" aria-label="Character ramp">
                {rampItems.map((item) => (
                  <button
                    className={`chip${cfg.excluded.includes(item.key) ? " off" : ""}`}
                    type="button"
                    key={item.key}
                    title={`${item.set} · ${item.ch === " " ? "space" : item.ch}`}
                    aria-pressed={!cfg.excluded.includes(item.key)}
                    onClick={() => patch({
                      excluded: cfg.excluded.includes(item.key)
                        ? cfg.excluded.filter((key) => key !== item.key)
                        : [...cfg.excluded, item.key],
                    })}
                  >
                    {item.ch === " " ? "␠" : item.ch}
                  </button>
                ))}
                {!rampItems.length && <span style={{ font: "11px var(--mono)", color: "var(--dim)" }}>Turn on a character set to build a ramp.</span>}
              </div>
              <div className="chips-note">Ordered dark → light. Click a character to toggle it on or off.</div>
            </Panel>

            <Panel title="Color">
              <div className="group-label" style={{ marginTop: 0 }}>Colors from</div>
              <select style={{ marginBottom: 8 }} value={cfg.colorSource} onChange={(event) => patch({ colorSource: event.target.value })}>
                <option value="original">Original image</option>
                <option value="palette">Palette ramp (multi-color)</option>
                <option value="set">One color per character set</option>
                <option value="rainbow">Rainbow sweep</option>
                <option value="duotone">Duotone (2 colors)</option>
                <option value="split-tone">Split-tone (cool / warm)</option>
                <option value="edge-glow">Edge glow (neon)</option>
                <option value="gradient">Custom gradient</option>
                <option value="mono">Foreground color</option>
              </select>

              {cfg.colorSource === "palette" && (
                <div id="paletteRow">
                  <div className="group-label">Palette</div>
                  <select style={{ marginBottom: 8 }} value={cfg.palette} onChange={(event) => patch({ palette: event.target.value })}>
                    {paletteOptions.map((id) => (
                      <option value={id} key={id}>{id.startsWith("cp:") ? id.slice(3) : id === "custom" ? "Custom stops…" : id.charAt(0).toUpperCase() + id.slice(1)}</option>
                    ))}
                  </select>
                  {cfg.palette === "custom" && (
                    <div style={{ marginBottom: 8 }}>
                      <div className="group-label">Custom stops (hex, dark → light)</div>
                      <input type="text" value={cfg.paletteStops} spellCheck={false} aria-label="Custom palette stops" onChange={(event) => patch({ paletteStops: event.target.value })} />
                    </div>
                  )}
                  <div className="palette-preview" style={{ background: paletteGradient }} />
                </div>
              )}

              {cfg.colorSource === "duotone" && (
                <div id="duoRow">
                  <div className="group-label">Duotone colors</div>
                  <div className="row"><label htmlFor="duoDark">Shadow</label><input id="duoDark" type="color" value={cfg.duoDark} onChange={(event) => patch({ duoDark: event.target.value })} /></div>
                  <div className="row"><label htmlFor="duoLight">Highlight</label><input id="duoLight" type="color" value={cfg.duoLight} onChange={(event) => patch({ duoLight: event.target.value })} /></div>
                  <div className="palette-preview" style={{ background: `linear-gradient(90deg,${cfg.duoDark},${cfg.duoLight})` }} />
                </div>
              )}

              {cfg.colorSource === "split-tone" && (
                <div id="splitRow">
                  <div className="group-label">Split-tone colors</div>
                  <div className="row"><label htmlFor="splitShadow">Shadows</label><input id="splitShadow" type="color" value={cfg.splitShadow} onChange={(event) => patch({ splitShadow: event.target.value })} /></div>
                  <div className="row"><label htmlFor="splitHighlight">Highlights</label><input id="splitHighlight" type="color" value={cfg.splitHighlight} onChange={(event) => patch({ splitHighlight: event.target.value })} /></div>
                  <div className="palette-preview" style={{ background: `linear-gradient(90deg,${cfg.splitShadow},#808080,${cfg.splitHighlight})` }} />
                </div>
              )}

              {cfg.colorSource === "edge-glow" && (
                <div id="glowRow">
                  <div className="group-label">Glow color</div>
                  <div className="row"><label htmlFor="glowColor">Edge glow</label><input id="glowColor" type="color" value={cfg.glowColor} onChange={(event) => patch({ glowColor: event.target.value })} /></div>
                  <div className="palette-preview" style={{ background: `linear-gradient(90deg,#000000,${cfg.glowColor})` }} />
                </div>
              )}

              {cfg.colorSource === "gradient" && (
                <div>
                  <div className="group-label">Custom gradient</div>
                  <div className="row"><label htmlFor="gradStart">Start</label><input id="gradStart" type="color" value={cfg.gradientStart} onChange={(event) => patch({ gradientStart: event.target.value })} /></div>
                  <div className="row"><label htmlFor="gradEnd">End</label><input id="gradEnd" type="color" value={cfg.gradientEnd} onChange={(event) => patch({ gradientEnd: event.target.value })} /></div>
                  <div className="palette-preview" style={{ background: `linear-gradient(90deg,${cfg.gradientStart},${cfg.gradientEnd})` }} />
                </div>
              )}

              <Slider label="Hue shift" value={cfg.hue} min={0} max={360} format={(v) => `${v}°`} onChange={(v) => patch({ hue: v })} />
              <div className="group-label" style={{ marginTop: 12 }}>Output encoding</div>
              <select style={{ marginBottom: 10 }} value={cfg.colorMode} onChange={(event) => patch({ colorMode: event.target.value })}>
                <option value="off">Monochrome</option>
                <option value="ansi16">ANSI 16 colors</option>
                <option value="ansi256">ANSI 256 colors</option>
                <option value="truecolor">Truecolor (24-bit)</option>
                <option value="html">HTML inline spans</option>
              </select>
              <div className="row"><label htmlFor="bgColor">HTML background</label><input id="bgColor" type="color" value={cfg.bg} onChange={(event) => patch({ bg: event.target.value })} /></div>
              <div className="row"><label htmlFor="fgColor">Foreground</label><input id="fgColor" type="color" value={cfg.fg} onChange={(event) => patch({ fg: event.target.value })} /></div>
              <div style={{ marginTop: 8 }}><Check label="Boost saturation" checked={cfg.saturate} onChange={(v) => patch({ saturate: v })} /></div>
            </Panel>

            <Panel title="Text overlay">
              <div className="group-label" style={{ marginTop: 0 }}>Overlay text</div>
              <input type="text" value={cfg.overlayText} placeholder="Appears on the preview and exports" spellCheck={false} aria-label="Overlay text" onChange={(event) => patch({ overlayText: event.target.value })} />
              <div className="row" style={{ marginTop: 10 }}>
                <label htmlFor="overlayMode">Motion</label>
                <select id="overlayMode" style={{ width: 126 }} value={cfg.overlayMode} onChange={(event) => patch({ overlayMode: event.target.value })}>
                  <option value="static">Static</option>
                  <option value="pulse">Pulse</option>
                  <option value="scroll">Scroll</option>
                </select>
              </div>
              <div className="row"><label htmlFor="overlayColor">Color</label><input id="overlayColor" type="color" value={cfg.overlayColor} onChange={(event) => patch({ overlayColor: event.target.value })} /></div>
              <div className="field-note">Overlay text is drawn locally onto the canvas preview and image exports.</div>
            </Panel>

          </aside>

          <main className="stage">
            <div className="stage-bar">
              <div className="tabs" role="tablist" aria-label="Output format">
                {[
                  ["text", "Text"], ["ansi", "ANSI"], ["html", "HTML"], ["python", "Python"],
                  ["js", "JS"], ["json", "JSON"], ["svg", "SVG"], ["markdown", "MD"],
                ].map(([id, label]) => (
                  <button className={cfg.format === id ? "on" : ""} type="button" key={id} data-fmt={id} role="tab" aria-selected={cfg.format === id} onClick={() => patch({ format: id })}>{label}</button>
                ))}
              </div>
              <div className="sp" />
              <span className="stat"><b>{stats.chars.toLocaleString()}</b> chars · {cfg.colorMode}</span>
              <button className={`mini tgl${cfg.compare ? " on" : ""}`} type="button" title="Compare output with the original" onClick={toggleCompare}>Compare</button>
              <button className="mini" type="button" title="Fullscreen preview" onClick={() => void toggleFullscreen()}>Fullscreen</button>
              <button className="mini" type="button" title="Fit preview to the panel" onClick={fitPreview}>Fit</button>
              <div style={{ display: "flex", alignItems: "center", gap: 6, width: 120 }}>
                <span style={{ font: "11px var(--mono)", color: "var(--dim)" }}>A</span>
                <input type="range" min={4} max={26} value={cfg.fontSize} aria-label="Preview font size" style={{ width: 80 }} onChange={(event) => patch({ fontSize: Number(event.target.value) })} />
              </div>
            </div>

            <div className={`anim-bar${playing || frames.length > 1 || source?.kind === "video" ? " on" : ""}`}>
              <button className="play" type="button" title="Play / pause" aria-label={playing ? "Pause" : "Play"} onClick={togglePlay}>{playing ? "❚❚" : "▶"}</button>
              <input
                type="range"
                min={0}
                max={source?.kind === "video" ? 100 : Math.max(0, frames.length - 1)}
                value={source?.kind === "video"
                  ? (videoDuration ? Math.round((videoTime / videoDuration) * 100) : 0)
                  : activeFrame}
                aria-label="Frame position"
                onChange={(event) => seekFrame(Number(event.target.value))}
              />
              <span className="lbl">
                {source?.kind === "video"
                  ? `${videoTime.toFixed(1)}s / ${videoDuration ? videoDuration.toFixed(1) : "—"}s`
                  : `${activeFrame + 1} / ${Math.max(1, frames.length)}`}
              </span>
              <span className="sep" />
              <span className="lbl">speed</span>
              <input type="range" className="speed" min={25} max={400} value={Math.round(cfg.speed * 100)} aria-label="Playback speed" onChange={(event) => patch({ speed: Number(event.target.value) / 100 })} />
              <span className="lbl"><b>{cfg.speed.toFixed(2)}×</b></span>
              <span className="sep" />
              <input type="range" className="speed" min={25} max={200} value={Math.round(cfg.playbackRate * 100)} aria-label="Video playback rate" onChange={(event) => patch({ playbackRate: Number(event.target.value) / 100 })} />
              <span className="lbl"><b>{cfg.playbackRate.toFixed(2)}×</b></span>
            </div>

            <video
              ref={videoRef}
              src={source?.kind === "video" ? source.url : undefined}
              muted
              playsInline
              preload="metadata"
              style={{ display: "none" }}
              onLoadedMetadata={(event) => {
                const duration = event.currentTarget.duration;
                setVideoDuration(Number.isFinite(duration) ? duration : 0);
                event.currentTarget.playbackRate = cfg.playbackRate;
              }}
              onTimeUpdate={(event) => setVideoTime(event.currentTarget.currentTime)}
              onEnded={() => setPlaying(false)}
            />

            <div
              ref={previewWrapRef}
              id="previewWrap"
              className={`preview-wrap${cfg.compare ? " split" : ""}`}
              onDragOver={(event) => { event.preventDefault(); setDropHot(true); }}
              onDragLeave={() => setDropHot(false)}
              onDrop={onDrop}
            >
              <div className="source-pane">{compareSrc && <img src={compareSrc} alt="Original source" />}</div>
              {!hasText && !editingText && (
                <div className="empty" id="emptyState">
                  <div className="ico">▚▞</div>
                  <h2>Drop an image to begin</h2>
                  <p>
                    Mix {CHARSETS.length} character sets, paint with palette / per-set / rainbow color,
                    then output text, ANSI, HTML, Python, JS, JSON, SVG or GIF.
                  </p>
                  <div className="start-row">
                    <button className="mini" type="button" onClick={() => applyPreset("terminal")}>Terminal</button>
                    <button className="mini" type="button" onClick={() => applyPreset("neon")}>Neon</button>
                    <button className="mini" type="button" onClick={() => applyPreset("ultra")}>Ultra</button>
                    <button className="mini" type="button" onClick={() => applyPreset("matrix")}>Matrix</button>
                    <button className="mini" type="button" onClick={loadDemo}>Demo</button>
                  </div>
                </div>
              )}
              {editingText && (
                <div className="asciiTextEditor">
                  <div><strong>Editable ASCII text</strong><span>{editedAscii.length.toLocaleString()} chars · local only</span></div>
                  <textarea value={editedAscii} spellCheck={false} aria-label="Editable ASCII text" onChange={(event) => setEditedAscii(event.target.value)} />
                  <button className="btn" type="button" onClick={toggleTextEdit}>{source ? "Regenerate from source" : "Done editing"}</button>
                </div>
              )}
              {hasText && !editingText && (
                previewHtml
                  ? <pre id="preview" dangerouslySetInnerHTML={{ __html: previewHtml }} />
                  : <pre id="preview">{previewText}</pre>
              )}
              {cfg.overlayText && <div className="overlay-text" style={{ color: cfg.overlayColor }}>{cfg.overlayText}</div>}
              <canvas ref={liveCanvasRef} style={{ display: "none" }} />
            </div>

            <div className="stage-foot">
              <button className="btn primary" type="button" disabled={!hasText} onClick={() => void copyOutput()}>{copied ? "✓ Copied" : "⧉ Copy output"}</button>
              <button className="btn" type="button" disabled={!hasText} onClick={downloadCurrent}>↓ Download</button>
              <button className="btn icon" type="button" disabled={!hasText} title="Export the art as a PNG image" aria-label="Export PNG" onClick={exportPng}>▣ PNG</button>
              <button className="btn icon" type="button" disabled={!hasText} title="Export scalable vector text as SVG" aria-label="Export SVG" onClick={exportSvg}>⌗ SVG</button>
              <button className="btn icon" type="button" disabled={!hasText} title="Export a 1920×1080 wallpaper" aria-label="Export HD wallpaper" onClick={() => exportWallpaper(1920, 1080)}>▣ HD</button>
              <button className="btn icon" type="button" disabled={!hasText} title="Export a 3840×2160 wallpaper" aria-label="Export 4K wallpaper" onClick={() => exportWallpaper(3840, 2160)}>▣ 4K</button>
              <button className="btn icon" type="button" disabled={!queue.length} title="Export all queued images as one HTML gallery" aria-label="Export gallery" onClick={() => void exportGallery()}>▤ Gallery</button>
              <button className="btn rec" type="button" disabled={busy || (!editingText && !frames.length && source?.kind !== "video")} onClick={() => void exportGif()}>{busy ? "Rendering GIF…" : "⏺ Export GIF"}</button>
              <button className="btn rec" type="button" disabled={!hasText} onClick={exportWebm}>{recording ? "■ Stop video" : "⏺ WebM"}</button>
              <button className="btn" type="button" disabled={!hasText && !editingText} onClick={toggleTextEdit}>{editingText ? "Done editing" : "✎ Edit text"}</button>
              <button className="btn" type="button" disabled={!hasText||(cfg.format!=="html"&&cfg.format!=="svg")} title={cfg.format==="html"||cfg.format==="svg"?"Open the exported file in a new tab":"Available for HTML and SVG output"} onClick={openOutput}>↗ Open</button>
              <span className="hint">Local processing · no AI key</span>
            </div>
            <div className="status-line" role="status">{status}</div>
          </main>
        </div>
        <div className={`toast${toastText ? " show" : ""}`} role="status">{toastText}</div>

        <div
          className={`modal-back${modal ? " on" : ""}`}
          onClick={(event) => { if (event.target === event.currentTarget) setModal(""); }}
        >
          <div className="modal" role="dialog" aria-modal="true" aria-label={modal || "Dialog"}>
            <button className="x" type="button" title="Close" aria-label="Close dialog" onClick={() => setModal("")}>×</button>
            <div id="modalBody">
              {modal === "help" && (
                <>
                  <h2>Shortcuts & tips</h2>
                  <p className="sub">Everything works offline. Drag several images at once to build a gallery.</p>
                  <div className="keys">
                    {[
                      ["Ctrl / Cmd + O", "Open an image"],
                      ["Ctrl / Cmd + S", "Download current output"],
                      ["Ctrl / Cmd + C", "Copy output"],
                      ["Ctrl / Cmd + Z", "Undo last change"],
                      ["Ctrl / Cmd + Y", "Redo last change"],
                      ["R", "Randomize the look"],
                      ["T", "Cycle studio theme"],
                      ["F", "Focus mode (hide controls)"],
                      ["C", "Compare with the original"],
                      ["P", "Project save / load / share"],
                      ["L", "Copy a shareable settings link"],
                      ["[ / ]", "Smaller / larger columns"],
                      ["?", "Show this help"],
                      ["Esc", "Close a dialog or focus mode"],
                    ].map(([key, description]) => (
                      <div key={key} style={{ display: "contents" }}>
                        <kbd>{key}</kbd><span>{description}</span>
                      </div>
                    ))}
                  </div>
                  <div className="actions"><button className="btn primary" type="button" onClick={() => setModal("")}>Got it</button></div>
                </>
              )}

              {modal === "project" && (
                <>
                  <h2>Project & sharing</h2>
                  <p className="sub">Save every setting as a small JSON file that reopens in this app, or copy a link that restores this exact look.</p>
                  <div className="actions">
                    <button className="btn primary" type="button" onClick={saveProject}>Save project (.json)</button>
                    <button className="btn" type="button" onClick={() => projectInputRef.current?.click()}>Load project…</button>
                    <button className="btn" type="button" onClick={() => void copyShareLink()}>Copy share link</button>
                  </div>
                  <input
                    ref={projectInputRef}
                    type="file"
                    hidden
                    accept=".json,application/json"
                    onChange={(event) => {
                      void loadProjectFile(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                  <input className="share-box" type="text" readOnly value={shareUrl} aria-label="Shareable settings link" />
                  <p className="sub" style={{ marginTop: 14 }}>Projects include custom presets, palettes and rasterized source frames, so saved work reopens without the original files.</p>
                </>
              )}

              {modal === "palettes" && (
                <>
                  <h2>Palette manager</h2>
                  <p className="sub">Name a gradient once and it appears in the Palette menu alongside the 28 built-ins. JSON and GIMP .gpl files are supported.</p>
                  {Object.keys(customPalettes).sort().length ? (
                    Object.keys(customPalettes).sort().map((name) => (
                      <div className="row" key={name}>
                        <span>{name} · {customPalettes[name].length} stops</span>
                        <span>
                          <button className="mini" type="button" onClick={() => { applyPalette(name); setModal(""); }}>Apply</button>{" "}
                          <button className="mini" type="button" onClick={() => deletePalette(name)}>Delete</button>
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="sub">No custom palettes yet. Save the current gradient to create one.</p>
                  )}
                  <input type="text" value={modalName} placeholder="Palette name" aria-label="Palette name" onChange={(event) => setModalName(event.target.value)} />
                  <div className="actions">
                    <button className="btn primary" type="button" onClick={() => { savePalette(modalName); setModalName(""); }}>Save current stops</button>
                    <button className="btn" type="button" onClick={exportPalettes}>Export JSON</button>
                    <button className="btn" type="button" onClick={() => paletteInputRef.current?.click()}>Import…</button>
                    <button className="btn" type="button" onClick={() => setModal("")}>Done</button>
                  </div>
                  <input
                    ref={paletteInputRef}
                    type="file"
                    hidden
                    accept=".json,.gpl,application/json,text/plain"
                    onChange={(event) => {
                      void importPalettes(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                </>
              )}

              {modal === "presets" && (
                <>
                  <h2>Preset manager</h2>
                  <p className="sub">Saved looks stay in this browser. Export JSON to back them up or move them to another machine.</p>
                  {Object.keys(customPresets).sort().length ? (
                    Object.keys(customPresets).sort().map((name) => (
                      <div className="row" key={name}>
                        <span>{name}</span>
                        <span>
                          <button className="mini" type="button" onClick={() => { applyPreset(name); setModal(""); }}>Apply</button>{" "}
                          <button className="mini" type="button" onClick={() => deletePreset(name)}>Delete</button>
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="sub">No custom presets yet — use “Save preset” in the Render panel.</p>
                  )}
                  <input type="text" value={modalName} placeholder="Preset name" aria-label="Preset name" onChange={(event) => setModalName(event.target.value)} />
                  <div className="actions">
                    <button className="btn primary" type="button" onClick={() => { savePreset(modalName); setModalName(""); }}>Save current look</button>
                    <button className="btn" type="button" onClick={exportPresets}>Export JSON</button>
                    <button className="btn" type="button" onClick={() => presetInputRef.current?.click()}>Import JSON</button>
                    <button className="btn" type="button" onClick={clearPresets}>Delete all</button>
                    <button className="btn" type="button" onClick={() => setModal("")}>Done</button>
                  </div>
                  <input
                    ref={presetInputRef}
                    type="file"
                    hidden
                    accept=".json,application/json"
                    onChange={(event) => {
                      void importPresets(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
    );
  }
