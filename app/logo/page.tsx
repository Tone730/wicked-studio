"use client";

import { useMemo, useRef, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../components/RecentProjectsMenu";
import { markOnboarding } from "../../components/OnboardingChecklist";
import { usePendingProject } from "../../lib/usePendingProject";
import "./logo.css";

type Shape = "circle" | "rounded" | "hex" | "diamond";
type IconKind = "none" | "star" | "bolt" | "dot";
type Project = {
  format: "wicked-logo-project"; version: 1; initials: string; shape: Shape; fg: string; bg: string; accent: string;
  size: number; radius: number; stroke: number; showGrid: boolean; showGuides: boolean; fontScale: number; icon: IconKind;
};

const SHAPES: Shape[] = ["circle", "rounded", "hex", "diamond"];
const ICONS: IconKind[] = ["none", "star", "bolt", "dot"];
const clamp = (n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const isHex = (v: unknown) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

function shapePath(shape: Shape, s: number, r: number) {
  const c = s/2;
  if (shape === "circle") return `M ${c} ${c-r} A ${r} ${r} 0 1 1 ${c-0.01} ${c-r} Z`;
  if (shape === "rounded") { const x=(s-r*2)/2, y=(s-r*2)/2, w=r*2, h=r*2, rr=Math.min(r*0.35,w/2); return `M ${x+rr} ${y} H ${x+w-rr} A ${rr} ${rr} 0 0 1 ${x+w} ${y+rr} V ${y+h-rr} A ${rr} ${rr} 0 0 1 ${x+w-rr} ${y+h} H ${x+rr} A ${rr} ${rr} 0 0 1 ${x} ${y+h-rr} V ${y+rr} A ${rr} ${rr} 0 0 1 ${x+rr} ${y} Z`; }
  if (shape === "hex") { const pts=[]; for(let i=0;i<6;i++){const a=Math.PI/6+i*Math.PI/3; pts.push([c+r*Math.cos(a),c+r*Math.sin(a)]);} return `M ${pts.map(p=>p.join(" ")).join(" L ")} Z`; }
  const pts=[[c,c-r],[c+r,c],[c,c+r],[c-r,c]]; return `M ${pts.map(p=>p.join(" ")).join(" L ")} Z`;
}

function iconPath(icon: IconKind, c: number) {
  if (icon === "star") { const pts=[]; for(let i=0;i<10;i++){const rad=i%2===0?c*0.22:c*0.1; const a=-Math.PI/2+i*Math.PI/5; pts.push([c+rad*Math.cos(a),c*0.72+rad*Math.sin(a)]);} return `M ${pts.map(p=>p.join(" ")).join(" L ")} Z`; }
  if (icon === "bolt") return `M ${c*1.02} ${c*0.45} L ${c*0.78} ${c*0.95} H ${c*0.96} L ${c*0.88} ${c*1.35} L ${c*1.24} ${c*0.85} H ${c*1.04} Z`;
  if (icon === "dot") return `M ${c} ${c*0.55} A ${c*0.12} ${c*0.12} 0 1 1 ${c-0.01} ${c*0.55} Z`;
  return "";
}

export default function LogoPage() {
  const svgRef = useRef<SVGSVGElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const [initials, setInitials] = useState("WS");
  const [shape, setShape] = useState<Shape>("rounded");
  const [fg, setFg] = useState("#ffffff");
  const [bg, setBg] = useState("#7c3aed");
  const [accent, setAccent] = useState("#22d3ee");
  const [size, setSize] = useState(512);
  const [radius, setRadius] = useState(210);
  const [stroke, setStroke] = useState(10);
  const [showGrid, setShowGrid] = useState(true);
  const [showGuides, setShowGuides] = useState(true);
  const [fontScale, setFontScale] = useState(0.34);
  const [icon, setIcon] = useState<IconKind>("none");
  const [status, setStatus] = useState("Customize your mark and export.");

  const c = size / 2;
  const maxRadius = Math.floor(size * 0.48);
  const safeRadius = clamp(radius, 80, maxRadius);
  const markPath = useMemo(() => shapePath(shape, size, safeRadius), [shape, size, safeRadius]);
  const iPath = useMemo(() => iconPath(icon, c), [icon, c]);

  function downloadBlob(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
    markOnboarding("export");
  }

  function exportSvg() {
    const svg = svgRef.current; if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.querySelectorAll('[data-overlay="true"]').forEach(n => n.remove());
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml;charset=utf-8" });
    downloadBlob(blob, "wicked-logo.svg"); setStatus("SVG exported.");
  }

  function exportPng(px: number) {
    const svg = svgRef.current; if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.querySelectorAll('[data-overlay="true"]').forEach(n => n.remove());
    const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas"); canvas.width = px; canvas.height = px;
      const ctx = canvas.getContext("2d");
      if (!ctx) { setStatus(`PNG ${px}px export failed: canvas unavailable.`); return; }
      ctx.drawImage(img, 0, 0, px, px);
      canvas.toBlob((b) => {
        if (b) { downloadBlob(b, `wicked-logo-${px}.png`); setStatus(`PNG ${px}px exported.`); }
        else setStatus(`PNG ${px}px export failed.`);
      }, "image/png");
    };
    img.onerror = () => setStatus(`PNG ${px}px export failed: the logo could not be rasterized.`);
    img.src = src;
  }

  function saveProject() {
    const project: Project = { format:"wicked-logo-project", version:1, initials, shape, fg, bg, accent, size, radius: safeRadius, stroke, showGrid, showGuides, fontScale, icon };
    const url = URL.createObjectURL(new Blob([JSON.stringify(project)], {type:"application/json"}));
    const a = document.createElement("a"); a.href=url; a.download="wicked-logo.wickedproject"; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1500);
    const recent = addRecentProject({ id:"logo-project", name: initials?.trim() ? `${initials} logo` : "Logo project", href:"/logo", kind:"logo-project", data: project });
    markOnboarding("save");
    setStatus(`Project saved${recent.restorable ? " and remembered in Recent" : " · download only (too large for Recent)"}.`);
  }
  function applyProjectData(data: unknown) {
    try {
      const d = data as Partial<Project>;
      if (d.format !== "wicked-logo-project") throw new Error("Not a valid logo project.");
      const nextSize = Number(d.size);
      const restoredSize = clamp(Number.isFinite(nextSize) ? nextSize : 512, 256, 1024);
      const nextRadius = Number(d.radius);
      const nextStroke = Number(d.stroke);
      const nextFontScale = Number(d.fontScale);
      setInitials(String(d.initials ?? "WS").slice(0, 4));
      setShape(SHAPES.includes(d.shape as Shape) ? d.shape as Shape : "rounded");
      setFg(isHex(d.fg) ? d.fg as string : "#ffffff");
      setBg(isHex(d.bg) ? d.bg as string : "#7c3aed");
      setAccent(isHex(d.accent) ? d.accent as string : "#22d3ee");
      setSize(restoredSize);
      setRadius(clamp(Number.isFinite(nextRadius) ? nextRadius : 210, 80, Math.floor(restoredSize * 0.48)));
      setStroke(clamp(Number.isFinite(nextStroke) ? nextStroke : 0, 0, 40));
      setShowGrid(d.showGrid !== false); setShowGuides(d.showGuides !== false);
      setFontScale(clamp(Number.isFinite(nextFontScale) ? nextFontScale : 0.34, 0.1, 0.8));
      setIcon(ICONS.includes(d.icon as IconKind) ? d.icon as IconKind : "none");
      setStatus("Project opened.");
      return true;
    } catch (e) { setStatus(e instanceof Error ? e.message : "Could not open project."); return false; }
  }
  async function openProject(file?: File) {
    if (!file) return;
    try {
      applyProjectData(JSON.parse(await file.text()));
    } catch {
      setStatus("That project file could not be read.");
    }
  }
  usePendingProject("/logo", applyProjectData);

  function changeSize(next: number) {
    setSize(next);
    setRadius((r) => clamp(r, 80, Math.floor(next * 0.48)));
  }

  const gridLines = [];
  const step = size / 8;
  for (let i = 1; i < 8; i++) { gridLines.push(<line key={`v${i}`} x1={i*step} y1={0} x2={i*step} y2={size} stroke="#ffffff22" />); gridLines.push(<line key={`h${i}`} x1={0} y1={i*step} x2={size} y2={i*step} stroke="#ffffff22" />); }

  return (
    <AppShell title="LOGO STUDIO" className="logo-shell" badge={<span>SVG + PNG</span>}>
      <div className="logo-layout">
        <aside className="logo-panel">
          <h3>MARK</h3>
          <label>Initials<input value={initials} maxLength={4} onChange={e=>setInitials(e.target.value.toUpperCase())} /></label>
          <label>Shape<select value={shape} onChange={e=>setShape(e.target.value as Shape)}><option value="rounded">Rounded square</option><option value="circle">Circle</option><option value="hex">Hexagon</option><option value="diamond">Diamond</option></select></label>
          <label>Icon<select value={icon} onChange={e=>setIcon(e.target.value as IconKind)}><option value="none">None</option><option value="star">Star</option><option value="bolt">Bolt</option><option value="dot">Dot</option></select></label>
          <div className="logo-row"><label style={{flex:1}}>Foreground<input type="color" value={fg} onChange={e=>setFg(e.target.value)} /></label><label style={{flex:1}}>Background<input type="color" value={bg} onChange={e=>setBg(e.target.value)} /></label></div>
          <label>Accent<input type="color" value={accent} onChange={e=>setAccent(e.target.value)} /></label>
          <label>Size <input type="range" min={256} max={1024} step={32} value={size} onChange={e=>changeSize(+e.target.value)} />{size}px</label>
          <label>Shape radius <input type="range" min={80} max={maxRadius} value={safeRadius} onChange={e=>setRadius(+e.target.value)} />{safeRadius}px</label>
          <label>Stroke <input type="range" min={0} max={40} value={stroke} onChange={e=>setStroke(+e.target.value)} />{stroke}px accent border</label>
          <label>Font scale <input type="range" min={0.1} max={0.8} step={0.01} value={fontScale} onChange={e=>setFontScale(+e.target.value)} /></label>
          <label style={{display:"flex",gap:8,alignItems:"center"}}><input type="checkbox" checked={showGrid} onChange={e=>setShowGrid(e.target.checked)} /> Show grid</label>
          <label style={{display:"flex",gap:8,alignItems:"center"}}><input type="checkbox" checked={showGuides} onChange={e=>setShowGuides(e.target.checked)} /> Show guides</label>

          <h3>EXPORT</h3>
          <div className="logo-row"><button className="primary" onClick={exportSvg}>Export SVG</button></div>
          <div className="logo-row" style={{marginTop:8}}>{[256,512,1024].map(px=><button key={px} onClick={()=>exportPng(px)}>{px}px PNG</button>)}</div>
          <h3>PROJECT</h3>
          <input ref={projectInput} type="file" accept=".wickedproject,.json,application/json" style={{display:"none"}} onChange={e=>{void openProject(e.target.files?.[0]); e.currentTarget.value="";}} />
          <div className="logo-row"><button onClick={saveProject}>Save</button><button onClick={()=>projectInput.current?.click()}>Open</button></div>
          <p className="logo-status" aria-live="polite">{status}</p>
        </aside>

        <section className="logo-stage">
          <div className="logo-canvas-wrap">
            <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label="Logo preview">
              <rect width={size} height={size} fill="#0b0911" />
              {showGrid && <g data-overlay="true">{gridLines}</g>}
              {showGuides && <g data-overlay="true"><circle cx={c} cy={c} r={safeRadius} fill="none" stroke={accent} strokeOpacity="0.33" strokeDasharray="8 8" /><line x1={c} y1={0} x2={c} y2={size} stroke={accent} strokeOpacity="0.2" /><line x1={0} y1={c} x2={size} y2={c} stroke={accent} strokeOpacity="0.2" /></g>}
              <path d={markPath} fill={bg} stroke={accent} strokeWidth={stroke} />
              {iPath && <path d={iPath} fill={accent} opacity={0.9} />}
              <text x={c} y={c + size*fontScale*0.12} textAnchor="middle" dominantBaseline="middle" fill={fg} fontSize={size*fontScale} fontWeight="800" fontFamily="system-ui,Segoe UI,Arial,sans-serif" letterSpacing={size*0.01}>{initials || "WS"}</text>
            </svg>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
