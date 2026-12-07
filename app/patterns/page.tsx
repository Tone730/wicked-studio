"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import AppShell from "../../components/AppShell";
import { markOnboarding } from "../../components/OnboardingChecklist";
import { addRecentProject } from "../../lib/studioStorage";
import { usePendingProject } from "../../lib/usePendingProject";
import "./patterns.css";

type PatternKind =
  | "ascii" | "bayer" | "halftone" | "hex" | "lego" | "weave"
  | "stripes" | "dots" | "flannel" | "checker" | "bricks"
  | "triangles" | "crosses" | "waves" | "cells" | "mosaic";

type Settings = {
  kind: PatternKind;
  scale: number;
  cols: number;
  contrast: number;
  invert: boolean;
  foreground: string;
  background: string;
  threshold: number;
  glyphs: string;
};

type Source = { name: string; dataUrl: string };

const DEFAULT_SETTINGS: Settings = {
  kind: "ascii",
  scale: 8,
  cols: 80,
  contrast: 1,
  invert: false,
  foreground: "#b69aff",
  background: "#0b0911",
  threshold: 128,
  glyphs: " .:-=+*#%@",
};

const KINDS: { id: PatternKind; label: string; note: string }[] = [
  { id: "ascii", label: "ASCII Grid", note: "Character ramp mapped to luminance" },
  { id: "bayer", label: "Bayer Dither", note: "Ordered 4x4 threshold matrix" },
  { id: "halftone", label: "Halftone", note: "Variable-size dots" },
  { id: "hex", label: "Hex Matrix", note: "Hexagonal cell grid" },
  { id: "lego", label: "LEGO Mosaic", note: "Brick-stud colour blocks" },
  { id: "weave", label: "Weave / Flannel", note: "Interlaced thread pattern" },
  { id: "stripes", label: "Stripes", note: "Angled band pattern" },
  { id: "dots", label: "Dot Grid", note: "Uniform halftone dots" },
  { id: "flannel", label: "Flannel Plaid", note: "Crossed woven thread bands" },
  { id: "checker", label: "Checkerboard", note: "Alternating luminance tiles" },
  { id: "bricks", label: "Brick Wall", note: "Offset masonry blocks" },
  { id: "triangles", label: "Triangles", note: "Tessellated triangular cells" },
  { id: "crosses", label: "Cross Stitch", note: "X marks on a soft grid" },
  { id: "waves", label: "Waves", note: "Sine-driven flow lines" },
  { id: "cells", label: "Cellular / Voronoi", note: "Nearest-seed cell shading" },
  { id: "mosaic", label: "Pixel Mosaic", note: "Quantised luminance blocks" },
];

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image could not be decoded"));
    img.src = src;
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

type PatternProject = {
  format: "wicked-patterns-project";
  version: 1;
  settings: Settings;
  source?: Source;
};

