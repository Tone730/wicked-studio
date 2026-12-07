"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../components/RecentProjectsMenu";
import { markOnboarding } from "../../components/OnboardingChecklist";
import { usePendingProject } from "../../lib/usePendingProject";
import "./collage.css";

type CollageItem = {
  id: string;
  name: string;
  url: string;
  img: HTMLImageElement;
  zoom: number;
  offsetX: number;
  offsetY: number;
};

type Project = {
  format: "wicked-collage-project";
  version: 1;
  columns: number;
  gap: number;
  bg: string;
  rounding: number;
  width: number;
  height: number;
  items: Array<{ name: string; dataUrl: string; zoom: number; offsetX: number; offsetY: number }>;
  selected: number;
};

const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image could not be loaded"));
    img.src = src;
  });
}

export default function CollagePage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const urlsRef = useRef<string[]>([]);
  const [items, setItems] = useState<CollageItem[]>([]);
  const [columns, setColumns] = useState(3);
  const [gap, setGap] = useState(16);
  const [bg, setBg] = useState("#111827");
  const [rounding, setRounding] = useState(16);
  const [width, setWidth] = useState(1200);
  const [height, setHeight] = useState(1200);
  const [selected, setSelected] = useState(0);
  const [status, setStatus] = useState("Add images to start a collage.");

  useEffect(() => {
    return () => { urlsRef.current.forEach((u) => URL.revokeObjectURL(u)); };
  }, []);

  const selectedItem = items[selected];
  const cellLayout = useMemo(() => {
    const cols = clamp(Math.max(1, columns), 1, 8);
    const rows = Math.max(1, Math.ceil(Math.max(items.length, 1) / cols));
    const cellW = Math.max(1, Math.floor((width - gap * (cols + 1)) / cols));
    const cellH = Math.max(1, Math.floor((height - gap * (rows + 1)) / rows));
    return { cols, rows, cellW, cellH };
  }, [columns, gap, width, height, items.length]);

  const renderCollage = (ctx: CanvasRenderingContext2D, activeSelection: number | null, showPlaceholder: boolean) => {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    const { cols, cellW, cellH } = cellLayout;
    items.forEach((item, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = gap + col * (cellW + gap);
      const y = gap + row * (cellH + gap);
      ctx.save();
      roundedRect(ctx, x, y, cellW, cellH, rounding);
      ctx.clip();
      drawCover(ctx, item.img, x, y, cellW, cellH, item.zoom, item.offsetX, item.offsetY);
      ctx.restore();
      if (i === activeSelection) {
        ctx.save();
        ctx.strokeStyle = "#c4b5fd";
        ctx.lineWidth = 4;
        roundedRect(ctx, x, y, cellW, cellH, rounding);
        ctx.stroke();
        ctx.restore();
      }
    });
    if (showPlaceholder && !items.length) {
      ctx.fillStyle = "#bdb1ca";
      ctx.font = "28px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Drop or add images to build a collage", width / 2, height / 2);
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderCollage(ctx, selected, true);
  }, [items, width, height, bg, gap, rounding, selected, cellLayout]);

  async function addFiles(files: FileList | File[]) {
    const imgs = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (!imgs.length) { setStatus("No image files found."); return; }
    const next: CollageItem[] = [];
    let failed = 0;
    for (const file of imgs) {
      const url = URL.createObjectURL(file);
      try {
        const img = await loadImage(url);
        urlsRef.current.push(url);
        next.push({ id: uid(), name: file.name, url, img, zoom: 1, offsetX: 0, offsetY: 0 });
      } catch {
        failed += 1;
        URL.revokeObjectURL(url);
      }
    }
    if (next.length) setItems((prev) => [...prev, ...next]);
    setStatus(`Added ${next.length} image${next.length === 1 ? "" : "s"}${failed ? ` · ${failed} could not be read` : ""}.`);
  }

  function updateSelected(patch: Partial<CollageItem>) {
    setItems((prev) => prev.map((it, i) => (i === selected ? { ...it, ...patch } : it)));
  }

  function moveSelected(dir: -1 | 1) {
    const i = selected;
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    setItems((prev) => {
      if (j < 0 || j >= prev.length) return prev;
      const copy = [...prev];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
    setSelected(j);
  }

  function removeSelected() {
    const removed = items[selected];
    if (!removed) return;
    if (removed.url.startsWith("blob:")) {
      URL.revokeObjectURL(removed.url);
      urlsRef.current = urlsRef.current.filter((u) => u !== removed.url);
    }
    setItems((prev) => prev.filter((_, i) => i !== selected));
    setSelected((s) => Math.max(0, Math.min(items.length - 2, s)));
    setStatus("Removed selected image.");
  }

  function shuffle() {
    setItems((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
    setSelected(0);
    setStatus("Collage shuffled.");
  }

  function exportPng() {
    if (!items.length) { setStatus("Add at least one image before exporting."); return; }
    const clean = document.createElement("canvas");
    clean.width = width; clean.height = height;
    const ctx = clean.getContext("2d");
    if (!ctx) { setStatus("Canvas is unavailable."); return; }
    renderCollage(ctx, null, false);
    clean.toBlob((blob) => {
      if (!blob) { setStatus("Export failed."); return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "wicked-collage.png"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      markOnboarding("export");
      setStatus("PNG exported without editor outlines.");
    }, "image/png");
  }

  async function saveProject() {
    try {
      const project: Project = {
        format: "wicked-collage-project", version: 1, columns, gap, bg, rounding, width, height, selected,
        items: await Promise.all(items.map(async (it) => ({
          name: it.name, dataUrl: await toDataUrl(it.img), zoom: it.zoom, offsetX: it.offsetX, offsetY: it.offsetY,
        }))),
      };
      const blob = new Blob([JSON.stringify(project)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = "wicked-collage.wickedproject"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      const recent = addRecentProject({ id: "collage-project", name: "Collage project", href: "/collage", kind: "collage-project", data: project });
      markOnboarding("save");
      setStatus(`Project saved${recent.restorable ? " and remembered in Recent" : " · download only (too large for Recent)"}.`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not save project.");
    }
  }

  async function applyProjectData(data: unknown) {
    try {
      const d = data as Partial<Project>;
      if (d.format !== "wicked-collage-project" || !Array.isArray(d.items)) throw new Error("Not a valid collage project.");
      const next: CollageItem[] = [];
      const num = (value: unknown, fallback: number, min: number, max: number) => {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? clamp(parsed, min, max) : fallback;
      };
      for (const item of d.items) {
        if (typeof item?.dataUrl !== "string" || !item.dataUrl.startsWith("data:image/")) continue;
        const img = await loadImage(item.dataUrl);
        next.push({
          id: uid(), name: item.name || "image", url: item.dataUrl, img,
          zoom: num(item.zoom, 1, 1, 3),
          offsetX: num(item.offsetX, 0, -1, 1),
          offsetY: num(item.offsetY, 0, -1, 1),
        });
      }
      setItems(next);
      setColumns(Math.round(num(d.columns, 3, 1, 8)));
      setGap(num(d.gap, 16, 0, 80));
      setBg(typeof d.bg === "string" && /^#[0-9a-f]{6}$/i.test(d.bg) ? d.bg : "#111827");
      setRounding(num(d.rounding, 16, 0, 80));
      setWidth(Math.round(num(d.width, 1200, 300, 4000)));
      setHeight(Math.round(num(d.height, 1200, 300, 4000)));
      setSelected(Math.round(num(d.selected, 0, 0, Math.max(0, next.length - 1))));
      setStatus(`Project opened with ${next.length} embedded image${next.length === 1 ? "" : "s"}.`);
      return true;
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not open project.");
      return false;
    }
  }

  async function openProject(file?: File) {
    if (!file) return;
    try {
      await applyProjectData(JSON.parse(await file.text()));
    } catch {
      setStatus("That project file could not be read.");
    }
  }

  usePendingProject("/collage", applyProjectData);

  return (
    <AppShell title="COLLAGE STUDIO" className="collage-shell" badge={<span>Local / Canvas</span>}>
      <div className="collage-layout">
        <aside className="collage-panel" aria-label="Collage controls">
          <h3>IMAGES</h3>
          <label>Add images<input type="file" accept="image/*" multiple onChange={(e) => { addFiles(e.target.files || []); e.currentTarget.value = ""; }} /></label>
          <div className="collage-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}>Drop images here</div>
          <div className="collage-row" style={{ marginTop: 10 }}>
            <button onClick={shuffle} disabled={items.length < 2}>Shuffle</button>
            <button onClick={removeSelected} disabled={!selectedItem}>Remove</button>
          </div>
          <div className="collage-row" style={{ marginTop: 8 }}>
            <button onClick={() => moveSelected(-1)} disabled={selected <= 0}>Up</button>
            <button onClick={() => moveSelected(1)} disabled={selected >= items.length - 1}>Down</button>
          </div>
          <div className="collage-list" role="listbox" aria-label="Collage images" style={{ marginTop: 10 }}>
            {items.map((it, i) => (
              <div
                key={it.id}
                className={`collage-item ${i === selected ? "active" : ""}`}
                role="option"
                aria-selected={i === selected}
                tabIndex={i === selected ? 0 : -1}
                onClick={() => setSelected(i)}
                onKeyDown={(e) => {
                  const delta = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
                  if (!delta) return;
                  e.preventDefault();
                  const next = clamp(i + delta, 0, items.length - 1);
                  setSelected(next);
                  const options = e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="option"]');
                  options?.[next]?.focus();
                }}
              >
                <img src={it.url} alt="" />
                <div><b>{it.name}</b><small>Cell {i + 1}</small></div>
              </div>
            ))}
            {!items.length && <div style={{ color: "#8f849b", fontSize: 11, padding: 8 }}>No images yet.</div>}
          </div>

          <h3 style={{ marginTop: 16 }}>LAYOUT</h3>
          <label>Columns <input type="range" min={1} max={8} value={columns} onChange={(e) => setColumns(+e.target.value)} />{columns}</label>
          <label>Gap <input type="range" min={0} max={80} value={gap} onChange={(e) => setGap(+e.target.value)} />{gap}px</label>
          <label>Rounding <input type="range" min={0} max={80} value={rounding} onChange={(e) => setRounding(+e.target.value)} />{rounding}px</label>
          <label>Background <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} /></label>
          <div className="collage-row">
            <label style={{ flex: 1 }}>Width<input type="number" min={300} max={4000} value={width} onChange={(e) => setWidth(clamp(+e.target.value || 1200, 300, 4000))} /></label>
            <label style={{ flex: 1 }}>Height<input type="number" min={300} max={4000} value={height} onChange={(e) => setHeight(clamp(+e.target.value || 1200, 300, 4000))} /></label>
          </div>

          <h3 style={{ marginTop: 16 }}>SELECTED CELL</h3>
          {selectedItem ? (
            <>
              <label>Zoom <input type="range" min={1} max={3} step={0.01} value={selectedItem.zoom} onChange={(e) => updateSelected({ zoom: +e.target.value })} />{selectedItem.zoom.toFixed(2)}x</label>
              <label>Offset X <input type="range" min={-1} max={1} step={0.01} value={selectedItem.offsetX} onChange={(e) => updateSelected({ offsetX: +e.target.value })} /></label>
              <label>Offset Y <input type="range" min={-1} max={1} step={0.01} value={selectedItem.offsetY} onChange={(e) => updateSelected({ offsetY: +e.target.value })} /></label>
            </>
          ) : <p style={{ color: "#8f849b", fontSize: 11 }}>Select an image to adjust crop/zoom.</p>}

          <h3 style={{ marginTop: 16 }}>PROJECT</h3>
          <input ref={projectInput} type="file" accept=".wickedproject,.json,application/json" style={{ display: "none" }} onChange={(e) => { openProject(e.target.files?.[0]); e.currentTarget.value = ""; }} />
          <div className="collage-row"><button onClick={saveProject}>Save Project</button><button onClick={() => projectInput.current?.click()}>Open Project</button></div>
          <div className="collage-row" style={{ marginTop: 8 }}><button className="primary" onClick={exportPng}>Export PNG</button></div>
          <p className="collage-status" aria-live="polite">{status}</p>
        </aside>

        <section className="collage-stage">
          <div className="collage-stage-head"><span>CANVAS PREVIEW</span><span>{width}×{height}</span></div>
          <div className="collage-canvas-wrap">
            <canvas ref={canvasRef} aria-label="Collage canvas preview" />
          </div>
        </section>
      </div>
    </AppShell>
  );
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, zoom: number, ox: number, oy: number) {
  const base = Math.max(w / img.width, h / img.height) * zoom;
  const dw = img.width * base;
  const dh = img.height * base;
  const maxX = Math.max(0, (dw - w) / 2);
  const maxY = Math.max(0, (dh - h) / 2);
  const dx = x + (w - dw) / 2 + ox * maxX;
  const dy = y + (h - dh) / 2 + oy * maxY;
  ctx.drawImage(img, dx, dy, dw, dh);
}

function toDataUrl(img: HTMLImageElement) {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth || img.width;
  c.height = img.naturalHeight || img.height;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(img, 0, 0);
  return c.toDataURL("image/png");
}
