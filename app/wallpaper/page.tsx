"use client";

import { useEffect, useRef, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../components/RecentProjectsMenu";
import { markOnboarding } from "../../components/OnboardingChecklist";
import { usePendingProject } from "../../lib/usePendingProject";
import "./wallpaper.css";

type Preset = "1080p" | "1440p" | "4k" | "ultrawide";
type Source = "gradient" | "mesh" | "shapes";
type Project = {
  format: "wicked-wallpaper-project"; version: 2; preset: Preset; source: Source; a: string; b: string; c: string; angle: number;
  shapeCount: number; blur: number; tint: string; tintAlpha: number; overlayText: string; textColor: string; textSize: number;
  imageData?: string;
};

const PRESETS: Record<Preset, { w: number; h: number; label: string }> = {
  "1080p": { w: 1920, h: 1080, label: "1080p 1920×1080" },
  "1440p": { w: 2560, h: 1440, label: "1440p 2560×1440" },
  "4k": { w: 3840, h: 2160, label: "4K 3840×2160" },
  ultrawide: { w: 3440, h: 1440, label: "Ultrawide 3440×1440" },
};
const PRESET_KEYS = Object.keys(PRESETS) as Preset[];
const SOURCES: Source[] = ["gradient", "mesh", "shapes"];
const isHex = (v: unknown) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const clamp = (n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode the source image."));
    img.src = src;
  });
}

