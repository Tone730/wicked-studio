"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../lib/studioStorage";
import { usePendingProject } from "../../lib/usePendingProject";
import "./creature-lab.css";

type Settings = {
  cols: number;
  rows: number;
  scale: number;
  legs: number;
  speed: number;
  swing: number;
  spin: number;
  ramp: string;
  fg: string;
  bg: string;
  accent: string;
  playing: boolean;
  fps: number;
  trackPointer: boolean;
};

const DEFAULT_SETTINGS: Settings = {
  cols: 100, rows: 44, scale: 20, legs: 8, speed: 1, swing: 0.35, spin: 0.3,
  ramp: " .,:;irsXA253hMHGS#9B&@", fg: "#b69aff", bg: "#05040a", accent: "#ff5fa2",
  playing: true, fps: 24, trackPointer: true,
};

type Project = { format: "wicked-creature-project"; version: 1; settings: Settings };

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

function rotate(x: number, y: number, z: number, a: number, b: number, c: number) {
  const ca = Math.cos(a); const sa = Math.sin(a);
  let y1 = y * ca - z * sa;
  let z1 = y * sa + z * ca;
  const cb = Math.cos(b); const sb = Math.sin(b);
  const x1 = x * cb - z1 * sb;
  z1 = x * sb + z1 * cb;
  const cc = Math.cos(c); const sc = Math.sin(c);
  return { x: x1 * cc - y1 * sc, y: x1 * sc + y1 * cc, z: z1 };
}

type Point = { x: number; y: number; z: number; shade: number; accent?: boolean };

function buildCreature(s: Settings, t: number): Point[] {
  const points: Point[] = [];
  // Body + head ellipsoids.
  const ellipsoid = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, step: number, shade: number, accent = false) => {
    for (let lat = 0; lat < Math.PI; lat += step) {
      for (let lon = 0; lon < Math.PI * 2; lon += step) {
        const nx = Math.sin(lat) * Math.cos(lon);
        const ny = Math.sin(lat) * Math.sin(lon);
        const nz = Math.cos(lat);
        points.push({ x: cx + nx * rx, y: cy + ny * ry, z: cz + nz * rz, shade: shade * (0.5 + 0.5 * Math.abs(nz)), accent });
      }
    }
  };
  ellipsoid(0, 0, 0, 1.25, 0.95, 1.1, 0.11, 0.75);
  ellipsoid(0, -0.5, 0.85, 0.7, 0.6, 0.6, 0.13, 0.95);
  // Legs: two joints each, animated angle.
  const count = Math.max(4, Math.min(12, Math.floor(s.legs)));
  for (let i = 0; i < count; i += 1) {
    const side = i < count / 2 ? -1 : 1;
    const index = i % (count / 2);
    const spread = (index / Math.max(1, count / 2 - 1) - 0.5) * 1.7;
    const phase = t * s.speed * 2 + index * 0.8 + (side > 0 ? Math.PI : 0);
    const lift = Math.sin(phase) * 0.28;
    const x0 = side * 0.9;
    const z0 = spread;
    const x1 = x0 + side * (1.15 + 0.18 * Math.sin(phase));
    const z1 = z0 + spread * 0.55;
    const y1 = -0.1 + lift;
    const x2 = x1 + side * 1.35;
    const z2 = z1 + spread * 0.85;
    const y2 = -1.25 + lift * 0.6;
    for (let k = 0; k <= 22; k += 1) {
      const f = k / 22;
      const x = f < 0.5 ? x0 + (x1 - x0) * f * 2 : x1 + (x2 - x1) * (f - 0.5) * 2;
      const y = f < 0.5 ? -0.1 + (y1 + 0.1) * f * 2 : y1 + (y2 - y1) * (f - 0.5) * 2;
      const z = f < 0.5 ? z0 + (z1 - z0) * f * 2 : z1 + (z2 - z1) * (f - 0.5) * 2;
      points.push({ x, y, z, shade: 0.35 + 0.4 * (1 - f) });
    }
  }
  // Eyes.
  for (const ex of [-0.22, 0.22]) points.push({ x: ex, y: -0.55, z: 1.42, shade: 1, accent: true });
  for (const ex of [-0.42, 0.42]) points.push({ x: ex, y: -0.35, z: 1.3, shade: 0.9, accent: true });
  return points;
}

