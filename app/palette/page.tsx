"use client";

import { useMemo, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../components/RecentProjectsMenu";
import { markOnboarding } from "../../components/OnboardingChecklist";
import { usePendingProject } from "../../lib/usePendingProject";
import "./palette.css";

type Harmony = "analogous" | "complement" | "triadic" | "tetradic";
type Swatch = { color: string; locked: boolean };
type Project = {
  format: "wicked-palette-project"; version: 1; harmony: Harmony; base: string; swatches: Swatch[];
  gradA: string; gradB: string; angle: number; contrastFg: string; contrastBg: string;
};

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const HARMONIES: Harmony[] = ["analogous", "complement", "triadic", "tetradic"];
const isHex = (value: unknown) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

function hexToHsl(hex: string) {
  const m = hex.replace("#", "");
  const r = parseInt(m.slice(0, 2), 16) / 255, g = parseInt(m.slice(2, 4), 16) / 255, b = parseInt(m.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b); let h = 0, s = 0; const l = (max + min) / 2;
  if (max !== min) { const d = max - min; s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) { case r: h = (g - b) / d + (g < b ? 6 : 0); break; case g: h = (b - r) / d + 2; break; default: h = (r - g) / d + 4; } h /= 6; }
  return { h: h * 360, s: s * 100, l: l * 100 };
}
function hslToHex(h: number, s: number, l: number) {
  h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  let r=0,g=0,b=0;
  if (h < 60) [r,g,b]=[c,x,0]; else if (h < 120) [r,g,b]=[x,c,0]; else if (h < 180) [r,g,b]=[0,c,x];
  else if (h < 240) [r,g,b]=[0,x,c]; else if (h < 300) [r,g,b]=[x,0,c]; else [r,g,b]=[c,0,x];
  const toHex = (v:number)=>Math.round((v+m)*255).toString(16).padStart(2,"0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}
function harmonyHues(h: number, mode: Harmony) {
  if (mode === "analogous") return [h - 30, h - 15, h, h + 15, h + 30];
  if (mode === "complement") return [h, h + 180, h + 160, h + 20, h + 200];
  if (mode === "triadic") return [h, h + 120, h + 240, h + 60, h + 300];
  return [h, h + 90, h + 180, h + 270, (h + 45)];
}
function makeSwatches(base: string, harmony: Harmony, prev: Swatch[] = []): Swatch[] {
  const hsl = hexToHsl(base);
  return harmonyHues(hsl.h, harmony).map((h, i) => {
    const existing = prev[i];
    if (existing?.locked && isHex(existing.color)) return existing;
    return { color: hslToHex(h, clamp(hsl.s + (i-2)*4, 20, 95), clamp(hsl.l + (i-2)*-4, 15, 85)), locked: false };
  });
}
function luminance(hex: string) {
  const m = hex.replace("#",""); const rgb = [0,2,4].map(i=>parseInt(m.slice(i,i+2),16)/255).map(v=>v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4));
  return 0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2];
}
function contrastRatio(a: string, b: string) {
  const l1 = luminance(a), l2 = luminance(b); const [hi,lo] = l1>l2?[l1,l2]:[l2,l1];
  return (hi + 0.05) / (lo + 0.05);
}

