"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject, queuePendingProject } from "../../lib/studioStorage";
import { usePendingProject } from "../../lib/usePendingProject";
import { markOnboarding } from "../../components/OnboardingChecklist";
import "./sprites.css";

type Mode = "build" | "extract";

type BuildSettings = {
  columns: number;
  rows: number;
  padding: number;
  background: string;
  trim: boolean;
};

type ExtractSettings = {
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  spacingX: number;
  spacingY: number;
  offsetX: number;
  offsetY: number;
  maxFrames: number;
};

type FrameData = {
  id: string;
  name: string;
  dataUrl: string;
  img: HTMLImageElement;
  width: number;
  height: number;
};

type Project = {
  format: "wicked-sprites-project";
  version: 1;
  mode: Mode;
  build: BuildSettings;
  extract: ExtractSettings;
  frames: Array<{ name: string; dataUrl: string }>;
  sheetDataUrl?: string;
};

const DEFAULT_BUILD: BuildSettings = { columns: 8, rows: 0, padding: 2, background: "#00000000", trim: true };
const DEFAULT_EXTRACT: ExtractSettings = { frameWidth: 64, frameHeight: 64, columns: 0, rows: 0, spacingX: 0, spacingY: 0, offsetX: 0, offsetY: 0, maxFrames: 100 };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const uid = () => Math.random().toString(36).slice(2, 10);

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image could not be loaded"));
    img.src = src;
  });
}