export default function CreatureLabPage() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState("A procedural 3D spider drawn entirely as characters. Move the pointer to make it look around.");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const settingsRef = useRef(settings);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const timeRef = useRef(0);
  settingsRef.current = settings;

  const applyProject = useCallback((raw: unknown): boolean => {
    if (!raw || typeof raw !== "object") return false;
    const data = raw as Partial<Project>;
    if (data.format !== "wicked-creature-project") return false;
    if (data.settings && typeof data.settings === "object") setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    setStatus("Creature project restored.");
    return true;
  }, []);
  usePendingProject("/creature-lab", applyProject);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let last = 0;
    const fontPx = 11;
    const charW = fontPx * 0.62;
    const lineH = fontPx * 1.15;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const s = settingsRef.current;
      if (now - last < 1000 / Math.max(1, s.fps)) return;
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0.016;
      last = now;
      if (s.playing) timeRef.current += dt;
      const t = timeRef.current;
      const cols = Math.max(30, Math.round(s.cols));
      const rows = Math.max(16, Math.round(s.rows));
      const grid = Array.from({ length: rows }, () => new Array(cols).fill(" "));
      const accentGrid = Array.from({ length: rows }, () => new Array(cols).fill(false));
      const depth = new Float32Array(cols * rows).fill(-1e9);
      const chars = Array.from(s.ramp || " .:-=+*#%@");
      const pointer = pointerRef.current;
      const targetY = s.trackPointer && pointer ? (pointer.x - 0.5) * 1.2 : 0;
      const targetX = s.trackPointer && pointer ? (pointer.y - 0.5) * 0.5 : 0;
      const ay = t * s.spin + targetY;
      const ax = Math.sin(t * s.speed * 0.8) * s.swing + targetX;
      for (const p of buildCreature(s, t)) {
        const r = rotate(p.x, p.y, p.z, ax, ay, 0);
        const z = r.z + 7;
        const ooz = 1 / z;
        const px = Math.round(cols / 2 + r.x * s.scale * ooz);
        const py = Math.round(rows / 2 - r.y * s.scale * ooz * 0.55);
        if (px < 0 || px >= cols || py < 0 || py >= rows) continue;
        const index = py * cols + px;
        if (depth[index] >= z) continue;
        depth[index] = z;
        const ci = clamp(Math.floor(p.shade * chars.length), 0, chars.length - 1);
        grid[py][px] = chars[ci] || " ";
        accentGrid[py][px] = !!p.accent;
      }
      canvas.width = cols * charW;
      canvas.height = rows * lineH;
      ctx.fillStyle = s.bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = `${fontPx}px ui-monospace, monospace`;
      ctx.textBaseline = "top";
      for (let y = 0; y < rows; y += 1) {
        for (let x = 0; x < cols; x += 1) {
          const ch = grid[y][x];
          if (ch === " ") continue;
          ctx.fillStyle = accentGrid[y][x] ? s.accent : s.fg;
          ctx.fillText(ch, x * charW, y * lineH);
        }
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const update = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }, []);

  const exportTxt = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const cols = Math.round(settings.cols);
    const rows = Math.round(settings.rows);
    const charW = canvas.width / cols;
    const lineH = canvas.height / rows;
    const lines: string[] = [];
    for (let y = 0; y < rows; y += 1) {
      let line = "";
      for (let x = 0; x < cols; x += 1) {
        const data = ctx.getImageData(Math.floor(x * charW + charW / 2), Math.floor(y * lineH + lineH / 2), 1, 1).data;
        const lum = (0.2126 * data[0] + 0.7152 * data[1] + 0.0722 * data[2]) / 255;
        const chars = Array.from(settings.ramp);
        line += chars[clamp(Math.floor(lum * chars.length), 0, chars.length - 1)] || " ";
      }
      lines.push(line);
    }
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "wicked-creature.txt"; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    setStatus("Creature frame exported as ASCII text.");
  }, [settings]);

  const exportPng = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const anchor = document.createElement("a");
    anchor.href = canvas.toDataURL("image/png");
    anchor.download = "wicked-creature.png";
    anchor.click();
    setStatus("Creature frame exported as PNG.");
  }, []);

  const saveProject = useCallback(() => {
    const data: Project = { format: "wicked-creature-project", version: 1, settings };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "wicked-creature-project.json"; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    addRecentProject({ id: "creature-project", name: "Creature Lab", href: "/creature-lab", kind: "creature-project", data });
    setStatus("Creature project saved.");
  }, [settings]);

  return (
    <AppShell title="CREATURE LAB" badge="PROCEDURAL · 3D · LOCAL" footer="A glyph-rendered creature built from math and a depth buffer. No images, models, keys or WebGL.">
      <section className="cr-intro"><p className="eyebrow">GENERATIVE CREATURES</p><h1>Something alive in <em>characters.</em></h1><p>Inspired by open-source ASCII spider renderers — an original browser creature with animated legs, lighting, spin and pointer tracking.</p></section>
      <div className="cr-layout">
        <aside className="cr-panel">
          <h2>Body</h2>
          <label className="cr-field"><span>Legs <b>{settings.legs}</b></span><input type="range" min={4} max={12} step={2} value={settings.legs} onChange={(e) => update("legs", Number(e.target.value))} /></label>
          <label className="cr-field"><span>Scale <b>{settings.scale}</b></span><input type="range" min={8} max={36} value={settings.scale} onChange={(e) => update("scale", Number(e.target.value))} /></label>
          <label className="cr-field"><span>Columns <b>{settings.cols}</b></span><input type="range" min={40} max={170} step={2} value={settings.cols} onChange={(e) => update("cols", Number(e.target.value))} /></label>
          <label className="cr-field"><span>Rows <b>{settings.rows}</b></span><input type="range" min={20} max={70} step={2} value={settings.rows} onChange={(e) => update("rows", Number(e.target.value))} /></label>
          <h2>Motion</h2>
          <label className="cr-field"><span>Speed <b>{settings.speed.toFixed(2)}</b></span><input type="range" min={0} max={3} step={0.05} value={settings.speed} onChange={(e) => update("speed", Number(e.target.value))} /></label>
          <label className="cr-field"><span>Swing <b>{settings.swing.toFixed(2)}</b></span><input type="range" min={0} max={1} step={0.05} value={settings.swing} onChange={(e) => update("swing", Number(e.target.value))} /></label>
          <label className="cr-field"><span>Spin <b>{settings.spin.toFixed(2)}</b></span><input type="range" min={-1.5} max={1.5} step={0.05} value={settings.spin} onChange={(e) => update("spin", Number(e.target.value))} /></label>
          <label className="cr-field"><span>FPS <b>{settings.fps}</b></span><input type="range" min={8} max={60} value={settings.fps} onChange={(e) => update("fps", Number(e.target.value))} /></label>
          <label className="cr-check"><input type="checkbox" checked={settings.trackPointer} onChange={(e) => update("trackPointer", e.target.checked)} /><span>Track pointer</span></label>
          <button type="button" className="cr-play" onClick={() => update("playing", !settings.playing)}>{settings.playing ? "Pause" : "Play"}</button>
          <h2>Look</h2>
          <label className="cr-field"><span>Character ramp</span><input type="text" value={settings.ramp} maxLength={80} onChange={(e) => update("ramp", e.target.value)} /></label>
          <label className="cr-field"><span>Body colour</span><input type="color" value={settings.fg} onChange={(e) => update("fg", e.target.value)} /></label>
          <label className="cr-field"><span>Eye colour</span><input type="color" value={settings.accent} onChange={(e) => update("accent", e.target.value)} /></label>
          <label className="cr-field"><span>Background</span><input type="color" value={settings.bg} onChange={(e) => update("bg", e.target.value)} /></label>
        </aside>
        <section className="cr-stage">
          <div className="cr-stage-head"><strong>Procedural spider</strong><span>{settings.cols}×{settings.rows} glyphs</span></div>
          <div className="cr-canvas-wrap" onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            pointerRef.current = { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
          }} onPointerLeave={() => { pointerRef.current = null; }}>
            <canvas ref={canvasRef} aria-label="Animated ASCII spider" />
          </div>
          <div className="cr-actions"><button type="button" onClick={exportTxt}>Export TXT</button><button type="button" onClick={exportPng}>Export PNG</button><button type="button" className="primary" onClick={saveProject}>Save Project (.json)</button></div>
          <p className="cr-status" role="status" aria-live="polite">{status}</p>
        </section>
      </div>
    </AppShell>
  );
}