export default function PalettePage() {
  const [harmony, setHarmony] = useState<Harmony>("analogous");
  const [base, setBase] = useState("#7c3aed");
  const [swatches, setSwatches] = useState<Swatch[]>(() => makeSwatches("#7c3aed", "analogous"));
  const [gradA, setGradA] = useState("#7c3aed");
  const [gradB, setGradB] = useState("#22d3ee");
  const [angle, setAngle] = useState(135);
  const [contrastFg, setContrastFg] = useState("#ffffff");
  const [contrastBg, setContrastBg] = useState("#1f2937");
  const [status, setStatus] = useState("Pick a base color and harmony.");

  const ratio = useMemo(() => contrastRatio(contrastFg, contrastBg), [contrastFg, contrastBg]);
  const wcag = ratio >= 7 ? "AAA" : ratio >= 4.5 ? "AA" : ratio >= 3 ? "AA Large" : "Fail";

  const cssExport = useMemo(() => {
    const vars = swatches.map((s,i)=>`  --swatch-${i+1}: ${s.color};`).join("\n");
    return `:root {\n${vars}\n  --gradient: linear-gradient(${angle}deg, ${gradA}, ${gradB});\n}`;
  }, [swatches, angle, gradA, gradB]);
  const jsonExport = useMemo(() => JSON.stringify({ harmony, base, swatches: swatches.map(s=>s.color), gradient:{angle,from:gradA,to:gradB}, contrast:{fg:contrastFg,bg:contrastBg,ratio:Number(ratio.toFixed(2)),wcag}}, null, 2), [harmony,base,swatches,angle,gradA,gradB,contrastFg,contrastBg,ratio,wcag]);

  async function copy(text: string, label: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const input = document.createElement("textarea");
        input.value = text;
        input.setAttribute("readonly", "");
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.select();
        const ok = document.execCommand("copy");
        input.remove();
        if (!ok) throw new Error("Clipboard unavailable");
      }
      markOnboarding("export");
      setStatus(`${label} copied.`);
    } catch {
      setStatus(`Could not copy ${label.toLowerCase()}. Select the export field and copy manually.`);
    }
  }
  function toggleLock(i: number) { setSwatches(prev => prev.map((s,idx)=>idx===i?{...s,locked:!s.locked}:s)); }
  function setSwatchColor(i:number,color:string){
    setSwatches(prev => prev.map((s,idx)=>idx===i && !s.locked ? {...s,color} : s));
  }
  function changeBase(color: string) {
    setBase(color);
    setSwatches((prev) => makeSwatches(color, harmony, prev));
  }
  function changeHarmony(next: Harmony) {
    setHarmony(next);
    setSwatches((prev) => makeSwatches(base, next, prev));
  }

  function saveProject() {
    const project: Project = { format:"wicked-palette-project", version:1, harmony, base, swatches, gradA, gradB, angle, contrastFg, contrastBg };
    const blob = new Blob([JSON.stringify(project)],{type:"application/json"});
    const url = URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download="wicked-palette.wickedproject"; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
    const recent = addRecentProject({ id:"palette-project", name:"Palette project", href:"/palette", kind:"palette-project", data: project });
    markOnboarding("save");
    setStatus(`Project saved${recent.restorable ? " and remembered in Recent" : " · too large to remember in Recent"}.`);
  }
  function applyProjectData(data: unknown) {
    try {
      const d = data as Partial<Project>;
      if (d.format !== "wicked-palette-project") throw new Error("Not a valid palette project.");
      const nextHarmony = HARMONIES.includes(d.harmony as Harmony) ? d.harmony as Harmony : "analogous";
      const restoredSwatches = Array.isArray(d.swatches) && d.swatches.length
        ? d.swatches.slice(0, 5).map((s) => ({
            color: isHex((s as Swatch)?.color) ? String((s as Swatch).color) : "#7c3aed",
            locked: Boolean((s as Swatch)?.locked),
          }))
        : makeSwatches(isHex(d.base) ? d.base as string : "#7c3aed", nextHarmony);
      const nextAngle = Number(d.angle);
      setHarmony(nextHarmony);
      setBase(isHex(d.base) ? d.base as string : "#7c3aed");
      setSwatches(restoredSwatches);
      setGradA(isHex(d.gradA) ? d.gradA as string : "#7c3aed");
      setGradB(isHex(d.gradB) ? d.gradB as string : "#22d3ee");
      setAngle(Number.isFinite(nextAngle) ? clamp(nextAngle, 0, 360) : 135);
      setContrastFg(isHex(d.contrastFg) ? d.contrastFg as string : "#ffffff");
      setContrastBg(isHex(d.contrastBg) ? d.contrastBg as string : "#1f2937");
      setStatus("Project opened with its saved swatches.");
      return true;
    } catch (e) { setStatus(e instanceof Error?e.message:"Could not open project."); return false; }
  }
  async function openProject(file?: File) {
    if (!file) return;
    try {
      applyProjectData(JSON.parse(await file.text()));
    } catch {
      setStatus("That project file could not be read.");
    }
  }
  usePendingProject("/palette", applyProjectData);

  return (
    <AppShell title="PALETTE STUDIO" className="palette-shell" badge={<span>Harmony + WCAG</span>}>
      <div className="palette-layout">
        <aside className="palette-panel">
          <h3>PALETTE</h3>
          <label>Base color<input type="color" value={base} onChange={(e)=>changeBase(e.target.value)} /></label>
          <label>Harmony<select value={harmony} onChange={(e)=>changeHarmony(e.target.value as Harmony)}><option value="analogous">Analogous</option><option value="complement">Complement</option><option value="triadic">Triadic</option><option value="tetradic">Tetradic</option></select></label>
          <div className="palette-row"><button onClick={()=>{setGradA(swatches[0]?.color||base); setGradB(swatches[4]?.color||"#22d3ee"); setStatus("Gradient updated from swatches.");}}>Use Swatches for Gradient</button></div>

          <h3>GRADIENT</h3>
          <div className="palette-row"><label style={{flex:1}}>From<input type="color" value={gradA} onChange={e=>setGradA(e.target.value)} /></label><label style={{flex:1}}>To<input type="color" value={gradB} onChange={e=>setGradB(e.target.value)} /></label></div>
          <label>Angle <input type="range" min={0} max={360} value={angle} onChange={e=>setAngle(+e.target.value)} />{angle}°</label>

          <h3>CONTRAST CHECKER</h3>
          <div className="palette-row"><label style={{flex:1}}>Text<input type="color" value={contrastFg} onChange={e=>setContrastFg(e.target.value)} /></label><label style={{flex:1}}>Background<input type="color" value={contrastBg} onChange={e=>setContrastBg(e.target.value)} /></label></div>
          <div className="palette-contrast" style={{marginTop:10}}>
            <div className="ratio">{ratio.toFixed(2)}:1</div>
            <div>WCAG: <strong>{wcag}</strong> {ratio>=4.5?"(normal text passes)":"(normal text fails)"}</div>
            <div style={{padding:10,borderRadius:6,background:contrastBg,color:contrastFg}}>Sample text preview</div>
          </div>

          <h3>EXPORT / PROJECT</h3>
          <div className="palette-row"><button onClick={()=>copy(cssExport,"CSS")}>Copy CSS</button><button onClick={()=>copy(jsonExport,"JSON")}>Copy JSON</button></div>
          <div className="palette-row" style={{marginTop:8}}><button onClick={saveProject}>Save Project</button><label style={{flex:1}}><span style={{display:"none"}}>Open project</span><input type="file" accept=".wickedproject,.json,application/json" onChange={e=>{void openProject(e.target.files?.[0]); e.currentTarget.value="";}} /></label></div>
          <p className="palette-status" aria-live="polite">{status}</p>
        </aside>

        <section className="palette-stage">
          <div className="palette-preview" style={{background:`linear-gradient(${angle}deg, ${gradA}, ${gradB})`}}>
            <b>Gradient Preview</b>
          </div>
          <div className="palette-swatches" aria-label="Palette swatches">
            {swatches.map((s,i)=>(
              <div key={i} className={`palette-swatch ${s.locked?"locked":""}`}>
                <button className="swatch" style={{background:s.color}} aria-label={`Swatch ${i+1} ${s.color}. Click to copy.`} onClick={()=>copy(s.color,`Swatch ${i+1}`)} />
                <div className="meta">
                  <code>{s.color}</code>
                  <input type="color" value={s.color} aria-label={`Edit swatch ${i+1}`} disabled={s.locked} onChange={e=>setSwatchColor(i,e.target.value)} />
                  <button onClick={()=>toggleLock(i)} aria-pressed={s.locked}>{s.locked?"Unlock":"Lock"}</button>
                </div>
              </div>
            ))}
          </div>
          <label style={{display:"grid",gap:6,color:"#bdb1ca",fontSize:11}}>CSS export<textarea className="palette-output" readOnly value={cssExport} /></label>
          <label style={{display:"grid",gap:6,color:"#bdb1ca",fontSize:11}}>JSON export<textarea className="palette-output" readOnly value={jsonExport} /></label>
        </section>
      </div>
    </AppShell>
  );
}
