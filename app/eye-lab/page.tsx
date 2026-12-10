"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../lib/studioStorage";
import { usePendingProject } from "../../lib/usePendingProject";
import "./eye-lab.css";

type Mode = "fire" | "code" | "neon" | "ice" | "gold" | "void" | "toxic" | "blood";
type Gaze = "auto" | "pointer";

type Settings = {
  mode: Mode;
  cols: number;
  speed: number;
  bloom: number;
  particles: boolean;
  blink: boolean;
  gaze: Gaze;
  glyphs: string;
  gazeSpeed: number;
  blinkRate: number;
  glitch: boolean;
  tears: boolean;
  beat: boolean;
  veins: boolean;
  lashes: boolean;
  codeRain: boolean;
  pupilShape: "round" | "slit" | "star";
  lidStyle: "almond" | "round" | "slit";
  irisPattern: "fibers" | "rings" | "sectors";
  glow: number;
  gazeSmooth: number;
  particleDensity: number;
};

const DEFAULT_SETTINGS: Settings = {
  mode: "fire",
  cols: 110,
  speed: 1,
  bloom: 0.45,
  particles: true,
  blink: true,
  gaze: "auto",
  glyphs: " .:-=+*#%@",
  gazeSpeed: 1,
  blinkRate: 3.6,
  glitch: true,
  tears: true,
  beat: true,
  veins: true,
  lashes: true,
  codeRain: false,
  pupilShape: "round",
  lidStyle: "almond",
  irisPattern: "fibers",
  glow: 0.5,
  gazeSmooth: 1,
  particleDensity: 1,
};

type EyeProject = { format: "wicked-eye-project"; version: 1; settings: Settings };

const MODES: { id: Mode; label: string; note: string }[] = [
  { id: "fire", label: "Fire Eye", note: "Burning iris with rising embers" },
  { id: "code", label: "Code Eye", note: "Red glitch eye with streaming glyphs" },
  { id: "neon", label: "Neon Eye", note: "Electric cyan/magenta iris" },
  { id: "ice", label: "Ice Eye", note: "Cold blue crystalline iris" },
  { id: "gold", label: "Gold Eye", note: "Warm amber and honey iris" },
  { id: "void", label: "Void Eye", note: "Dark violet abyssal iris" },
  { id: "toxic", label: "Toxic Eye", note: "Acid green radioactive iris" },
  { id: "blood", label: "Blood Eye", note: "Crimson demonic iris" },
];

const CW = 6;
const CH = 9;
const CELL_COUNT = 20000;
const NOISE = new Float32Array(65536);
for (let i = 0; i < NOISE.length; i++) NOISE[i] = Math.random();

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const gauss = (x: number) => Math.exp(-x * x);
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function noise(x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let fx = x - xi;
  let fy = y - yi;
  fx *= fx * (3 - 2 * fx);
  fy *= fy * (3 - 2 * fy);
  const x0 = xi & 255;
  const x1 = (xi + 1) & 255;
  const y0 = (yi & 255) << 8;
  const y1 = ((yi + 1) & 255) << 8;
  const a = NOISE[y0 + x0] + (NOISE[y0 + x1] - NOISE[y0 + x0]) * fx;
  const b = NOISE[y1 + x0] + (NOISE[y1 + x1] - NOISE[y1 + x0]) * fx;
  return a + (b - a) * fy;
}

function glyphMask(ch: string): Uint8Array {
  const cv = document.createElement("canvas");
  cv.width = CW;
  cv.height = CH;
  const g = cv.getContext("2d", { willReadFrequently: true });
  const mask = new Uint8Array(CW * CH);
  if (!g) return mask;
  g.fillStyle = "#000";
  g.fillRect(0, 0, CW, CH);
  g.fillStyle = "#fff";
  g.font = `bold 10px "Courier New",monospace`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(ch, CW / 2, CH / 2);
  const data = g.getImageData(0, 0, CW, CH).data;
  for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4];
  return mask;
}

