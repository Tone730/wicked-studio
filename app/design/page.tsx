"use client";

import { useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../components/RecentProjectsMenu";
import { markOnboarding } from "../../components/OnboardingChecklist";
import { usePendingProject } from "../../lib/usePendingProject";
import "./design-extra.css";

type Layer = { id: string; type: "rect" | "ellipse" | "text" | "image" | "path"; name: string; x: number; y: number; w: number; h: number; fill: string; stroke: string; strokeWidth: number; text?: string; fontSize?: number; fontFamily?: string; src?: string; points?: string; opacity: number; hidden?: boolean; blend?: GlobalCompositeOperation; locked?: boolean };
const BLEND_MODES: GlobalCompositeOperation[] = ["source-over", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"];
const blendCss = (blend?: GlobalCompositeOperation): CSSProperties["mixBlendMode"] =>
  blend === "source-over" || !blend ? "normal" : (blend as CSSProperties["mixBlendMode"]);
const xml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
function drawLayerOnCanvas(ctx: CanvasRenderingContext2D, l: Layer, image?: HTMLImageElement) {
  if (l.type === "rect") { ctx.fillStyle = l.fill; ctx.fillRect(l.x, l.y, l.w, l.h); if (l.stroke !== "none" && l.strokeWidth > 0) { ctx.strokeStyle = l.stroke; ctx.lineWidth = l.strokeWidth; ctx.strokeRect(l.x, l.y, l.w, l.h); } }
  else if (l.type === "ellipse") { ctx.beginPath(); ctx.ellipse(l.x + l.w / 2, l.y + l.h / 2, Math.max(1, l.w / 2), Math.max(1, l.h / 2), 0, 0, Math.PI * 2); ctx.fillStyle = l.fill; ctx.fill(); if (l.stroke !== "none" && l.strokeWidth > 0) { ctx.strokeStyle = l.stroke; ctx.lineWidth = l.strokeWidth; ctx.stroke(); } }
  else if (l.type === "text") { ctx.font = `700 ${l.fontSize || 72}px ${l.fontFamily || "Arial"}`; ctx.textBaseline = "alphabetic"; if (l.stroke !== "none" && l.strokeWidth > 0) { ctx.strokeStyle = l.stroke; ctx.lineWidth = l.strokeWidth * 2; ctx.strokeText(l.text || "", l.x, l.y + (l.fontSize || 72)); } ctx.fillStyle = l.fill; ctx.fillText(l.text || "", l.x, l.y + (l.fontSize || 72)); }
  else if (l.type === "image" && image) ctx.drawImage(image, l.x, l.y, l.w, l.h);
  else if (l.type === "path") { const points = (l.points || "").match(/-?\d*\.?\d+/g)?.map(Number) || []; if (points.length >= 2) { ctx.beginPath(); ctx.moveTo(points[0], points[1]); for (let i = 2; i < points.length - 1; i += 2) ctx.lineTo(points[i], points[i + 1]); ctx.strokeStyle = l.stroke; ctx.lineWidth = l.strokeWidth; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.stroke(); } }
}
type Tool = "select" | "rect" | "ellipse" | "text" | "image" | "draw";
const W = 960, H = 600;
const uid = () => Math.random().toString(36).slice(2, 10);
const initial: Layer[] = [{ id: "background", type: "rect", name: "Background", x: 0, y: 0, w: W, h: H, fill: "#171323", stroke: "none", strokeWidth: 0, opacity: 1 }];
export default function DesignStudio() {
  const [layers, setLayers] = useState<Layer[]>(initial);
  const [selected, setSelected] = useState("background");
  const [tool, setTool] = useState<Tool>("select");
  const [fill, setFill] = useState("#a78bfa");
  const [stroke, setStroke] = useState("#ffffff");
  const [strokeWidth, setStrokeWidth] = useState(2);
  const [textValue, setTextValue] = useState("WICKED");
  const [fontSize, setFontSize] = useState(72);
  const [zoom, setZoom] = useState(75);
  const [history, setHistory] = useState<Layer[][]>([]);
  const [future, setFuture] = useState<Layer[][]>([]);
  const [drag, setDrag] = useState<{id:string; x:number;y:number; ox:number;oy:number; before:Layer[]; saved:boolean}|null>(null);
  const [status, setStatus] = useState("Ready · save a project to keep it on this device");
  const svgRef = useRef<SVGSVGElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastPush = useRef({ key: "", at: 0 });
  const current = layers.find(l => l.id === selected);
  // Slider drags can fire dozens of changes; collapse rapid edits to the same
  // property into one undo step instead of flooding the history stack.
  const push = (next: Layer[], coalesceKey = "") => {
    setHistory(h => {
      const now = Date.now();
      if (coalesceKey && lastPush.current.key === coalesceKey && now - lastPush.current.at < 700) {
        lastPush.current.at = now;
        return h;
      }
      lastPush.current = { key: coalesceKey, at: now };
      return [...h.slice(-39), layers];
    });
    setFuture([]); setLayers(next);
  };
  const patch = (id: string, changes: Partial<Layer>) => {
    if (layers.find(l => l.id === id)?.locked && Object.keys(changes).some(key => key !== "locked")) { setStatus("Layer is locked · unlock it before editing"); return; }
    push(layers.map(l => l.id === id ? { ...l, ...changes } : l), `${id}:${Object.keys(changes).sort().join(",")}`);
  };
  const toggleLock = (id: string) => push(layers.map(l => l.id === id ? { ...l, locked: !l.locked } : l));
  const duplicateLayer = (id: string) => { const l = layers.find(x => x.id === id); if (!l) return; const copy = { ...l, id: uid(), name: l.name + " copy", x: l.x + 20, y: l.y + 20, locked: false }; push([...layers, copy]); setSelected(copy.id); setStatus("Layer duplicated") };
  const point = (e: Pick<ReactPointerEvent<SVGSVGElement>, "clientX" | "clientY">) => { const r = svgRef.current!.getBoundingClientRect(); return { x: (e.clientX-r.left)*W/r.width, y:(e.clientY-r.top)*H/r.height }; };
  const add = (type: "rect"|"ellipse"|"text", x= W/2-100, y=H/2-60) => {
    const l: Layer = { id:uid(), type, name:type==="text"?"Text":type==="rect"?"Rectangle":"Ellipse", x, y, w:type==="text"?360:200, h:type==="text"?100:120, fill, stroke, strokeWidth, text:type==="text"?textValue:"", fontSize, fontFamily:"Arial", opacity:1, blend:"source-over", locked:false };
    push([...layers,l]); setSelected(l.id); setTool("select"); setStatus(l.name+" added · drag it on the canvas");
  };
  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tool === "image") { fileRef.current?.click(); return; }
    const p=point(e);
    if (tool === "rect" || tool === "ellipse" || tool === "text") { add(tool,p.x-100,p.y-50); return; }
    if (tool === "draw") { const l:Layer={id:uid(),type:"path",name:"Brush stroke",x:0,y:0,w:W,h:H,fill:"none",stroke:fill,strokeWidth:Math.max(2,strokeWidth*3),points:`M ${p.x} ${p.y}`,opacity:1,blend:"source-over",locked:false}; push([...layers,l]); setSelected(l.id); setDrag({id:l.id,x:p.x,y:p.y,ox:0,oy:0,before:layers,saved:true}); return; }
    if (e.target === svgRef.current) setSelected("");
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if(!drag)return; const p=point(e);
    setLayers(ls=>ls.map(l=>l.id===drag.id?(l.type==="path"?{...l,points:(l.points||"")+ ` L ${p.x} ${p.y}`}:{...l,x:drag.ox+p.x-drag.x,y:drag.oy+p.y-drag.y}):l));
  };
  const finishDrag=()=>{ if(drag){if(!drag.saved){setHistory(h=>[...h.slice(-39),drag.before]);setFuture([]);}setDrag(null);} };
  const importImage = async (f?:File) => { if(!f)return; const src=await new Promise<string>((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result));r.onerror=()=>no(r.error);r.readAsDataURL(f)}); const im=new Image(); im.onload=()=>{const scale=Math.min(420/im.width,320/im.height,1);const l:Layer={id:uid(),type:"image",name:f.name,x:W/2-im.width*scale/2,y:H/2-im.height*scale/2,w:im.width*scale,h:im.height*scale,fill:"none",stroke:"none",strokeWidth:0,src,opacity:1,blend:"source-over",locked:false};push([...layers,l]);setSelected(l.id);setTool("select");setStatus("Image imported · drag to position and use properties to resize")};im.src=src; };
  const undo=()=>{if(!history.length)return;setFuture(f=>[layers,...f]);setLayers(history[history.length-1]);setHistory(h=>h.slice(0,-1));setStatus("Undo");};
  const redo=()=>{if(!future.length)return;setHistory(h=>[...h,layers]);setLayers(future[0]);setFuture(f=>f.slice(1));setStatus("Redo");};
  const save=()=>{const data={format:"wicked-design-project",version:2,schema:"wicked.design.project/2",width:W,height:H,layers};const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}));a.download="wicked-design.wickedproject";a.click();addRecentProject({id:"design-project",name:current?.name?`${current.name} design`:"Design project",href:"/design",kind:"design-project",data});markOnboarding("save");setStatus("Editable project downloaded");};
  const open=async(f?:File)=>{if(!f)return;try{const d=JSON.parse(await f.text());if(d.format!=="wicked-design-project"||!Array.isArray(d.layers)||Number(d.version||1)>2)throw Error();const restored=d.layers.map((l:Layer)=>({...l,opacity:typeof l.opacity==="number"?l.opacity:1,blend:l.blend||"source-over",locked:l.locked===true}));setLayers(restored);setSelected(restored.length ? restored[restored.length-1].id : "");setHistory([]);setFuture([]);setStatus("Project opened · "+restored.length+" layers · schema v"+Number(d.version||1))}catch{setStatus("That project file could not be opened")}};
  const applyProjectData=async(data:unknown)=>{await open(new File([JSON.stringify(data)],"wicked-pending-project.json",{type:"application/json"}))};
  usePendingProject("/design", applyProjectData);
  const exportPng=async()=>{const visible=layers.filter(l=>!l.hidden);const c=document.createElement("canvas");c.width=W;c.height=H;const ctx=c.getContext("2d");if(!ctx){setStatus("PNG export unavailable in this browser");return}const images=new Map<string,HTMLImageElement>();await Promise.all(visible.filter(l=>l.type==="image"&&l.src).map(l=>new Promise<void>(resolve=>{const im=new Image();im.onload=()=>{images.set(l.id,im);resolve()};im.onerror=()=>resolve();im.src=l.src!})));for(const l of visible){ctx.save();ctx.globalAlpha=typeof l.opacity==="number"?l.opacity:1;ctx.globalCompositeOperation=l.blend||"source-over";drawLayerOnCanvas(ctx,l,images.get(l.id));ctx.restore()}c.toBlob(b=>{if(!b){setStatus("PNG export failed");return}const url=URL.createObjectURL(b),a=document.createElement("a");a.href=url;a.download="wicked-design.png";a.click();window.setTimeout(()=>URL.revokeObjectURL(url),30000);markOnboarding("export");setStatus("PNG exported · "+visible.length+" visible layers with blend modes")},"image/png")};
  const exportSvg=()=>{const visible=layers.filter(l=>!l.hidden);const shapes=visible.map(l=>{const inner=l.type==="rect"?`<rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" fill="${xml(l.fill)}" stroke="${xml(l.stroke)}" stroke-width="${l.strokeWidth}"/>`:l.type==="ellipse"?`<ellipse cx="${l.x+l.w/2}" cy="${l.y+l.h/2}" rx="${l.w/2}" ry="${l.h/2}" fill="${xml(l.fill)}" stroke="${xml(l.stroke)}" stroke-width="${l.strokeWidth}"/>`:l.type==="text"?`<text x="${l.x}" y="${l.y+(l.fontSize||72)}" font-family="${xml(l.fontFamily||"Arial")}" font-size="${l.fontSize||72}" font-weight="700" fill="${xml(l.fill)}" stroke="${xml(l.stroke)}" stroke-width="${l.strokeWidth}">${xml(l.text||"")}</text>`:l.type==="image"?`<image href="${xml(l.src||"")}" x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" preserveAspectRatio="none"/>`:`<path d="${xml(l.points||"")}" fill="none" stroke="${xml(l.stroke)}" stroke-width="${l.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`;return `<g opacity="${typeof l.opacity==="number"?l.opacity:1}" style="mix-blend-mode:${blendCss(l.blend)}">${inner}</g>`}).join("");const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${shapes}</svg>`,url=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml"})),a=document.createElement("a");a.href=url;a.download="wicked-design.svg";a.click();window.setTimeout(()=>URL.revokeObjectURL(url),30000);markOnboarding("export");setStatus("SVG exported · blend, opacity and hidden layers respected")};
  const moveLayer=(id:string,dir:number)=>{const i=layers.findIndex(l=>l.id===id),j=i+dir;if(i<0||j<0||j>=layers.length)return;if(layers[i].locked){setStatus("Layer is locked · unlock it to reorder");return}const a=[...layers];[a[i],a[j]]=[a[j],a[i]];push(a)};
  const shown=useMemo(()=>layers.filter(l=>!l.hidden),[layers]);
  const tools: [Tool,string][]=[["select","Select / Move"],["rect","Rectangle"],["ellipse","Ellipse"],["text","Text"],["image","Import image"],["draw","Freehand"]];
  return <AppShell title="DESIGN & COMPOSITING WORKSPACE" className="designApp" badge={status} footer="Wicked Studio Design Workspace · Native SVG editing · Local project files · No account or API key required">
    <div className="designActions"><div>{tools.map(([id,label])=><button key={id} className={tool===id?"active":""} onClick={()=>id==="image"?fileRef.current?.click():setTool(id)}>{label}</button>)}</div><div><button onClick={undo} disabled={!history.length}>↶ Undo</button><button onClick={redo} disabled={!future.length}>↷ Redo</button><button onClick={()=>fileRef.current?.click()}>＋ Image</button><button onClick={()=>{const i=document.createElement("input");i.type="file";i.accept=".wickedproject,.json";i.onchange=()=>open(i.files?.[0]);i.click()}}>Open</button><button onClick={save}>Save project</button><button onClick={exportSvg}>Export SVG</button><button className="primary" onClick={exportPng}>Export PNG</button></div></div>
    <div className="designLayout"><aside className="designPanel"><h3>TOOLS & STYLE</h3><label>Fill <input type="color" value={fill} onChange={e=>setFill(e.target.value)}/></label><label>Stroke <input type="color" value={stroke} onChange={e=>setStroke(e.target.value)}/></label><label>Stroke width <input type="range" min="0" max="24" value={strokeWidth} onChange={e=>setStrokeWidth(+e.target.value)}/></label><label>Text content <input value={textValue} onChange={e=>setTextValue(e.target.value)}/></label><label>Font size <input type="range" min="12" max="160" value={fontSize} onChange={e=>setFontSize(+e.target.value)}/></label><div className="designQuick"><button onClick={()=>add("text")}>＋ Add text</button><button onClick={()=>add("rect")}>＋ Add shape</button><button onClick={()=>add("ellipse")}>＋ Add circle</button></div><hr/><h3>SELECTED OBJECT</h3>{current?<><b className="designSelected">{current.name}</b><label>Position X <input type="number" value={Math.round(current.x)} onChange={e=>patch(current.id,{x:+e.target.value})}/></label><label>Position Y <input type="number" value={Math.round(current.y)} onChange={e=>patch(current.id,{y:+e.target.value})}/></label><label>Width <input type="number" min="1" value={Math.round(current.w)} onChange={e=>patch(current.id,{w:Math.max(1,+e.target.value)})}/></label><label>Height <input type="number" min="1" value={Math.round(current.h)} onChange={e=>patch(current.id,{h:Math.max(1,+e.target.value)})}/></label><label>Opacity <input type="range" min="0" max="1" step=".05" value={current.opacity} onChange={e=>patch(current.id,{opacity:+e.target.value})}/></label><label className="designBlend">Blend mode <select aria-label="Layer blend mode" value={current.blend||"source-over"} onChange={e=>patch(current.id,{blend:e.target.value as GlobalCompositeOperation})}>{BLEND_MODES.map(m=><option key={m} value={m}>{m}</option>)}</select></label><label className="designLock"><input type="checkbox" checked={current.locked===true} onChange={()=>toggleLock(current.id)}/> Lock layer</label>{current.locked&&<p className="designLockedNote">This layer is locked. Unlock it to move, edit, reorder or delete it.</p>}<div className="designQuick"><button onClick={()=>patch(current.id,{fill})}>Apply fill</button><button onClick={()=>patch(current.id,{stroke,strokeWidth})}>Apply stroke</button><button onClick={()=>duplicateLayer(current.id)}>Duplicate</button><button onClick={()=>{if(current.locked){setStatus("Layer is locked · unlock it to delete");return}push(layers.filter(l=>l.id!==current.id));setSelected("")}}>Delete</button></div></>:<p>Select an object on the canvas to edit its properties.</p>}</aside>
    <section className="designStage"><div className="designStageTop"><b>ARTBOARD · 960 × 600</b><label>Zoom <input type="range" min="25" max="125" step="5" value={zoom} onChange={e=>setZoom(+e.target.value)}/>{zoom}%</label></div><div className="designCanvasScroll"><svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} width={W*zoom/100} height={H*zoom/100} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={finishDrag} onPointerLeave={finishDrag} style={{touchAction:"none",background:"#171323",maxWidth:"none"}}>{shown.map(l=><g key={l.id} opacity={l.opacity} onPointerDown={e=>{if(tool!=="select")return;e.stopPropagation();setSelected(l.id);if(l.locked){setStatus("Layer is locked · unlock it to move or edit");return}const p=point(e);setDrag({id:l.id,x:p.x,y:p.y,ox:l.x,oy:l.y,before:layers,saved:false});}} style={{cursor:l.locked?"not-allowed":tool==="select"?"move":"crosshair",mixBlendMode:blendCss(l.blend)}}>{l.type==="rect"?<rect x={l.x} y={l.y} width={l.w} height={l.h} fill={l.fill} stroke={l.stroke} strokeWidth={l.strokeWidth}/>:l.type==="ellipse"?<ellipse cx={l.x+l.w/2} cy={l.y+l.h/2} rx={l.w/2} ry={l.h/2} fill={l.fill} stroke={l.stroke} strokeWidth={l.strokeWidth}/>:l.type==="text"?<text x={l.x} y={l.y+l.fontSize!} fill={l.fill} stroke={l.stroke} strokeWidth={l.strokeWidth} fontSize={l.fontSize} fontFamily={l.fontFamily} fontWeight="700">{l.text}</text>:l.type==="image"?<image href={l.src} x={l.x} y={l.y} width={l.w} height={l.h} preserveAspectRatio="none"/>:<path d={l.points} fill="none" stroke={l.stroke} strokeWidth={l.strokeWidth} strokeLinecap="round" strokeLinejoin="round" />}{selected===l.id&&<rect data-ui="true" x={l.x-3} y={l.y-3} width={l.w+6} height={l.h+6} fill="none" stroke="#f0abfc" strokeDasharray="6 4" pointerEvents="none"/>}</g>)}</svg></div><p>Choose a tool, tap the artboard to add an object, then select and drag it. All imported images stay on your device.</p></section>
    <aside className="designPanel designLayers"><h3>LAYERS · {layers.length}</h3>{[...layers].reverse().map(l=><div className={selected===l.id?"layerRow chosen":"layerRow"} key={l.id}><button onClick={()=>setSelected(l.id)}>{l.type==="text"?"T":l.type==="image"?"▧":l.type==="ellipse"?"◯":l.type==="path"?"〰":"▱"} {l.name}</button><button title="Move up" onClick={()=>moveLayer(l.id,1)}>↑</button><button title="Move down" onClick={()=>moveLayer(l.id,-1)}>↓</button><button title="Hide layer" onClick={()=>patch(l.id,{hidden:!l.hidden})}>{l.hidden?"○":"●"}</button><button title={l.locked?"Unlock layer":"Lock layer"} onClick={()=>toggleLock(l.id)}>{l.locked?"🔒":"🔓"}</button><button title="Duplicate layer" onClick={()=>duplicateLayer(l.id)}>⧉</button><button title={l.locked?"Unlock to delete":"Delete layer"} onClick={()=>{if(l.locked){setStatus("Layer is locked · unlock it to delete");return}push(layers.filter(x=>x.id!==l.id));if(selected===l.id)setSelected("");setStatus(l.name+" deleted")}}>✕</button></div>)}<p>Top layers render above lower layers. Select a layer to edit it.</p></aside></div>
    <input ref={fileRef} hidden type="file" accept="image/*" onChange={e=>{importImage(e.target.files?.[0]);e.target.value=""}}/>
  </AppShell>;
}
