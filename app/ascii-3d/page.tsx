"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../lib/studioStorage";
import { usePendingProject } from "../../lib/usePendingProject";
import "./ascii-3d.css";

type Shape = "donut" | "sphere" | "cube" | "helix";
type Settings = {
  shape: Shape;
  cols: number;
  rows: number;
  speedX: number;
  speedY: number;
  scale: number;
  ramp: string;
  light: number;
  playing: boolean;
  fps: number;
  fg: string;
  bg: string;
};

const DEFAULT_SETTINGS: Settings = {
  shape: "donut", cols: 90, rows: 42, speedX: 0.7, speedY: 0.45,
  scale: 22, ramp: ".,-~:;=!*#$@", light: 0.6, playing: true, fps: 24,
  fg: "#e8dcff", bg: "#05040a",
};

type Project = { format: "wicked-ascii-3d-project"; version: 1; settings: Settings };

const SHAPES: { id: Shape; label: string }[] = [
  { id: "donut", label: "Torus / Donut" },
  { id: "sphere", label: "Sphere" },
  { id: "cube", label: "Cube" },
  { id: "helix", label: "Helix" },
];

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

function rotate(x: number, y: number, z: number, a: number, b: number) {
  const ca = Math.cos(a); const sa = Math.sin(a);
  const y1 = y * ca - z * sa;
  const z1 = y * sa + z * ca;
  const cb = Math.cos(b); const sb = Math.sin(b);
  return { x: x * cb - z1 * sb, y: y1, z: x * sb + z1 * cb };
}

function renderFrame(s: Settings, time: number, grid: string[][], depth: Float32Array) {
  const chars = Array.from(s.ramp || ".,-~:;=!*#$@");
  for (let y = 0; y < s.rows; y++) grid[y].fill(" ");
  depth.fill(-1e9);
  const cx = s.cols / 2;
  const cy = s.rows / 2;
  const a = time * s.speedX;
  const b = time * s.speedY;
  const light = { x: 0, y: Math.cos(s.light), z: -Math.sin(s.light) };

  const put = (sx: number, sy: number, z: number, lum: number) => {
    const x = Math.round(cx + sx);
    const y = Math.round(cy - sy);
    if (x < 0 || x >= s.cols || y < 0 || y >= s.rows) return;
    const index = y * s.cols + x;
    if (depth[index] >= z) return;
    depth[index] = z;
    const ci = clamp(Math.floor(lum * chars.length), 0, chars.length - 1);
    grid[y][x] = chars[ci] || " ";
  };

  if (s.shape === "donut") {
    const R = 2; const r = 0.85;
    for (let u = 0; u < Math.PI * 2; u += 0.07) {
      for (let v = 0; v < Math.PI * 2; v += 0.03) {
        const nx = Math.cos(u) * Math.cos(v);
        const ny = Math.cos(u) * Math.sin(v);
        const nz = Math.sin(u);
        const p = rotate((R + r * Math.cos(u)) * Math.cos(v), (R + r * Math.cos(u)) * Math.sin(v), r * Math.sin(u), a, b);
        const n = rotate(nx, ny, nz, a, b);
        const z = p.z + 5;
        const ooz = 1 / z;
        const lum = clamp(n.x * light.x + n.y * light.y + n.z * light.z);
        put(p.x * s.scale * ooz, p.y * s.scale * ooz * 0.55, z, lum);
      }
    }
  } else if (s.shape === "sphere") {
    for (let lat = 0; lat < Math.PI; lat += 0.045) {
      for (let lon = 0; lon < Math.PI * 2; lon += 0.045) {
        const nx = Math.sin(lat) * Math.cos(lon);
        const ny = Math.sin(lat) * Math.sin(lon);
        const nz = Math.cos(lat);
        const p = rotate(nx * 1.8, ny * 1.8, nz * 1.8, a, b);
        const n = rotate(nx, ny, nz, a, b);
        const z = p.z + 5;
        const lum = clamp(n.x * light.x + n.y * light.y + n.z * light.z);
        put(p.x * s.scale / z, p.y * s.scale * 0.55 / z, z, lum);
      }
    }
  } else if (s.shape === "cube") {
    const faces = [
      { axis: 2 as const, value: 1 }, { axis: 2 as const, value: -1 },
      { axis: 0 as const, value: 1 }, { axis: 0 as const, value: -1 },
      { axis: 1 as const, value: 1 }, { axis: 1 as const, value: -1 },
    ];
    for (const face of faces) {
      for (let u = -1; u <= 1; u += 0.06) {
        for (let v = -1; v <= 1; v += 0.06) {
          let x = 0; let y = 0; let z = 0;
          if (face.axis === 2) { x = u * 1.5; y = v * 1.5; z = face.value * 1.5; }
          else if (face.axis === 0) { x = face.value * 1.5; y = v * 1.5; z = u * 1.5; }
          else { x = u * 1.5; y = face.value * 1.5; z = v * 1.5; }
          const p = rotate(x, y, z, a, b);
          const n = rotate(face.axis === 0 ? face.value : 0, face.axis === 1 ? face.value : 0, face.axis === 2 ? face.value : 0, a, b);
          const depthZ = p.z + 6;
          const lum = clamp(0.15 + 0.85 * (n.x * light.x + n.y * light.y + n.z * light.z));
          put(p.x * s.scale * 0.9 / depthZ, p.y * s.scale * 0.5 / depthZ, depthZ, lum);
        }
      }
    }
  } else {
    for (let t = 0; t < Math.PI * 8; t += 0.02) {
      const x = Math.cos(t) * 1.6;
      const y = Math.sin(t) * 1.6;
      const z = (t / (Math.PI * 8)) * 4 - 2;
      const p = rotate(x, y, z, a, b);
      const depthZ = p.z + 6;
      const lum = clamp(0.4 + 0.6 * (p.z + 2) / 4);
      put(p.x * s.scale * 0.9 / depthZ, p.y * s.scale * 0.5 / depthZ, depthZ, lum);
    }
  }
}

