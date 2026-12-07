"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../lib/studioStorage";
import { usePendingProject } from "../../lib/usePendingProject";
import "./effects.css";

type EffectId =
  | "orb" | "topo" | "refract" | "chromatic" | "bubbles" | "depth"
  | "fluid" | "shape" | "terrain" | "fan" | "glass" | "liquid"
  | "pointer" | "fractal";

type Settings = {
  colorA: string;
  colorB: string;
  speed: number;
  intensity: number;
  text: string;
};

const DEFAULT_SETTINGS: Settings = {
  colorA: "#b69aff",
  colorB: "#7c3aed",
  speed: 1,
  intensity: 0.7,
  text: "WICKED",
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
];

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

export default function EffectsLabPage() {
  const [effect, setEffect] = useState<EffectId>("orb");
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState("Pick an effect and tune the controls. Everything renders live in your browser.");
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

  const update = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }, []);

  const saveProject = useCallback(() => {
    const data: EffectProject = { format: "wicked-effects-project", version: 1, effect, settings };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "wicked-effects.wickedproject";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    addRecentProject({ id: "effects-project", name: "Effects Lab", href: "/effects", kind: "effects-project", data });
    setStatus("Effect settings saved as a portable project.");
  }, [effect, settings]);

  const selected = useMemo(() => EFFECTS.find((item) => item.id === effect) ?? EFFECTS[0], [effect]);
  const style = {
    "--effect-a": settings.colorA,
    "--effect-b": settings.colorB,
    "--effect-speed": settings.speed,
    "--effect-intensity": settings.intensity,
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
        return <button type="button" className="fx-chromatic">Hover &amp; click me</button>;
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
          <button type="button" key={i} className="fx-fan-card" style={{ "--i": i } as React.CSSProperties}>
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
      default:
        return null;
    }
  };

  const cssTip = `--effect-a:${settings.colorA}; --effect-b:${settings.colorB}; --effect-speed:${settings.speed}; --effect-intensity:${settings.intensity};`;

  return (
    <AppShell
      title="EFFECTS LAB"
      badge="REACTDROPS-INSPIRED · 14 LIVE EFFECTS"
      footer="A gallery of interactive effects you can copy into your own work. No component library or API key required."
    >
      <section className="effects-intro">
        <p className="eyebrow">INTERACTIVE EFFECTS</p>
        <h1>Effects that make a page <em>feel alive.</em></h1>
        <p>Liquid glass, topographic motion, physics, fractal shards and chromatic type — implemented with plain CSS and Canvas, inspired by ReactDrops.</p>
      </section>

      <div className="effects-layout">
        <aside className="effects-panel">
          <h2>Effects</h2>
          <div className="effects-list">
            {EFFECTS.map((item) => (
              <button type="button" key={item.id} className={`effect-choice${effect === item.id ? " active" : ""}`} onClick={() => setEffect(item.id)}>
                <strong>{item.label}</strong>
                <small>{item.note}</small>
              </button>
            ))}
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
            <span>Speed <b>{settings.speed.toFixed(1)}×</b></span>
            <input type="range" min={0.2} max={3} step={0.1} value={settings.speed} onChange={(e) => update("speed", Number(e.target.value))} />
          </label>
          <label className="effect-field">
            <span>Intensity <b>{settings.intensity.toFixed(2)}</b></span>
            <input type="range" min={0.1} max={1} step={0.05} value={settings.intensity} onChange={(e) => update("intensity", Number(e.target.value))} />
          </label>
          <label className="effect-field">
            <span>Preview text</span>
            <input type="text" value={settings.text} maxLength={14} onChange={(e) => update("text", e.target.value)} />
          </label>
          <button type="button" className="primary effect-save" onClick={saveProject}>Save settings</button>
        </aside>

        <section className="effects-stage">
          <div className="effects-stage-head">
            <div><strong>{selected.label}</strong><small>{selected.note}</small></div>
            <button type="button" onClick={() => {
              navigator.clipboard?.writeText(cssTip).then(
                () => setStatus("CSS variables copied to clipboard."),
                () => setStatus("Clipboard unavailable; select the CSS below to copy."),
              );
            }}>Copy CSS</button>
          </div>
          <div className="effects-preview" style={style} ref={pointerRef} onPointerMove={handlePointerMove}>{renderEffect()}</div>
          <code className="effects-css">{cssTip}</code>
          <p className="effects-status" role="status" aria-live="polite">{status}</p>
        </section>
      </div>
    </AppShell>
  );
}
