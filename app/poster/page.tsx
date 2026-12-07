"use client";

import { useEffect, useRef, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../components/RecentProjectsMenu";
import { markOnboarding } from "../../components/OnboardingChecklist";
import { usePendingProject } from "../../lib/usePendingProject";
import "./poster.css";

type SizePreset = "square" | "story" | "landscape";
type LayerType = "text" | "shape" | "image";
type Layer = {
  id: string;
  type: LayerType;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  text: string;
  fontSize: number;
  fontWeight: number;
  opacity: number;
  dataUrl?: string;
  fit?: "cover" | "contain";
};

type Project = {
  format: "wicked-poster-project";
  version: 1;
  preset: SizePreset;
  title: string;
  subtitle: string;
  badge: string;
  bgA: string;
  bgB: string;
  pattern: "none" | "dots" | "grid" | "diagonal";
  layers: Layer[];
  selected: string | null;
};

const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const PRESETS: Record<SizePreset, { w: number; h: number; label: string }> = {
  square: { w: 1080, h: 1080, label: "Square 1080×1080" },
  story: { w: 1080, h: 1920, label: "Story 1080×1920" },
  landscape: { w: 1920, h: 1080, label: "Landscape 1920×1080" },
};
const PATTERNS: Project["pattern"][] = ["none", "dots", "grid", "diagonal"];
const isPreset = (value: unknown): value is SizePreset => typeof value === "string" && value in PRESETS;
const isPattern = (value: unknown): value is Project["pattern"] => PATTERNS.includes(value as Project["pattern"]);

/** Fold a legacy #RRGGBBAA layer color into its 6-digit color plus opacity. */
function normalizeLayer(raw: Layer): Layer {
  const layer = { ...raw };
  const hex = String(layer.color || "");
  if (/^#[0-9a-f]{8}$/i.test(hex)) {
    const alpha = parseInt(hex.slice(7, 9), 16) / 255;
    layer.color = hex.slice(0, 7);
    layer.opacity = clamp((Number(layer.opacity) || 1) * alpha, 0.05, 1);
  }
  layer.type = (["text", "shape", "image"] as LayerType[]).includes(layer.type) ? layer.type : "shape";
  layer.opacity = clamp(Number.isFinite(Number(layer.opacity)) ? Number(layer.opacity) : 1, 0.05, 1);
  layer.x = Number.isFinite(Number(layer.x)) ? Number(layer.x) : 0;
  layer.y = Number.isFinite(Number(layer.y)) ? Number(layer.y) : 0;
  layer.w = Math.max(1, Number.isFinite(Number(layer.w)) ? Number(layer.w) : 200);
  layer.h = Math.max(1, Number.isFinite(Number(layer.h)) ? Number(layer.h) : 120);
  layer.fontSize = clamp(Number(layer.fontSize) || 48, 8, 400);
  layer.fontWeight = [400, 600, 700, 800, 900].includes(Number(layer.fontWeight)) ? Number(layer.fontWeight) : 700;
  layer.fit = layer.fit === "contain" ? "contain" : "cover";
  if (layer.type === "image" && typeof layer.dataUrl !== "string") layer.type = "shape";
  return layer;
}

function defaultLayers(): Layer[] {
  return [
    { id: uid(), type: "shape", name: "Accent Shape", x: 80, y: 80, w: 420, h: 180, color: "#ffffff", text: "", fontSize: 48, fontWeight: 700, opacity: 0.2 },
    { id: uid(), type: "text", name: "Headline", x: 120, y: 360, w: 840, h: 140, color: "#ffffff", text: "MAKE IT BOLD", fontSize: 96, fontWeight: 800, opacity: 1 },
  ];
}

export default function PosterPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const imagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [imageTick, setImageTick] = useState(0);
  const [preset, setPreset] = useState<SizePreset>("square");
  const [title, setTitle] = useState("WICKED STUDIO");
  const [subtitle, setSubtitle] = useState("Design fast. Export local. Ship beautiful.");
  const [badge, setBadge] = useState("NEW");
  const [bgA, setBgA] = useState("#312e81");
  const [bgB, setBgB] = useState("#db2777");
  const [pattern, setPattern] = useState<Project["pattern"]>("dots");
  const [layers, setLayers] = useState<Layer[]>(defaultLayers);
  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState("Edit text, background, and layers.");

  const size = PRESETS[preset];
  const sel = layers.find((l) => l.id === selected) || null;

  useEffect(() => { if (!selected && layers[0]) setSelected(layers[0].id); }, [selected, layers]);

  const renderPoster = (ctx: CanvasRenderingContext2D, activeSelection: string | null) => {
    const { w: cw, h: ch } = size;
    const g = ctx.createLinearGradient(0, 0, cw, ch);
    g.addColorStop(0, bgA); g.addColorStop(1, bgB);
    ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
    drawPattern(ctx, cw, ch, pattern);

    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "top";
    ctx.font = `800 ${Math.round(cw * 0.055)}px system-ui, sans-serif`;
    wrapText(ctx, title, 90, ch * 0.12, cw - 180, Math.round(cw * 0.065));
    ctx.globalAlpha = 0.9;
    ctx.font = `500 ${Math.round(cw * 0.028)}px system-ui, sans-serif`;
    wrapText(ctx, subtitle, 90, ch * 0.2, cw - 180, Math.round(cw * 0.038));
    ctx.globalAlpha = 1;
    if (badge.trim()) {
      ctx.font = `700 ${Math.round(cw * 0.022)}px system-ui, sans-serif`;
      const padX = 28;
      const bw = ctx.measureText(badge).width + padX * 2;
      const bh = Math.round(cw * 0.045);
      ctx.fillStyle = "#ffffff22";
      roundRect(ctx, 90, ch * 0.08, bw, bh, 999); ctx.fill();
      ctx.strokeStyle = "#ffffff66"; ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.fillText(badge, 90 + padX, ch * 0.08 + bh * 0.25);
    }

    layers.forEach((l) => {
      ctx.save();
      ctx.globalAlpha = l.opacity;
      if (l.type === "shape") {
        ctx.fillStyle = l.color;
        roundRect(ctx, l.x, l.y, l.w, l.h, 24); ctx.fill();
      } else if (l.type === "image" && l.dataUrl) {
        const img = imagesRef.current.get(l.dataUrl);
        if (img) drawImageFit(ctx, img, l.x, l.y, l.w, l.h, l.fit || "cover");
      } else {
        ctx.fillStyle = l.color;
        ctx.textBaseline = "top";
        ctx.font = `${l.fontWeight} ${l.fontSize}px system-ui, sans-serif`;
        wrapText(ctx, l.text, l.x, l.y, l.w, l.fontSize * 1.2, l.h);
      }
      if (l.id === activeSelection) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "#c4b5fd"; ctx.lineWidth = 4;
        ctx.strokeRect(l.x, l.y, l.w, l.h);
      }
      ctx.restore();
    });
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = size.w; canvas.height = size.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderPoster(ctx, selected);
  }, [size, title, subtitle, badge, bgA, bgB, pattern, layers, selected, imageTick]);

  function addLayer(type: LayerType) {
    const l: Layer = type === "text"
      ? { id: uid(), type, name: "Text Layer", x: 120, y: 520, w: 700, h: 120, color: "#ffffff", text: "New text", fontSize: 64, fontWeight: 700, opacity: 1 }
      : { id: uid(), type, name: "Shape Layer", x: 120, y: 520, w: 360, h: 200, color: "#ffffff", text: "", fontSize: 48, fontWeight: 700, opacity: 0.2 };
    setLayers((prev) => [...prev, l]); setSelected(l.id);
  }

  function cacheImage(dataUrl: string) {
    if (imagesRef.current.has(dataUrl)) return;
    const img = new Image();
    img.onload = () => setImageTick((n) => n + 1);
    img.src = dataUrl;
    imagesRef.current.set(dataUrl, img);
  }

  function addImageLayer(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      cacheImage(dataUrl);
      const l: Layer = {
        id: uid(), type: "image", name: file.name || "Image", dataUrl, fit: "cover",
        x: 120, y: 520, w: Math.round(size.w * 0.5), h: Math.round(size.w * 0.35),
        color: "#ffffff", text: "", fontSize: 48, fontWeight: 700, opacity: 1,
      };
      setLayers((prev) => [...prev, l]);
      setSelected(l.id);
      setStatus("Image layer added. Use Fit to switch cover/contain.");
    };
    reader.onerror = () => setStatus("Could not read that image.");
    reader.readAsDataURL(file);
  }
  function updateSel(patch: Partial<Layer>) {
    if (!selected) return;
    setLayers((prev) => prev.map((l) => l.id === selected ? { ...l, ...patch } : l));
  }
  function removeSel() {
    if (!selected) return;
    setLayers((prev) => prev.filter((l) => l.id !== selected));
    setSelected(null);
  }
  function moveSel(dir: -1 | 1, id: string | null = selected) {
    if (!id) return;
    setLayers((prev) => {
      const i = prev.findIndex((l) => l.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const copy = [...prev];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
  }

  function exportPng() {
    const clean = document.createElement("canvas");
    clean.width = size.w; clean.height = size.h;
    const ctx = clean.getContext("2d");
    if (!ctx) return setStatus("Canvas is unavailable.");
    renderPoster(ctx, null);
    clean.toBlob((blob) => {
      if (!blob) return setStatus("Export failed.");
      const url = URL.createObjectURL(blob); const a = document.createElement("a");
      a.href = url; a.download = `wicked-poster-${preset}.png`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500); markOnboarding("export"); setStatus("PNG exported without editor outlines.");
    }, "image/png");
  }

  function saveProject() {
    const project: Project = { format: "wicked-poster-project", version: 1, preset, title, subtitle, badge, bgA, bgB, pattern, layers, selected };
    const blob = new Blob([JSON.stringify(project)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = "wicked-poster.wickedproject"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    addRecentProject({ id: "poster-project", name: title?.trim() || "Poster project", href: "/poster", kind: "poster-project", data: project });
    markOnboarding("save");
    setStatus("Project saved.");
  }

  async function applyProjectData(data: unknown) {
    try {
      const d = data as Partial<Project>;
      if (d.format !== "wicked-poster-project" || !Array.isArray(d.layers)) throw new Error("Not a valid poster project.");
      const restored = d.layers.map((l) => normalizeLayer(l as Layer));
      const nextSelected = restored.some((l) => l.id === d.selected) ? d.selected as string : restored[0]?.id || null;
      setPreset(isPreset(d.preset) ? d.preset : "square");
      setTitle(String(d.title ?? ""));
      setSubtitle(String(d.subtitle ?? ""));
      setBadge(String(d.badge ?? ""));
      setBgA(typeof d.bgA === "string" ? d.bgA : "#312e81");
      setBgB(typeof d.bgB === "string" ? d.bgB : "#db2777");
      setPattern(isPattern(d.pattern) ? d.pattern : "none");
      restored.forEach((l) => { if (l.type === "image" && l.dataUrl) cacheImage(l.dataUrl); });
      setLayers(restored);
      setSelected(nextSelected);
      setStatus("Project opened.");
      return true;
    } catch (e) { setStatus(e instanceof Error ? e.message : "Could not open project."); return false; }
  }

  async function openProject(file?: File) {
    if (!file) return;
    try {
      await applyProjectData(JSON.parse(await file.text()));
    } catch {
      setStatus("That project file could not be read.");
    }
  }

  usePendingProject("/poster", applyProjectData);

  return (
    <AppShell title="POSTER STUDIO" className="poster-shell" badge={<span>{size.label}</span>}>
      <div className="poster-layout">
        <aside className="poster-panel" aria-label="Poster controls">
          <h3>CANVAS</h3>
          <label>Preset<select value={preset} onChange={(e) => setPreset(e.target.value as SizePreset)}>{Object.entries(PRESETS).map(([k,v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
          <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <label>Subtitle<textarea value={subtitle} onChange={(e) => setSubtitle(e.target.value)} /></label>
          <label>Badge<input value={badge} onChange={(e) => setBadge(e.target.value)} /></label>
          <h3>BACKGROUND</h3>
          <div className="poster-row">
            <label style={{flex:1}}>Color A<input type="color" value={bgA} onChange={(e)=>setBgA(e.target.value)} /></label>
            <label style={{flex:1}}>Color B<input type="color" value={bgB} onChange={(e)=>setBgB(e.target.value)} /></label>
          </div>
          <label>Pattern<select value={pattern} onChange={(e)=>setPattern(e.target.value as Project["pattern"])}><option value="none">None</option><option value="dots">Dots</option><option value="grid">Grid</option><option value="diagonal">Diagonal</option></select></label>

          <h3>LAYERS</h3>
          <div className="poster-row">
            <button onClick={()=>addLayer("text")}>+ Text</button>
            <button onClick={()=>addLayer("shape")}>+ Shape</button>
            <button onClick={()=>imageInput.current?.click()}>+ Image</button>
          </div>
          <input ref={imageInput} type="file" accept="image/*" style={{display:"none"}} onChange={(e)=>{addImageLayer(e.target.files?.[0]); e.currentTarget.value="";}} />
          <div className="poster-layers" role="listbox" aria-label="Layers">
            {layers.map((l) => (
              <div key={l.id} className={`poster-layer ${l.id===selected?"active":""}`}>
                <button onClick={()=>setSelected(l.id)}>{l.name}</button>
                <button onClick={()=>moveSel(-1, l.id)} aria-label={`Move ${l.name} up`}>↑</button>
                <button onClick={()=>moveSel(1, l.id)} aria-label={`Move ${l.name} down`}>↓</button>
              </div>
            ))}
          </div>
          {sel && <>
            <label>Name<input value={sel.name} onChange={(e)=>updateSel({name:e.target.value})} /></label>
            {sel.type==="text" && <label>Text<textarea value={sel.text} onChange={(e)=>updateSel({text:e.target.value})} /></label>}
            {sel.type==="image" && <label>Fit<select value={sel.fit || "cover"} onChange={(e)=>updateSel({fit:e.target.value as "cover"|"contain"})}><option value="cover">Cover</option><option value="contain">Contain</option></select></label>}
            <div className="poster-row"><label style={{flex:1}}>X<input type="number" value={sel.x} onChange={(e)=>updateSel({x:+e.target.value})} /></label><label style={{flex:1}}>Y<input type="number" value={sel.y} onChange={(e)=>updateSel({y:+e.target.value})} /></label></div>
            <div className="poster-row"><label style={{flex:1}}>W<input type="number" value={sel.w} onChange={(e)=>updateSel({w:+e.target.value})} /></label><label style={{flex:1}}>H<input type="number" value={sel.h} onChange={(e)=>updateSel({h:+e.target.value})} /></label></div>
            <label>Color<input type="color" value={sel.color.startsWith("#") && sel.color.length===7 ? sel.color : "#ffffff"} onChange={(e)=>updateSel({color:e.target.value})} /></label>
            {sel.type==="text" && <label>Font size<input type="range" min={16} max={180} value={sel.fontSize} onChange={(e)=>updateSel({fontSize:+e.target.value})} /></label>}
            <label>Opacity<input type="range" min={0.05} max={1} step={0.01} value={sel.opacity} onChange={(e)=>updateSel({opacity:+e.target.value})} /></label>
            <div className="poster-row"><button onClick={removeSel}>Delete Layer</button></div>
          </>}

          <h3>PROJECT</h3>
          <input ref={projectInput} type="file" accept=".wickedproject,.json,application/json" style={{display:"none"}} onChange={(e)=>{openProject(e.target.files?.[0]); e.currentTarget.value="";}} />
          <div className="poster-row"><button onClick={saveProject}>Save</button><button onClick={()=>projectInput.current?.click()}>Open</button></div>
          <div className="poster-row" style={{marginTop:8}}><button className="primary" onClick={exportPng}>Export PNG</button></div>
          <p className="poster-status" aria-live="polite">{status}</p>
        </aside>
        <section className="poster-stage">
          <div className="poster-stage-head"><span>POSTER PREVIEW</span><span>{size.w}×{size.h}</span></div>
          <div className="poster-canvas-wrap"><canvas ref={canvasRef} aria-label="Poster canvas preview" /></div>
        </section>
      </div>
    </AppShell>
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x:number,y:number,w:number,h:number,r:number) {
  const rr = Math.min(r, w/2, h/2); ctx.beginPath(); ctx.moveTo(x+rr,y); ctx.arcTo(x+w,y,x+w,y+h,rr); ctx.arcTo(x+w,y+h,x,y+h,rr); ctx.arcTo(x,y+h,x,y,rr); ctx.arcTo(x,y,x+w,y,rr); ctx.closePath();
}
function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lineH: number, maxH?: number) {
  const maxLines = maxH ? Math.max(1, Math.floor(maxH / lineH)) : Number.POSITIVE_INFINITY;
  const breakWord = (word: string): string[] => {
    if (ctx.measureText(word).width <= maxW) return [word];
    const parts: string[] = [];
    let part = "";
    for (const ch of word) {
      if (part && ctx.measureText(part + ch).width > maxW) { parts.push(part); part = ch; }
      else part += ch;
    }
    if (part) parts.push(part);
    return parts;
  };
  const words = String(text || "").split(/\s+/).flatMap(breakWord);
  let line = ""; let yy = y; let drawn = 0;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      if (drawn + 1 > maxLines) return;
      ctx.fillText(line, x, yy); drawn += 1; yy += lineH; line = word;
    } else line = test;
  }
  if (line && drawn + 1 <= maxLines) ctx.fillText(line, x, yy);
}

function drawImageFit(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, fit: "cover" | "contain") {
  const ratio = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const scale = fit === "cover" ? Math.max(w / img.naturalWidth, h / img.naturalHeight) : ratio;
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  if (fit === "cover") {
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    ctx.restore();
  } else {
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
}
function drawPattern(ctx: CanvasRenderingContext2D, w: number, h: number, p: Project["pattern"]) {
  ctx.save(); ctx.globalAlpha = 0.12; ctx.strokeStyle = "#fff"; ctx.fillStyle = "#fff";
  if (p === "dots") { for (let y=40;y<h;y+=60) for (let x=40;x<w;x+=60){ctx.beginPath();ctx.arc(x,y,2,0,Math.PI*2);ctx.fill();} }
  if (p === "grid") { for (let x=0;x<w;x+=80){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();} for (let y=0;y<h;y+=80){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();} }
  if (p === "diagonal") { for (let x=-h;x<w;x+=60){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+h,h);ctx.stroke();} }
  ctx.restore();
}
