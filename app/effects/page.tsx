"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../lib/studioStorage";
import { usePendingProject } from "../../lib/usePendingProject";
import "./effects.css";

type EffectId =
  | "orb" | "topo" | "refract" | "chromatic" | "bubbles" | "depth"
  | "fluid" | "shape" | "terrain" | "fan" | "glass" | "liquid"
  | "pointer" | "fractal" | "particles" | "starfield" | "liquidfill" | "tilt";

type Settings = {
  colorA: string;
  colorB: string;
  speed: number;
  intensity: number;
  text: string;
  background: string;
  density: number;
};

const DEFAULT_SETTINGS: Settings = {
  colorA: "#b69aff",
  colorB: "#7c3aed",
  speed: 1,
  intensity: 0.7,
  text: "WICKED",
  background: "#0b0912",
  density: 0.7,
};

const EFFECTS: { id: EffectId; label: string; note: string }[] = [
  { id: "orb", label: "Liquid Glass Orb", note: "Animated gradient sphere with refraction rings" },
  { id: "topo", label: "Topographic Flow", note: "Moving contour lines on canvas" },
  { id: "refract", label: "Refracted Text", note: "Layered chromatic text displacement" },
  { id: "chromatic", label: "Chromatic Button", note: "Colour-shifting interactive button" },
  { id: "bubbles", label: "Bubble UI", note: "Floating iridescent bubbles" },
  { id: "depth", label: "Depth Field", note: "Parallax particles following the pointer" },
  { id: "fluid", label: "Fluid Typing", note: "Hero text over a rippling fluid background" },
  { id: "shape", label: "Shape Physics", note: "Falling shapes with gravity and bounce" },
  { id: "terrain", label: "Topographic Terrain", note: "Layered height-map contour surface" },
  { id: "fan", label: "Fan Gallery", note: "Spread-out card gallery with hover focus" },
  { id: "glass", label: "Glass Slab Logo", note: "Dimensional glass tile with lit edges" },
  { id: "liquid", label: "Liquid Glass Logo", note: "Revealed text behind a frosted panel" },
  { id: "pointer", label: "Showcase Pointer", note: "Custom cursor with a trailing spotlight" },
  { id: "fractal", label: "Fractal Glass", note: "Recursive refractive gradient shards" },
  { id: "particles", label: "Particle Wave", note: "Canvas particle field with wave motion" },
  { id: "starfield", label: "Starfield", note: "Flying stars with adjustable density" },
  { id: "liquidfill", label: "Liquid Fill", note: "Wavy animated liquid level" },
  { id: "tilt", label: "Kinesis Tilt", note: "Pointer-driven parallax tilt card" },
];

const FAVORITES_KEY = "wicked-effects-favorites";
const PRESETS_KEY = "wicked-effects-presets";

type EffectPreset = { name: string; effect: EffectId; settings: Settings };

type EffectProject = {
  format: "wicked-effects-project";
  version: 1;
  effect: EffectId;
  settings: Settings;
};

function TopoCanvas({ settings }: { settings: Settings }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    let id = 0;
    const draw = () => {
      const width = canvas.width;
      const height = canvas.height;
      ctx.fillStyle = settings.colorB;
      ctx.globalAlpha = 0.18;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1.2;
      const lines = 16;
      for (let i = 0; i < lines; i += 1) {
        const phase = frame * 0.012 * settings.speed + i * 0.45;
        ctx.strokeStyle = settings.colorA;
        ctx.globalAlpha = 0.15 + (i / lines) * (0.5 * settings.intensity);
        ctx.beginPath();
        for (let x = 0; x <= width; x += 8) {
          const nx = x / width;
          const y = height * 0.5 + Math.sin(nx * 7 + phase) * height * 0.18 +
            Math.sin(nx * 13 - phase * 0.6) * height * 0.06 + (i - lines / 2) * 7;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      frame += 1;
      id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [settings]);
  return <canvas ref={ref} width={520} height={300} aria-label="Animated topographic contour lines" />;
}

function DepthField({ settings }: { settings: Settings }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const points = Array.from({ length: 90 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      z: 0.3 + Math.random() * 0.7,
    }));
    let mx = canvas.width / 2;
    let my = canvas.height / 2;
    let id = 0;
    const onMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      mx = ((event.clientX - rect.left) / rect.width) * canvas.width;
      my = ((event.clientY - rect.top) / rect.height) * canvas.height;
    };
    canvas.addEventListener("pointermove", onMove);
    const draw = () => {
      ctx.fillStyle = "#0b0911";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (const p of points) {
        const tx = mx + (p.x - mx) * (0.6 + p.z * settings.intensity);
        const ty = my + (p.y - my) * (0.6 + p.z * settings.intensity);
        ctx.beginPath();
        ctx.fillStyle = settings.colorA;
        ctx.globalAlpha = 0.2 + p.z * 0.6;
        ctx.arc(tx, ty, p.z * 3 * settings.speed, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      id = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(id);
      canvas.removeEventListener("pointermove", onMove);
    };
  }, [settings]);
  return <canvas ref={ref} width={520} height={300} aria-label="Interactive depth particle field" />;
}

