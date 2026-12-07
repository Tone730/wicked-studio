"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../lib/studioStorage";
import { usePendingProject } from "../../lib/usePendingProject";
import "./glyph-lab.css";

type SourceKind = "demo" | "image" | "camera";
type Motion = "none" | "drift" | "wave" | "ripple" | "glitch" | "pulse" | "scanline" | "swirl" | "embers" | "zoom" | "shake" | "kaleido" | "flip";
type ColorMode = "source" | "mono" | "duotone" | "palette";

type Settings = {
  cols: number;
  speed: number;
  bloom: number;
  ramp: string;
  motion: Motion;
  amount: number;
  contrast: number;
  saturate: number;
  invert: boolean;
  colorMode: ColorMode;
  foreground: string;
  background: string;
  colorA: string;
  colorB: string;
};

const DEFAULT_SETTINGS: Settings = {
  cols: 110,
  speed: 1,
  bloom: 0.4,
  ramp: " .:-=+*#%@",
  motion: "wave",
  amount: 0.6,
  contrast: 1.15,
  saturate: 1,
  invert: false,
  colorMode: "source",
  foreground: "#e8dcff",
  background: "#08060c",
  colorA: "#b69aff",
  colorB: "#7c3aed",
};

type GlyphProject = {
  format: "wicked-glyph-project";
  version: 1;
  settings: Settings;
  source: { kind: SourceKind; name: string; dataUrl?: string };
};

const GALLERY_KEY = "wicked-glyph-gallery";

const RAMP_PRESETS: { label: string; ramp: string }[] = [
  { label: "Classic", ramp: " .:-=+*#%@" },
  { label: "Fine", ramp: " .,:;irsXA253hMHGS#9B&@" },
  { label: "Dense 70", ramp: " .'`^\",:;Il!i~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$" },
  { label: "Blocks", ramp: " ░▒▓█" },
  { label: "Braille", ramp: " ⠀⠂⠆⠖⠶⠷⠿⣿" },
  { label: "Kana", ramp: " ｦｧｨｩｪｫｬｭｮｯｰｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿ" },
  { label: "Code", ramp: " 01{}<>/;=+*#" },
];

type GalleryItem = { id: string; name: string; dataUrl: string; ts: number };

function readGallery(): GalleryItem[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(GALLERY_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x.dataUrl === "string") : [];
  } catch {
    return [];
  }
}

const MOTIONS: { id: Motion; label: string }[] = [
  { id: "none", label: "Still" },
  { id: "drift", label: "Drift" },
  { id: "wave", label: "Wave" },
  { id: "ripple", label: "Ripple" },
  { id: "glitch", label: "Glitch" },
  { id: "pulse", label: "Pulse" },
  { id: "scanline", label: "Scanline" },
  { id: "swirl", label: "Swirl" },
  { id: "embers", label: "Embers" },
  { id: "zoom", label: "Zoom" },
  { id: "shake", label: "Shake" },
  { id: "kaleido", label: "Kaleido" },
  { id: "flip", label: "Flip" },
];

const CW = 6;
const CH = 9;
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function hexRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function glyphMask(ch: string): Uint8Array {
  const cv = document.createElement("canvas");
  cv.width = CW;
  cv.height = CH;
  const g = cv.getContext("2d", { willReadFrequently: true });
  const mask = new Uint8Array(CW * CH);
  if (!g) return mask;
  g.fillStyle = "#000";
  g.fillRect(0, 0, CW, CH);
  g.fillStyle = "#fff";
  g.font = `bold 10px "Courier New",monospace`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(ch, CW / 2, CH / 2);
  const data = g.getImageData(0, 0, CW, CH).data;
  for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4];
  return mask;
}

function buildAtlas(ramp: string) {
  const sorted = Array.from(ramp || " .:-=+*#%@")
    .map((ch) => {
      const mask = glyphMask(ch);
      let ink = 0;
      for (let i = 0; i < mask.length; i++) ink += mask[i];
      return { mask, ink };
    })
    .sort((a, b) => a.ink - b.ink);
  const atlas: Uint8Array[] = [];
  for (let level = 0; level < 18; level++) {
    if (level === 0) {
      atlas.push(new Uint8Array(CW * CH));
      continue;
    }
    const index = clamp(Math.round(((level - 1) / 16) * (sorted.length - 1)), 0, sorted.length - 1);
    atlas.push(sorted[index].mask);
  }
  return atlas;
}