export default function Ascii3DPage() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState("A 3D scene drawn entirely with characters. Every frame is local math, no WebGL.");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const settingsRef = useRef(settings);
  const gridRef = useRef<string[][]>([]);
  const timeRef = useRef(0);
  settingsRef.current = settings;

  const applyProject = useCallback((raw: unknown): boolean => {
    if (!raw || typeof raw !== "object") return false;
    const data = raw as Partial<Project>;
    if (data.format !== "wicked-ascii-3d-project") return false;
    if (data.settings && typeof data.settings === "object") setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    setStatus("3D ASCII project restored.");
    return true;
  }, []);
  usePendingProject("/ascii-3d", applyProject);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const fontPx = 12;
    const charW = fontPx * 0.62;
    const lineH = fontPx * 1.15;
    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const s = settingsRef.current;
      const interval = 1000 / Math.max(1, s.fps);
      if (now - last < interval) return;
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0.016;
      last = now;
      if (s.playing) timeRef.current += dt;
      if (gridRef.current.length !== s.rows || gridRef.current[0]?.length !== s.cols) {
        gridRef.current = Array.from({ length: s.rows }, () => new Array(s.cols).fill(" "));
      }
      const grid = gridRef.current;
      renderFrame(s, timeRef.current, grid, new Float32Array(s.rows * s.cols));
      canvas.width = s.cols * charW;
      canvas.height = s.rows * lineH;
      ctx.fillStyle = s.bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = `${fontPx}px ui-monospace, monospace`;
      ctx.textBaseline = "top";
      ctx.fillStyle = s.fg;
      for (let y = 0; y < s.rows; y++) ctx.fillText(grid[y].join(""), 0, y * lineH);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const update = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }, []);

  const exportTxt = useCallback(() => {
    const blob = new Blob([gridRef.current.map((row) => row.join("")).join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = `wicked-3d-${settings.shape}.txt`; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    setStatus("ASCII frame exported as text.");
  }, [settings.shape]);

  const exportPng = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const anchor = document.createElement("a");
    anchor.href = canvas.toDataURL("image/png");
    anchor.download = `wicked-3d-${settings.shape}.png`;
    anchor.click();
    setStatus("Frame exported as PNG.");
  }, [settings.shape]);

  const saveProject = useCallback(() => {
    const data: Project = { format: "wicked-ascii-3d-project", version: 1, settings };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "wicked-ascii-3d-project.json"; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    addRecentProject({ id: "ascii-3d-project", name: "ASCII 3D", href: "/ascii-3d", kind: "ascii-3d-project", data });
    setStatus("3D ASCII project saved.");
  }, [settings]);

  return (
    <AppShell title="ASCII 3D" badge="PURE MATH · NO WEBGL" footer="Rotating 3D shapes rendered as characters with a depth buffer and per-pixel lighting. Everything runs locally.">
      <section className="a3-intro"><p className="eyebrow">TERMINAL RENDERING</p><h1>3D worlds made of <em>characters.</em></h1><p>Inspired by terminal donut renderers — rebuilt as an interactive local studio with animation, lighting and exports.</p></section>
      <div className="a3-layout">
        <aside className="a3-panel">
          <h2>Shape</h2>
          <div className="a3-shapes">{SHAPES.map((shape) => <button type="button" key={shape.id} className={settings.shape === shape.id ? "active" : ""} onClick={() => update("shape", shape.id)}>{shape.label}</button>)}</div>
          <h2>Render</h2>
          <label className="a3-field"><span>Columns <b>{settings.cols}</b></span><input type="range" min={40} max={180} step={2} value={settings.cols} onChange={(e) => update("cols", Number(e.target.value))} /></label>
          <label className="a3-field"><span>Rows <b>{settings.rows}</b></span><input type="range" min={18} max={70} step={2} value={settings.rows} onChange={(e) => update("rows", Number(e.target.value))} /></label>
          <label className="a3-field"><span>Scale <b>{settings.scale}</b></span><input type="range" min={8} max={40} value={settings.scale} onChange={(e) => update("scale", Number(e.target.value))} /></label>
          <label className="a3-field"><span>Rotation X <b>{settings.speedX.toFixed(2)}</b></span><input type="range" min={-2} max={2} step={0.05} value={settings.speedX} onChange={(e) => update("speedX", Number(e.target.value))} /></label>
          <label className="a3-field"><span>Rotation Y <b>{settings.speedY.toFixed(2)}</b></span><input type="range" min={-2} max={2} step={0.05} value={settings.speedY} onChange={(e) => update("speedY", Number(e.target.value))} /></label>
          <label className="a3-field"><span>Light angle <b>{settings.light.toFixed(2)}</b></span><input type="range" min={0} max={1.5} step={0.05} value={settings.light} onChange={(e) => update("light", Number(e.target.value))} /></label>
          <label className="a3-field"><span>FPS <b>{settings.fps}</b></span><input type="range" min={8} max={60} value={settings.fps} onChange={(e) => update("fps", Number(e.target.value))} /></label>
          <label className="a3-field"><span>Character ramp</span><input type="text" value={settings.ramp} maxLength={40} onChange={(e) => update("ramp", e.target.value)} /></label>
          <label className="a3-field"><span>Foreground</span><input type="color" value={settings.fg} onChange={(e) => update("fg", e.target.value)} /></label>
          <label className="a3-field"><span>Background</span><input type="color" value={settings.bg} onChange={(e) => update("bg", e.target.value)} /></label>
          <button type="button" className="a3-play" onClick={() => update("playing", !settings.playing)}>{settings.playing ? "Pause" : "Play"}</button>
        </aside>
        <section className="a3-stage">
          <div className="a3-stage-head"><strong>{SHAPES.find((x) => x.id === settings.shape)?.label}</strong><span>{settings.cols}×{settings.rows} chars</span></div>
          <div className="a3-canvas-wrap"><canvas ref={canvasRef} aria-label="Animated 3D ASCII artwork" /></div>
          <div className="a3-actions"><button type="button" onClick={exportTxt}>Export TXT</button><button type="button" onClick={exportPng}>Export PNG</button><button type="button" className="primary" onClick={saveProject}>Save Project (.json)</button></div>
          <p className="a3-status" role="status" aria-live="polite">{status}</p>
        </section>
      </div>
    </AppShell>
  );
}