export default function WallpaperPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgInput = useRef<HTMLInputElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const imageGeneration = useRef(0);
  const [preset, setPreset] = useState<Preset>("1080p");
  const [source, setSource] = useState<Source>("mesh");
  const [a, setA] = useState("#0f172a");
  const [b, setB] = useState("#7c3aed");
  const [c, setC] = useState("#22d3ee");
  const [angle, setAngle] = useState(135);
  const [shapeCount, setShapeCount] = useState(8);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [imageData, setImageData] = useState<string | null>(null);
  const [blur, setBlur] = useState(0);
  const [tint, setTint] = useState("#000000");
  const [tintAlpha, setTintAlpha] = useState(0.2);
  const [overlayText, setOverlayText] = useState("WICKED STUDIO");
  const [textColor, setTextColor] = useState("#ffffff");
  const [textSize, setTextSize] = useState(72);
  const [status, setStatus] = useState("Compose a wallpaper and export PNG.");

  const size = PRESETS[preset] || PRESETS["1080p"];

  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    canvas.width = size.w; canvas.height = size.h;
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    const g = ctx.createLinearGradient(0,0, size.w*Math.cos(angle*Math.PI/180), size.h*Math.sin(angle*Math.PI/180));
    g.addColorStop(0,a); g.addColorStop(0.5,c); g.addColorStop(1,b);
    ctx.fillStyle = g; ctx.fillRect(0,0,size.w,size.h);

    if (source === "mesh") {
      const blobs = [[0.2,0.3,b,0.7],[0.8,0.2,c,0.55],[0.7,0.8,a,0.45],[0.3,0.75,c,0.35]];
      blobs.forEach(([px,py,col,al],i)=>{
        const r = Math.min(size.w,size.h)*(0.28+i*0.05);
        const rg = ctx.createRadialGradient(size.w*Number(px), size.h*Number(py), 0, size.w*Number(px), size.h*Number(py), r);
        rg.addColorStop(0, String(col)); rg.addColorStop(1, "transparent");
        ctx.globalAlpha = Number(al); ctx.fillStyle = rg; ctx.fillRect(0,0,size.w,size.h);
      });
      ctx.globalAlpha = 1;
    }
    if (source === "shapes") {
      for (let i=0;i<shapeCount;i++) {
        ctx.save();
        ctx.globalAlpha = 0.12 + (i%5)*0.05;
        ctx.fillStyle = i%3===0?c:i%3===1?b:"#ffffff";
        const x = (i*197 % 1000)/1000*size.w;
        const y = (i*131 % 1000)/1000*size.h;
        const r = Math.min(size.w,size.h)*(0.05+(i%7)*0.02);
        ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
        ctx.restore();
      }
    }
    if (image) {
      ctx.save();
      if (blur > 0) ctx.filter = `blur(${blur}px)`;
      const scale = Math.max(size.w / image.naturalWidth, size.h / image.naturalHeight);
      const dw = image.naturalWidth * scale, dh = image.naturalHeight * scale;
      ctx.drawImage(image, (size.w-dw)/2, (size.h-dh)/2, dw, dh);
      ctx.restore();
    }
    if (tintAlpha > 0) { ctx.fillStyle = hexToRgba(tint, tintAlpha); ctx.fillRect(0,0,size.w,size.h); }
    if (overlayText.trim()) {
      ctx.fillStyle = textColor;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = `700 ${textSize}px system-ui,Segoe UI,Arial,sans-serif`;
      ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = 18;
      ctx.fillText(overlayText, size.w/2, size.h/2);
      ctx.shadowBlur = 0;
    }
  }, [size,source,a,b,c,angle,shapeCount,image,blur,tint,tintAlpha,overlayText,textColor,textSize]);

  function onImage(file?: File) {
    if (!file) return;
    const generation = ++imageGeneration.current;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      loadImage(dataUrl)
        .then((img) => {
          if (generation !== imageGeneration.current) return;
          setImage(img);
          setImageData(dataUrl);
          setStatus("Image loaded and will be embedded in saved projects.");
        })
        .catch((e) => {
          if (generation !== imageGeneration.current) return;
          setStatus(e instanceof Error ? e.message : "Could not load image.");
        });
    };
    reader.onerror = () => setStatus("Could not read the image file.");
    reader.readAsDataURL(file);
  }

  function exportPng() {
    const c = canvasRef.current; if (!c) return;
    c.toBlob((b) => {
      if (!b) return setStatus("Export failed.");
      const url = URL.createObjectURL(b); const a = document.createElement("a");
      a.href=url; a.download=`wicked-wallpaper-${preset}.png`; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1500);
      markOnboarding("export");
      setStatus("PNG exported.");
    }, "image/png");
  }

  function applyProjectData(data: unknown) {
    try {
      const d = data as Partial<Project>;
      if (d.format !== "wicked-wallpaper-project") throw new Error("Not a valid wallpaper project.");
      const generation = ++imageGeneration.current;
      const nextPreset = PRESET_KEYS.includes(d.preset as Preset) ? d.preset as Preset : "1080p";
      const nextSource = SOURCES.includes(d.source as Source) ? d.source as Source : "mesh";
      const num = (value: unknown, fallback: number, min: number, max: number) => {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? clamp(parsed, min, max) : fallback;
      };
      setPreset(nextPreset); setSource(nextSource);
      setA(isHex(d.a) ? d.a as string : "#0f172a");
      setB(isHex(d.b) ? d.b as string : "#7c3aed");
      setC(isHex(d.c) ? d.c as string : "#22d3ee");
      setAngle(num(d.angle, 135, 0, 360));
      setShapeCount(Math.round(num(d.shapeCount, 8, 0, 30)));
      setBlur(num(d.blur, 0, 0, 30));
      setTint(isHex(d.tint) ? d.tint as string : "#000000");
      setTintAlpha(num(d.tintAlpha, 0.2, 0, 1));
      setOverlayText(String(d.overlayText ?? ""));
      setTextColor(isHex(d.textColor) ? d.textColor as string : "#ffffff");
      setTextSize(Math.round(num(d.textSize, 72, 12, 240)));
      const restored = typeof d.imageData === "string" && d.imageData.startsWith("data:image/") ? d.imageData : null;
      setImageData(restored);
      setImage(null);
      if (restored) {
        loadImage(restored)
          .then((img) => {
            if (generation !== imageGeneration.current) return;
            setImage(img);
            setStatus("Project opened with its embedded source image.");
          })
          .catch(() => {
            if (generation !== imageGeneration.current) return;
            setStatus("Project opened, but the embedded image failed to load.");
          });
      } else {
        setStatus("Project opened. No embedded source image was stored.");
      }
      return true;
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not open project.");
      return false;
    }
  }

  usePendingProject("/wallpaper", applyProjectData);

  function saveProject() {
    const project: Project = { format:"wicked-wallpaper-project", version:2, preset, source, a,b,c,angle,shapeCount,blur,tint,tintAlpha,overlayText,textColor,textSize, imageData: imageData || undefined };
    const url = URL.createObjectURL(new Blob([JSON.stringify(project)],{type:"application/json"}));
    const aEl=document.createElement("a"); aEl.href=url; aEl.download="wicked-wallpaper.wickedproject"; aEl.click(); setTimeout(()=>URL.revokeObjectURL(url),1500);
    const recent = addRecentProject({
      id: `wallpaper:${preset}:${source}:${overlayText.slice(0,40)}`,
      name: `Wallpaper · ${preset}`,
      href: "/wallpaper",
      kind: "Wallpaper",
      data: project,
    });
    markOnboarding("save");
    setStatus(`Project saved${imageData ? " with an embedded source image" : " without a source image"}${recent.restorable ? " · remembered in Recent" : " · download only (too large for Recent)"}.`);
  }
  async function openProject(file?: File) {
    if (!file) return;
    try {
      applyProjectData(JSON.parse(await file.text()));
    } catch {
      setStatus("That project file could not be read.");
    }
  }

  return (
    <AppShell title="WALLPAPER STUDIO" className="wall-shell" badge={<span>{size.w}×{size.h}</span>}>
      <div className="wall-layout">
        <aside className="wall-panel">
          <h3>CANVAS</h3>
          <label>Preset<select value={preset} onChange={e=>setPreset(e.target.value as Preset)}>{Object.entries(PRESETS).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select></label>
          <label>Source<select value={source} onChange={e=>setSource(e.target.value as Source)}><option value="gradient">Gradient</option><option value="mesh">Mesh</option><option value="shapes">Shapes</option></select></label>
          <div className="wall-row"><label style={{flex:1}}>Color A<input type="color" value={a} onChange={e=>setA(e.target.value)} /></label><label style={{flex:1}}>Color B<input type="color" value={b} onChange={e=>setB(e.target.value)} /></label></div>
          <label>Color C<input type="color" value={c} onChange={e=>setC(e.target.value)} /></label>
          <label>Angle <input type="range" min={0} max={360} value={angle} onChange={e=>setAngle(+e.target.value)} />{angle}°</label>
          {source==="shapes" && <label>Shapes <input type="range" min={0} max={30} value={shapeCount} onChange={e=>setShapeCount(+e.target.value)} />{shapeCount}</label>}

          <h3>IMAGE</h3>
          <label>Optional image<input ref={imgInput} type="file" accept="image/*" onChange={e=>{onImage(e.target.files?.[0]); e.currentTarget.value="";}} /></label>
          {image && <label>Blur <input type="range" min={0} max={30} value={blur} onChange={e=>setBlur(+e.target.value)} />{blur}px</label>}
          <div className="wall-row"><label style={{flex:1}}>Tint<input type="color" value={tint} onChange={e=>setTint(e.target.value)} /></label><label style={{flex:1}}>Tint alpha<input type="range" min={0} max={1} step={0.01} value={tintAlpha} onChange={e=>setTintAlpha(+e.target.value)} /></label></div>

          <h3>TEXT OVERLAY</h3>
          <label>Text<input value={overlayText} onChange={e=>setOverlayText(e.target.value)} /></label>
          <div className="wall-row"><label style={{flex:1}}>Color<input type="color" value={textColor} onChange={e=>setTextColor(e.target.value)} /></label><label style={{flex:1}}>Size<input type="number" min={12} max={240} value={textSize} onChange={e=>setTextSize(clamp(+e.target.value || 72,12,240))} /></label></div>

          <h3>EXPORT / PROJECT</h3>
          <div className="wall-row"><button className="primary" onClick={exportPng}>Export PNG</button></div>
          <input ref={projectInput} type="file" accept=".wickedproject,.json,application/json" style={{display:"none"}} onChange={e=>{void openProject(e.target.files?.[0]); e.currentTarget.value="";}} />
          <div className="wall-row" style={{marginTop:8}}><button onClick={saveProject}>Save</button><button onClick={()=>projectInput.current?.click()}>Open</button></div>
          <p className="wall-status" aria-live="polite">{status}</p>
        </aside>
        <section className="wall-stage">
          <div className="wall-canvas-wrap"><canvas ref={canvasRef} aria-label="Wallpaper preview" /></div>
        </section>
      </div>
    </AppShell>
  );
}

function hexToRgba(hex: string, alpha: number) {
  const m = hex.replace("#","");
  const r=parseInt(m.slice(0,2),16)||0, g=parseInt(m.slice(2,4),16)||0, b=parseInt(m.slice(4,6),16)||0;
  return `rgba(${r},${g},${b},${alpha})`;
}