function makeDemo(width = 960, height = 540): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = width;
  cv.height = height;
  const g = cv.getContext("2d");
  if (!g) return cv;
  const grad = g.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#0b0620");
  grad.addColorStop(0.4, "#5b2a86");
  grad.addColorStop(0.75, "#ff5fa2");
  grad.addColorStop(1, "#22d3ee");
  g.fillStyle = grad;
  g.fillRect(0, 0, width, height);
  g.fillStyle = "rgba(255,255,255,0.86)";
  g.beginPath();
  g.arc(width * 0.38, height * 0.42, height * 0.26, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#0b0620";
  g.font = `800 ${Math.floor(height * 0.2)}px system-ui,sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("GLYPH", width * 0.38, height * 0.42);
  g.fillStyle = "rgba(0,0,0,0.55)";
  g.fillRect(0, height * 0.78, width, height * 0.22);
  g.fillStyle = "#22d3ee";
  g.font = `700 ${Math.floor(height * 0.07)}px monospace`;
  g.fillText("MOTION STUDY", width * 0.5, height * 0.89);
  return cv;
}

export default function GlyphLabPage() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [sourceKind, setSourceKind] = useState<SourceKind>("demo");
  const [sourceName, setSourceName] = useState("Demo study");
  const [status, setStatus] = useState("Drop an image, paste one, or switch to camera — then pick a motion effect.");
  const [recording, setRecording] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [viewItem, setViewItem] = useState<GalleryItem | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const openFileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const settingsRef = useRef(settings);
  const asciiRef = useRef<string>("");
  const sourceImageRef = useRef<HTMLCanvasElement | null>(null);
  const sourceKindRef = useRef<SourceKind>("demo");
  settingsRef.current = settings;
  sourceKindRef.current = sourceKind;

  const applyProject = useCallback((raw: unknown): boolean => {
    if (!raw || typeof raw !== "object") return false;
    const data = raw as Partial<GlyphProject>;
    if (data.format !== "wicked-glyph-project") return false;
    if (data.settings && typeof data.settings === "object") setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    const src = data.source;
    if (src?.kind && ["demo", "image", "camera"].includes(src.kind)) {
      setSourceKind(src.kind);
      setSourceName(String(src.name || "Source"));
      if (src.kind === "image" && typeof src.dataUrl === "string") {
        const img = new Image();
        img.onload = () => {
          const cv = document.createElement("canvas");
          cv.width = img.naturalWidth;
          cv.height = img.naturalHeight;
          cv.getContext("2d")?.drawImage(img, 0, 0);
          sourceImageRef.current = cv;
        };
        img.src = src.dataUrl;
      } else if (src.kind === "demo") {
        sourceImageRef.current = makeDemo();
      }
    }
    setStatus("Glyph project restored.");
    return true;
  }, []);
  usePendingProject("/glyph-lab", applyProject);

  useEffect(() => {
    setGallery(readGallery());
  }, []);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    recorderRef.current?.stop();
  }, []);

  const saveToGallery = useCallback((name: string, dataUrl: string) => {
    const item: GalleryItem = {
      id: `g-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      dataUrl,
      ts: Date.now(),
    };
    setGallery((prev) => {
      const next = [item, ...prev].slice(0, 30);
      try { window.localStorage.setItem(GALLERY_KEY, JSON.stringify(next)); } catch { /* storage full */ }
      return next;
    });
    return item;
  }, []);

  // ---- rendering loop -------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const demoCanvas = makeDemo();
    if (!sourceImageRef.current) sourceImageRef.current = demoCanvas;

    let atlas = buildAtlas(settingsRef.current.ramp);
    let lastRamp = settingsRef.current.ramp;
    let cols = Math.max(40, Math.min(180, Math.floor(settingsRef.current.cols)));
    let rows = Math.max(18, Math.floor(cols * 0.56));
    const work = document.createElement("canvas");
    const wctx = work.getContext("2d", { willReadFrequently: true });
    if (!wctx) return;
    const sample = document.createElement("canvas");
    const sctx = sample.getContext("2d", { willReadFrequently: true });
    if (!sctx) return;
    const bloomCanvas = document.createElement("canvas");
    const bctx = bloomCanvas.getContext("2d");
    let image = wctx.createImageData(1, 1);

    const configure = () => {
      work.width = cols * CW;
      work.height = rows * CH;
      sample.width = cols;
      sample.height = rows;
      bloomCanvas.width = Math.max(1, Math.floor(work.width / 6));
      bloomCanvas.height = Math.max(1, Math.floor(work.height / 6));
      image = wctx.createImageData(work.width, work.height);
    };
    configure();

    let raf = 0;
    let last = 0;
    let t = 0;
    const embers = Array.from({ length: 70 }, () => ({
      x: Math.random(), y: Math.random(), vx: (Math.random() - 0.5) * 0.003, vy: -0.004 - Math.random() * 0.01, life: Math.random(),
    }));

    function frame(now: number) {
      raf = requestAnimationFrame(frame);
      if (now - last < 30) return;
      const dt = last === 0 ? 0.033 : Math.min((now - last) / 1000, 0.05);
      last = now;
      const s = settingsRef.current;
      t += dt * s.speed;

      if (s.ramp !== lastRamp || s.cols !== cols) {
        lastRamp = s.ramp;
        atlas = buildAtlas(s.ramp);
        cols = Math.max(40, Math.min(180, Math.floor(s.cols)));
        rows = Math.max(18, Math.floor(cols * 0.56));
        configure();
      }

      const video = videoRef.current;
      if (sourceKindRef.current === "camera" && video && video.readyState >= 2) {
        sample.width = cols;
        sample.height = rows;
        sctx.drawImage(video, 0, 0, cols, rows);
      } else {
        sample.width = cols;
        sample.height = rows;
        sctx.drawImage(sourceImageRef.current || demoCanvas, 0, 0, cols, rows);
      }
      const srcData = sctx.getImageData(0, 0, cols, rows).data;
      const bg = hexRgb(s.background);
      const fg = hexRgb(s.foreground);
      const ca = hexRgb(s.colorA);
      const cb = hexRgb(s.colorB);
      const data = image.data;
      const amp = s.amount;
      const rampChars = Array.from(s.ramp || " .:-=+*#%@");
      const lines: string[] = [];

      for (let row = 0; row < rows; row++) {
        const v = row / Math.max(1, rows - 1);
        let line = "";
        for (let col = 0; col < cols; col++) {
          const u = col / Math.max(1, cols - 1);
          let su = u;
          let sv = v;
          const dx = u - 0.5;
          const dy = v - 0.5;
          const dist = Math.hypot(dx, dy);

          switch (s.motion) {
            case "drift":
              su += Math.sin(t * 1.3 + v * 5) * 0.035 * amp;
              sv += Math.cos(t * 0.9 + u * 4) * 0.02 * amp;
              break;
            case "wave":
              sv += Math.sin(u * 11 + t * 2.4) * 0.05 * amp;
              su += Math.sin(v * 7 - t * 1.6) * 0.02 * amp;
              break;
            case "ripple":
              su += (dx / (dist + 0.001)) * Math.sin(dist * 22 - t * 4) * 0.03 * amp;
              sv += (dy / (dist + 0.001)) * Math.sin(dist * 22 - t * 4) * 0.03 * amp;
              break;
            case "glitch": {
              const burst = Math.pow(Math.max(0, Math.sin(t * 3.1)), 12);
              const seed = Math.floor(v * 24 + Math.floor(t * 9));
              su += Math.sin(seed * 12.9898) * 43758.5453 % 1 * 0.12 * amp * burst;
              break;
            }
            case "pulse": {
              const k = 1 + Math.sin(t * 2.2) * 0.09 * amp;
              su = 0.5 + dx * k;
              sv = 0.5 + dy * k;
              break;
            }
            case "scanline":
              su += Math.sin(v * 60 + t * 8) * 0.012 * amp;
              sv += Math.sin(t * 1.5) * 0.01 * amp;
              break;
            case "swirl": {
              const a = Math.sin(t * 0.8) * 0.5 * amp * (1 - clamp(dist * 2));
              const cos = Math.cos(a);
              const sin = Math.sin(a);
              su = 0.5 + dx * cos - dy * sin;
              sv = 0.5 + dx * sin + dy * cos;
              break;
            }
            case "zoom": {
              const k = 1 + Math.sin(t * 1.6) * 0.22 * amp;
              su = 0.5 + dx * k;
              sv = 0.5 + dy * k;
              break;
            }
            case "shake": {
              su += Math.sin(t * 31 + row * 0.7) * 0.02 * amp;
              sv += Math.cos(t * 27 + col * 0.5) * 0.02 * amp;
              break;
            }
            case "kaleido": {
              const wedge = Math.PI * 2 / 6;
              const a = Math.atan2(dy, dx);
              const folded = Math.abs(((a % wedge) + wedge) % wedge - wedge / 2);
              const radius = clamp(dist * 2.4);
              su = 0.5 + Math.cos(folded) * radius * amp;
              sv = 0.5 + Math.sin(folded) * radius * amp;
              break;
            }
            case "flip": {
              if (Math.sin(t * 1.2) > 0) su = 1 - u;
              break;
            }
            default:
              break;
          }

          const sx = clamp(Math.round(su * (cols - 1)), 0, cols - 1);
          const sy = clamp(Math.round(sv * (rows - 1)), 0, rows - 1);
          const p = (sy * cols + sx) * 4;
          let r = srcData[p];
          let g = srcData[p + 1];
          let b = srcData[p + 2];
          if (s.saturate !== 1) {
            const avg = (r + g + b) / 3;
            r = clamp(avg + (r - avg) * s.saturate, 0, 255);
            g = clamp(avg + (g - avg) * s.saturate, 0, 255);
            b = clamp(avg + (b - avg) * s.saturate, 0, 255);
          }
          let lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
          lum = clamp((lum - 0.5) * s.contrast + 0.5);
          if (s.invert) lum = 1 - lum;

          if (s.colorMode === "mono") {
            r = fg[0] * (0.35 + 0.65 * lum);
            g = fg[1] * (0.35 + 0.65 * lum);
            b = fg[2] * (0.35 + 0.65 * lum);
          } else if (s.colorMode === "duotone") {
            r = ca[0] + (cb[0] - ca[0]) * lum;
            g = ca[1] + (cb[1] - ca[1]) * lum;
            b = ca[2] + (cb[2] - ca[2]) * lum;
          } else if (s.colorMode === "palette") {
            const stops = [ca, fg, cb, [255, 255, 255] as [number, number, number]];
            const idx = clamp(Math.floor(lum * stops.length), 0, stops.length - 1);
            const c = stops[idx];
            r = c[0];
            g = c[1];
            b = c[2];
          }

          const level = lum < 0.02 ? 0 : clamp(Math.floor(Math.pow(lum, 0.62) * 17), 0, 17);
          const charIndex = clamp(Math.round((level / 17) * (rampChars.length - 1)), 0, rampChars.length - 1);
          line += rampChars[charIndex] || " ";
          const mask = atlas[level];
          const x0 = col * CW;
          const y0 = row * CH;
          const baseR = bg[0] + (r * 0.45 - bg[0]) * 0.4;
          const baseG = bg[1] + (g * 0.45 - bg[1]) * 0.4;
          const baseB = bg[2] + (b * 0.45 - bg[2]) * 0.4;
          for (let y = 0; y < CH; y++) {
            let q = ((y0 + y) * work.width + x0) * 4;
            for (let x = 0; x < CW; x++, q += 4) {
              const m = mask[y * CW + x] / 255;
              data[q] = baseR + (Math.min(255, r * 1.3) - baseR) * m;
              data[q + 1] = baseG + (Math.min(255, g * 1.3) - baseG) * m;
              data[q + 2] = baseB + (Math.min(255, b * 1.3) - baseB) * m;
              data[q + 3] = 255;
            }
          }
          lines.push(line);
        }
      }
      asciiRef.current = lines.join("\n");

      if (s.motion === "embers") {
        for (const e of embers) {
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          e.life -= dt * 0.5;
          if (e.life <= 0 || e.y < 0) {
            e.x = Math.random();
            e.y = 1 + Math.random() * 0.2;
            e.life = 0.6 + Math.random() * 0.4;
          }
          const col = Math.floor(e.x * cols);
          const row = Math.floor(e.y * rows);
          if (col < 0 || col >= cols || row < 0 || row >= rows) continue;
          const q = (row * cols + col) * 4;
          const f = Math.sin(clamp(e.life) * Math.PI);
          data[q] = Math.max(data[q], 255 * f);
          data[q + 1] = Math.max(data[q + 1], 170 * f);
          data[q + 2] = Math.max(data[q + 2], 40 * f);
        }
      }

      wctx.putImageData(image, 0, 0);
      canvas.width = work.width;
      canvas.height = work.height;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(work, 0, 0);
      if (s.bloom > 0 && bctx) {
        bctx.clearRect(0, 0, bloomCanvas.width, bloomCanvas.height);
        bctx.drawImage(work, 0, 0, bloomCanvas.width, bloomCanvas.height);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = s.bloom * 0.6;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(bloomCanvas, 0, 0, canvas.width, canvas.height);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }
    }
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ---- source handling ------------------------------------------------------
  const useCanvasSource = useCallback((cv: HTMLCanvasElement, name: string, kind: SourceKind) => {
    sourceImageRef.current = cv;
    setSourceKind(kind);
    setSourceName(name);
    setStatus(`Loaded ${name}. Choose a motion effect to animate it.`);
  }, []);

  const handleFile = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setStatus("Please choose an image file.");
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Could not read file"));
        reader.readAsDataURL(file);
      });
      const img = new Image();
      img.onload = () => {
        const cv = document.createElement("canvas");
        cv.width = img.naturalWidth;
        cv.height = img.naturalHeight;
        cv.getContext("2d")?.drawImage(img, 0, 0);
        useCanvasSource(cv, file.name, "image");
      };
      img.onerror = () => setStatus("That image could not be decoded.");
      img.src = dataUrl;
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not load image.");
    }
    event.target.value = "";
  }, [useCanvasSource]);

  const toggleCamera = useCallback(async () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setCameraReady(false);
      setStatus("Camera stopped.");
      if (sourceKindRef.current === "camera") setSourceKind("demo");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("Camera capture is not available in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }
      setCameraReady(true);
      setSourceKind("camera");
      setSourceName("Live camera");
      setStatus("Camera live. It will animate as glyphs; use Capture to freeze a frame.");
    } catch {
      setStatus("Camera permission was denied or unavailable.");
    }
  }, []);

  const captureCamera = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) {
      setStatus("Camera is not ready yet.");
      return;
    }
    const cv = document.createElement("canvas");
    cv.width = video.videoWidth;
    cv.height = video.videoHeight;
    cv.getContext("2d")?.drawImage(video, 0, 0);
    useCanvasSource(cv, "Camera capture", "image");
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraReady(false);
    setStatus("Frame captured. It is now an editable, animated glyph image.");
  }, [useCanvasSource]);

  const toggleRecording = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    if (typeof MediaRecorder === "undefined" || !canvas.captureStream) {
      setStatus("WebM recording is not supported in this browser.");
      return;
    }
    try {
      const stream = canvas.captureStream(30);
      const mime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "video/webm" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = "wicked-glyph-motion.webm";
        anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
        setRecording(false);
        setStatus("Animated glyph WebM saved.");
      };
      recorder.start();
      setRecording(true);
      setStatus("Recording… click Stop video to save the WebM.");
    } catch {
      setStatus("Recording could not start in this browser.");
    }
  }, [recording]);

  const downloadDataUrl = useCallback((dataUrl: string, name: string) => {
    const anchor = document.createElement("a");
    anchor.href = dataUrl;
    anchor.download = name;
    anchor.click();
  }, []);

  const exportPicture = useCallback((format: "png" | "jpeg" | "webp" | "svg" | "txt" | "html") => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stem = `wicked-glyph-${settings.motion}`;
    if (format === "txt") {
      const text = asciiRef.current || "No glyph output yet.";
      const dataUrl = `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`;
      downloadDataUrl(dataUrl, `${stem}.txt`);
      saveToGallery(`${stem}.txt`, dataUrl);
      setStatus("ASCII text exported and saved to your gallery.");
      return;
    }
    const mime = format === "jpeg" ? "image/jpeg" : format === "webp" ? "image/webp" : "image/png";
    let dataUrl = "";
    try {
      dataUrl = canvas.toDataURL(mime, 0.92);
    } catch {
      setStatus(`${format.toUpperCase()} export is not supported in this browser. Try PNG.`);
      return;
    }
    if (format === "svg") {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}"><image href="${canvas.toDataURL("image/png")}" width="100%" height="100%"/></svg>`;
      dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      downloadDataUrl(dataUrl, `${stem}.svg`);
      saveToGallery(`${stem}.svg`, dataUrl);
      setStatus("SVG exported and saved to your gallery.");
      return;
    }
    if (format === "html") {
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>${stem}</title><style>body{margin:0;background:#06040a;display:grid;place-items:center;min-height:100vh}img{max-width:100%;image-rendering:pixelated}</style></head><body><img src="${canvas.toDataURL("image/png")}" alt="Animated glyph art"></body></html>`;
      dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
      downloadDataUrl(dataUrl, `${stem}.html`);
      saveToGallery(`${stem}.html`, dataUrl);
      setStatus("Viewable HTML exported and saved to your gallery.");
      return;
    }
    const ext = format === "jpeg" ? "jpg" : format;
    downloadDataUrl(dataUrl, `${stem}.${ext}`);
    saveToGallery(`${stem}.${ext}`, dataUrl);
    setStatus(`${format.toUpperCase()} picture exported and saved to your gallery.`);
  }, [settings.motion, downloadDataUrl, saveToGallery]);

  const saveProject = useCallback(() => {
    let dataUrl: string | undefined;
    if (sourceKind === "image") {
      try { dataUrl = sourceImageRef.current?.toDataURL("image/jpeg", 0.85); } catch { dataUrl = undefined; }
    }
    const data: GlyphProject = {
      format: "wicked-glyph-project",
      version: 1,
      settings,
      source: { kind: sourceKind, name: sourceName, dataUrl },
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "wicked-glyph-project.json";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    addRecentProject({ id: "glyph-project", name: "Glyph Motion", href: "/glyph-lab", kind: "glyph-project", data });
    setStatus("Glyph project saved.");
  }, [settings, sourceKind, sourceName]);

  const handleOpenFile = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const name = file.name.toLowerCase();
    try {
      if (name.endsWith(".json") || file.type === "application/json") {
        const text = await file.text();
        const parsed = JSON.parse(text) as unknown;
        if (applyProject(parsed)) setStatus(`Opened project ${file.name}.`);
        else setStatus("That JSON file is not a Wicked Glyph project.");
      } else if (name.endsWith(".txt") || file.type.startsWith("text/plain")) {
        const text = await file.text();
        asciiRef.current = text;
        const cv = document.createElement("canvas");
        cv.width = 900;
        cv.height = 600;
        const g = cv.getContext("2d");
        if (g) {
          g.fillStyle = "#08060c";
          g.fillRect(0, 0, cv.width, cv.height);
          g.fillStyle = "#e8dcff";
          g.font = "12px monospace";
          text.split("\n").slice(0, 60).forEach((line, i) => g.fillText(line, 12, 20 + i * 13));
        }
        useCanvasSource(cv, file.name, "image");
        setStatus(`Opened ASCII text ${file.name}.`);
      } else if (file.type.startsWith("image/")) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Could not read file"));
          reader.readAsDataURL(file);
        });
        const img = new Image();
        img.onload = () => {
          const cv = document.createElement("canvas");
          cv.width = img.naturalWidth;
          cv.height = img.naturalHeight;
          cv.getContext("2d")?.drawImage(img, 0, 0);
          useCanvasSource(cv, file.name, "image");
          saveToGallery(file.name, dataUrl);
          setStatus(`Opened ${file.name} — choose a motion effect.`);
        };
        img.onerror = () => setStatus("That image could not be decoded.");
        img.src = dataUrl;
      } else {
        setStatus("Use a PNG, JPEG, WebP, TXT or Wicked Glyph JSON file.");
      }
    } catch {
      setStatus("That file could not be opened.");
    }
    event.target.value = "";
  }, [applyProject, useCanvasSource, saveToGallery]);

  const deleteGalleryItem = useCallback((id: string) => {
    setGallery((prev) => {
      const next = prev.filter((item) => item.id !== id);
      try { window.localStorage.setItem(GALLERY_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    setViewItem(null);
    setStatus("Creation removed from your gallery.");
  }, []);

  const openGalleryItem = useCallback((item: GalleryItem) => {
    if (item.dataUrl.startsWith("data:image/")) {
      const img = new Image();
      img.onload = () => {
        const cv = document.createElement("canvas");
        cv.width = img.naturalWidth;
        cv.height = img.naturalHeight;
        cv.getContext("2d")?.drawImage(img, 0, 0);
        useCanvasSource(cv, item.name, "image");
        setGalleryOpen(false);
        setStatus(`Opened ${item.name} in the studio.`);
      };
      img.src = item.dataUrl;
    } else {
      setViewItem(item);
    }
  }, [useCanvasSource]);

  const update = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }, []);

  return (
    <AppShell
      title="GLYPH MOTION"
      badge="ANY IMAGE · CAMERA · LOCAL CANVAS"
      footer="Turn any picture or camera frame into animated glyph art. Everything renders locally — no upload, key or model."
    >
      <section className="glyph-intro">
        <p className="eyebrow">ANIMATED GLYPH ART</p>
        <h1>Any image, <em>alive in characters.</em></h1>
        <p>Upload a picture, paste one, or use your camera. The same glyph engine behind Eye Studio now animates anything.</p>
      </section>

      <div className="glyph-layout">
        <aside className="glyph-panel">
          <h2>Source</h2>
          <div className="glyph-source-row">
            <button type="button" onClick={() => fileRef.current?.click()}>Upload image</button>
            <button type="button" onClick={() => useCanvasSource(makeDemo(), "Demo study", "demo")}>Demo</button>
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="glyph-hidden" onChange={handleFile} aria-label="Choose source image" />
          <input ref={openFileRef} type="file" accept="image/*,.json,.txt,.html,.svg" className="glyph-hidden" onChange={(e) => void handleOpenFile(e)} aria-label="Open a saved creation or project" />
          <div className="glyph-source-row">
            <button type="button" onClick={() => void toggleCamera()}>{cameraReady ? "Stop camera" : "Use camera"}</button>
            <button type="button" onClick={captureCamera} disabled={!cameraReady}>Capture frame</button>
          </div>
          <video ref={videoRef} className="glyph-video" playsInline muted aria-label="Camera preview" />
          <p className="glyph-source-name">Source: {sourceName}</p>

          <h2>Motion</h2>
          <div className="glyph-motions">
            {MOTIONS.map((motion) => (
              <button type="button" key={motion.id} className={settings.motion === motion.id ? "active" : ""} onClick={() => update("motion", motion.id)}>{motion.label}</button>
            ))}
          </div>

          <h2>Render</h2>
          <label className="glyph-field"><span>Columns <b>{settings.cols}</b></span><input type="range" min={40} max={180} step={2} value={settings.cols} onChange={(e) => update("cols", Number(e.target.value))} /></label>
          <label className="glyph-field"><span>Speed <b>{settings.speed.toFixed(1)}×</b></span><input type="range" min={0.1} max={8} step={0.1} value={settings.speed} onChange={(e) => update("speed", Number(e.target.value))} /></label>
          <label className="glyph-field"><span>Motion amount <b>{settings.amount.toFixed(2)}</b></span><input type="range" min={0} max={4} step={0.05} value={settings.amount} onChange={(e) => update("amount", Number(e.target.value))} /></label>
          <label className="glyph-field"><span>Bloom <b>{settings.bloom.toFixed(2)}</b></span><input type="range" min={0} max={1} step={0.05} value={settings.bloom} onChange={(e) => update("bloom", Number(e.target.value))} /></label>
          <label className="glyph-field"><span>Contrast <b>{settings.contrast.toFixed(2)}</b></span><input type="range" min={0.5} max={2.5} step={0.05} value={settings.contrast} onChange={(e) => update("contrast", Number(e.target.value))} /></label>
          <label className="glyph-field"><span>Saturation <b>{settings.saturate.toFixed(2)}</b></span><input type="range" min={0} max={2} step={0.05} value={settings.saturate} onChange={(e) => update("saturate", Number(e.target.value))} /></label>
          <div className="glyph-presets">
            {RAMP_PRESETS.map((preset) => (
              <button type="button" key={preset.label} className={settings.ramp === preset.ramp ? "active" : ""} onClick={() => update("ramp", preset.ramp)}>{preset.label}</button>
            ))}
          </div>
          <label className="glyph-field"><span>Character ramp</span><input type="text" value={settings.ramp} maxLength={80} onChange={(e) => update("ramp", e.target.value)} /></label>
          <label className="glyph-field"><span>Colour</span><select value={settings.colorMode} onChange={(e) => update("colorMode", e.target.value as ColorMode)}><option value="source">Source colours</option><option value="mono">Foreground</option><option value="duotone">Duotone</option><option value="palette">Palette stops</option></select></label>
          <label className="glyph-field"><span>Foreground</span><input type="color" value={settings.foreground} onChange={(e) => update("foreground", e.target.value)} /></label>
          <label className="glyph-field"><span>Background</span><input type="color" value={settings.background} onChange={(e) => update("background", e.target.value)} /></label>
          <label className="glyph-field"><span>Colour A</span><input type="color" value={settings.colorA} onChange={(e) => update("colorA", e.target.value)} /></label>
          <label className="glyph-field"><span>Colour B</span><input type="color" value={settings.colorB} onChange={(e) => update("colorB", e.target.value)} /></label>
          <label className="glyph-check"><input type="checkbox" checked={settings.invert} onChange={(e) => update("invert", e.target.checked)} /><span>Invert luminance</span></label>
        </aside>

        <section className="glyph-stage">
          <div className="glyph-stage-head">
            <div><strong>{sourceName}</strong><small>{settings.motion} motion · {settings.cols}×{Math.max(18, Math.floor(settings.cols * 0.56))} glyphs</small></div>
            <div className="glyph-actions">
              <button type="button" onClick={() => exportPicture("png")}>Export PNG</button>
              <button type="button" onClick={() => exportPicture("jpeg")}>JPG</button>
              <button type="button" onClick={() => exportPicture("webp")}>WebP</button>
              <button type="button" onClick={() => exportPicture("svg")}>SVG</button>
              <button type="button" onClick={() => exportPicture("txt")}>TXT</button>
              <button type="button" onClick={() => exportPicture("html")}>HTML</button>
              <button type="button" onClick={() => void toggleRecording()}>{recording ? "Stop video" : "WebM"}</button>
              <button type="button" onClick={() => openFileRef.current?.click()}>Open file</button>
              <button type="button" onClick={() => { setGallery(readGallery()); setGalleryOpen(true); }}>My creations</button>
              <button type="button" className="primary" onClick={saveProject}>Save Project (.json)</button>
            </div>
          </div>
          <div className="glyph-canvas-wrap" onPaste={(e) => {
            const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
            if (file) void handleFile({ target: { files: [file], value: "" } } as unknown as ChangeEvent<HTMLInputElement>);
          }}>
            <canvas ref={canvasRef} aria-label="Animated glyph artwork" />
          </div>
          <p className="glyph-status" role="status" aria-live="polite">{status}</p>
        </section>
      </div>

      {galleryOpen && (
        <div className="glyph-modal" role="dialog" aria-modal="true" aria-label="My creations">
          <div className="glyph-modal-card">
            <div className="glyph-modal-head"><strong>My creations</strong><button type="button" onClick={() => setGalleryOpen(false)} aria-label="Close gallery">✕</button></div>
            <p className="glyph-muted">Everything you export is kept here so you can open and view it again inside the app.</p>
            {gallery.length === 0 ? (
              <p className="glyph-muted">Nothing yet — export a PNG, TXT or HTML and it will appear here.</p>
            ) : (
              <div className="glyph-gallery">
                {gallery.map((item) => (
                  <div className="glyph-gallery-item" key={item.id}>
                    <button type="button" className="glyph-gallery-thumb" onClick={() => openGalleryItem(item)}>
                      {item.dataUrl.startsWith("data:image/")
                        ? <img src={item.dataUrl} alt={item.name} />
                        : <span>{item.name.split(".").pop()?.toUpperCase() || "FILE"}<small>{item.name}</small></span>}
                    </button>
                    <span className="glyph-gallery-name">{item.name}</span>
                    <div className="glyph-gallery-actions">
                      <button type="button" onClick={() => setViewItem(item)}>View</button>
                      <button type="button" onClick={() => downloadDataUrl(item.dataUrl, item.name)}>Download</button>
                      <button type="button" onClick={() => deleteGalleryItem(item.id)}>Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {viewItem && (
        <div className="glyph-modal" role="dialog" aria-modal="true" aria-label="View creation" onClick={() => setViewItem(null)}>
          <div className="glyph-modal-card glyph-view-card" onClick={(e) => e.stopPropagation()}>
            <div className="glyph-modal-head"><strong>{viewItem.name}</strong><button type="button" onClick={() => setViewItem(null)} aria-label="Close viewer">✕</button></div>
            {viewItem.dataUrl.startsWith("data:image/")
              ? <img className="glyph-view-image" src={viewItem.dataUrl} alt={viewItem.name} />
              : <pre className="glyph-view-text">{decodeURIComponent(viewItem.dataUrl.split(",").slice(1).join(","))}</pre>}
            <div className="glyph-gallery-actions">
              <button type="button" onClick={() => downloadDataUrl(viewItem.dataUrl, viewItem.name)}>Download</button>
              <button type="button" onClick={() => openGalleryItem(viewItem)}>Open in studio</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
