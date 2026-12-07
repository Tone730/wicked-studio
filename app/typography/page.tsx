"use client";
import {useEffect,useRef,useState} from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../components/RecentProjectsMenu";
import { markOnboarding } from "../../components/OnboardingChecklist";
import { usePendingProject } from "../../lib/usePendingProject";
import "./typography-extra.css";
const W=1200,H=675;
type Template="poster"|"title"|"caption"|"badge"|"quote";
type TextMode="flat"|"curved"|"badge";
type TypeOptions={text:string;font:string;size:number;color:string;bg:string;stroke:string;outline:number;align:"left"|"center"|"right";weight:string;shadow:boolean;transparent:boolean;lineSpacing:number;letterSpacing:number;mode:TextMode;arc:number;template:Template};
const TEMPLATES:Template[]=["poster","title","caption","badge","quote"];
const FONTS=["Arial","Georgia","Impact","Verdana","Trebuchet MS","Courier New","Times New Roman"];
const SCHEMA="wicked.typography.project/2";
const esc=(value:string)=>value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
const roundedPath=(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number)=>{const radius=Math.min(r,w/2,h/2);ctx.beginPath();ctx.moveTo(x+radius,y);ctx.lineTo(x+w-radius,y);ctx.quadraticCurveTo(x+w,y,x+w,y+radius);ctx.lineTo(x+w,y+h-radius);ctx.quadraticCurveTo(x+w,y+h,x+w-radius,y+h);ctx.lineTo(x+radius,y+h);ctx.quadraticCurveTo(x,y+h,x,y+h-radius);ctx.lineTo(x,y+radius);ctx.quadraticCurveTo(x,y,x+radius,y);ctx.closePath()};
const textX=(o:TypeOptions)=>o.template==="title"&&o.align==="left"?110:o.align==="left"?50:o.align==="right"?W-50:W/2;
const measureWidths=(o:TypeOptions,chars:string[])=>{const ctx=typeof document!=="undefined"?document.createElement("canvas").getContext("2d"):null;if(!ctx)return chars.map(c=>c.length*.6*o.size);ctx.font=`${o.weight} ${o.size}px ${o.font}`;return chars.map(c=>ctx.measureText(c).width)};
function stamp(ctx:CanvasRenderingContext2D,value:string,x:number,y:number,o:TypeOptions){if(o.outline>0){ctx.lineWidth=o.outline*2;ctx.strokeStyle=o.stroke;ctx.strokeText(value,x,y)}ctx.fillStyle=o.color;ctx.fillText(value,x,y)}
function drawFlat(ctx:CanvasRenderingContext2D,line:string,x:number,y:number,maxWidth:number,o:TypeOptions){ctx.font=`${o.weight} ${o.size}px ${o.font}`;const chars=Array.from(line);let widths=chars.map(c=>ctx.measureText(c).width),total=widths.reduce((n,w)=>n+w,0)+o.letterSpacing*Math.max(0,chars.length-1);if(total>maxWidth&&total>0){const factor=maxWidth/total;ctx.font=`${o.weight} ${Math.max(8,Math.round(o.size*factor))}px ${o.font}`;widths=chars.map(c=>ctx.measureText(c).width);total=widths.reduce((n,w)=>n+w,0)+o.letterSpacing*Math.max(0,chars.length-1)}let cursor=o.align==="left"?x:o.align==="right"?x-total:x-total/2;ctx.textAlign="left";chars.forEach((char,i)=>{stamp(ctx,char,cursor,y,o);cursor+=widths[i]+o.letterSpacing})}
function drawCurved(ctx:CanvasRenderingContext2D,line:string,y:number,radius:number,o:TypeOptions){const chars=Array.from(line);if(!chars.length)return;const widths=chars.map(c=>ctx.measureText(c).width),total=widths.reduce((n,w)=>n+w,0)+o.letterSpacing*Math.max(0,chars.length-1),spread=Math.min(Math.PI*1.35,Math.max(.2,total/Math.max(40,radius))),centerX=W/2,centerY=y+radius,step=spread/chars.length;chars.forEach((char,i)=>{const angle=-Math.PI/2-spread/2+step*(i+.5),px=centerX+radius*Math.cos(angle),py=centerY+radius*Math.sin(angle);ctx.save();ctx.translate(px,py);ctx.rotate(angle+Math.PI/2);ctx.textAlign="center";stamp(ctx,char,0,0,o);ctx.restore()})}
function drawTemplateBackdrop(ctx:CanvasRenderingContext2D,o:TypeOptions){if(!o.transparent){ctx.fillStyle=o.bg;ctx.fillRect(0,0,W,H)}ctx.globalAlpha=1;if(o.template==="title"){ctx.fillStyle=o.stroke;ctx.fillRect(70,105,8,H-210)}else if(o.template==="caption"){ctx.fillStyle=o.stroke;ctx.globalAlpha=.88;ctx.fillRect(0,H*.33,W,H*.34);ctx.globalAlpha=1}else if(o.template==="badge"){roundedPath(ctx,W*.16,H*.25,W*.68,H*.5,H*.25);if(!o.transparent){ctx.fillStyle=o.bg;ctx.fill()}if(o.outline>0){ctx.strokeStyle=o.stroke;ctx.lineWidth=o.outline;ctx.stroke()}}else if(o.template==="quote"){ctx.save();ctx.globalAlpha=.24;ctx.fillStyle=o.stroke;ctx.font="900 260px Georgia";ctx.textAlign="left";ctx.fillText("“",66,H*.74);ctx.restore()}}
function renderType(canvas:HTMLCanvasElement,o:TypeOptions){const ctx=canvas.getContext("2d");if(!ctx)return;ctx.clearRect(0,0,W,H);ctx.textBaseline="middle";ctx.lineJoin="round";ctx.font=`${o.weight} ${o.size}px ${o.font}`;drawTemplateBackdrop(ctx,o);ctx.font=`${o.weight} ${o.size}px ${o.font}`;if(o.shadow){ctx.shadowColor=o.stroke;ctx.shadowBlur=22}const lines=o.text.split("\n"),lineHeight=o.size*o.lineSpacing,startY=H/2-((lines.length-1)*lineHeight)/2;lines.forEach((line,i)=>{const y=startY+i*lineHeight;if(o.mode==="flat")drawFlat(ctx,line,textX(o),y,o.template==="title"?W-170:W-100,o);else drawCurved(ctx,line,y,o.arc,o)});ctx.shadowBlur=0}
function svgType(o:TypeOptions){const lines=o.text.split("\n"),lineHeight=o.size*o.lineSpacing,startY=H/2-((lines.length-1)*lineHeight)/2,x=textX(o),anchor=o.mode==="flat"?(o.align==="left"?"start":o.align==="right"?"end":"middle"):"middle";const backdrop=o.transparent?"":`<rect width="${W}" height="${H}" fill="${esc(o.bg)}"/>`,accent=o.template==="title"?`<rect x="70" y="105" width="8" height="${H-210}" fill="${esc(o.stroke)}"/>`:o.template==="caption"?`<rect width="${W}" height="${Math.round(H*.34)}" y="${Math.round(H*.33)}" fill="${esc(o.stroke)}" opacity="0.88"/>`:o.template==="badge"?`<rect x="${W*.16}" y="${H*.25}" width="${W*.68}" height="${H*.5}" rx="${H*.25}" fill="${o.transparent?"none":esc(o.bg)}" ${o.outline>0?`stroke="${esc(o.stroke)}" stroke-width="${o.outline}"`:""}/>`:o.template==="quote"?`<text x="66" y="${H*.74}" font-family="Georgia" font-size="260" font-weight="900" fill="${esc(o.stroke)}" opacity="0.24">“</text>`:"";const filter=o.shadow?' filter="url(#wickedGlow)"':"",strokeAttr=o.outline>0?` stroke="${esc(o.stroke)}" stroke-width="${o.outline*2}" paint-order="stroke"`:"",attrs=`font-family="${esc(o.font)}" font-size="${o.size}" font-weight="${o.weight}" fill="${esc(o.color)}"${strokeAttr}${filter}`;const labels=lines.map((line,i)=>{const y=startY+i*lineHeight;if(o.mode!=="flat"){const chars=Array.from(line),widths=measureWidths(o,chars),total=widths.reduce((n,w)=>n+w,0)+o.letterSpacing*Math.max(0,chars.length-1),radius=o.arc,spread=Math.min(Math.PI*1.35,Math.max(.2,total/Math.max(40,radius))),step=spread/chars.length,centerX=W/2;return chars.map((char,j)=>{const angle=-Math.PI/2-spread/2+step*(j+.5),px=centerX+radius*Math.cos(angle),py=y+radius+Math.sin(angle)*radius,degrees=(angle+Math.PI/2)*180/Math.PI;return `<text x="${px.toFixed(2)}" y="${py.toFixed(2)}" transform="rotate(${degrees.toFixed(2)} ${px.toFixed(2)} ${py.toFixed(2)})" text-anchor="middle" dominant-baseline="middle" ${attrs}>${esc(char)}</text>`}).join("")}return `<text x="${x}" y="${y}" text-anchor="${anchor}" dominant-baseline="middle" letter-spacing="${o.letterSpacing}" ${attrs}>${esc(line)}</text>`}).join("");return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${o.shadow?'<defs><filter id="wickedGlow"><feGaussianBlur stdDeviation="8" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>':""}${backdrop}${accent}${labels}</svg>`}
export default function TypographyStudio(){
 const canvas=useRef<HTMLCanvasElement>(null),projectInput=useRef<HTMLInputElement>(null);
 const [text,setText]=useState("WICKED"),[font,setFont]=useState("Arial"),[size,setSize]=useState(88),[color,setColor]=useState("#ffffff"),[bg,setBg]=useState("#171020"),[stroke,setStroke]=useState("#8b5cf6"),[outline,setOutline]=useState(3),[align,setAlign]=useState("center"),[weight,setWeight]=useState("900"),[shadow,setShadow]=useState(true),[transparent,setTransparent]=useState(false),[lineSpacing,setLineSpacing]=useState(1.15),[status,setStatus]=useState("Ready to compose"),[template,setTemplate]=useState<Template>("poster"),[mode,setMode]=useState<TextMode>("flat"),[letterSpacing,setLetterSpacing]=useState(0),[arc,setArc]=useState(140);
 const options=():TypeOptions=>({text,font,size,color,bg,stroke,outline,align:align as TypeOptions["align"],weight,shadow,transparent,lineSpacing,letterSpacing,mode,arc,template});
  const applyTemplate=(next:Template)=>{
    setTemplate(next);
    const presets:Record<Template,Partial<TypeOptions>>={
      poster:{text:"WICKED\nPOSTER",font:"Impact",size:110,align:"center",weight:"900",color:"#ffffff",bg:"#171020",stroke:"#8b5cf6",outline:3,mode:"flat",transparent:false,lineSpacing:1.15,letterSpacing:0,arc:140,shadow:true},
      title:{text:"TITLE CARD",font:"Arial",size:84,align:"left",weight:"900",color:"#ffffff",bg:"#1b1030",stroke:"#c4b5fd",outline:0,mode:"flat",transparent:false,lineSpacing:1.1,letterSpacing:2,arc:140,shadow:false},
      caption:{text:"A caption that reads cleanly",font:"Verdana",size:44,align:"center",weight:"400",color:"#ffffff",bg:"#101018",stroke:"#8b5cf6",outline:0,mode:"flat",transparent:false,lineSpacing:1.05,letterSpacing:0,arc:140,shadow:false},
      badge:{text:"BADGE",font:"Arial",size:70,align:"center",weight:"900",color:"#ffffff",bg:"#3b1d63",stroke:"#d8b4fe",outline:2,mode:"badge",transparent:false,lineSpacing:1.1,letterSpacing:4,arc:110,shadow:true},
      quote:{text:"“Make it wicked.”",font:"Georgia",size:70,align:"center",weight:"700",color:"#f5e8ff",bg:"#15101f",stroke:"#a78bfa",outline:0,mode:"curved",transparent:false,lineSpacing:1.2,letterSpacing:1,arc:160,shadow:true}
    };
    const preset=presets[next];
    if(typeof preset.text==="string")setText(preset.text);
    if(preset.font)setFont(preset.font);
    if(typeof preset.size==="number")setSize(preset.size);
    if(preset.align)setAlign(preset.align);
    if(preset.weight)setWeight(preset.weight);
    if(preset.color)setColor(preset.color);
    if(preset.bg)setBg(preset.bg);
    if(preset.stroke)setStroke(preset.stroke);
    if(typeof preset.outline==="number")setOutline(preset.outline);
    if(typeof preset.lineSpacing==="number")setLineSpacing(preset.lineSpacing);
    if(typeof preset.letterSpacing==="number")setLetterSpacing(preset.letterSpacing);
    if(typeof preset.arc==="number")setArc(preset.arc);
    if(typeof preset.shadow==="boolean")setShadow(preset.shadow);
    if(preset.mode)setMode(preset.mode);
    if(typeof preset.transparent==="boolean")setTransparent(preset.transparent);
    setStatus(next[0].toUpperCase()+next.slice(1)+" template applied");
  };
 useEffect(()=>{if(canvas.current)renderType(canvas.current,options())},[text,font,size,color,bg,stroke,outline,align,weight,shadow,transparent,lineSpacing,letterSpacing,mode,arc,template]);
 const exportPng=()=>{const output=document.createElement("canvas");output.width=W;output.height=H;renderType(output,options());output.toBlob(blob=>{if(!blob){setStatus("PNG export failed");return}const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="wicked-typography.png";a.click();window.setTimeout(()=>URL.revokeObjectURL(url),30000);markOnboarding("export");setStatus("PNG exported · "+template+" template")},"image/png")};
 const exportSvg=()=>{const url=URL.createObjectURL(new Blob([svgType(options())],{type:"image/svg+xml"})),a=document.createElement("a");a.href=url;a.download="wicked-typography.svg";a.click();window.setTimeout(()=>URL.revokeObjectURL(url),30000);markOnboarding("export");setStatus("SVG exported · "+template+" template")};
 const saveProject=()=>{const data={format:"wicked-typography-project",version:2,schema:SCHEMA,text,font,size,color,bg,stroke,outline,align,weight,shadow,transparent,lineSpacing,letterSpacing,mode,arc,template},url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="wicked-typography.wickedproject";a.click();window.setTimeout(()=>URL.revokeObjectURL(url),30000);addRecentProject({id:"typography-project",name:text?.trim()?text.trim().slice(0,40):"Typography project",href:"/typography",kind:"typography-project",data});markOnboarding("save");setStatus("Project saved")};
  const openProject=async(file?:File)=>{
    if(!file)return;
    try{
      const d=JSON.parse(await file.text());
      if(!d||d.format!=="wicked-typography-project"||Number(d.version||1)>2){setStatus("Not a Wicked Typography project");return}
      if(d.schema!==undefined&&d.schema!==SCHEMA){setStatus("Unsupported project schema · "+String(d.schema));return}
      let fontNote="";
      if(typeof d.font==="string"&&FONTS.includes(d.font))setFont(d.font);
      else if(d.font!==undefined){setFont("Arial");fontNote=" · unrecognized font reset to Arial"}
      if(typeof d.text==="string")setText(d.text.slice(0,5000));
      if(/^#[0-9a-f]{6}$/i.test(d.color))setColor(d.color);
      if(/^#[0-9a-f]{6}$/i.test(d.bg))setBg(d.bg);
      if(/^#[0-9a-f]{6}$/i.test(d.stroke))setStroke(d.stroke);
      if(["left","center","right"].includes(d.align))setAlign(d.align);
      if(["400","700","900"].includes(String(d.weight)))setWeight(String(d.weight));
      if(TEMPLATES.includes(d.template))setTemplate(d.template);
      if(["flat","curved","badge"].includes(d.mode))setMode(d.mode);
      setSize(Math.max(16,Math.min(150,Number(d.size)||88)));
      setOutline(Math.max(0,Math.min(12,Number(d.outline)||0)));
      setLineSpacing(Math.max(.8,Math.min(2,Number(d.lineSpacing)||1.15)));
      setLetterSpacing(Math.max(-8,Math.min(40,Number(d.letterSpacing)||0)));
      setArc(Math.max(40,Math.min(260,Number(d.arc)||140)));
      setShadow(d.shadow!==false);
      setTransparent(d.transparent===true);
      setStatus("Project opened · schema v"+Number(d.version||1)+fontNote);
    }catch{setStatus("Could not open project")}
  };
  const applyProjectData=async(data:unknown)=>{await openProject(new File([JSON.stringify(data)],"wicked-pending-project.json",{type:"application/json"}))};
  usePendingProject("/typography", applyProjectData);
 return <AppShell title="TYPOGRAPHY & LOGO STUDIO" className="pixelApp typographyApp" badge={<><button onClick={saveProject}>Save Project</button><button onClick={()=>projectInput.current?.click()}>Open Project</button><button onClick={exportSvg}>Export SVG</button><button onClick={exportPng}>Export PNG</button></>} footer="Wicked Studio Typography Workspace · Template gallery, curved text and letter spacing · SVG and PNG export run entirely in your browser.">
  <section className="pixelIntro"><p>CREATOR EDITION · DESIGN WORKSPACE</p><h1>Make words <em>stand out.</em></h1><span>Compose bold titles, logos and graphic text treatments.</span></section>
  <div className="pixelLayout"><aside className="pixelTools"><input ref={projectInput} type="file" accept=".wickedproject,.json,application/json" style={{display:"none"}} onChange={e=>{openProject(e.target.files?.[0]);e.currentTarget.value=""}}/><h3>TEMPLATE GALLERY</h3><div className="typographyTemplates" role="group" aria-label="Template gallery">{TEMPLATES.map(t=><button key={t} aria-pressed={template===t} className={template===t?"active":""} onClick={()=>applyTemplate(t)}><span className={"typographyThumb thumb"+t} aria-hidden="true">Aa</span>{t}</button>)}</div><h3>CONTENT</h3><label>Text<textarea rows={3} value={text} onChange={e=>setText(e.target.value)}/></label><label>Font family<select value={font} onChange={e=>setFont(e.target.value)}>{FONTS.map(f=><option key={f}>{f}</option>)}</select></label><label>Weight<select value={weight} onChange={e=>setWeight(e.target.value)}><option value="400">Regular</option><option value="700">Bold</option><option value="900">Black</option></select></label><label>Font size · {size}px<input type="range" min="16" max="150" value={size} onChange={e=>setSize(+e.target.value)}/></label><label>Line spacing · {lineSpacing.toFixed(2)}×<input type="range" min="0.8" max="2" step="0.05" value={lineSpacing} onChange={e=>setLineSpacing(+e.target.value)}/></label><label>Letter spacing · {letterSpacing}px<input type="range" min="-8" max="40" step="1" value={letterSpacing} onChange={e=>setLetterSpacing(+e.target.value)}/></label><label>Alignment<select value={align} onChange={e=>setAlign(e.target.value)}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label><h3>TEXT SHAPE</h3><label>Text style<select aria-label="Text style" value={mode} onChange={e=>setMode(e.target.value as TextMode)}><option value="flat">Flat</option><option value="curved">Curved arc</option><option value="badge">Badge arc</option></select></label>{mode!=="flat"&&<label>Arc radius · {arc}px<input type="range" min="40" max="260" value={arc} onChange={e=>setArc(+e.target.value)}/></label>}<h3>APPEARANCE</h3><label>Text color<input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label><label>Background<input type="color" value={bg} onChange={e=>setBg(e.target.value)}/></label><label><input type="checkbox" checked={transparent} onChange={e=>setTransparent(e.target.checked)}/> Transparent background</label><label>Outline color<input type="color" value={stroke} onChange={e=>setStroke(e.target.value)}/></label><label>Outline width · {outline}px<input type="range" min="0" max="12" value={outline} onChange={e=>setOutline(+e.target.value)}/></label><label><input type="checkbox" checked={shadow} onChange={e=>setShadow(e.target.checked)}/> Glow / shadow</label><p role="status" aria-live="polite">{status}</p></aside><section className="pixelCanvasPanel"><canvas ref={canvas} width={W} height={H} role="img" aria-label="Typography preview canvas" style={{width:"100%",height:"auto",borderRadius:8}}/><p>Preview updates live. Templates, spacing and curved text are included in SVG and PNG exports.</p></section></div>
 </AppShell>;
}