function buildAtlas(glyphs: string) {
  const chars = Array.from(glyphs || " .:-=+*#%@");
  const sorted = chars
    .map((ch) => {
      const mask = glyphMask(ch);
      let ink = 0;
      for (let i = 0; i < mask.length; i++) ink += mask[i];
      return { mask, ink };
    })
    .sort((a, b) => a.ink - b.ink);
  const atlas: Uint8Array[] = [];
  for (let level = 0; level < 18; level++) {
    if (level === 0) {
      atlas.push(new Uint8Array(CW * CH));
      continue;
    }
    const index = clamp(Math.round(((level - 1) / 16) * (sorted.length - 1)), 0, sorted.length - 1);
    atlas.push(sorted[index].mask);
  }
  return atlas;
}

type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number };

const PALETTES: Record<Mode, { iris: number[][]; sclera: number[]; ember: number[][]; bg: number[] }> = {
  fire: {
    iris: [[255, 245, 170], [255, 200, 30], [255, 125, 0], [225, 55, 0], [140, 18, 0], [40, 4, 0]],
    sclera: [235, 205, 175],
    ember: [[255, 70, 10], [255, 150, 20], [255, 225, 120]],
    bg: [16, 4, 2],
  },
  code: {
    iris: [[220, 255, 240], [80, 255, 180], [20, 200, 120], [0, 130, 80], [0, 70, 50], [0, 25, 20]],
    sclera: [210, 235, 225],
    ember: [[255, 40, 60], [255, 90, 90], [255, 180, 160]],
    bg: [4, 12, 10],
  },
  neon: {
    iris: [[255, 230, 255], [230, 130, 255], [170, 70, 255], [110, 30, 220], [70, 10, 150], [25, 4, 60]],
    sclera: [225, 215, 245],
    ember: [[0, 240, 255], [120, 160, 255], [220, 220, 255]],
    bg: [6, 2, 18],
  },
  ice: {
    iris: [[240, 255, 255], [170, 235, 255], [100, 190, 240], [55, 130, 200], [25, 70, 130], [8, 25, 60]],
    sclera: [225, 240, 245],
    ember: [[180, 230, 255], [220, 245, 255], [255, 255, 255]],
    bg: [3, 10, 20],
  },
  gold: {
    iris: [[255, 250, 210], [255, 220, 90], [230, 165, 20], [185, 105, 5], [110, 55, 0], [35, 16, 0]],
    sclera: [245, 230, 190],
    ember: [[255, 210, 60], [255, 245, 160], [255, 255, 230]],
    bg: [18, 10, 2],
  },
  void: {
    iris: [[235, 220, 255], [165, 120, 255], [95, 55, 190], [55, 20, 120], [25, 8, 60], [6, 2, 18]],
    sclera: [205, 195, 225],
    ember: [[120, 60, 255], [180, 120, 255], [230, 210, 255]],
    bg: [5, 2, 14],
  },
  toxic: {
    iris: [[240, 255, 190], [175, 255, 60], [105, 210, 20], [55, 140, 10], [20, 70, 5], [5, 24, 2]],
    sclera: [220, 245, 195],
    ember: [[150, 255, 40], [220, 255, 120], [255, 255, 200]],
    bg: [4, 14, 3],
  },
  blood: {
    iris: [[255, 220, 210], [255, 90, 70], [210, 25, 20], [150, 5, 10], [80, 0, 10], [22, 0, 5]],
    sclera: [245, 205, 195],
    ember: [[255, 40, 30], [255, 110, 70], [255, 210, 160]],
    bg: [18, 2, 4],
  },
};

