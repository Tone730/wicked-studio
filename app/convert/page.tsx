"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import AppShell from "../../components/AppShell";
import { markOnboarding } from "../../components/OnboardingChecklist";
import {
  addRecentProject,
  inferProjectHref,
  queuePendingProject,
  type RecentProject,
} from "../../lib/studioStorage";
import { usePendingProject } from "../../lib/usePendingProject";
import "./convert.css";

type ConvertFormat = "image/png" | "image/jpeg" | "image/webp";
type FitMode = "contain" | "cover" | "stretch";
type ItemStatus = "ready" | "converted" | "failed";

type Settings = {
  format: ConvertFormat;
  quality: number;
  maxWidth: number;
  maxHeight: number;
  fit: FitMode;
  background: string;
  prefix: string;
};

type DecodedImage = {
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  close: () => void;
};

type SourceItem = {
  id: string;
  name: string;
  dataUrl: string;
  decoded: DecodedImage;
  status: ItemStatus;
  error: string;
};

type OutputResult = {
  id: string;
  name: string;
  blob: Blob;
  url: string;
  size: number;
  expired: boolean;
};

type ProjectFile = { name: string; dataUrl: string };

type ConvertProject = {
  format: "wicked-convert-project";
  version: 1;
  settings: Settings;
  files: ProjectFile[];
};

type Size = { width: number; height: number };

const MAX_SIDE = 8192;
const PREVIEW_MAX_SIDE = 1400;
const RECENT_CHAR_BUDGET = 600_000;
const RECENT_MAX_FILES = 12;
const DOWNLOAD_TTL_MS = 30_000;

const ACCEPTED_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const FORMATS: ConvertFormat[] = ["image/png", "image/jpeg", "image/webp"];
const FITS: FitMode[] = ["contain", "cover", "stretch"];
const EXTENSIONS: Record<ConvertFormat, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};
const FORMAT_LABELS: Record<ConvertFormat, string> = {
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "image/webp": "WebP",
};

const DEFAULT_SETTINGS: Settings = {
  format: "image/png",
  quality: 0.9,
  maxWidth: 0,
  maxHeight: 0,
  fit: "contain",
  background: "#ffffff",
  prefix: "",
};

function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function assertSafeDimensions(width: number, height: number): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new Error("The image has invalid dimensions.");
  }
  if (width > MAX_SIDE || height > MAX_SIDE) {
    throw new Error(`${width}×${height} exceeds the ${MAX_SIDE}×${MAX_SIDE} pixel limit.`);
  }
}

function loadViaImage(src: string): Promise<DecodedImage> {
  return new Promise<DecodedImage>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        close: () => {
          img.onload = null;
          img.onerror = null;
        },
      });
    };
    img.onerror = () => reject(new Error("This image could not be decoded."));
    img.src = src;
  });
}

async function decodeBlob(blob: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      // Older browsers and some codecs need the HTMLImageElement fallback.
    }
  }
  const url = URL.createObjectURL(blob);
  let released = false;
  try {
    const decoded = await loadViaImage(url);
    return {
      ...decoded,
      close: () => {
        decoded.close();
        if (!released) {
          released = true;
          URL.revokeObjectURL(url);
        }
      },
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function readDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(new Error("Could not read image data."));
    reader.readAsDataURL(blob);
  });
}

function readText(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(new Error("Could not read the project file."));
    reader.readAsText(blob);
  });
}

function isAcceptedFile(file: File): boolean {
  const type = file.type.toLowerCase();
  if (ACCEPTED_TYPES.has(type)) return true;
  // Some browsers leave the MIME type empty for files dropped from disk.
  return !type && /\.(png|jpe?g|webp|gif)$/i.test(file.name);
}

function readBound(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return clamp(Math.round(value), 0, MAX_SIDE);
}