function revokeBlobUrls(urls: string[]) {
  urls.forEach((u) => {
    if (u.startsWith("blob:")) URL.revokeObjectURL(u);
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

function drawFrameToCanvas(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, trim: boolean) {
  if (trim) {
    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = img.width;
    tempCanvas.height = img.height;
    const tempCtx = tempCanvas.getContext("2d");
    if (!tempCtx) { ctx.drawImage(img, x, y, w, h); return; }
    tempCtx.drawImage(img, 0, 0);
    const data = tempCtx.getImageData(0, 0, img.width, img.height).data;
    let minX = img.width, minY = img.height, maxX = 0, maxY = 0;
    for (let yy = 0; yy < img.height; yy++) {
      for (let xx = 0; xx < img.width; xx++) {
        const alpha = data[(yy * img.width + xx) * 4 + 3];
        if (alpha > 0) {
          if (xx < minX) minX = xx;
          if (xx > maxX) maxX = xx;
          if (yy < minY) minY = yy;
          if (yy > maxY) maxY = yy;
        }
      }
    }
    if (minX <= maxX && minY <= maxY) {
      const tw = maxX - minX + 1;
      const th = maxY - minY + 1;
      ctx.drawImage(img, minX, minY, tw, th, x, y, w, h);
      return;
    }
  }
  ctx.drawImage(img, x, y, w, h);
}

export default function SpritesPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sheetCanvasRef = useRef<HTMLCanvasElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const framesInputRef = useRef<HTMLInputElement>(null);
  const sheetInputRef = useRef<HTMLInputElement>(null);
  const dropZoneRef = useRef<HTMLDivElement>(null);
  const sheetDropZoneRef = useRef<HTMLDivElement>(null);
  const frameUrlsRef = useRef<string[]>([]);
  const sheetUrlRef = useRef<string>("");

  const [mode, setMode] = useState<Mode>("build");
  const [build, setBuild] = useState<BuildSettings>(DEFAULT_BUILD);
  const [extract, setExtract] = useState<ExtractSettings>(DEFAULT_EXTRACT);
  const [frames, setFrames] = useState<FrameData[]>([]);
  const [sheetImg, setSheetImg] = useState<HTMLImageElement | null>(null);
  const [extractedFrames, setExtractedFrames] = useState<HTMLImageElement[]>([]);
  const [sheetPreviewSize, setSheetPreviewSize] = useState({ width: 0, height: 0 });
  const [status, setStatus] = useState("Add frames to build a sheet, or load a sheet to extract frames.");

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => {
      revokeBlobUrls(frameUrlsRef.current);
      if (sheetUrlRef.current) URL.revokeObjectURL(sheetUrlRef.current);
      extractedFrames.forEach((img) => {
        if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
      });
    };
  }, [extractedFrames]);

  // Build mode: compute rows and preview size
  const buildLayout = useMemo(() => {
    const cols = clamp(build.columns, 1, 64);
    const count = Math.max(1, frames.length);
    const rows = build.rows > 0 ? clamp(build.rows, 1, 64) : Math.ceil(count / cols);
    const maxW = Math.max(...frames.map((f) => f.width), 1);
    const maxH = Math.max(...frames.map((f) => f.height), 1);
    const pad = clamp(build.padding, 0, 64);
    const sheetW = cols * maxW + (cols + 1) * pad;
    const sheetH = rows * maxH + (rows + 1) * pad;
    return { cols, rows, maxW, maxH, pad, sheetW, sheetH };
  }, [build, frames]);

  // Extract mode: compute grid
  const extractLayout = useMemo(() => {
    const fw = clamp(extract.frameWidth, 1, 2048);
    const fh = clamp(extract.frameHeight, 1, 2048);
    const cols = extract.columns > 0 ? clamp(extract.columns, 1, 128) : sheetImg ? Math.max(1, Math.floor((sheetImg.width - extract.offsetX + extract.spacingX) / (fw + extract.spacingX))) : 1;
    const rows = extract.rows > 0 ? clamp(extract.rows, 1, 128) : sheetImg ? Math.max(1, Math.floor((sheetImg.height - extract.offsetY + extract.spacingY) / (fh + extract.spacingY))) : 1;
    const maxFrames = clamp(extract.maxFrames, 1, 10000);
    const total = Math.min(cols * rows, maxFrames);
    return { fw, fh, cols, rows, total };
  }, [extract, sheetImg]);

  // Render build preview
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { sheetW, sheetH } = buildLayout;
    canvas.width = sheetW;
    canvas.height = sheetH;
    setSheetPreviewSize({ width: sheetW, height: sheetH });
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, sheetW, sheetH);
    // Background
    if (build.background && build.background !== "#00000000") {
      ctx.fillStyle = build.background;
      ctx.fillRect(0, 0, sheetW, sheetH);
    }
    const { cols, rows, maxW, maxH, pad } = buildLayout;
    frames.forEach((frame, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      if (row >= rows) return;
      const x = pad + col * (maxW + pad);
      const y = pad + row * (maxH + pad);
      drawFrameToCanvas(ctx, frame.img, x, y, maxW, maxH, build.trim);
    });
    if (!frames.length) {
      ctx.fillStyle = "#bdb1ca";
      ctx.font = "14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Add frames to preview the sprite sheet", sheetW / 2, sheetH / 2);
    }
  }, [frames, build, buildLayout]);

  // Render extract preview (sheet with grid overlay + frame strip)
  useEffect(() => {
    const canvas = sheetCanvasRef.current;
    if (!canvas || !sheetImg) return;
    const { fw, fh, cols, rows, total } = extractLayout;
    const padX = extract.spacingX;
    const padY = extract.spacingY;
    const offX = extract.offsetX;
    const offY = extract.offsetY;
    canvas.width = sheetImg.width;
    canvas.height = sheetImg.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, sheetImg.width, sheetImg.height);
    ctx.drawImage(sheetImg, 0, 0);
    // Grid overlay
    ctx.strokeStyle = "#a78bfa";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (idx >= total) break;
        const x = offX + c * (fw + padX);
        const y = offY + r * (fh + padY);
        ctx.strokeRect(x + 0.5, y + 0.5, fw, fh);
      }
    }
    ctx.setLineDash([]);
    // Highlight first frame
    if (total > 0) {
      const x = offX;
      const y = offY;
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 0.5, y + 0.5, fw, fh);
    }
  }, [sheetImg, extract, extractLayout]);

  // Extract frames when settings change
  useEffect(() => {
    if (!sheetImg) { setExtractedFrames([]); return; }
    const { fw, fh, cols, rows, total } = extractLayout;
    const padX = extract.spacingX;
    const padY = extract.spacingY;
    const offX = extract.offsetX;
    const offY = extract.offsetY;
    const newFrames: HTMLImageElement[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (idx >= total) break;
        const x = offX + c * (fw + padX);
        const y = offY + r * (fh + padY);
        // Bounds check
        if (x < 0 || y < 0 || x + fw > sheetImg.width || y + fh > sheetImg.height) continue;
        const frameCanvas = document.createElement("canvas");
        frameCanvas.width = fw;
        frameCanvas.height = fh;
        const ctx = frameCanvas.getContext("2d");
        if (!ctx) continue;
        ctx.drawImage(sheetImg, x, y, fw, fh, 0, 0, fw, fh);
        const dataUrl = frameCanvas.toDataURL("image/png");
        const img = new Image();
        img.src = dataUrl;
        newFrames.push(img);
      }
    }
    // Revoke old blob URLs
    extractedFrames.forEach((img) => {
      if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
    });
    setExtractedFrames(newFrames);
  }, [sheetImg, extract, extractLayout, extractedFrames]);

  // File handling
  const addFrames = useCallback(async (files: FileList | File[]) => {
    const imgs = Array.from(files).filter((f) => f.type.startsWith("image/") || /\.(png|webp|jpe?g|gif)$/i.test(f.name));
    if (!imgs.length) { setStatus("No image files found."); return; }
    const next: FrameData[] = [];
    let failed = 0;
    for (const file of imgs) {
      try {
        const dataUrl = await fileToDataUrl(file);
        const img = await loadImage(dataUrl);
        // For GIF, only first frame
        next.push({ id: uid(), name: file.name, dataUrl, img, width: img.width, height: img.height });
        frameUrlsRef.current.push(dataUrl);
      } catch {
        failed += 1;
      }
    }
    if (next.length) setFrames((prev) => [...prev, ...next]);
    setStatus(`Added ${next.length} frame${next.length === 1 ? "" : "s"}${failed ? ` · ${failed} could not be read` : ""}.`);
    if (mode === "extract") setMode("build");
  }, [mode]);

  const loadSheet = useCallback(async (file: File) => {
    if (!file.type.startsWith("image/") && !/\.(png|webp|jpe?g|gif)$/i.test(file.name)) {
      setStatus("Please select an image file.");
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      if (sheetUrlRef.current) URL.revokeObjectURL(sheetUrlRef.current);
      sheetUrlRef.current = dataUrl;
      const img = await loadImage(dataUrl);
      setSheetImg(img);
      setExtractedFrames([]);
      // Auto-detect frame size if not set
      if (extract.frameWidth === 64 && extract.frameHeight === 64) {
        setExtract((prev) => ({ ...prev, frameWidth: Math.min(img.width, 256), frameHeight: Math.min(img.height, 256) }));
      }
      setStatus(`Loaded sheet: ${img.width}×${img.height}.`);
      if (mode === "build") setMode("extract");
    } catch {
      setStatus("Could not load sprite sheet.");
    }
  }, [extract.frameWidth, extract.frameHeight, mode]);

  const handleFramesDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    dropZoneRef.current?.classList.remove("drag-over");
    addFiles(e.dataTransfer.files);
  }, []);

  const handleFramesDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    dropZoneRef.current?.classList.add("drag-over");
  }, []);

  const handleFramesDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    dropZoneRef.current?.classList.remove("drag-over");
  }, []);

  const handleSheetDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    sheetDropZoneRef.current?.classList.remove("drag-over");
    const file = e.dataTransfer.files[0];
    if (file) loadSheet(file);
  }, [loadSheet]);

  const handleSheetDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    sheetDropZoneRef.current?.classList.add("drag-over");
  }, []);

  const handleSheetDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    sheetDropZoneRef.current?.classList.remove("drag-over");
  }, []);

  const addFiles = useCallback((files: FileList | File[]) => {
    if (mode === "build") addFrames(files);
    else {
      const file = Array.from(files)[0];
      if (file) loadSheet(file);
    }
  }, [mode, addFrames, loadSheet]);

  // Frame list actions
  const removeFrame = useCallback((id: string) => {
    setFrames((prev) => {
      const idx = prev.findIndex((f) => f.id === id);
      if (idx === -1) return prev;
      const frame = prev[idx];
      if (frame.dataUrl.startsWith("blob:")) URL.revokeObjectURL(frame.dataUrl);
      return prev.filter((f) => f.id !== id);
    });
    setStatus("Frame removed.");
  }, []);

  const moveFrame = useCallback((id: string, dir: -1 | 1) => {
    setFrames((prev) => {
      const idx = prev.findIndex((f) => f.id === id);
      if (idx === -1) return prev;
      const j = idx + dir;
      if (j < 0 || j >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[j]] = [copy[j], copy[idx]];
      return copy;
    });
  }, []);

  const clearFrames = useCallback(() => {
    frames.forEach((f) => { if (f.dataUrl.startsWith("blob:")) URL.revokeObjectURL(f.dataUrl); });
    setFrames([]);
    setStatus("All frames cleared.");
  }, [frames]);

  // Export sheet (build mode)
  const exportSheet = useCallback(async (format: "png" | "webp") => {
    if (!frames.length) { setStatus("Add at least one frame before exporting."); return; }
    const { sheetW, sheetH } = buildLayout;
    const canvas = document.createElement("canvas");
    canvas.width = sheetW;
    canvas.height = sheetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) { setStatus("Canvas unavailable."); return; }
    // Background
    if (build.background && build.background !== "#00000000") {
      ctx.fillStyle = build.background;
      ctx.fillRect(0, 0, sheetW, sheetH);
    }
    const { cols, rows, maxW, maxH, pad } = buildLayout;
    frames.forEach((frame, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      if (row >= rows) return;
      const x = pad + col * (maxW + pad);
      const y = pad + row * (maxH + pad);
      drawFrameToCanvas(ctx, frame.img, x, y, maxW, maxH, build.trim);
    });
    canvas.toBlob(
      (blob) => {
        if (!blob) { setStatus("Export failed."); return; }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `wicked-sprites-sheet.${format}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        markOnboarding("export");
        setStatus(`${format.toUpperCase()} sheet exported (${sheetW}×${sheetH}).`);
      },
      `image/${format}`,
      format === "webp" ? 0.95 : undefined,
    );
  }, [frames, build, buildLayout]);

  // Export individual frames (extract mode)
  const exportFrame = useCallback((index: number) => {
    const frame = extractedFrames[index];
    if (!frame) return;
    const canvas = document.createElement("canvas");
    canvas.width = frame.width;
    canvas.height = frame.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(frame, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `frame-${String(index + 1).padStart(3, "0")}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }, "image/png");
  }, [extractedFrames]);

  const exportAllFrames = useCallback(() => {
    if (!extractedFrames.length) { setStatus("No frames to export."); return; }
    let count = 0;
    extractedFrames.forEach((frame, i) => {
      const canvas = document.createElement("canvas");
      canvas.width = frame.width;
      canvas.height = frame.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(frame, 0, 0);
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `frame-${String(i + 1).padStart(3, "0")}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        count += 1;
      }, "image/png");
    });
    // Report count after a short delay
    setTimeout(() => {
      markOnboarding("export");
      setStatus(`Exported ${count} frame${count === 1 ? "" : "s"} individually.`);
    }, 100);
  }, [extractedFrames]);

  // Save Project
  const saveProject = useCallback(async () => {
    try {
      const frameData = await Promise.all(
        frames.map(async (f) => ({ name: f.name, dataUrl: f.dataUrl })),
      );
      let sheetDataUrl: string | undefined;
      if (mode === "build" && frames.length) {
        const { sheetW, sheetH } = buildLayout;
        const canvas = document.createElement("canvas");
        canvas.width = sheetW;
        canvas.height = sheetH;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          if (build.background && build.background !== "#00000000") {
            ctx.fillStyle = build.background;
            ctx.fillRect(0, 0, sheetW, sheetH);
          }
          const { cols, rows, maxW, maxH, pad } = buildLayout;
          frames.forEach((frame, i) => {
            const col = i % cols;
            const row = Math.floor(i / cols);
            if (row >= rows) return;
            const x = pad + col * (maxW + pad);
            const y = pad + row * (maxH + pad);
            drawFrameToCanvas(ctx, frame.img, x, y, maxW, maxH, build.trim);
          });
          sheetDataUrl = canvas.toDataURL("image/png");
        }
      } else if (mode === "extract" && sheetImg) {
        const canvas = document.createElement("canvas");
        canvas.width = sheetImg.width;
        canvas.height = sheetImg.height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(sheetImg, 0, 0);
          sheetDataUrl = canvas.toDataURL("image/png");
        }
      }
      const project: Project = {
        format: "wicked-sprites-project",
        version: 1,
        mode,
        build,
        extract,
        frames: frameData,
        sheetDataUrl,
      };
      const blob = new Blob([JSON.stringify(project)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "wicked-sprites.wickedproject";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      const recent = addRecentProject({
        id: "sprites-project",
        name: "Sprite Sheet project",
        href: "/sprites",
        kind: "sprites-project",
        data: project,
      });
      queuePendingProject(recent);
      markOnboarding("save");
      setStatus(`Project saved${recent.restorable ? " and remembered in Recent" : " · download only (too large for Recent)"}.`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not save project.");
    }
  }, [mode, frames, build, extract, buildLayout, sheetImg]);

  // Apply project data (for open/pending)
  const applyProjectData = useCallback(async (data: unknown): Promise<boolean> => {
    try {
      const d = data as Partial<Project>;
      if (d.format !== "wicked-sprites-project" || d.version !== 1) throw new Error("Not a valid sprites project.");
      const nextMode = d.mode === "extract" ? "extract" : "build";
      setMode(nextMode);
      if (d.build) setBuild(d.build);
      if (d.extract) setExtract(d.extract);
      // Load frames
      const nextFrames: FrameData[] = [];
      if (Array.isArray(d.frames)) {
        for (const fd of d.frames) {
          if (typeof fd?.dataUrl === "string" && fd.dataUrl.startsWith("data:image/")) {
            const img = await loadImage(fd.dataUrl);
            nextFrames.push({ id: uid(), name: fd.name || "frame", dataUrl: fd.dataUrl, img, width: img.width, height: img.height });
            frameUrlsRef.current.push(fd.dataUrl);
          }
        }
      }
      setFrames(nextFrames);
      // Load sheet if present
      if (d.sheetDataUrl && typeof d.sheetDataUrl === "string" && d.sheetDataUrl.startsWith("data:image/")) {
        if (sheetUrlRef.current) URL.revokeObjectURL(sheetUrlRef.current);
        sheetUrlRef.current = d.sheetDataUrl;
        const img = await loadImage(d.sheetDataUrl);
        setSheetImg(img);
        extractedFrames.forEach((f) => { if (f.src.startsWith("blob:")) URL.revokeObjectURL(f.src); });
        setExtractedFrames([]);
      }
      setStatus(`Project opened (${nextMode} mode, ${nextFrames.length} frame${nextFrames.length === 1 ? "" : "s"}).`);
      return true;
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not open project.");
      return false;
    }
  }, []);

  // Open project from file
  const openProject = useCallback(async (file?: File) => {
    if (!file) return;
    try {
      await applyProjectData(JSON.parse(await file.text()));
    } catch {
      setStatus("That project file could not be read.");
    }
  }, [applyProjectData]);

  // Register pending project restore
  usePendingProject("/sprites", applyProjectData);

  return (
    <AppShell title="SPRITE SHEET STUDIO" className="sprites-shell" badge={<span>Build / Extract</span>}>
      <div className="sprites-layout">
        <aside className="sprites-panel" aria-label="Sprite sheet controls">
          <div className="mode-tabs" role="tablist" aria-label="Mode">
            <button
              role="tab"
              aria-selected={mode === "build"}
              className={`mode-tab ${mode === "build" ? "active" : ""}`}
              onClick={() => setMode("build")}
            >
              Build Sheet
            </button>
            <button
              role="tab"
              aria-selected={mode === "extract"}
              className={`mode-tab ${mode === "extract" ? "active" : ""}`}
              onClick={() => setMode("extract")}
            >
              Extract Frames
            </button>
          </div>

          {mode === "build" ? (
            <>
              <h3>FRAMES</h3>
              <label>
                Add frames (PNG, WebP, JPEG, GIF)
                <input
                  ref={framesInputRef}
                  type="file"
                  accept="image/png,image/webp,image/jpeg,image/gif"
                  multiple
                  onChange={(e) => { addFrames(e.target.files || []); e.currentTarget.value = ""; }}
                />
              </label>
              <div
                ref={dropZoneRef}
                className="drop-zone"
                onDragOver={handleFramesDragOver}
                onDragLeave={handleFramesDragLeave}
                onDrop={handleFramesDrop}
                tabIndex={0}
                role="button"
                aria-label="Drop zone for frames"
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); framesInputRef.current?.click(); } }}
              >
                Drop frames here or click to browse
              </div>
              <div className="sprites-row" style={{ marginTop: 10 }}>
                <button onClick={clearFrames} disabled={!frames.length} className="danger">Clear All</button>
              </div>
              <div className="frame-list" role="list" aria-label="Frames">
                {frames.map((frame, i) => (
                  <div key={frame.id} className="frame-item" role="listitem">
                    <img src={frame.dataUrl} alt="" />
                    <div className="frame-item-info">
                      <span className="frame-item-name">{frame.name}</span>
                      <span className="frame-item-size">{frame.width}×{frame.height}</span>
                    </div>
                    <div className="frame-item-actions">
                      <button onClick={() => moveFrame(frame.id, -1)} disabled={i === 0} aria-label="Move up">↑</button>
                      <button onClick={() => moveFrame(frame.id, 1)} disabled={i === frames.length - 1} aria-label="Move down">↓</button>
                      <button onClick={() => removeFrame(frame.id)} className="danger" aria-label="Remove frame">×</button>
                    </div>
                  </div>
                ))}
                {!frames.length && <div style={{ color: "#8f849b", fontSize: 11, padding: 8 }}>No frames yet. Add images to start.</div>}
              </div>

              <h3 style={{ marginTop: 16 }}>GRID</h3>
              <label>Columns <input type="range" min={1} max={64} value={build.columns} onChange={(e) => setBuild((p) => ({ ...p, columns: +e.target.value }))} />{build.columns}</label>
              <label>Rows (0 = auto) <input type="range" min={0} max={64} value={build.rows} onChange={(e) => setBuild((p) => ({ ...p, rows: +e.target.value }))} />{build.rows || "auto"}</label>
              <label>Padding <input type="range" min={0} max={64} value={build.padding} onChange={(e) => setBuild((p) => ({ ...p, padding: +e.target.value }))} />{build.padding}px</label>
              <label>Background <input type="color" value={build.background} onChange={(e) => setBuild((p) => ({ ...p, background: e.target.value }))} /></label>
              <label><input type="checkbox" checked={build.trim} onChange={(e) => setBuild((p) => ({ ...p, trim: e.target.checked }))} /> Trim transparent pixels per frame</label>

              <h3 style={{ marginTop: 16 }}>PREVIEW</h3>
              <div style={{ fontSize: 11, color: "#8f849b" }}>
                Sheet: {buildLayout.sheetW}×{buildLayout.sheetH} · {buildLayout.cols} cols × {buildLayout.rows} rows · Cell: {buildLayout.maxW}×{buildLayout.maxH}
              </div>

              <h3 style={{ marginTop: 16 }}>EXPORT</h3>
              <div className="sprites-row">
                <button className="primary" onClick={() => exportSheet("png")} disabled={!frames.length}>Export PNG</button>
                <button onClick={() => exportSheet("webp")} disabled={!frames.length}>Export WebP</button>
              </div>
            </>
          ) : (
            <>
              <h3>SPRITE SHEET</h3>
              <label>
                Load sheet (PNG, WebP, JPEG, GIF)
                <input
                  ref={sheetInputRef}
                  type="file"
                  accept="image/png,image/webp,image/jpeg,image/gif"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) loadSheet(f); e.currentTarget.value = ""; }}
                />
              </label>
              <div
                ref={sheetDropZoneRef}
                className="drop-zone"
                onDragOver={handleSheetDragOver}
                onDragLeave={handleSheetDragLeave}
                onDrop={handleSheetDrop}
                tabIndex={0}
                role="button"
                aria-label="Drop zone for sprite sheet"
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sheetInputRef.current?.click(); } }}
              >
                {sheetImg ? `Loaded: ${sheetImg.width}×${sheetImg.height}` : "Drop sheet here or click to browse"}
              </div>

              <h3 style={{ marginTop: 16 }}>EXTRACTION GRID</h3>
              <div className="sprites-row">
                <label style={{ flex: 1 }}>Frame Width<input type="number" min={1} max={2048} value={extract.frameWidth} onChange={(e) => setExtract((p) => ({ ...p, frameWidth: clamp(+e.target.value || 1, 1, 2048) }))} /></label>
                <label style={{ flex: 1 }}>Frame Height<input type="number" min={1} max={2048} value={extract.frameHeight} onChange={(e) => setExtract((p) => ({ ...p, frameHeight: clamp(+e.target.value || 1, 1, 2048) }))} /></label>
              </div>
              <div className="sprites-row">
                <label style={{ flex: 1 }}>Columns (0 = auto)<input type="number" min={0} max={128} value={extract.columns} onChange={(e) => setExtract((p) => ({ ...p, columns: clamp(+e.target.value || 0, 0, 128) }))} /></label>
                <label style={{ flex: 1 }}>Rows (0 = auto)<input type="number" min={0} max={128} value={extract.rows} onChange={(e) => setExtract((p) => ({ ...p, rows: clamp(+e.target.value || 0, 0, 128) }))} /></label>
              </div>
              <label>Spacing X <input type="range" min={0} max={64} value={extract.spacingX} onChange={(e) => setExtract((p) => ({ ...p, spacingX: +e.target.value }))} />{extract.spacingX}px</label>
              <label>Spacing Y <input type="range" min={0} max={64} value={extract.spacingY} onChange={(e) => setExtract((p) => ({ ...p, spacingY: +e.target.value }))} />{extract.spacingY}px</label>
              <label>Offset X <input type="range" min={0} max={512} value={extract.offsetX} onChange={(e) => setExtract((p) => ({ ...p, offsetX: +e.target.value }))} />{extract.offsetX}px</label>
              <label>Offset Y <input type="range" min={0} max={512} value={extract.offsetY} onChange={(e) => setExtract((p) => ({ ...p, offsetY: +e.target.value }))} />{extract.offsetY}px</label>
              <label>Max Frames <input type="number" min={1} max={10000} value={extract.maxFrames} onChange={(e) => setExtract((p) => ({ ...p, maxFrames: clamp(+e.target.value || 1, 1, 10000) }))} /></label>

              <h3 style={{ marginTop: 16 }}>PREVIEW</h3>
              <div style={{ fontSize: 11, color: "#8f849b" }}>
                {sheetImg ? `${sheetImg.width}×${sheetImg.height} · Grid: ${extractLayout.cols}×${extractLayout.rows} = ${extractLayout.total} frames` : "Load a sheet to preview"}
              </div>

              <h3 style={{ marginTop: 16 }}>EXTRACTED FRAMES</h3>
              <div className="frames-strip" role="list" aria-label="Extracted frames">
                {extractedFrames.map((frame, i) => (
                  <div key={i} className="frame-thumb" role="listitem" onClick={() => exportFrame(i)} style={{ cursor: "pointer" }}>
                    <img src={frame.src} alt={`Frame ${i + 1}`} />
                    <div className="frame-thumb-name">{i + 1}</div>
                  </div>
                ))}
                {!extractedFrames.length && !sheetImg && <div style={{ color: "#8f849b", fontSize: 11, padding: 8, width: "100%", textAlign: "center" }}>Load a sheet and adjust grid to extract frames</div>}
                {!extractedFrames.length && sheetImg && <div style={{ color: "#8f849b", fontSize: 11, padding: 8, width: "100%", textAlign: "center" }}>Adjust grid settings to extract frames</div>}
              </div>

              <h3 style={{ marginTop: 16 }}>EXPORT</h3>
              <div className="sprites-row">
                <button className="primary" onClick={exportAllFrames} disabled={!extractedFrames.length}>Download All ({extractedFrames.length})</button>
              </div>
              <div style={{ fontSize: 11, color: "#8f849b" }}>Click a thumbnail to download that frame; or use Download All.</div>
            </>
          )}

          <h3 style={{ marginTop: 16 }}>PROJECT</h3>
          <input ref={projectInputRef} type="file" accept=".wickedproject,.json,application/json" style={{ display: "none" }} onChange={(e) => { openProject(e.target.files?.[0]); e.currentTarget.value = ""; }} />
          <div className="sprites-row"><button onClick={saveProject}>Save Project</button><button onClick={() => projectInputRef.current?.click()}>Open Project</button></div>
          <p className="sprites-status" aria-live="polite">{status}</p>
        </aside>

        <section className="sprites-stage">
          <div className="sprites-stage-head">
            <span>{mode === "build" ? "SHEET PREVIEW" : "SHEET WITH GRID OVERLAY"}</span>
            <span>
              {mode === "build"
                ? `${buildLayout.sheetW}×${buildLayout.sheetH}`
                : sheetImg
                ? `${sheetImg.width}×${sheetImg.height}`
                : "—"}
            </span>
          </div>
          <div className="sprites-canvas-wrap">
            {mode === "build" ? (
              <canvas ref={canvasRef} className="preview-sheet" aria-label="Sprite sheet preview" />
            ) : (
              <canvas ref={sheetCanvasRef} aria-label="Sprite sheet with extraction grid overlay" />
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}