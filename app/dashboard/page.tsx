"use client";
import AppShell from "../../components/AppShell";
import OnboardingChecklist from "../../components/OnboardingChecklist";

const tools=[
  {name:"ASCII Art & Video",tag:"Image & video",desc:"Convert photos and video into live ASCII art with custom character ramps, density, tone, color modes, dithering and PNG, TXT or video export.",href:"/ascii",status:"ASCII editor ready"},
  {name:"Multi-track Timeline",tag:"Video & animation",desc:"Arrange video, audio, images and text on separate tracks. Drag clips, trim edges, split at the playhead, adjust timing and save timeline layouts.",href:"/timeline",status:"Timeline editor ready"},
  {name:"Design & Compositing",tag:"New editor",desc:"A real interactive artboard with draggable layers, shapes, text, image import, freehand drawing, undo/redo and PNG/project export.",href:"/design",status:"Design editor ready"},
  {name:"GIF Creator",tag:"Animation",desc:"Build animated GIFs from images, import existing GIFs, arrange frames and export.",href:"/",status:"GIF editor ready"},
  {name:"Pixel Art Studio",tag:"Pixel art",desc:"Draw with a pixel grid, pencil, eraser, line and fill tools, then export PNG.",href:"/pixel",status:"Pixel editor ready"},
  {name:"Typography & Logo",tag:"Design",desc:"Compose styled text with font, weight, outline, glow and alignment controls.",href:"/typography",status:"Typography editor ready"},
  {name:"Texture Studio",tag:"Materials",desc:"Generate gradients, stripes, dots, checker patterns and noise textures.",href:"/texture",status:"Texture editor ready"},
  {name:"Sound Design",tag:"Audio",desc:"Import audio, trim, adjust volume and playback rate, apply fades and export WAV.",href:"/sound",status:"Sound editor ready"},
  {name:"Collage Maker",tag:"New workspace",desc:"Arrange photos into quick collage layouts with spacing, borders, and exports.",href:"/collage",status:"Workspace ready"},
  {name:"Poster Designer",tag:"New workspace",desc:"Build bold poster layouts with text, shapes, and image composition.",href:"/poster",status:"Workspace ready"},
  {name:"Palette Studio",tag:"New workspace",desc:"Generate, refine, and export color palettes for your projects.",href:"/palette",status:"Workspace ready"},
  {name:"Logo Maker",tag:"New workspace",desc:"Prototype logo marks and wordmarks with editable vector-style controls.",href:"/logo",status:"Workspace ready"},
  {name:"QR Studio",tag:"New workspace",desc:"Generate scannable QR codes with recovery levels, centered logos, and PNG/SVG output.",href:"/qr",status:"Workspace ready"},
  {name:"Wallpaper Studio",tag:"New workspace",desc:"Design desktop and mobile wallpapers with gradients, patterns, and text.",href:"/wallpaper",status:"Workspace ready"},
  {name:"Image Converter",tag:"Utility",desc:"Resize, crop and convert images to PNG, JPEG or WebP locally, with batch queue and portable projects.",href:"/convert",status:"Converter ready"},
  {name:"Project Library",tag:"Library",desc:"Open, rename, export, import and remove saved local projects from one place.",href:"/projects",status:"Library ready"},
  {name:"Sprite Sheet Studio",tag:"Animation",desc:"Build sprite sheets from frames or extract frames from sheets. Grid, padding, trim, and live preview.",href:"/sprites",status:"Sprite editor ready"},
  {name:"Color Tools",tag:"Design",desc:"Contrast checker, color blindness simulator, palette extractor, and gradient builder.",href:"/colors",status:"Color tools ready"},
  {name:"Batch Processor",tag:"Utility",desc:"Queue images and apply resize, convert, rename, rotate, crop, watermark, and adjust operations in a pipeline.",href:"/batch",status:"Batch editor ready"},
  {name:"Font Viewer",tag:"Design",desc:"Load local fonts, preview text, pair fonts, browse glyphs, and export CSS/HTML.",href:"/fonts",status:"Font viewer ready"},
  {name:"Asset Browser",tag:"Library",desc:"Browse free images from Unsplash/Picsum, import local files, save assets, and send to any workspace.",href:"/assets",status:"Asset browser ready"},
  {name:"AI Playground",tag:"AI",desc:"Local LLM chat (Ollama), in-browser Transformers.js models, image classification, embeddings — no API keys.",href:"/ai-playground",status:"AI playground ready"},
  {name:"Image Optimizer",tag:"Utility",desc:"Compress, resize and convert images to WebP/AVIF/JPEG/PNG with responsive srcset generation and batch processing.",href:"/image-optimizer",status:"Optimizer ready"},
  {name:"OCR Workspace",tag:"Utility",desc:"Extract text from images and PDFs with Tesseract.js — 100+ languages, preprocessing, confidence overlay and batch OCR.",href:"/ocr",status:"OCR ready"},
  {name:"Pattern Lab",tag:"Design",desc:"Meshic-inspired procedural patterns: ASCII, Bayer dithering, halftone, hex matrix, LEGO mosaic, weave and stripes.",href:"/patterns",status:"Pattern lab ready"},
  {name:"Effects Lab",tag:"Design",desc:"ReactDrops-inspired interactive effects: liquid glass orb, topographic flow, refracted text, chromatic button and depth field.",href:"/effects",status:"Effects lab ready"},
  {name:"Eye Studio",tag:"Generative",desc:"Glyph-rendered procedural eyes with iris fibres, blinking, gaze tracking, embers and bloom — drawn entirely on Canvas.",href:"/eye-lab",status:"Eye studio ready"},
  {name:"Glyph Motion Studio",tag:"Generative",desc:"Turn any image or camera frame into animated glyph art with wave, ripple, glitch, swirl and ember motion, then export WebM.",href:"/glyph-lab",status:"Glyph studio ready"},
  {name:"Wicked CLI",tag:"Command line",desc:"Batch ASCII rendering, folder watching and animated GIF/WebP export from Python — no browser needed.",href:"/cli",status:"CLI ready"},
  {name:"Open Data Studio",tag:"Open sources",desc:"Search keyless public APIs — Wikimedia, NASA, Open Library, Hugging Face, GitHub, Wikipedia and Open-Meteo — and send results into your projects.",href:"/open-data",status:"Open data ready"},
  {name:"ASCII 3D Renderer",tag:"Generative",desc:"Rotating 3D shapes drawn entirely as characters with depth buffering, lighting and animated exports.",href:"/ascii-3d",status:"3D ASCII ready"},
  {name:"Mermaid → ASCII",tag:"Diagrams",desc:"Turn Mermaid flowchart and sequence diagram source into portable box-drawing ASCII art in your browser.",href:"/mermaid-ascii",status:"Diagram ready"},
  {name:"Media Lab",tag:"Video utilities",desc:"Extract numbered PNG frames, import and edit SRT subtitles, and render timed captions into a new WebM video locally.",href:"/media-lab",status:"Media utilities ready"},
  {name:"Video → ASCII",tag:"Animation",desc:"A focused video-to-ASCII converter with live playback, loop points, colour modes, frame capture and WebM export.",href:"/video-ascii",status:"Video converter ready"},
  {name:"Creature Lab",tag:"Generative",desc:"A procedural 3D spider drawn entirely as characters, with animated legs, spin, swing, pointer tracking and exports.",href:"/creature-lab",status:"Creature ready"},
  {name:"Templates",tag:"Library",desc:"Start from reusable templates and presets across Wicked Studio workspaces.",href:"/templates",status:"Browse templates"},
  {name:"Help & Docs",tag:"Support",desc:"Learn shortcuts, workflows, and troubleshooting for every studio tool.",href:"/help",status:"Open help"},
  {name:"Changelog",tag:"Updates",desc:"See what's new, fixed, and improved in Wicked Studio.",href:"/changelog",status:"View updates"},
];

export default function Dashboard(){
  return (
    <AppShell title="Creator Dashboard" className="dashboard-shell">
      <section className="pixelIntro">
        <p>YOUR CREATIVE WORKSPACE</p>
        <h1>What are we <em>making today?</em></h1>
        <span>Choose a studio. Your creative tools run in the browser, with local processing wherever supported.</span>
      </section>
      <OnboardingChecklist />
      <section className="studioDashboard stagger-children">
        {tools.map((t, index)=>(
          <a className="studioCard" href={t.href} key={t.name} style={{animationDelay: `${Math.min(index * 40, 600)}ms`}}>
            <small>{t.tag.toUpperCase()}</small>
            <h2>{t.name}</h2>
            <p>{t.desc}</p>
            <span>{t.status} ↗</span>
          </a>
        ))}
      </section>
      <footer style={{marginTop:24,color:"var(--muted-dim)",fontSize:10,textAlign:"center"}}>Wicked Studio Creator Edition · Every listed workspace is available locally, with no account or API key required.</footer>
    </AppShell>
  );
}