export default function PatternLabPage() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [source, setSource] = useState<Source | null>(null);
  const [status, setStatus] = useState("Load an image, or use the generated sample, to see a pattern.");
  const [rendering, setRendering] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const outputUrls = useRef<string[]>([]);

  const applyProject = useCallback((raw: unknown): boolean => {
    if (!raw || typeof raw !== "object") return false;
    const data = raw as Partial<PatternProject>;
    if (data.format !== "wicked-patterns-project") return false;
    if (data.settings && typeof data.settings === "object") {
      setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    }
    if (data.source && typeof data.source.dataUrl === "string") {
      setSource({ name: String(data.source.name || "image"), dataUrl: data.source.dataUrl });
    }
    setStatus("Pattern project restored.");
    return true;
  }, []);

  usePendingProject("/patterns", applyProject);

  useEffect(() => {
    return () => {
      outputUrls.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const update = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handleFile = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setStatus("Please choose an image file.");
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      setSource({ name: file.name, dataUrl });
      setStatus(`Loaded ${file.name}.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not load image.");
    }
    event.target.value = "";
  }, []);

  const makeSample = useCallback(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const gradient = ctx.createRadialGradient(128, 96, 16, 128, 128, 180);
    gradient.addColorStop(0, "#ffffff");
    gradient.addColorStop(0.45, "#9a8fb0");
    gradient.addColorStop(1, "#100c18");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.arc(170, 80, 46, 0, Math.PI * 2);
    ctx.fill();
    setSource({ name: "sample-gradient", dataUrl: canvas.toDataURL("image/png") });
    setStatus("Generated a sample image. Adjust the controls to explore patterns.");
  }, []);

  const render = useCallback(async () => {
    if (!source) {
      setStatus("Load an image first.");
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    setRendering(true);
    try {
      const img = await loadImage(source.dataUrl);
      const cols = Math.max(8, Math.min(240, Math.floor(settings.cols)));
      const cell = Math.max(2, Math.floor(settings.scale));
      const rows = Math.max(4, Math.floor((cols * img.height) / img.width));
      const width = cols * cell;
      const height = rows * cell;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const probe = document.createElement("canvas");
      probe.width = cols;
      probe.height = rows;
      const pctx = probe.getContext("2d", { willReadFrequently: true });
      if (!pctx) return;
      pctx.drawImage(img, 0, 0, cols, rows);
      const pixels = pctx.getImageData(0, 0, cols, rows).data;

      ctx.fillStyle = settings.background;
      ctx.fillRect(0, 0, width, height);
      const [fr, fg, fb] = hexToRgb(settings.foreground);
      const ramp = settings.glyphs.length > 0 ? settings.glyphs : " .:-=+*#%@";

      const lum = (i: number) => {
        let value = (0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]) / 255;
        value = Math.max(0, Math.min(1, (value - 0.5) * settings.contrast + 0.5));
        return settings.invert ? 1 - value : value;
      };

      ctx.fillStyle = settings.foreground;
      ctx.strokeStyle = settings.foreground;

      for (let y = 0; y < rows; y += 1) {
        for (let x = 0; x < cols; x += 1) {
          const i = (y * cols + x) * 4;
          const value = lum(i);
          const cx = x * cell + cell / 2;
          const cy = y * cell + cell / 2;

          switch (settings.kind) {
            case "ascii": {
              const index = Math.min(ramp.length - 1, Math.floor(value * ramp.length));
              ctx.font = `${Math.max(6, cell)}px ui-monospace, monospace`;
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(ramp[index] ?? " ", cx, cy);
              break;
            }
            case "bayer": {
              const threshold = BAYER4[y % 4][x % 4] / 16;
              if (value > threshold) ctx.fillRect(x * cell, y * cell, cell, cell);
              break;
            }
            case "halftone":
            case "dots": {
              const radius = settings.kind === "halftone"
                ? (cell / 2) * Math.sqrt(value)
                : cell * 0.28;
              if (radius > 0.3) {
                ctx.beginPath();
                ctx.arc(cx, cy, radius, 0, Math.PI * 2);
                ctx.fill();
              }
              break;
            }
            case "hex": {
              const r = cell * 0.48;
              ctx.beginPath();
              for (let k = 0; k < 6; k += 1) {
                const a = (Math.PI / 3) * k - Math.PI / 6;
                const px = cx + Math.cos(a) * r;
                const py = cy + Math.sin(a) * r;
                if (k === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.closePath();
              ctx.globalAlpha = value;
              ctx.fill();
              ctx.globalAlpha = 1;
              break;
            }
            case "lego": {
              const shade = Math.round(value * 3) / 3;
              ctx.fillStyle = `rgb(${Math.round(fr * shade)}, ${Math.round(fg * shade)}, ${Math.round(fb * shade)})`;
              ctx.fillRect(x * cell, y * cell, cell - 1, cell - 1);
              ctx.beginPath();
              ctx.fillStyle = settings.background;
              ctx.arc(cx, cy, Math.max(1, cell * 0.12), 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = settings.foreground;
              break;
            }
            case "weave": {
              const horizontal = (x + y) % 2 === 0;
              ctx.globalAlpha = 0.25 + value * 0.75;
              if (horizontal) ctx.fillRect(x * cell, cy - 1, cell, Math.max(1, cell * 0.3));
              else ctx.fillRect(cx - 1, y * cell, Math.max(1, cell * 0.3), cell);
              ctx.globalAlpha = 1;
              break;
            }
            case "stripes": {
              if ((x + y) % Math.max(2, Math.round(cell / 2)) < 2 && value > 0.35) {
                ctx.fillRect(x * cell, y * cell, cell, cell);
              }
              break;
            }
            case "flannel": {
              const band = Math.max(2, Math.round(cell / 2));
              const vertical = x % band < 2;
              const horizontal = y % band < 2;
              if (vertical || horizontal) {
                ctx.globalAlpha = 0.2 + value * 0.6;
                ctx.fillStyle = vertical ? settings.foreground : `rgb(${Math.round(fr * 0.7)}, ${Math.round(fg * 0.7)}, ${Math.round(fb * 0.7)})`;
                ctx.fillRect(x * cell, y * cell, cell, cell);
                ctx.globalAlpha = 1;
                ctx.fillStyle = settings.foreground;
              }
              break;
            }
            case "checker": {
              if ((x + y) % 2 === 0 && value > settings.threshold / 255) {
                ctx.fillRect(x * cell, y * cell, cell, cell);
              }
              break;
            }
            case "bricks": {
              const rowsPerBrick = Math.max(2, Math.round(cell / 3));
              const offset = Math.floor(y / rowsPerBrick) % 2 === 0 ? 0 : 2;
              if ((x + offset) % 4 < 3 && value > 0.3) {
                ctx.globalAlpha = 0.3 + value * 0.7;
                ctx.fillRect(x * cell, y * cell, cell - 1, cell - 1);
                ctx.globalAlpha = 1;
              }
              break;
            }
            case "triangles": {
              ctx.globalAlpha = value;
              ctx.beginPath();
              if ((x + y) % 2 === 0) {
                ctx.moveTo(x * cell, y * cell);
                ctx.lineTo((x + 1) * cell, y * cell);
                ctx.lineTo(cx, (y + 1) * cell);
              } else {
                ctx.moveTo(x * cell, (y + 1) * cell);
                ctx.lineTo((x + 1) * cell, (y + 1) * cell);
                ctx.lineTo(cx, y * cell);
              }
              ctx.closePath();
              ctx.fill();
              ctx.globalAlpha = 1;
              break;
            }
            case "crosses": {
              if (value > 0.28) {
                ctx.globalAlpha = value;
                ctx.lineWidth = Math.max(1, cell * 0.12);
                ctx.beginPath();
                ctx.moveTo(cx - cell * 0.3, cy - cell * 0.3);
                ctx.lineTo(cx + cell * 0.3, cy + cell * 0.3);
                ctx.moveTo(cx + cell * 0.3, cy - cell * 0.3);
                ctx.lineTo(cx - cell * 0.3, cy + cell * 0.3);
                ctx.stroke();
                ctx.globalAlpha = 1;
              }
              break;
            }
            case "waves": {
              const wave = Math.sin(x * 0.35 + y * 0.12) * 0.5 + 0.5;
              if (Math.abs(value - wave) < 0.18) ctx.fillRect(x * cell, y * cell, cell, cell);
              break;
            }
            case "cells": {
              const seedX = (x % 7) / 7;
              const seedY = (y % 7) / 7;
              const dist = Math.hypot(x / cols - seedX, y / rows - seedY);
              ctx.globalAlpha = Math.max(0, 1 - dist * 4) * value;
              ctx.fillRect(x * cell, y * cell, cell, cell);
              ctx.globalAlpha = 1;
              break;
            }
            case "mosaic": {
              const shade = Math.round(value * 5) / 5;
              ctx.fillStyle = `rgb(${Math.round(fr * shade)}, ${Math.round(fg * shade)}, ${Math.round(fb * shade)})`;
              ctx.fillRect(x * cell, y * cell, cell, cell);
              ctx.fillStyle = settings.foreground;
              break;
            }
          }
        }
      }
      setStatus(`Rendered ${settings.kind} pattern at ${width}×${height}.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not render pattern.");
    } finally {
      setRendering(false);
    }
  }, [source, settings]);

  useEffect(() => {
    if (!source) return;
    const id = window.setTimeout(() => { void render(); }, 180);
    return () => window.clearTimeout(id);
  }, [source, settings, render]);

  const download = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) { setStatus("Could not export PNG."); return; }
      const url = URL.createObjectURL(blob);
      outputUrls.current.push(url);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `wicked-${settings.kind}-pattern.png`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      setStatus("Pattern exported as PNG.");
    }, "image/png");
  }, [settings.kind]);

  const saveProject = useCallback(() => {
    if (!source) { setStatus("Load an image before saving."); return; }
    const data: PatternProject = { format: "wicked-patterns-project", version: 1, settings, source };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    outputUrls.current.push(url);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "wicked-patterns.wickedproject";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    addRecentProject({
      id: "patterns-project",
      name: "Pattern Lab",
      href: "/patterns",
      kind: "patterns-project",
      data,
    });
    markOnboarding("save");
    setStatus("Pattern project saved.");
  }, [source, settings]);

  const selectedKind = useMemo(
    () => KINDS.find((k) => k.id === settings.kind) ?? KINDS[0],
    [settings.kind],
  );

  return (
    <AppShell
      title="PATTERN LAB"
      badge="MESHIC-INSPIRED · LOCAL CANVAS"
      footer="Procedural patterns rendered on your device. No upload, account or key required."
    >
      <section className="pattern-intro">
        <p className="eyebrow">PROCEDURAL PATTERNS</p>
        <h1>Turn any image into a <em>pattern study.</em></h1>
        <p>ASCII, ordered dithering, halftone, hex, brick mosaic, weave and stripes — all generated locally with Canvas.</p>
      </section>

      <div className="pattern-layout">
        <aside className="pattern-panel">
          <h2>Pattern type</h2>
          <div className="pattern-kind-list">
            {KINDS.map((kind) => (
              <button
                type="button"
                key={kind.id}
                className={`pattern-kind${settings.kind === kind.id ? " active" : ""}`}
                onClick={() => update("kind", kind.id)}
              >
                <strong>{kind.label}</strong>
                <small>{kind.note}</small>
              </button>
            ))}
          </div>

          <h2>Source</h2>
          <div className="pattern-row">
            <button type="button" className="primary" onClick={() => fileRef.current?.click()}>Choose image</button>
            <button type="button" onClick={makeSample}>Use sample</button>
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="pattern-hidden" onChange={handleFile} aria-label="Choose source image" />
          {source && <p className="pattern-source">Source: {source.name}</p>}

          <h2>Controls</h2>
          <label className="pattern-field">
            <span>Cell size <b>{settings.scale}px</b></span>
            <input type="range" min={3} max={24} value={settings.scale} onChange={(e) => update("scale", Number(e.target.value))} />
          </label>
          <label className="pattern-field">
            <span>Columns <b>{settings.cols}</b></span>
            <input type="range" min={16} max={200} step={4} value={settings.cols} onChange={(e) => update("cols", Number(e.target.value))} />
          </label>
          <label className="pattern-field">
            <span>Contrast <b>{settings.contrast.toFixed(2)}</b></span>
            <input type="range" min={0.5} max={3} step={0.05} value={settings.contrast} onChange={(e) => update("contrast", Number(e.target.value))} />
          </label>
          <label className="pattern-field">
            <span>Foreground</span>
            <input type="color" value={settings.foreground} onChange={(e) => update("foreground", e.target.value)} />
          </label>
          <label className="pattern-field">
            <span>Background</span>
            <input type="color" value={settings.background} onChange={(e) => update("background", e.target.value)} />
          </label>
          <label className="pattern-field">
            <span>Threshold <b>{settings.threshold}</b></span>
            <input type="range" min={0} max={255} value={settings.threshold} onChange={(e) => update("threshold", Number(e.target.value))} />
          </label>
          <label className="pattern-check">
            <input type="checkbox" checked={settings.invert} onChange={(e) => update("invert", e.target.checked)} />
            <span>Invert luminance</span>
          </label>
          {settings.kind === "ascii" && (
            <label className="pattern-field">
              <span>Character ramp</span>
              <input type="text" value={settings.glyphs} maxLength={40} onChange={(e) => update("glyphs", e.target.value)} />
            </label>
          )}
        </aside>

        <section className="pattern-stage">
          <div className="pattern-stage-head">
            <div>
              <strong>{selectedKind.label}</strong>
              <small>{selectedKind.note}</small>
            </div>
            <div className="pattern-actions">
              <button type="button" onClick={() => void render()} disabled={!source || rendering}>
                {rendering ? "Rendering…" : "Render"}
              </button>
              <button type="button" onClick={download} disabled={!source}>Download PNG</button>
              <button type="button" onClick={saveProject} disabled={!source}>Save Project</button>
            </div>
          </div>
          <div className="pattern-canvas-wrap">
            <canvas ref={canvasRef} aria-label={`${selectedKind.label} pattern preview`} />
            {!source && (
              <div className="pattern-empty">
                <strong>No source image</strong>
                <p>Choose an image or generate the built-in sample to start.</p>
              </div>
            )}
          </div>
          <p className="pattern-status" role="status" aria-live="polite">{status}</p>
        </section>
      </div>
    </AppShell>
  );
}