function normalizeSettings(value: unknown): Settings {
  const record = isRecord(value) ? value : {};
  const format = FORMATS.includes(record.format as ConvertFormat)
    ? (record.format as ConvertFormat)
    : DEFAULT_SETTINGS.format;
  const fit = FITS.includes(record.fit as FitMode) ? (record.fit as FitMode) : DEFAULT_SETTINGS.fit;
  const quality =
    typeof record.quality === "number" && Number.isFinite(record.quality)
      ? clamp(record.quality, 0.1, 1)
      : DEFAULT_SETTINGS.quality;
  const background =
    typeof record.background === "string" && /^#[0-9a-f]{6}$/i.test(record.background)
      ? record.background
      : DEFAULT_SETTINGS.background;
  const prefix = typeof record.prefix === "string" ? record.prefix.slice(0, 60) : "";

  return {
    format,
    quality,
    fit,
    background,
    prefix,
    maxWidth: readBound(record.maxWidth),
    maxHeight: readBound(record.maxHeight),
  };
}

function parseProject(value: unknown): ConvertProject | null {
  if (
    !isRecord(value) ||
    value.format !== "wicked-convert-project" ||
    value.version !== 1 ||
    !Array.isArray(value.files)
  ) {
    return null;
  }
  const files: ProjectFile[] = [];
  for (const raw of value.files) {
    if (!isRecord(raw) || typeof raw.name !== "string" || typeof raw.dataUrl !== "string") continue;
    if (!/^data:image\/(png|jpeg|webp|gif);base64,/i.test(raw.dataUrl)) continue;
    files.push({ name: raw.name.slice(0, 180) || "image", dataUrl: raw.dataUrl });
  }
  if (!files.length) return null;
  return {
    format: "wicked-convert-project",
    version: 1,
    settings: normalizeSettings(value.settings),
    files,
  };
}

function capProjectData(project: ConvertProject): ConvertProject | undefined {
  const files: ProjectFile[] = [];
  let used = 0;
  for (const file of project.files) {
    if (files.length >= RECENT_MAX_FILES || used + file.dataUrl.length > RECENT_CHAR_BUDGET) break;
    files.push(file);
    used += file.dataUrl.length;
  }
  return files.length ? { ...project, files } : undefined;
}

function supportsMime(format: ConvertFormat): boolean {
  if (typeof document === "undefined") return false;
  try {
    const probe = document.createElement("canvas");
    probe.width = 1;
    probe.height = 1;
    return probe.toDataURL(format).startsWith(`data:${format};`);
  } catch {
    return false;
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: ConvertFormat,
  quality: number,
): Promise<Blob | null> {
  return new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    } catch {
      resolve(null);
    }
  });
}

function computeOutputSize(sourceWidth: number, sourceHeight: number, settings: Settings): Size {
  const boundWidth = clamp(Math.round(settings.maxWidth), 0, MAX_SIDE);
  const boundHeight = clamp(Math.round(settings.maxHeight), 0, MAX_SIDE);

  if (settings.fit === "cover") {
    if (boundWidth > 0 && boundHeight > 0) return { width: boundWidth, height: boundHeight };
    if (boundWidth > 0) {
      return {
        width: boundWidth,
        height: clamp(Math.round((sourceHeight * boundWidth) / sourceWidth), 1, MAX_SIDE),
      };
    }
    if (boundHeight > 0) {
      return {
        width: clamp(Math.round((sourceWidth * boundHeight) / sourceHeight), 1, MAX_SIDE),
        height: boundHeight,
      };
    }
    return { width: sourceWidth, height: sourceHeight };
  }

  if (settings.fit === "stretch") {
    return {
      width: boundWidth > 0 ? boundWidth : sourceWidth,
      height: boundHeight > 0 ? boundHeight : sourceHeight,
    };
  }

  const scaleX = boundWidth > 0 ? boundWidth / sourceWidth : Number.POSITIVE_INFINITY;
  const scaleY = boundHeight > 0 ? boundHeight / sourceHeight : Number.POSITIVE_INFINITY;
  const scale = Math.min(scaleX, scaleY);
  if (!Number.isFinite(scale)) return { width: sourceWidth, height: sourceHeight };
  return {
    width: clamp(Math.round(sourceWidth * scale), 1, MAX_SIDE),
    height: clamp(Math.round(sourceHeight * scale), 1, MAX_SIDE),
  };
}