export default function EyeLabPage() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState("A procedural glyph eye rendered locally. Move your pointer to guide its gaze.");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const settingsRef = useRef(settings);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const glowBurstRef = useRef(false);
  settingsRef.current = settings;

  const applyProject = useCallback((raw: unknown): boolean => {
    if (!raw || typeof raw !== "object") return false;
    const data = raw as Partial<EyeProject>;
    if (data.format !== "wicked-eye-project") return false;
    if (data.settings && typeof data.settings === "object") setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    setStatus("Eye project restored.");
    return true;
  }, []);
  usePendingProject("/eye-lab", applyProject);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let atlas = buildAtlas(settingsRef.current.glyphs);
    const codeMasks = ["0", "1", "{", "}", "<", ">", "/", ";", "=", "+"].map(glyphMask);
    let lastGlyphs = settingsRef.current.glyphs;
    let cols = Math.max(40, Math.min(180, Math.floor(settingsRef.current.cols)));
    let rows = Math.max(16, Math.floor(cols * 0.56));
    const cellW = CW;
    const cellH = CH;
    const work = document.createElement("canvas");
    work.width = cols * cellW;
    work.height = rows * cellH;
    const wctx = work.getContext("2d", { willReadFrequently: true });
    if (!wctx) return;
    let image = wctx.createImageData(work.width, work.height);
    const bloomCanvas = document.createElement("canvas");
    bloomCanvas.width = Math.max(1, Math.floor(work.width / 6));
    bloomCanvas.height = Math.max(1, Math.floor(work.height / 6));
    const bctx = bloomCanvas.getContext("2d");

    const phase = new Float32Array(CELL_COUNT);
    const rate = new Float32Array(CELL_COUNT);
    const grain = new Float32Array(CELL_COUNT);
    const pores = new Float32Array(CELL_COUNT);
    for (let i = 0; i < CELL_COUNT; i++) {
      phase[i] = Math.random();
      rate[i] = 0.4 + Math.pow(Math.random(), 3) * 7;
      grain[i] = noise((i % cols) * 0.37, Math.floor(i / cols) * 0.51);
      pores[i] = noise((i % cols) * 0.11 + 40, Math.floor(i / cols) * 0.13 + 7);
    }
    const particles: Particle[] = Array.from({ length: 90 }, () => {
      const p: Particle = { x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 0 };
      respawn(p, true);
      return p;
    });
    function respawn(p: Particle, first: boolean) {
      p.x = rand(-1, 1);
      p.y = rand(-0.5, 0.6);
      p.vx = rand(-0.04, 0.04);
      p.vy = rand(-0.22, -0.06);
      p.max = rand(2, 6);
      p.life = p.max * (first ? Math.random() : 1);
    }

    let raf = 0;
    let last = 0;
    let t = 0;
    let gx = 0;
    let gy = 0;
    let blinkT = -1;
    let nextBlink = 2.6;
    let wide = 0;
    let wideT = 9;
    let pointerX = 0;
    let pointerY = 0;

    const gazePoints = [[-0.22, 0.01], [0.22, -0.01], [0.02, 0], [-0.18, -0.04], [0.2, 0.035], [0, 0]];
    let gazeStep = 0;

    function frame(now: number) {
      raf = requestAnimationFrame(frame);
      const dt = last === 0 ? 0.033 : Math.min((now - last) / 1000, 0.05);
      if (now - last < 30) return;
      last = now;
      const s = settingsRef.current;
      t += dt * s.speed;

      if (glowBurstRef.current) {
        glowBurstRef.current = false;
        wideT = 0;
        blinkT = 0;
        for (const p of particles) p.life = Math.min(p.max, p.life + 0.9);
      }

      if (s.cols !== cols || s.glyphs !== lastGlyphs) {
        lastGlyphs = s.glyphs;
        atlas = buildAtlas(s.glyphs);
        cols = Math.max(40, Math.min(180, Math.floor(s.cols)));
        rows = Math.max(16, Math.floor(cols * 0.56));
        work.width = cols * cellW;
        work.height = rows * cellH;
        bloomCanvas.width = Math.max(1, Math.floor(work.width / 6));
        bloomCanvas.height = Math.max(1, Math.floor(work.height / 6));
        image = wctx.createImageData(work.width, work.height);
      }

      const pointer = pointerRef.current;
      if (pointer) {
        pointerX = clamp((pointer.x - 0.5) * 2, -1, 1) * 0.3;
        pointerY = clamp((pointer.y - 0.5) * 2, -1, 1) * 0.12;
      } else if (s.gaze === "auto") {
        const target = gazePoints[gazeStep % gazePoints.length];
        const k = Math.min(1, dt * 2.2 * s.gazeSpeed * s.gazeSmooth);
        pointerX += (target[0] - pointerX) * k;
        pointerY += (target[1] - pointerY) * k;
        if (Math.abs(pointerX - target[0]) < 0.01 && Math.abs(pointerY - target[1]) < 0.01) gazeStep++;
      }
      const usePointer = s.gaze === "pointer" && pointer !== null;
      gx = usePointer ? pointerX : pointerX;
      gy = usePointer ? pointerY : pointerY;

      wideT += dt;
      const goal = wideT > 0.2 && wideT < 1.4 ? 1 : 0;
      wide += (goal - wide) * Math.min(1, dt * (goal ? 10 : 2.5));
      if (s.blink) {
        if ((nextBlink -= dt) <= 0 && blinkT < 0) blinkT = 0;
        if (blinkT >= 0 && (blinkT += dt) > 0.34) {
          blinkT = -1;
          nextBlink = rand(s.blinkRate * 0.7, s.blinkRate * 1.3);
        }
      } else {
        blinkT = -1;
      }
      const openness = blinkT < 0 ? 1 + 0.22 * wide : blinkT < 0.11 ? 1 - smooth(0, 0.11, blinkT) : smooth(0.13, 0.34, blinkT);
      const beatPhase = (t % 1.1) / 1.1;
      const beat = s.beat
        ? Math.max(Math.exp(-Math.pow((beatPhase - 0.1) * 12, 2)), 0.6 * Math.exp(-Math.pow((beatPhase - 0.32) * 12, 2)))
        : 0;
      const beatScale = 1 + 0.02 * beat;
      const glitching = s.glitch && Math.pow(Math.max(0, Math.sin(t * 3.1)), 12) > 0.45;

      if (s.particles) {
        for (const p of particles) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if ((p.life -= dt) <= 0) respawn(p, false);
        }
      }

      const pal = PALETTES[s.mode];
      const pr = 0.105 * (1 + 0.13 * Math.sin(t * 0.9) + 0.55 * wide) * beatScale;
      const irisR = 0.34 * beatScale;
      const data = image.data;
      const aspect = (cols * CW) / (rows * CH);
      const eyeHalf = aspect * 0.98;

      for (let row = 0; row < rows; row++) {
        const Y = ((row + 0.5) / rows * 2 - 1);
        for (let col = 0; col < cols; col++) {
          const baseX = ((col + 0.5) / cols * 2 - 1) * aspect;
          const gshift = glitching && Math.sin(row * 12.9898 + Math.floor(t * 9) * 0.7) > 0.35
            ? Math.sin(row * 78.233 + t * 13) * 0.14
            : 0;
          const X = baseX + gshift;
          const u = X / eyeHalf;
          const arch = Math.max(0, 1 - u * u);
          const lids = gy * 0.14 * arch;
          const lidPow = s.lidStyle === "round" ? 0.45 : s.lidStyle === "slit" ? 1.4 : 0.8;
          const top = (-0.36 * Math.pow(arch, lidPow) + lids) * openness;
          const bot = (0.30 * Math.pow(arch, lidPow * 1.2) + lids) * openness;
          const i = row * cols + col;
          let r = pal.bg[0] * (0.4 + 0.6 * grain[i]);
          let g = pal.bg[1] * (0.4 + 0.6 * grain[i]);
          let b = pal.bg[2] * (0.4 + 0.6 * grain[i]);
          const inside = Math.abs(u) < 1 && Y > top && Y < bot;

          if (inside) {
            const shade = 0.35 + 0.65 * Math.sqrt(clamp(Math.min(Y - top, bot - Y) / 0.24));
            const dx = X - gx * 0.34 * aspect;
            const dy = Y - gy * 0.2;
            const ang = Math.atan2(dy, dx);
            const shapeD = s.pupilShape === "slit"
              ? Math.hypot(dx * 1.7, dy * 0.5)
              : s.pupilShape === "star"
                ? Math.hypot(dx, dy) * (1 + 0.14 * Math.cos(ang * 5))
                : Math.hypot(dx, dy);
            const d = shapeD;
            const pupil = pr * (1 + 0.022 * Math.sin(ang * 5 + 1) + 0.012 * Math.sin(ang * 11 + t));
            if (d < irisR) {
              const q = clamp((d - pupil) / Math.max(irisR - pupil, 0.01));
              const fib = s.irisPattern === "rings"
                ? 0.5 + 0.5 * Math.sin(q * 26 - t * 2 + Math.sin(ang * 3) * 0.6)
                : s.irisPattern === "sectors"
                  ? 0.5 + 0.5 * Math.sin(ang * 14 + Math.sin(q * 9 - t) * 0.8)
                  : clamp(noise(ang * 22 + 8, q * 6 - t * 0.25) * 0.65 + noise(ang * 44, q * 11 + 9) * 0.35);
              const stops = [0, 0.16, 0.36, 0.62, 0.84, 1];
              let stop = 1;
              while (stop < 5 && q > stops[stop]) stop++;
              const m = clamp((q - stops[stop - 1]) / (stops[stop] - stops[stop - 1]));
              const c0 = pal.iris[stop - 1];
              const c1 = pal.iris[stop];
              const light = 0.38 + 1.05 * fib;
              r = (c0[0] + (c1[0] - c0[0]) * m) * light;
              g = (c0[1] + (c1[1] - c0[1]) * m) * light;
              b = (c0[2] + (c1[2] - c0[2]) * m) * light;
              if (d < pupil) {
                r *= 0.04;
                g *= 0.04;
                b *= 0.04;
              }
              const glint = smooth(1.05, 0.3, Math.hypot((dx + 0.06) / 0.055, (dy + 0.06) / 0.04));
              r += 255 * glint * 0.85;
              g += 250 * glint * 0.8;
              b += 240 * glint * 0.75;
              r *= shade;
              g *= shade;
              b *= shade;
            } else {
              r = pal.sclera[0] * shade;
              g = pal.sclera[1] * shade;
              b = pal.sclera[2] * shade;
              const vein = s.veins ? Math.pow(clamp(1 - Math.abs(Math.sin(ang * 9 + 3 * Math.sin(d * 8 + t * 0.2))) * 7, 0, 1), 1.5) : 0;
              r += 150 * vein * 0.35;
              g += 35 * vein * 0.25;
              b += 30 * vein * 0.2;
            }
            const lidShade = 0.25 + 0.75 * smooth(0, 0.16, Y - top);
            r *= lidShade;
            g *= lidShade;
            b *= lidShade;
          }

          // Flame rises from the upper lid, kept subtle so it frames the eye.
          if (s.particles && Math.abs(u) < 1.2) {
            const h = (top - Y) / 0.42;
            if (h >= 0 && h < 1) {
              const sway = (noise(X * 3 + 9, Y * 3 + t * 1.6) - 0.5) * 0.22;
              const n = noise((X + sway) * 9, Y * 5 + t * 3.2) * 0.65 + noise((X + sway) * 21, Y * 12 + t * 6.5) * 0.35;
              const f = clamp((n * 1.5 - h * 1.25 - 0.32) * 1.3) * smooth(0, 0.08, h) * smooth(1, 0.55, Math.abs(u));
              if (f > 0.01) {
                const c = pal.ember[Math.floor(clamp(f * 2.9) * (pal.ember.length - 1))];
                const a = clamp(f * 1.3) * 0.7;
                r += (c[0] - r) * a;
                g += (c[1] - g) * a;
                b += (c[2] - b) * a;
              }
            }
          }

          if (s.lashes && arch > 0.1) {
            const edge = Math.min(Math.abs(Y - top), Math.abs(Y - bot));
            if (edge < 0.035) {
              const k = 1 - edge / 0.035;
              r *= 1 - 0.7 * k;
              g *= 1 - 0.7 * k;
              b *= 1 - 0.7 * k;
            }
          }

          if (s.tears) {
            const tearSpots = [
              { x: -0.34 * aspect, phase: 0 },
              { x: 0.38 * aspect, phase: 0.45 },
            ];
            for (const tr of tearSpots) {
              const prog = (t * 0.28 + tr.phase) % 1;
              const ty = 0.2 - prog * 1.15;
              const sway = Math.sin((ty + 1) * 9 + tr.phase * 6) * 0.02;
              const dx = Math.abs(X - tr.x - sway);
              if (dx < 0.04 && Math.abs(Y - ty) < 0.07) {
                const f = (1 - prog) * (1 - dx / 0.04);
                r += 220 * f;
                g += 24 * f;
                b += 30 * f;
              }
            }
          }

          const lum = clamp(Math.max(r, g, b) / 255);
          const level = lum < 0.025 ? 0 : clamp(Math.floor(Math.pow(lum, 0.62) * 17 * (0.88 + 0.24 * grain[i])), 0, 17);
          const variant = (i * 5 + Math.floor(t * rate[i] + phase[i] * 17)) % 1;
          const mask = atlas[level + variant];
          const baseR = r * (0.5 + 0.36 * lum * lum);
          const baseG = g * (0.5 + 0.36 * lum * lum);
          const baseB = b * (0.5 + 0.36 * lum * lum);
          const inkBoost = 1.35 + s.glow;
          const inkR = Math.min(255, r * inkBoost);
          const inkG = Math.min(255, g * inkBoost);
          const inkB = Math.min(255, b * inkBoost);
          const x0 = col * cellW;
          const y0 = row * cellH;
          for (let y = 0; y < cellH; y++) {
            let p = ((y0 + y) * work.width + x0) * 4;
            for (let x = 0; x < cellW; x++, p += 4) {
              const v = mask[y * cellW + x] / 255;
              data[p] = baseR + (inkR - baseR) * v;
              data[p + 1] = baseG + (inkG - baseG) * v;
              data[p + 2] = baseB + (inkB - baseB) * v;
              data[p + 3] = 255;
            }
          }
        }
      }

      if (s.particles) {
        const activeParticles = particles.slice(0, Math.max(1, Math.floor(particles.length * s.particleDensity)));
        for (const p of activeParticles) {
          const col = Math.floor((p.x * 0.5 + 0.5) * cols);
          const row = Math.floor((p.y * 0.5 + 0.5) * rows);
          if (col < 0 || col >= cols || row < 0 || row >= rows) continue;
          const fade = Math.sin(clamp(p.life / p.max) * Math.PI);
          const c = pal.ember[Math.floor(Math.abs(p.x * 100) % pal.ember.length)];
          const j = (row * cols + col) * 4;
          data[j] = Math.max(data[j], c[0] * fade);
          data[j + 1] = Math.max(data[j + 1], c[1] * fade);
          data[j + 2] = Math.max(data[j + 2], c[2] * fade);
        }
      }

      if (s.codeRain) {
        const hash = (n: number) => NOISE[(n * 257) & 65535];
        for (let k = 0; k < 34; k++) {
          const col = Math.floor(hash(k + 11) * cols);
          const row = Math.floor(((t * 0.14 + hash(k + 41)) % 1) * rows);
          const mask = codeMasks[k % codeMasks.length];
          const x0 = col * cellW;
          const y0 = row * cellH;
          for (let y = 0; y < cellH; y++) {
            let p = ((y0 + y) * work.width + x0) * 4;
            for (let x = 0; x < cellW; x++, p += 4) {
              const v = mask[y * cellW + x] / 255;
              const bright = 140 + 115 * hash(k + 71);
              data[p] = Math.max(data[p], 40 * v);
              data[p + 1] = Math.max(data[p + 1], bright * v);
              data[p + 2] = Math.max(data[p + 2], 120 * v);
            }
          }
        }
      }

      wctx.putImageData(image, 0, 0);
      canvas.width = work.width;
      canvas.height = work.height;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(work, 0, 0);
      if (s.bloom > 0 && bctx) {
        bctx.clearRect(0, 0, bloomCanvas.width, bloomCanvas.height);
        bctx.drawImage(work, 0, 0, bloomCanvas.width, bloomCanvas.height);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = s.bloom * 0.6;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(bloomCanvas, 0, 0, canvas.width, canvas.height);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }
    }
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const update = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }, []);

  const saveProject = useCallback(() => {
    const data: EyeProject = { format: "wicked-eye-project", version: 1, settings };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "wicked-eye-project.json";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    addRecentProject({ id: "eye-project", name: "Eye Studio", href: "/eye-lab", kind: "eye-project", data });
    setStatus("Eye project saved.");
  }, [settings]);

  const snapshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const anchor = document.createElement("a");
    anchor.href = canvas.toDataURL("image/png");
    anchor.download = `wicked-${settings.mode}-eye.png`;
    anchor.click();
    setStatus("Snapshot saved as PNG.");
  }, [settings.mode]);

  const selected = MODES.find((m) => m.id === settings.mode) ?? MODES[0];

  return (
    <AppShell
      title="EYE STUDIO"
      badge="GLYPH RENDERED · PROCEDURAL · LOCAL"
      footer="A procedural eye drawn entirely from glyphs on Canvas. No images, API keys or external libraries."
    >
      <section className="eye-intro">
        <p className="eyebrow">GENERATIVE EYES</p>
        <h1>A eye that <em>looks back.</em></h1>
        <p>Iris fibres, lids, gaze, embers and bloom — every pixel is a character rendered locally in your browser.</p>
      </section>

      <div className="eye-layout">
        <aside className="eye-panel">
          <h2>Eye style</h2>
          <div className="eye-modes">
            {MODES.map((mode) => (
              <button type="button" key={mode.id} className={`eye-mode${settings.mode === mode.id ? " active" : ""}`} onClick={() => update("mode", mode.id)}>
                <strong>{mode.label}</strong>
                <small>{mode.note}</small>
              </button>
            ))}
          </div>
          <h2>Controls</h2>
          <label className="eye-field">
            <span>Columns <b>{settings.cols}</b></span>
            <input type="range" min={48} max={180} step={2} value={settings.cols} onChange={(e) => update("cols", Number(e.target.value))} />
          </label>
          <label className="eye-field">
            <span>Speed <b>{settings.speed.toFixed(1)}×</b></span>
            <input type="range" min={0.2} max={2.5} step={0.1} value={settings.speed} onChange={(e) => update("speed", Number(e.target.value))} />
          </label>
          <label className="eye-field">
            <span>Bloom <b>{settings.bloom.toFixed(2)}</b></span>
            <input type="range" min={0} max={1} step={0.05} value={settings.bloom} onChange={(e) => update("bloom", Number(e.target.value))} />
          </label>
          <label className="eye-field">
            <span>Glyph ramp</span>
            <input type="text" value={settings.glyphs} maxLength={40} onChange={(e) => update("glyphs", e.target.value)} />
          </label>
          <label className="eye-field">
            <span>Gaze</span>
            <select value={settings.gaze} onChange={(e) => update("gaze", e.target.value as Gaze)}>
              <option value="auto">Auto script</option>
              <option value="pointer">Follow pointer</option>
            </select>
          </label>
          <label className="eye-field">
            <span>Gaze speed <b>{settings.gazeSpeed.toFixed(1)}×</b></span>
            <input type="range" min={0.2} max={4} step={0.1} value={settings.gazeSpeed} onChange={(e) => update("gazeSpeed", Number(e.target.value))} />
          </label>
          <label className="eye-field">
            <span>Blink every <b>{settings.blinkRate.toFixed(1)}s</b></span>
            <input type="range" min={1.2} max={9} step={0.2} value={settings.blinkRate} onChange={(e) => update("blinkRate", Number(e.target.value))} />
          </label>
          <label className="eye-check"><input type="checkbox" checked={settings.particles} onChange={(e) => update("particles", e.target.checked)} /><span>Embers &amp; flame</span></label>
          <label className="eye-check"><input type="checkbox" checked={settings.blink} onChange={(e) => update("blink", e.target.checked)} /><span>Blinking</span></label>
          <label className="eye-check"><input type="checkbox" checked={settings.beat} onChange={(e) => update("beat", e.target.checked)} /><span>Heartbeat pulse</span></label>
          <label className="eye-check"><input type="checkbox" checked={settings.glitch} onChange={(e) => update("glitch", e.target.checked)} /><span>Glitch bursts</span></label>
          <label className="eye-check"><input type="checkbox" checked={settings.tears} onChange={(e) => update("tears", e.target.checked)} /><span>Falling tears</span></label>
          <label className="eye-check"><input type="checkbox" checked={settings.veins} onChange={(e) => update("veins", e.target.checked)} /><span>Sclera veins</span></label>
          <label className="eye-check"><input type="checkbox" checked={settings.lashes} onChange={(e) => update("lashes", e.target.checked)} /><span>Lash edges</span></label>
          <label className="eye-check"><input type="checkbox" checked={settings.codeRain} onChange={(e) => update("codeRain", e.target.checked)} /><span>Falling code glyphs</span></label>

          <div className="group-label" style={{ marginTop: 14 }}>Anatomy &amp; motion</div>
          <label className="eye-field"><span>Pupil shape</span><select value={settings.pupilShape} onChange={(e) => update("pupilShape", e.target.value as Settings["pupilShape"])}><option value="round">Round</option><option value="slit">Slit</option><option value="star">Star</option></select></label>
          <label className="eye-field"><span>Lid style</span><select value={settings.lidStyle} onChange={(e) => update("lidStyle", e.target.value as Settings["lidStyle"])}><option value="almond">Almond</option><option value="round">Round</option><option value="slit">Slit</option></select></label>
          <label className="eye-field"><span>Iris pattern</span><select value={settings.irisPattern} onChange={(e) => update("irisPattern", e.target.value as Settings["irisPattern"])}><option value="fibers">Fibres</option><option value="rings">Rings</option><option value="sectors">Sectors</option></select></label>
          <label className="eye-field"><span>Glow <b>{settings.glow.toFixed(2)}</b></span><input type="range" min={0} max={1.2} step={0.05} value={settings.glow} onChange={(e) => update("glow", Number(e.target.value))} /></label>
          <label className="eye-field"><span>Gaze smoothing <b>{settings.gazeSmooth.toFixed(2)}</b></span><input type="range" min={0.2} max={3} step={0.1} value={settings.gazeSmooth} onChange={(e) => update("gazeSmooth", Number(e.target.value))} /></label>
          <label className="eye-field"><span>Particle density <b>{settings.particleDensity.toFixed(2)}</b></span><input type="range" min={0.1} max={1} step={0.05} value={settings.particleDensity} onChange={(e) => update("particleDensity", Number(e.target.value))} /></label>
          <div className="eye-actions">
            <button type="button" onClick={snapshot}>Snapshot</button>
            <button type="button" className="primary" onClick={saveProject}>Save Project (.json)</button>
          </div>
          <p className="eye-hint">Move the pointer to guide the gaze. Click the eye to blink and widen it — just like the wallpaper.</p>
        </aside>

        <section className="eye-stage">
          <div className="eye-stage-head">
            <div><strong>{selected.label}</strong><small>{selected.note}</small></div>
            <span>{settings.cols}×{Math.max(16, Math.floor(settings.cols * 0.56))} glyphs</span>
          </div>
          <div
            className="eye-canvas-wrap"
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              pointerRef.current = { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
            }}
            onPointerLeave={() => { pointerRef.current = null; }}
            onPointerDown={() => {
              glowBurstRef.current = true;
              setStatus("Blink and widen triggered — the eye is reacting to your click.");
            }}
            role="img"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") glowBurstRef.current = true; }}
            aria-label="Interactive procedural eye"
          >
            <canvas ref={canvasRef} aria-label={`${selected.label} procedural glyph eye`} />
          </div>
          <p className="eye-status" role="status" aria-live="polite">{status}</p>
        </section>
      </div>
    </AppShell>
  );
}