type PhysicsShape = { x: number; y: number; vx: number; vy: number; r: number; sides: number };

function ShapePhysicsCanvas({ settings }: { settings: Settings }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const shapes: PhysicsShape[] = Array.from({ length: 22 }, () => ({
      x: 40 + Math.random() * (canvas.width - 80),
      y: Math.random() * canvas.height * 0.4,
      vx: (Math.random() - 0.5) * 2,
      vy: 0,
      r: 7 + Math.random() * 15,
      sides: 3 + Math.floor(Math.random() * 5),
    }));
    let id = 0;
    const draw = () => {
      ctx.fillStyle = "#0b0911";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (const s of shapes) {
        s.vy += 0.18 * settings.speed;
        s.x += s.vx;
        s.y += s.vy;
        if (s.y + s.r >= canvas.height) {
          s.y = canvas.height - s.r;
          s.vy *= -0.7 * settings.intensity;
          if (Math.abs(s.vy) < 0.5) s.vy = 0;
        }
        if (s.x - s.r < 0 || s.x + s.r > canvas.width) s.vx *= -1;
        ctx.beginPath();
        for (let k = 0; k < s.sides; k += 1) {
          const a = (Math.PI * 2 * k) / s.sides - Math.PI / 2;
          const px = s.x + Math.cos(a) * s.r;
          const py = s.y + Math.sin(a) * s.r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = kColor(s.sides, settings);
        ctx.globalAlpha = 0.8;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [settings]);
  return <canvas ref={ref} width={520} height={300} aria-label="Falling physics shapes" />;
}

function kColor(sides: number, settings: Settings): string {
  return sides % 2 === 0 ? settings.colorA : settings.colorB;
}

function TerrainCanvas({ settings }: { settings: Settings }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let t = 0;
    let id = 0;
    const draw = () => {
      ctx.fillStyle = "#080610";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const layers = 12;
      for (let layer = 0; layer < layers; layer += 1) {
        const depth = layer / layers;
        ctx.beginPath();
        for (let x = 0; x <= canvas.width; x += 6) {
          const nx = x / canvas.width;
          const y = canvas.height * 0.35 + depth * canvas.height * 0.5 +
            Math.sin(nx * 6 + t * settings.speed + layer * 0.35) * (28 + depth * 44) +
            Math.sin(nx * 15 - t * 0.6 + layer) * 12;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.lineTo(canvas.width, canvas.height);
        ctx.lineTo(0, canvas.height);
        ctx.closePath();
        ctx.fillStyle = depth % 2 === 0 ? settings.colorB : "#14101f";
        ctx.globalAlpha = 0.35 + depth * 0.4 * settings.intensity;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      t += 0.01;
      id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [settings]);
  return <canvas ref={ref} width={520} height={300} aria-label="Animated topographic terrain" />;
}

function FractalGlassCanvas({ settings }: { settings: Settings }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let t = 0;
    let id = 0;
    const draw = () => {
      ctx.fillStyle = "#0b0911";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const drawShard = (x: number, y: number, size: number, depth: number, angle: number) => {
        if (depth > 5 || size < 4) return;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle + Math.sin(t * settings.speed + depth) * 0.15);
        const grad = ctx.createLinearGradient(-size, -size, size, size);
        grad.addColorStop(0, depth % 2 ? settings.colorA : "#ffffff");
        grad.addColorStop(1, settings.colorB);
        ctx.fillStyle = grad;
        ctx.globalAlpha = (0.12 + (6 - depth) * 0.06) * settings.intensity;
        ctx.beginPath();
        ctx.moveTo(0, -size);
        ctx.lineTo(size * 0.8, size * 0.6);
        ctx.lineTo(-size * 0.8, size * 0.6);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = settings.colorA;
        ctx.globalAlpha = 0.25;
        ctx.stroke();
        ctx.restore();
        const next = size * 0.55;
        drawShard(x - size * 0.35, y - size * 0.2, next, depth + 1, angle - 0.4);
        drawShard(x + size * 0.35, y + size * 0.15, next, depth + 1, angle + 0.5);
      };
      drawShard(canvas.width / 2, canvas.height / 2, 110, 0, 0);
      ctx.globalAlpha = 1;
      t += 0.012;
      id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [settings]);
  return <canvas ref={ref} width={520} height={300} aria-label="Recursive fractal glass shards" />;
}

function ParticleWaveCanvas({ settings }: { settings: Settings }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const count = Math.floor(60 + settings.density * 180);
    const points = Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), s: Math.random() }));
    let t = 0;
    let id = 0;
    const draw = () => {
      t += 0.012 * settings.speed;
      ctx.fillStyle = settings.background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (const p of points) {
        const x = p.x * canvas.width + Math.sin(t + p.y * 9 + p.s * 6) * 16 * settings.intensity;
        const y = p.y * canvas.height + Math.cos(t * 0.8 + p.x * 11) * 12 * settings.intensity;
        const r = (1 + p.s * 2.6) * (0.6 + settings.intensity * 0.8);
        ctx.beginPath();
        ctx.fillStyle = p.s > 0.5 ? settings.colorA : settings.colorB;
        ctx.globalAlpha = 0.25 + p.s * 0.7;
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [settings]);
  return <canvas ref={ref} width={520} height={300} aria-label="Animated particle wave" />;
}