function drawComposition(
  ctx: CanvasRenderingContext2D,
  decoded: DecodedImage,
  width: number,
  height: number,
  settings: Settings,
): void {
  // JPEG has no alpha channel, so flatten transparency onto the chosen color.
  if (settings.format === "image/jpeg") {
    ctx.fillStyle = /^#[0-9a-f]{6}$/i.test(settings.background) ? settings.background : "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }

  const sourceWidth = decoded.width;
  const sourceHeight = decoded.height;
  if (settings.fit === "stretch") {
    ctx.drawImage(decoded.source, 0, 0, sourceWidth, sourceHeight, 0, 0, width, height);
    return;
  }

  const scale =
    settings.fit === "contain"
      ? Math.min(width / sourceWidth, height / sourceHeight)
      : Math.max(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  ctx.drawImage(
    decoded.source,
    (width - drawWidth) / 2,
    (height - drawHeight) / 2,
    drawWidth,
    drawHeight,
  );
}

function safePrefix(value: string): string {
  return value.replace(/[\\/:*?"<>|\r\n\t]+/g, "-").trim().slice(0, 60);
}

function outputName(name: string, settings: Settings): string {
  const stem = name.replace(/\.[^.]+$/, "") || "image";
  const prefix = safePrefix(settings.prefix);
  return `${prefix ? `${prefix}_` : ""}${stem}.${EXTENSIONS[settings.format]}`;
}

export default function ConvertPage() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [items, setItems] = useState<SourceItem[]>([]);
  const [outputs, setOutputs] = useState<OutputResult[]>([]);
  const [selected, setSelected] = useState(-1);
  const [status, setStatus] = useState(
    "Add images to begin. Conversion, preview and project files all stay in this browser.",
  );
  const [converting, setConverting] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const itemsRef = useRef<SourceItem[]>([]);
  const urlsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<Map<string, number>>(new Map());
  const dragDepthRef = useRef(0);
  itemsRef.current = items;

  const releaseUrl = useCallback((url: string): boolean => {
    const timer = timersRef.current.get(url);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(url);
    }
    if (!urlsRef.current.delete(url)) return false;
    URL.revokeObjectURL(url);
    return true;
  }, []);

  const scheduleUrlExpiry = useCallback((url: string, onExpire?: () => void): void => {
    const timer = window.setTimeout(() => {
      timersRef.current.delete(url);
      if (urlsRef.current.delete(url)) URL.revokeObjectURL(url);
      onExpire?.();
    }, DOWNLOAD_TTL_MS);
    timersRef.current.set(url, timer);
  }, []);

  const clearOutputs = useCallback((): void => {
    for (const url of Array.from(urlsRef.current)) releaseUrl(url);
    setOutputs([]);
  }, [releaseUrl]);

  useEffect(() => {
    return () => {
      for (const timer of timersRef.current.values()) window.clearTimeout(timer);
      timersRef.current.clear();
      for (const url of Array.from(urlsRef.current)) URL.revokeObjectURL(url);
      urlsRef.current.clear();
      for (const item of itemsRef.current) item.decoded.close();
    };
  }, []);

  const applyProjectData = useCallback(
    async (data: unknown): Promise<boolean> => {
      const project = parseProject(data);
      if (!project) {
        const href = inferProjectHref(data);
        setStatus(
          href && href !== "/convert"
            ? `That project belongs to ${href}. Open it from that workspace instead.`
            : "That file is not an Image Converter project (expected wicked-convert-project version 1).",
        );
        return false;
      }

      setStatus(`Opening ${project.files.length} image${project.files.length === 1 ? "" : "s"}…`);
      const restored: SourceItem[] = [];
      let skipped = 0;
      let firstError = "";
      for (const file of project.files) {
        let decoded: DecodedImage | null = null;
        try {
          decoded = await loadViaImage(file.dataUrl);
          const ready = decoded;
          assertSafeDimensions(ready.width, ready.height);
          restored.push({
            id: uid(),
            name: file.name,
            dataUrl: file.dataUrl,
            decoded: ready,
            status: "ready",
            error: "",
          });
        } catch (error) {
          decoded?.close();
          skipped += 1;
          if (!firstError) firstError = errorMessage(error);
        }
      }

      if (!restored.length) {
        setStatus(`No readable images in that project${firstError ? ` (${firstError})` : ""}.`);
        return false;
      }

      for (const item of itemsRef.current) item.decoded.close();
      clearOutputs();
      setSettings(project.settings);
      setItems(restored);
      setSelected(0);
      setStatus(
        `Opened ${restored.length} image${restored.length === 1 ? "" : "s"}${
          skipped ? ` · ${skipped} unreadable source${skipped === 1 ? "" : "s"} skipped` : ""
        }. Convert again for these settings.`,
      );
      return true;
    },
    [clearOutputs],
  );

  usePendingProject("/convert", applyProjectData);

  const addFiles = async (files: FileList | File[]): Promise<void> => {
    const all = Array.from(files);
    if (!all.length) {
      setStatus("No files were selected.");
      return;
    }
    const accepted = all.filter(isAcceptedFile);
    const rejected = all.length - accepted.length;
    if (!accepted.length) {
      setStatus(
        `No supported images found. Use PNG, JPEG, WebP or GIF${
          rejected ? ` · ${rejected} file${rejected === 1 ? "" : "s"} skipped` : ""
        }.`,
      );
      return;
    }

    let added = 0;
    let failed = 0;
    const notes: string[] = [];
    for (const file of accepted) {
      let decoded: DecodedImage | null = null;
      try {
        decoded = await decodeBlob(file);
        const ready = decoded;
        assertSafeDimensions(ready.width, ready.height);
        const dataUrl = await readDataUrl(file).catch(() => "");
        setItems((previous) => [
          ...previous,
          {
            id: uid(),
            name: file.name || "image",
            dataUrl,
            decoded: ready,
            status: "ready",
            error: "",
          },
        ]);
        added += 1;
      } catch (error) {
        decoded?.close();
        failed += 1;
        if (notes.length < 3) notes.push(`${file.name}: ${errorMessage(error)}`);
      }
    }

    if (added > 0) setSelected((previous) => (previous >= 0 ? previous : 0));
    const parts = [`Added ${added} image${added === 1 ? "" : "s"}`];
    if (rejected) parts.push(`${rejected} unsupported file${rejected === 1 ? "" : "s"} skipped`);
    if (failed) parts.push(`${failed} could not be decoded`);
    if (notes.length) parts.push(notes.join(" "));
    setStatus(`${parts.join(" · ")}.`);
  };

  const onFilesChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const files = event.target.files;
    event.target.value = "";
    if (files) void addFiles(files);
  };

  const onProjectChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    void (async () => {
      setStatus(`Opening ${file.name}…`);
      try {
        const text = await readText(file);
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          setStatus("That project file is not valid JSON.");
          return;
        }
        await applyProjectData(parsed);
      } catch (error) {
        setStatus(`Could not open project: ${errorMessage(error)}`);
      }
    })();
  };

  const onDragEnter = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragOver(true);
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setDragOver(true);
  };

  const onDragLeave = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragOver(false);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragOver(false);
    if (event.dataTransfer.files.length) void addFiles(event.dataTransfer.files);
  };

  const removeItem = (id: string): void => {
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) return;
    const item = items[index];
    const output = outputs.find((entry) => entry.id === id);
    if (output) releaseUrl(output.url);
    item.decoded.close();
    setOutputs((previous) => previous.filter((entry) => entry.id !== id));
    setItems((previous) => previous.filter((entry) => entry.id !== id));
    setSelected((previous) => {
      if (previous > index) return previous - 1;
      if (previous === index) return Math.min(index, items.length - 2);
      return previous;
    });
    setStatus(`Removed ${item.name}.`);
  };

  const clearQueue = (): void => {
    if (!items.length) return;
    for (const item of items) item.decoded.close();
    clearOutputs();
    setItems([]);
    setSelected(-1);
    setStatus("Queue cleared.");
  };

  const convertAll = async (): Promise<void> => {
    if (!items.length || converting) return;
    const format = settings.format;
    if (format !== "image/png" && !supportsMime(format)) {
      setStatus(
        `${FORMAT_LABELS[format]} encoding is not available in this browser. Choose PNG or JPEG, or keep the existing download links.`,
      );
      return;
    }

    setConverting(true);
    clearOutputs();
    const errors: Record<string, string> = {};
    const prepared: OutputResult[] = [];
    let failed = 0;

    for (const item of items) {
      try {
        const size = computeOutputSize(item.decoded.width, item.decoded.height, settings);
        const canvas = document.createElement("canvas");
        canvas.width = size.width;
        canvas.height = size.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas 2D context is unavailable.");
        drawComposition(ctx, item.decoded, size.width, size.height, settings);

        const blob = await canvasToBlob(canvas, format, settings.quality);
        if (!blob || blob.size === 0) throw new Error("Canvas did not produce an image.");
        if (blob.type !== format) {
          throw new Error(`${FORMAT_LABELS[format]} encoding is not supported by this browser.`);
        }

        const url = URL.createObjectURL(blob);
        urlsRef.current.add(url);
        prepared.push({
          id: item.id,
          name: outputName(item.name, settings),
          blob,
          url,
          size: blob.size,
          expired: false,
        });
      } catch (error) {
        failed += 1;
        errors[item.id] = errorMessage(error);
      }
    }

    // Start the 30-second clock only once every result is prepared, so a long
    // queue cannot expire links before they reach the UI.
    for (const output of prepared) {
      const id = output.id;
      const url = output.url;
      scheduleUrlExpiry(url, () => {
        setOutputs((previous) =>
          previous.map((entry) =>
            entry.id === id && entry.url === url ? { ...entry, expired: true } : entry,
          ),
        );
        setItems((previous) =>
          previous.map((entry) =>
            entry.id === id && entry.status === "converted"
              ? { ...entry, status: "ready", error: "Download link expired; convert again." }
              : entry,
          ),
        );
      });
    }
    setOutputs(prepared);
    setItems((previous) =>
      previous.map((item) => {
        const ok = prepared.some((entry) => entry.id === item.id);
        return ok
          ? { ...item, status: "converted" as ItemStatus, error: "" }
          : {
              ...item,
              status: "failed" as ItemStatus,
              error: errors[item.id] ?? "Conversion failed.",
            };
      }),
    );
    const firstError = Object.values(errors)[0];
    const detail = failed ? ` · ${failed} failed${firstError ? `: ${firstError}` : ""}` : "";
    setStatus(
      `Converted ${prepared.length} of ${items.length} image${items.length === 1 ? "" : "s"} to ${
        FORMAT_LABELS[format]
      }${detail}. Download links expire after 30 seconds.`,
    );
    setConverting(false);
  };

  const clickDownload = (url: string, name: string): void => {
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const downloadOne = (output: OutputResult): void => {
    if (output.expired || !urlsRef.current.has(output.url)) {
      setStatus("That download link has expired. Run Convert all again.");
      return;
    }
    clickDownload(output.url, output.name);
    setStatus(`Started download: ${output.name}.`);
  };

  const downloadAll = async (): Promise<void> => {
    const ready = outputs.filter((output) => !output.expired && urlsRef.current.has(output.url));
    if (!ready.length) {
      setStatus("No active downloads. Convert images first.");
      return;
    }
    let started = 0;
    for (const output of ready) {
      if (!urlsRef.current.has(output.url)) continue;
      clickDownload(output.url, output.name);
      started += 1;
      await new Promise<void>((resolve) => window.setTimeout(resolve, 160));
    }
    setStatus(
      `Started ${started} separate download${started === 1 ? "" : "s"}. Each file downloads on its own — no ZIP was created. Allow multiple downloads if your browser asks.`,
    );
  };

  const saveProject = (): void => {
    if (!items.length) {
      setStatus("Add images before saving a project.");
      return;
    }
    const files: ProjectFile[] = items
      .filter((item) => /^data:image\//i.test(item.dataUrl))
      .map((item) => ({ name: item.name, dataUrl: item.dataUrl }));
    if (!files.length) {
      setStatus("Source data is unavailable for these images, so a portable project cannot be saved.");
      return;
    }

    const project: ConvertProject = {
      format: "wicked-convert-project",
      version: 1,
      settings,
      files,
    };
    const blob = new Blob([JSON.stringify(project)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    urlsRef.current.add(url);
    scheduleUrlExpiry(url);
    clickDownload(url, "wicked-convert-project.wickedproject");

    const recentData = capProjectData(project);
    const recent = addRecentProject({
      id: "convert-project",
      name: "Image conversion",
      href: "/convert",
      kind: "convert-project",
      data: recentData,
    });
    queuePendingProject(recent);
    markOnboarding("save");

    const kept = recentData?.files.length ?? 0;
    const omitted = files.length - kept;
    setStatus(
      `Portable project saved with ${files.length} source image${files.length === 1 ? "" : "s"}. Recent list stores ${kept}${
        recentData
          ? omitted
            ? ` (storage cap omitted ${omitted})`
            : ""
          : " (link only, storage cap)"
      }.`,
    );
  };

  const selectedItem = selected >= 0 && selected < items.length ? items[selected] : null;
  const previewSize = useMemo(
    () =>
      selectedItem
        ? computeOutputSize(selectedItem.decoded.width, selectedItem.decoded.height, settings)
        : null,
    [selectedItem, settings],
  );
  const activeOutputs = outputs.filter((output) => !output.expired && urlsRef.current.has(output.url));

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    if (!selectedItem || !previewSize) {
      canvas.width = 1;
      canvas.height = 1;
      return;
    }
    const scale = Math.min(1, PREVIEW_MAX_SIDE / Math.max(previewSize.width, previewSize.height));
    const width = Math.max(1, Math.round(previewSize.width * scale));
    const height = Math.max(1, Math.round(previewSize.height * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    drawComposition(ctx, selectedItem.decoded, width, height, settings);
  }, [selectedItem, previewSize, settings]);

  return (
    <AppShell
      title="Image Converter"
      className="convert-shell"
      badge={<span className="convert-badge">Local · Canvas</span>}
      footer="Images are decoded and converted in this browser. No upload, account or extra packages."
    >
      <div className="convert-page">
        <div className="convert-intro">
          <h1>Image Converter</h1>
          <p>
            Reformat, resize and reframe a queue of images. Choose a fit mode, tune the output, then
            download each result separately. Everything runs locally with the Canvas API.
          </p>
        </div>

        <div className="convert-toolbar" role="group" aria-label="Converter actions">
          <button type="button" onClick={() => fileInputRef.current?.click()}>
            Add images
          </button>
          <button
            type="button"
            className="convert-primary"
            onClick={() => void convertAll()}
            disabled={!items.length || converting}
          >
            {converting ? "Converting…" : "Convert all"}
          </button>
          <button
            type="button"
            onClick={() => void downloadAll()}
            disabled={activeOutputs.length === 0}
          >
            Download all
          </button>
          <button type="button" onClick={saveProject} disabled={!items.length}>
            Save project
          </button>
          <button type="button" onClick={() => projectInputRef.current?.click()}>
            Open project
          </button>
          <button type="button" onClick={clearQueue} disabled={!items.length}>
            Clear queue
          </button>
          <input
            ref={fileInputRef}
            className="convert-hidden-input"
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            multiple
            onChange={onFilesChange}
            aria-label="Choose source images"
          />
          <input
            ref={projectInputRef}
            className="convert-hidden-input"
            type="file"
            accept="application/json,.json,.wickedproject"
            onChange={onProjectChange}
            aria-label="Choose a saved image conversion project"
          />
        </div>

        <p className="convert-status" role="status" aria-live="polite">
          {status}
        </p>

        <div className="convert-layout">
          <section className="convert-panel convert-settings" aria-labelledby="convert-settings-title">
            <h2 id="convert-settings-title">Conversion settings</h2>

            <div className="convert-field">
              <label htmlFor="convert-format">Target format</label>
              <select
                id="convert-format"
                value={settings.format}
                onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                  setSettings((previous) => ({
                    ...previous,
                    format: event.target.value as ConvertFormat,
                  }))
                }
              >
                <option value="image/png">PNG</option>
                <option value="image/jpeg">JPEG</option>
                <option value="image/webp">WebP</option>
              </select>
            </div>

            <div className="convert-field">
              <label htmlFor="convert-quality">Quality (JPEG / WebP)</label>
              <div className="convert-range-row">
                <input
                  id="convert-quality"
                  type="range"
                  min={10}
                  max={100}
                  step={1}
                  value={Math.round(settings.quality * 100)}
                  disabled={settings.format === "image/png"}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    setSettings((previous) => ({
                      ...previous,
                      quality: clamp(Number(event.target.value) / 100, 0.1, 1),
                    }))
                  }
                />
                <output className="convert-range-value" htmlFor="convert-quality">
                  {Math.round(settings.quality * 100)}%
                </output>
              </div>
              <span className="convert-hint">PNG is lossless, so quality does not apply.</span>
            </div>

            <div className="convert-grid-2">
              <div className="convert-field">
                <label htmlFor="convert-max-width">Max width (px)</label>
                <input
                  id="convert-max-width"
                  type="number"
                  min={0}
                  max={MAX_SIDE}
                  step={1}
                  value={settings.maxWidth}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    setSettings((previous) => ({
                      ...previous,
                      maxWidth: readBound(Number(event.target.value)),
                    }))
                  }
                />
              </div>
              <div className="convert-field">
                <label htmlFor="convert-max-height">Max height (px)</label>
                <input
                  id="convert-max-height"
                  type="number"
                  min={0}
                  max={MAX_SIDE}
                  step={1}
                  value={settings.maxHeight}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    setSettings((previous) => ({
                      ...previous,
                      maxHeight: readBound(Number(event.target.value)),
                    }))
                  }
                />
              </div>
            </div>
            <p className="convert-hint convert-hint--bounds">
              0 keeps the source size. A set bound larger than the source is an explicit request to upscale.
            </p>

            <div className="convert-field">
              <label htmlFor="convert-fit">Fit mode</label>
              <select
                id="convert-fit"
                value={settings.fit}
                onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                  setSettings((previous) => ({
                    ...previous,
                    fit: event.target.value as FitMode,
                  }))
                }
              >
                <option value="contain">Contain · keep aspect ratio</option>
                <option value="cover">Cover · centered crop</option>
                <option value="stretch">Stretch · ignore aspect ratio</option>
              </select>
            </div>

            <div className="convert-field">
              <label htmlFor="convert-background">Background color (JPEG flattening)</label>
              <input
                id="convert-background"
                type="color"
                value={settings.background}
                disabled={settings.format !== "image/jpeg"}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  setSettings((previous) => ({ ...previous, background: event.target.value }))
                }
              />
              <span className="convert-hint">Fills transparent areas only when exporting JPEG.</span>
            </div>

            <div className="convert-field">
              <label htmlFor="convert-prefix">Filename prefix</label>
              <input
                id="convert-prefix"
                type="text"
                maxLength={60}
                placeholder="e.g. product_"
                value={settings.prefix}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  setSettings((previous) => ({ ...previous, prefix: event.target.value }))
                }
              />
              <span className="convert-hint">Prepended to each downloaded filename.</span>
            </div>
          </section>

          <section className="convert-stage" aria-labelledby="convert-preview-title">
            <h2 id="convert-preview-title">Preview &amp; queue</h2>

            <div
              className={`convert-dropzone${dragOver ? " is-dragover" : ""}`}
              onDragEnter={onDragEnter}
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
              role="region"
              aria-label="Image drop zone"
            >
              <strong>Drop images here</strong>
              <span>PNG, JPEG, WebP and GIF · up to {MAX_SIDE} px per side</span>
            </div>

            <div className="convert-preview-frame" data-fit={settings.fit}>
              <canvas
                ref={previewRef}
                className={`convert-preview-canvas${
                  selectedItem ? "" : " convert-preview-canvas--hidden"
                }`}
                role="img"
                aria-label={
                  selectedItem
                    ? `Live output preview for ${selectedItem.name}`
                    : "Live output preview, no image selected"
                }
              />
              {!selectedItem && (
                <p className="convert-preview-empty">Add images to see a live preview.</p>
              )}
            </div>

            <div className="convert-preview-meta">
              {selectedItem && previewSize ? (
                <>
                  <span>
                    Source <b>{selectedItem.decoded.width}×{selectedItem.decoded.height}</b>
                  </span>
                  <span>
                    Output <b>{previewSize.width}×{previewSize.height}</b>
                  </span>
                  <span>
                    Format <b>{FORMAT_LABELS[settings.format]}</b>
                  </span>
                  <span>
                    Fit <b>{settings.fit}</b>
                  </span>
                </>
              ) : (
                <span>No image selected.</span>
              )}
            </div>

            <div className="convert-queue">
              <h3>Queue ({items.length})</h3>
              {items.length === 0 ? (
                <p className="convert-hint">Use Add images or drop files into the zone above.</p>
              ) : (
                <ul className="convert-file-list">
                  {items.map((item, index) => {
                    const output = outputs.find((entry) => entry.id === item.id);
                    const statusClass =
                      item.status === "failed"
                        ? "convert-error"
                        : item.status === "converted"
                          ? "convert-ok"
                          : "";
                    return (
                      <li
                        key={item.id}
                        className={`convert-file${selected === index ? " is-selected" : ""}`}
                      >
                        <div className="convert-file-main">
                          <button
                            type="button"
                            className="convert-file-name"
                            onClick={() => setSelected(index)}
                            aria-label={`Preview ${item.name}`}
                            aria-current={selected === index ? "true" : undefined}
                          >
                            {item.name}
                          </button>
                          <span className="convert-file-meta">
                            {item.decoded.width}×{item.decoded.height} ·{" "}
                            <span className={statusClass}>
                              {output?.expired ? "link expired" : item.status}
                            </span>
                            {output && !output.expired
                              ? ` · ${EXTENSIONS[settings.format].toUpperCase()} ${formatBytes(output.size)}`
                              : ""}
                            {item.error ? ` · ${item.error}` : ""}
                          </span>
                        </div>
                        <div className="convert-file-actions">
                          {output && !output.expired ? (
                            <button
                              type="button"
                              onClick={() => downloadOne(output)}
                              aria-label={`Download ${output.name}`}
                            >
                              Download
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            aria-label={`Remove ${item.name}`}
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
