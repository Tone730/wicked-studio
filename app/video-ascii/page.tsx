"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import AppShell from "../../components/AppShell";
import { addRecentProject, queuePendingProject } from "../../lib/studioStorage";
import { usePendingProject } from "../../lib/usePendingProject";
import "./video-ascii.css";

type ColorMode = "source" | "mono" | "duotone";
type Settings = {
  cols: number;
  aspect: number;
  ramp: string;
  colorMode: ColorMode;
  contrast: number;
  brightness: number;
  invert: boolean;
  fg: string;
  bg: string;
  colorA: string;
  colorB: string;
  fps: number;
  playbackRate: number;
  loopStart: number;
  loopEnd: number;
};

const DEFAULT_SETTINGS: Settings = {
  cols: 100, aspect: 0.55, ramp: " .:-=+*#%@", colorMode: "source",
  contrast: 1.2, brightness: 0, invert: false, fg: "#e8dcff", bg: "#050408",
  colorA: "#b69aff", colorB: "#7c3aed", fps: 24, playbackRate: 1,
  loopStart: 0, loopEnd: 0,
};

const RAMPS: Record<string, string> = {
  Classic: " .:-=+*#%@",
  Fine: " .,:;irsXA253hMHGS#9B&@",
  Dense: " .'`^\",:;Il!i~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  Blocks: " ░▒▓█",
  Braille: " ⠀⠂⠆⠖⠶⠷⠿⣿",
  Code: " 01{}<>/;=+*#",
};

type Project = {
  format: "wicked-video-ascii-project";
  version: 1;
  settings: Settings;
  videoName?: string;
  videoDataUrl?: string;
};

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

function hexRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export default function VideoAsciiPage() {
  const router = useRouter();
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState("Drop a video to convert it to live ASCII. Everything runs locally.");
  const [videoName, setVideoName] = useState("");
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<string | null>(null);
  const dataUrlRef = useRef<string | undefined>(undefined);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const settingsRef = useRef(settings);
  const gridRef = useRef<string>("");
  settingsRef.current = settings;

  const applyProject = useCallback((raw: unknown): boolean => {
    if (!raw || typeof raw !== "object") return false;
    const data = raw as Partial<Project>;
    if (data.format !== "wicked-video-ascii-project") return false;
    if (data.settings && typeof data.settings === "object") setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    if (typeof data.videoName === "string") setVideoName(data.videoName);
    if (typeof data.videoDataUrl === "string" && data.videoDataUrl.startsWith("data:video/")) {
      const video = videoRef.current;
      if (video) {
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        video.src = data.videoDataUrl;
        video.load();
        setStatus("Video ASCII project restored with embedded video.");
      }
    } else setStatus("Video ASCII project restored. Load the video file again to play it.");
    return true;
  }, []);
  usePendingProject("/video-ascii", applyProject);

  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    recorderRef.current?.stop();
  }, []);

  const loadFile = useCallback((file: File) => {
    if (!file.type.startsWith("video/")) { setStatus("Choose a video file (MP4, WebM, MOV…)."); return; }
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    const url = URL.createObjectURL(file);
    urlRef.current = url;
    dataUrlRef.current = undefined;
    if (file.size <= 20 * 1024 * 1024) {
      const reader = new FileReader();
      reader.onload = () => { dataUrlRef.current = String(reader.result); };
      reader.readAsDataURL(file);
    }
    const video = videoRef.current;
    if (!video) return;
    video.src = url;
    video.load();
    video.onloadedmetadata = () => {
      setDuration(Number.isFinite(video.duration) ? video.duration : 0);
      setSettings((prev) => ({ ...prev, loopStart: 0, loopEnd: Number.isFinite(video.duration) ? video.duration : 0 }));
      setVideoName(file.name);
      setStatus(`${file.name} loaded. Press play to render live ASCII.`);
    };
    video.onerror = () => setStatus("That video could not be decoded in this browser.");
  }, []);

  const handleInput = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) loadFile(file);
    event.target.value = "";
  }, [loadFile]);

  const handleDrop = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    const file = Array.from(event.dataTransfer.files).find((f) => f.type.startsWith("video/"));
    if (file) loadFile(file);
    else setStatus("Drop a video file to begin.");
  }, [loadFile]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.src) { setStatus("Load a video first."); return; }
    if (video.paused) {
      const s = settingsRef.current;
      const start = Math.max(0, Math.min(s.loopStart, duration - 0.1));
      if (video.currentTime < start || video.currentTime > s.loopEnd) video.currentTime = start;
      void video.play().then(() => setPlaying(true)).catch(() => setStatus("Playback was blocked. Try clicking play again."));
    } else {
      video.pause();
      setPlaying(false);
    }
  }, [duration]);

  // Render loop: sample video frames into a small canvas and draw glyphs.
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const s = settingsRef.current;
      if (now - last < 1000 / Math.max(1, s.fps)) return;
      const dt = last ? now - last : 40;
      last = now;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;

      if (s.loopEnd > s.loopStart && video.currentTime >= s.loopEnd) {
        video.currentTime = s.loopStart;
      }
      setTime(video.currentTime);

      const cols = Math.max(20, Math.min(240, Math.round(s.cols)));
      const rows = Math.max(8, Math.round(cols * (video.videoHeight / Math.max(1, video.videoWidth)) * s.aspect));
      const sample = document.createElement("canvas");
      sample.width = cols;
      sample.height = rows;
      const sctx = sample.getContext("2d", { willReadFrequently: true });
      if (!sctx) return;
      sctx.drawImage(video, 0, 0, cols, rows);
      const data = sctx.getImageData(0, 0, cols, rows).data;
      const chars = Array.from(s.ramp || " .:-=+*#%@");
      const bg = hexRgb(s.bg);
      const fg = hexRgb(s.fg);
      const ca = hexRgb(s.colorA);
      const cb = hexRgb(s.colorB);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const fontPx = 11;
      const charW = fontPx * 0.62;
      const lineH = fontPx * 1.15;
      canvas.width = cols * charW;
      canvas.height = rows * lineH;
      ctx.fillStyle = s.bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = `${fontPx}px ui-monospace, monospace`;
      ctx.textBaseline = "top";

      const lines: string[] = [];
      for (let y = 0; y < rows; y++) {
        let line = "";
        let run = "";
        let runColor = "";
        const flush = () => {
          if (!run) return;
          ctx.fillStyle = runColor;
          ctx.fillText(run, (y * cols + (line.length - run.length)) * charW, y * lineH);
          run = "";
        };
        for (let x = 0; x < cols; x++) {
          const p = (y * cols + x) * 4;
          let r = data[p]; let g = data[p + 1]; let b = data[p + 2];
          let lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
          lum = clamp((lum - 0.5) * s.contrast + 0.5 + s.brightness);
          if (s.invert) lum = 1 - lum;
          const ch = chars[clamp(Math.floor(lum * chars.length), 0, chars.length - 1)] || " ";
          line += ch;
          let color: string;
          if (s.colorMode === "mono") color = `rgb(${fg[0]},${fg[1]},${fg[2]})`;
          else if (s.colorMode === "duotone") color = `rgb(${Math.round(ca[0] + (cb[0] - ca[0]) * lum)},${Math.round(ca[1] + (cb[1] - ca[1]) * lum)},${Math.round(ca[2] + (cb[2] - ca[2]) * lum)})`;
          else color = `rgb(${r},${g},${b})`;
          if (color !== runColor) { flush(); runColor = color; }
          run += ch;
        }
        flush();
        lines.push(line);
      }
      gridRef.current = lines.join("\n");
      void dt;
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (video) video.playbackRate = settings.playbackRate;
  }, [settings.playbackRate]);

  const update = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }, []);

  const exportFrame = useCallback((kind: "png" | "txt") => {
    if (!gridRef.current) { setStatus("No frame rendered yet."); return; }
    if (kind === "txt") {
      const blob = new Blob([gridRef.current], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = "wicked-video-ascii-frame.txt"; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } else {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const anchor = document.createElement("a");
      anchor.href = canvas.toDataURL("image/png");
      anchor.download = "wicked-video-ascii-frame.png";
      anchor.click();
    }
    setStatus(`${kind.toUpperCase()} frame exported.`);
  }, []);

  const toggleRecording = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (recording) { recorderRef.current?.stop(); return; }
    if (typeof MediaRecorder === "undefined" || !canvas.captureStream) {
      setStatus("WebM recording is not supported in this browser.");
      return;
    }
    try {
      const stream = canvas.captureStream(Math.max(1, settings.fps));
      const mime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "video/webm" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url; anchor.download = "wicked-video-ascii.webm"; anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
        setRecording(false);
        setStatus("ASCII video exported as WebM.");
      };
      recorder.start();
      setRecording(true);
      if (videoRef.current?.paused) togglePlay();
      setStatus("Recording ASCII video… press Stop when finished.");
    } catch { setStatus("Recording could not start."); }
  }, [recording, settings.fps, togglePlay]);

  const saveProject = useCallback(() => {
    const data: Project = { format: "wicked-video-ascii-project", version: 1, settings, videoName, videoDataUrl: dataUrlRef.current };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "wicked-video-ascii-project.json"; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    addRecentProject({ id: "video-ascii-project", name: `Video ASCII · ${videoName || "project"}`, href: "/video-ascii", kind: "video-ascii-project", data });
    setStatus("Video ASCII project saved. Reload the video file to play it again.");
  }, [settings, videoName]);

  const sendToAscii = useCallback(() => {
    queuePendingProject({
      id: "ascii-project", name: "Video ASCII settings", href: "/ascii", kind: "ascii-project",
      ts: Date.now(), restorable: true,
      data: { format: "wicked-ascii-project", version: 2, settings: { width: settings.cols, charAspect: settings.aspect, contrast: settings.contrast, enabled: ["custom"], custom: settings.ramp, fg: settings.fg, bg: settings.bg, invert: settings.invert, motionFrames: 24 }, sourceFrames: [] },
    });
    router.push("/ascii");
  }, [router, settings]);

  return (
    <AppShell title="VIDEO → ASCII" badge="LIVE · LOCAL · KEYLESS" footer="Video-to-ASCII ideas from open-source projects, rebuilt in your browser. No upload, no API key, no server.">
      <section className="va-intro"><p className="eyebrow">MOTION TO TEXT</p><h1>Your video, <em>rewritten in characters.</em></h1><p>Load a clip, tune the ASCII look, set a loop region, and export the result as a real video or a single frame.</p></section>
      <div className="va-layout">
        <aside className="va-panel">
          <h2>Source</h2>
          <div className={`va-drop${dragOver ? " over" : ""}`} onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={handleDrop} onClick={() => fileRef.current?.click()} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") fileRef.current?.click(); }}>
            <strong>{videoName || "Drop a video"}</strong><small>or click to browse · MP4 / WebM</small>
          </div>
          <input ref={fileRef} type="file" accept="video/*" className="va-hidden" onChange={handleInput} aria-label="Choose video" />
          <video ref={videoRef} className="va-video" playsInline muted aria-label="Video preview" />

          <h2>ASCII</h2>
          <label className="va-field"><span>Columns <b>{settings.cols}</b></span><input type="range" min={30} max={220} step={2} value={settings.cols} onChange={(e) => update("cols", Number(e.target.value))} /></label>
          <label className="va-field"><span>Char aspect <b>{settings.aspect.toFixed(2)}</b></span><input type="range" min={0.3} max={1} step={0.05} value={settings.aspect} onChange={(e) => update("aspect", Number(e.target.value))} /></label>
          <label className="va-field"><span>Contrast <b>{settings.contrast.toFixed(2)}</b></span><input type="range" min={0.5} max={2.5} step={0.05} value={settings.contrast} onChange={(e) => update("contrast", Number(e.target.value))} /></label>
          <label className="va-field"><span>Brightness <b>{settings.brightness.toFixed(2)}</b></span><input type="range" min={-0.4} max={0.4} step={0.02} value={settings.brightness} onChange={(e) => update("brightness", Number(e.target.value))} /></label>
          <div className="va-ramps">{Object.entries(RAMPS).map(([name, ramp]) => <button type="button" key={name} className={settings.ramp === ramp ? "active" : ""} onClick={() => update("ramp", ramp)}>{name}</button>)}</div>
          <label className="va-field"><span>Custom ramp</span><input type="text" value={settings.ramp} maxLength={90} onChange={(e) => update("ramp", e.target.value)} /></label>
          <label className="va-field"><span>Colour</span><select value={settings.colorMode} onChange={(e) => update("colorMode", e.target.value as ColorMode)}><option value="source">Source colours</option><option value="mono">Foreground</option><option value="duotone">Duotone</option></select></label>
          <label className="va-field"><span>Foreground</span><input type="color" value={settings.fg} onChange={(e) => update("fg", e.target.value)} /></label>
          <label className="va-field"><span>Background</span><input type="color" value={settings.bg} onChange={(e) => update("bg", e.target.value)} /></label>
          <label className="va-field"><span>Colour A</span><input type="color" value={settings.colorA} onChange={(e) => update("colorA", e.target.value)} /></label>
          <label className="va-field"><span>Colour B</span><input type="color" value={settings.colorB} onChange={(e) => update("colorB", e.target.value)} /></label>
          <label className="va-check"><input type="checkbox" checked={settings.invert} onChange={(e) => update("invert", e.target.checked)} /><span>Invert luminance</span></label>

          <h2>Playback</h2>
          <label className="va-field"><span>Frame rate <b>{settings.fps} fps</b></span><input type="range" min={6} max={60} value={settings.fps} onChange={(e) => update("fps", Number(e.target.value))} /></label>
          <label className="va-field"><span>Playback speed <b>{settings.playbackRate.toFixed(2)}×</b></span><input type="range" min={0.25} max={3} step={0.05} value={settings.playbackRate} onChange={(e) => update("playbackRate", Number(e.target.value))} /></label>
          <label className="va-field"><span>Loop start <b>{settings.loopStart.toFixed(1)}s</b></span><input type="range" min={0} max={Math.max(0.1, duration)} step={0.1} value={Math.min(settings.loopStart, duration)} onChange={(e) => update("loopStart", Number(e.target.value))} /></label>
          <label className="va-field"><span>Loop end <b>{settings.loopEnd.toFixed(1)}s</b></span><input type="range" min={0} max={Math.max(0.1, duration)} step={0.1} value={Math.min(settings.loopEnd, duration)} onChange={(e) => update("loopEnd", Number(e.target.value))} /></label>
        </aside>

        <section className="va-stage">
          <div className="va-stage-head">
            <div><strong>{videoName || "No video loaded"}</strong><small>{time.toFixed(1)}s / {duration.toFixed(1)}s · {settings.cols} cols</small></div>
            <div className="va-actions">
              <button type="button" onClick={togglePlay}>{playing ? "Pause" : "Play"}</button>
              <button type="button" onClick={() => exportFrame("png")}>PNG frame</button>
              <button type="button" onClick={() => exportFrame("txt")}>TXT frame</button>
              <button type="button" onClick={() => void toggleRecording()}>{recording ? "Stop WebM" : "Record WebM"}</button>
              <button type="button" onClick={saveProject}>Save project</button>
              <button type="button" onClick={sendToAscii}>Open in ASCII Studio</button>
            </div>
          </div>
          <div className="va-canvas-wrap"><canvas ref={canvasRef} aria-label="Live ASCII video output" /></div>
          <p className="va-status" role="status" aria-live="polite">{status}</p>
        </section>
      </div>
    </AppShell>
  );
}