function StarfieldCanvas({ settings }: { settings: Settings }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const count = Math.floor(60 + settings.density * 200);
    const stars = Array.from({ length: count }, () => ({ x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2, z: Math.random() * 2 + 0.2 }));
    let id = 0;
    const draw = () => {
      ctx.fillStyle = settings.background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (const star of stars) {
        star.z -= 0.008 * settings.speed;
        if (star.z <= 0.1) {
          star.x = (Math.random() - 0.5) * 2;
          star.y = (Math.random() - 0.5) * 2;
          star.z = 2;
        }
        const k = 1 / star.z;
        const x = canvas.width / 2 + star.x * k * canvas.width * 0.45;
        const y = canvas.height / 2 + star.y * k * canvas.height * 0.45;
        const r = Math.max(0.4, (2 - star.z) * 1.5 * (0.4 + settings.intensity));
        ctx.fillStyle = star.x > 0 ? settings.colorA : settings.colorB;
        ctx.globalAlpha = clamp01(1 - star.z / 2.2);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [settings]);
  return <canvas ref={ref} width={520} height={300} aria-label="Flying starfield" />;
}

function clamp01(v: number) { return Math.max(0, Math.min(1, v)); }

function LiquidFillCanvas({ settings }: { settings: Settings }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let t = 0;
    let id = 0;
    const draw = () => {
      t += 0.02 * settings.speed;
      const level = canvas.height * (0.25 + settings.intensity * 0.5);
      ctx.fillStyle = settings.background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const gradient = ctx.createLinearGradient(0, level, 0, canvas.height);
      gradient.addColorStop(0, settings.colorA);
      gradient.addColorStop(1, settings.colorB);
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(0, canvas.height);
      for (let x = 0; x <= canvas.width; x += 6) {
        const y = level + Math.sin(x * 0.025 + t) * 10 * settings.density + Math.sin(x * 0.011 - t * 0.6) * 6;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(canvas.width, canvas.height);
      ctx.closePath();
      ctx.fill();
      id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [settings]);
  return <canvas ref={ref} width={520} height={300} aria-label="Animated liquid fill" />;
}

function TiltCard({ settings }: { settings: Settings }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className="fx-tilt-card"
      style={{ "--effect-a": settings.colorA, "--effect-b": settings.colorB } as React.CSSProperties}
      onPointerMove={(event) => {
        const node = ref.current;
        if (!node) return;
        const rect = node.getBoundingClientRect();
        const px = (event.clientX - rect.left) / rect.width - 0.5;
        const py = (event.clientY - rect.top) / rect.height - 0.5;
        node.style.transform = `perspective(700px) rotateY(${px * 28 * settings.intensity}deg) rotateX(${-py * 28 * settings.intensity}deg) translateZ(10px)`;
      }}
      onPointerLeave={() => { if (ref.current) ref.current.style.transform = "perspective(700px) rotateY(0deg) rotateX(0deg)"; }}
    >
      <strong>{settings.text}</strong>
      <small>Tilt · parallax · drag-free</small>
    </div>
  );
}

export default function EffectsLabPage() {
  const [effect, setEffect] = useState<EffectId>("orb");
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState("Pick an effect and tune the controls. Everything renders live in your browser.");
  const [search, setSearch] = useState("");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [presets, setPresets] = useState<{ name: string; effect: EffectId; settings: Settings }[]>([]);
  const [presetName, setPresetName] = useState("");
  const [selectedFan, setSelectedFan] = useState(0);
  const [clickEnergy, setClickEnergy] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const pointerRef = useRef<HTMLDivElement>(null);

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (effect !== "pointer" || !pointerRef.current) return;
    const rect = pointerRef.current.getBoundingClientRect();
    pointerRef.current.style.setProperty("--px", `${event.clientX - rect.left}px`);
    pointerRef.current.style.setProperty("--py", `${event.clientY - rect.top}px`);
  }, [effect]);

  const applyProject = useCallback((raw: unknown): boolean => {
    if (!raw || typeof raw !== "object") return false;
    const data = raw as Partial<EffectProject>;
    if (data.format !== "wicked-effects-project") return false;
    if (data.effect && EFFECTS.some((item) => item.id === data.effect)) setEffect(data.effect ?? "orb");
    if (data.settings && typeof data.settings === "object") setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    setStatus("Effect settings restored.");
    return true;
  }, []);
  usePendingProject("/effects", applyProject);

  useEffect(() => {
    try {
      const fav = JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");
      const pre = JSON.parse(localStorage.getItem(PRESETS_KEY) || "[]");
      if (Array.isArray(fav)) setFavorites(fav.filter((v): v is string => typeof v === "string"));
      if (Array.isArray(pre)) setPresets(pre.filter((p): p is EffectPreset => p && typeof p.name === "string" && !!p.settings));
    } catch { /* ignore corrupt local data */ }
  }, []);

  useEffect(() => {
    try { localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites)); } catch { /* ignore */ }
  }, [favorites]);

  useEffect(() => {
    try { localStorage.setItem(PRESETS_KEY, JSON.stringify(presets)); } catch { /* ignore */ }
  }, [presets]);

  const update = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }, []);

  const saveProject = useCallback(() => {
    const data: EffectProject = { format: "wicked-effects-project", version: 1, effect, settings };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "wicked-effects-project.json";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    addRecentProject({ id: "effects-project", name: "Effects Lab", href: "/effects", kind: "effects-project", data });
    setStatus("Effect settings saved as a portable project.");
  }, [effect, settings]);

  const savePreset = useCallback(() => {
    const name = presetName.trim();
    if (!name) { setStatus("Enter a preset name first."); return; }
    setPresets((prev) => [...prev.filter((p) => p.name !== name), { name, effect, settings }].slice(-20));
    setPresetName("");
    setStatus(`Preset "${name}" saved.`);
  }, [presetName, effect, settings]);

  const applyPreset = useCallback((preset: EffectPreset) => {
    setEffect(preset.effect);
    setSettings({ ...DEFAULT_SETTINGS, ...preset.settings });
    setStatus(`Preset "${preset.name}" applied.`);
  }, []);

  const deletePreset = useCallback((name: string) => {
    setPresets((prev) => prev.filter((p) => p.name !== name));
    setStatus(`Preset "${name}" deleted.`);
  }, []);

  const toggleFavorite = useCallback((id: EffectId) => {
    setFavorites((prev) => prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]);
  }, []);

  const randomize = useCallback(() => {
    const hex = () => `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0")}`;
    setSettings((prev) => ({ ...prev, colorA: hex(), colorB: hex(), background: hex(), speed: Number((0.4 + Math.random() * 2.4).toFixed(1)), intensity: Number((0.25 + Math.random() * 0.75).toFixed(2)), density: Number((0.2 + Math.random() * 0.8).toFixed(2)) }));
    setEffect(EFFECTS[Math.floor(Math.random() * EFFECTS.length)].id);
    setStatus("Random look generated.");
  }, []);

  const openProjectFile = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text()) as unknown;
      if (applyProject(raw)) setStatus(`Opened ${file.name}.`);
      else setStatus("That file is not a Wicked Effects project.");
    } catch { setStatus("That file could not be parsed as JSON."); }
    event.target.value = "";
  }, [applyProject]);

  const exportCss = useCallback(() => {
    const css = `:root {\n  --effect-a: ${settings.colorA};\n  --effect-b: ${settings.colorB};\n  --effect-speed: ${settings.speed};\n  --effect-intensity: ${settings.intensity};\n  --effect-background: ${settings.background};\n}\n/* Effect: ${effect} — ${EFFECTS.find((item) => item.id === effect)?.note || "custom"} */`;
    const blob = new Blob([css], { type: "text/css;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `wicked-${effect}-effect.css`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    setStatus("CSS variables exported as a .css file.");
  }, [settings, effect]);

  const exportFrame = useCallback(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 700;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = settings.background;
    ctx.fillRect(0, 0, w, h);
    const a = settings.colorA;
    const b = settings.colorB;
    const cx = w / 2;
    const cy = h / 2;
    const drawGlow = (x: number, y: number, r: number, color: string) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, "transparent");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    if (effect === "orb" || effect === "glass" || effect === "liquid" || effect === "fractal" || effect === "tilt") {
      drawGlow(cx, cy - 40, 300 * settings.intensity, a);
      const g = ctx.createLinearGradient(cx - 180, cy - 220, cx + 180, cy + 200);
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, 160 + settings.intensity * 40, 0, Math.PI * 2);
      ctx.fill();
    }
    if (effect === "topo" || effect === "terrain") {
      for (let i = 0; i < 22; i++) {
        ctx.strokeStyle = i % 2 ? a : b;
        ctx.globalAlpha = 0.2 + (i / 22) * settings.intensity;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 10) {
          const y = cy + Math.sin(x * 0.008 + i * 0.5) * (60 + i * 8) + i * 6;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (effect === "bubbles" || effect === "depth" || effect === "particles" || effect === "starfield") {
      const count = Math.floor(80 + settings.density * 180);
      for (let i = 0; i < count; i++) {
        const x = ((i * 7919) % w);
        const y = ((i * 104729) % h);
        ctx.fillStyle = i % 2 ? a : b;
        ctx.globalAlpha = 0.2 + ((i % 10) / 10) * settings.intensity;
        ctx.beginPath();
        ctx.arc(x, y, 2 + (i % 7), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    if (effect === "liquidfill") {
      const g = ctx.createLinearGradient(0, h * 0.4, 0, h);
      g.addColorStop(0, a); g.addColorStop(1, b);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 10) ctx.lineTo(x, h * 0.45 + Math.sin(x * 0.02) * 18 * settings.density);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }
    if (effect === "fan") {
      for (let i = 0; i < 7; i++) {
        const x = cx + (i - 3) * 110;
        const y = cy + Math.abs(i - 3) * 18;
        ctx.fillStyle = i % 2 ? a : b;
        ctx.globalAlpha = 0.75;
        ctx.fillRect(x - 50, y - 80, 100, 160);
      }
      ctx.globalAlpha = 1;
    }
    if (effect === "chromatic") {
      ctx.fillStyle = a;
      ctx.beginPath();
      ctx.roundRect(cx - 220, cy - 60, 440, 120, 60);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "700 42px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(settings.text, cx, cy);
    }
    if (effect === "refract" || effect === "fluid" || effect === "liquid" || effect === "tilt") {
      ctx.font = "900 110px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = a;
      ctx.fillText(settings.text, cx - 5, cy);
      ctx.fillStyle = b;
      ctx.globalAlpha = 0.65;
      ctx.fillText(settings.text, cx + 5, cy + 4);
      ctx.globalAlpha = 1;
    }
    if (effect === "shape") {
      ctx.fillStyle = a;
      for (let i = 0; i < 9; i++) {
        ctx.beginPath();
        ctx.arc(cx + (i - 4) * 90, cy + Math.sin(i) * 90, 30 + (i % 3) * 10, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (effect === "pointer") drawGlow(cx, cy, 200 * settings.intensity, a);
    const anchor = document.createElement("a");
    anchor.href = canvas.toDataURL("image/png");
    anchor.download = `wicked-${effect}-frame.png`;
    anchor.click();
    setStatus("Effect frame exported as PNG.");
  }, [effect, settings]);

  const selected = useMemo(() => EFFECTS.find((item) => item.id === effect) ?? EFFECTS[0], [effect]);
  const style = {
    "--effect-a": settings.colorA,
    "--effect-b": settings.colorB,
    "--effect-speed": settings.speed,
    "--effect-intensity": settings.intensity,
    "--effect-background": settings.background,
  } as React.CSSProperties;

  const renderEffect = () => {
    switch (effect) {
      case "orb":
        return <div className="fx-orb-wrap"><div className="fx-orb" /><div className="fx-orb-ring fx-orb-ring-a" /><div className="fx-orb-ring fx-orb-ring-b" /></div>;
      case "topo":
        return <TopoCanvas settings={settings} />;
      case "refract":
        return (
          <div className="fx-refract" data-text={settings.text}>
            <span>{settings.text}</span>
            <span aria-hidden="true">{settings.text}</span>
            <span aria-hidden="true">{settings.text}</span>
          </div>
        );
      case "chromatic":
        return <button type="button" className="fx-chromatic" onClick={() => { setClickEnergy((v) => v + 1); setStatus(`Button clicked ${clickEnergy + 1} time(s).`); }}>Hover &amp; click me</button>;
      case "bubbles":
        return <div className="fx-bubbles">{Array.from({ length: 11 }, (_, i) => (
          <span key={i} style={{ left: `${6 + i * 8.4}%`, animationDelay: `${i * 0.32}s` }} />
        ))}</div>;
      case "depth":
        return <DepthField settings={settings} />;
      case "fluid":
        return <div className="fx-fluid"><span>{settings.text}</span></div>;
      case "shape":
        return <ShapePhysicsCanvas settings={settings} />;
      case "terrain":
        return <TerrainCanvas settings={settings} />;
      case "fan":
        return <div className="fx-fan">{Array.from({ length: 7 }, (_, i) => (
          <button type="button" key={i} className={`fx-fan-card${selectedFan === i ? " selected" : ""}`} style={{ "--i": i } as React.CSSProperties} onClick={() => { setSelectedFan(i); setStatus(`Fan card ${i + 1} selected.`); }}>
            <span>{i + 1}</span>
          </button>
        ))}</div>;
      case "glass":
        return <div className="fx-glass"><span>W</span></div>;
      case "liquid":
        return <div className="fx-liquid"><span>{settings.text}</span><i aria-hidden="true" /></div>;
      case "pointer":
        return <div className="fx-pointer"><span>Move your pointer here</span><i aria-hidden="true" /></div>;
      case "fractal":
        return <FractalGlassCanvas settings={settings} />;
      case "particles":
        return <ParticleWaveCanvas settings={settings} />;
      case "starfield":
        return <StarfieldCanvas settings={settings} />;
      case "liquidfill":
        return <LiquidFillCanvas settings={settings} />;
      case "tilt":
        return <TiltCard settings={settings} />;
      default:
        return null;
    }
  };

  const cssTip = `--effect-a:${settings.colorA}; --effect-b:${settings.colorB}; --effect-speed:${settings.speed}; --effect-intensity:${settings.intensity}; --effect-background:${settings.background};`;
  const visibleEffects = useMemo(() => EFFECTS.filter((item) => {
    const term = search.trim().toLowerCase();
    return !term || item.label.toLowerCase().includes(term) || item.note.toLowerCase().includes(term);
  }), [search]);

  return (
    <AppShell
      title="EFFECTS LAB"
      badge="OPEN-SOURCE INSPIRED · 18 LIVE EFFECTS"
      footer="A gallery of interactive effects you can copy into your own work. No component library or API key required."
    >
      <section className="effects-intro">
        <p className="eyebrow">INTERACTIVE EFFECTS</p>
        <h1>Effects that make a page <em>feel alive.</em></h1>
        <p>Liquid glass, topographic motion, physics, fractal shards and chromatic type — implemented with plain CSS and Canvas, inspired by ReactDrops.</p>
      </section>

      <div className="effects-layout">
        <aside className="effects-panel">
          <h2>Effect library</h2>
          <input className="effect-search" value={search} placeholder="Search 18 effects…" aria-label="Search effects" onChange={(e) => setSearch(e.target.value)} />
          <div className="effects-list">
            {visibleEffects.map((item) => (
              <div key={item.id} className={`effect-row${effect === item.id ? " active" : ""}`}>
                <button type="button" className="effect-choice" onClick={() => setEffect(item.id)}>
                  <strong>{item.label}</strong>
                  <small>{item.note}</small>
                </button>
                <button type="button" className={`effect-star${favorites.includes(item.id) ? " on" : ""}`} aria-label={`Favorite ${item.label}`} onClick={() => toggleFavorite(item.id)}>★</button>
              </div>
            ))}
            {!visibleEffects.length && <p className="effect-empty">No effects match that search.</p>}
          </div>

          <h2>Controls</h2>
          <label className="effect-field">
            <span>Primary colour</span>
            <input type="color" value={settings.colorA} onChange={(e) => update("colorA", e.target.value)} />
          </label>
          <label className="effect-field">
            <span>Secondary colour</span>
            <input type="color" value={settings.colorB} onChange={(e) => update("colorB", e.target.value)} />
          </label>
          <label className="effect-field">
            <span>Background</span>
            <input type="color" value={settings.background} onChange={(e) => update("background", e.target.value)} />
          </label>
          <label className="effect-field">
            <span>Speed <b>{settings.speed.toFixed(1)}×</b></span>
            <input type="range" min={0.1} max={6} step={0.1} value={settings.speed} onChange={(e) => update("speed", Number(e.target.value))} />
          </label>
          <label className="effect-field">
            <span>Intensity <b>{settings.intensity.toFixed(2)}</b></span>
            <input type="range" min={0.05} max={2} step={0.05} value={settings.intensity} onChange={(e) => update("intensity", Number(e.target.value))} />
          </label>
          <label className="effect-field">
            <span>Density <b>{settings.density.toFixed(2)}</b></span>
            <input type="range" min={0.1} max={1} step={0.05} value={settings.density} onChange={(e) => update("density", Number(e.target.value))} />
          </label>
          <label className="effect-field">
            <span>Preview text</span>
            <input type="text" value={settings.text} maxLength={24} onChange={(e) => update("text", e.target.value)} />
          </label>

          <h2>Presets</h2>
          <div className="effect-preset-row">
            <input value={presetName} placeholder="Preset name" aria-label="Preset name" onChange={(e) => setPresetName(e.target.value)} />
            <button type="button" onClick={savePreset}>Save</button>
            <button type="button" onClick={randomize}>Random</button>
          </div>
          <div className="effect-presets">
            {presets.map((preset) => (
              <div key={preset.name} className="effect-preset">
                <button type="button" onClick={() => applyPreset(preset)}>{preset.name}<small>{preset.effect}</small></button>
                <button type="button" onClick={() => deletePreset(preset.name)} aria-label={`Delete preset ${preset.name}`}>✕</button>
              </div>
            ))}
            {!presets.length && <p className="effect-empty">Save a look to reuse it later.</p>}
          </div>
          <div className="effect-file-actions">
            <button type="button" onClick={() => fileRef.current?.click()}>Open project</button>
            <button type="button" className="primary" onClick={saveProject}>Save project</button>
          </div>
          <input ref={fileRef} type="file" accept=".json,application/json" className="effect-hidden-input" onChange={(e) => void openProjectFile(e)} aria-label="Open effects project" />
        </aside>

        <section className="effects-stage">
          <div className="effects-stage-head">
            <div><strong>{selected.label}</strong><small>{selected.note}</small></div>
            <div className="effect-stage-actions">
              <button type="button" onClick={exportFrame}>Export PNG</button>
              <button type="button" onClick={exportCss}>Export CSS</button>
              <button type="button" onClick={() => {
                navigator.clipboard?.writeText(cssTip).then(
                  () => setStatus("CSS variables copied to clipboard."),
                  () => setStatus("Clipboard unavailable; select the CSS below to copy."),
                );
              }}>Copy CSS</button>
            </div>
          </div>
          <div className="effects-preview" style={style} ref={pointerRef} onPointerMove={handlePointerMove}>{renderEffect()}</div>
          <code className="effects-css">{cssTip}</code>
          <p className="effects-status" role="status" aria-live="polite">{status}</p>
        </section>
      </div>
    </AppShell>
  );
}
