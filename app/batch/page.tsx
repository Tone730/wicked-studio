"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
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
import "./batch.css";

/* ============================================================
   Types
   ============================================================ */

type FitMode = "contain" | "cover" | "stretch";
type RotateMode = "0" | "90" | "180" | "270" | "flipH" | "flipV";
type OutputFormat = "png" | "jpeg" | "webp";
type CropMode = "px" | "percent" | "aspect";
type WatermarkType = "text" | "image";
type WatermarkPosition = "tl" | "tc" | "tr" | "cl" | "cc" | "cr" | "bl" | "bc" | "br";

type OperationType =
  | "resize"
  | "format"
  | "rename"
  | "rotate"
  | "crop"
  | "watermark"
  | "adjust";

interface BaseOperation {
  id: string;
  type: OperationType;
  enabled: boolean;
}

interface ResizeOp extends BaseOperation {
  type: "resize";
  maxWidth: number;
  maxHeight: number;
  fit: FitMode;
  noUpscale: boolean;
}

interface FormatOp extends BaseOperation {
  type: "format";
  format: OutputFormat;
  quality: number;
}

interface RenameOp extends BaseOperation {
  type: "rename";
  prefix: string;
  suffix: string;
  indexPad: number;
  extOverride: string;
}

interface RotateOp extends BaseOperation {
  type: "rotate";
  mode: RotateMode;
}

interface CropOp extends BaseOperation {
  type: "crop";
  mode: CropMode;
  top: number;
  right: number;
  bottom: number;
  left: number;
  aspectW: number;
  aspectH: number;
}

interface WatermarkOp extends BaseOperation {
  type: "watermark";
  kind: WatermarkType;
  text: string;
  fontSize: number;
  fontFamily: string;
  color: string;
  opacity: number;
  position: WatermarkPosition;
  offsetX: number;
  offsetY: number;
  imageDataUrl: string;
  imageScale: number;
}

interface AdjustOp extends BaseOperation {
  type: "adjust";
  brightness: number;
  contrast: number;
  saturation: number;
  blur: number;
}

type Operation =
  | ResizeOp
  | FormatOp
  | RenameOp
  | RotateOp
  | CropOp
  | WatermarkOp
  | AdjustOp;

type ItemStatus = "pending" | "processing" | "done" | "failed";

interface DecodedImage {
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  close: () => void;
}

interface SourceItem {
  id: string;
  name: string;
  dataUrl: string;
  decoded: DecodedImage;
  status: ItemStatus;
  error: string;
}

interface OutputResult {
  id: string;
  name: string;
  blob: Blob;
  url: string;
  size: number;
  expired: boolean;
}

interface ProjectFile {
  name: string;
  dataUrl: string;
}

interface BatchProject {
  format: "wicked-batch-project";
  version: 1;
  pipeline: Operation[];
  files: ProjectFile[];
}

/* ============================================================
   Constants
   ============================================================ */

const MAX_SIDE = 8192;
const PREVIEW_MAX_SIDE = 1600;
const RECENT_CHAR_BUDGET = 800_000;
const RECENT_MAX_FILES = 10;
const DOWNLOAD_TTL_MS = 30_000;

const ACCEPTED_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const OUTPUT_FORMATS: OutputFormat[] = ["png", "jpeg", "webp"];
const FIT_MODES: FitMode[] = ["contain", "cover", "stretch"];
const ROTATE_MODES: RotateMode[] = ["0", "90", "180", "270", "flipH", "flipV"];
const CROP_MODES: CropMode[] = ["px", "percent", "aspect"];
const WATERMARK_TYPES: WatermarkType[] = ["text", "image"];
const WATERMARK_POSITIONS: WatermarkPosition[] = [
  "tl",
  "tc",
  "tr",
  "cl",
  "cc",
  "cr",
  "bl",
  "bc",
  "br",
];
const POSITION_LABELS: Record<WatermarkPosition, string> = {
  tl: "Top Left",
  tc: "Top Center",
  tr: "Top Right",
  cl: "Center Left",
  cc: "Center",
  cr: "Center Right",
  bl: "Bottom Left",
  bc: "Bottom Center",
  br: "Bottom Right",
};

const DEFAULT_PIPELINE: Operation[] = [];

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

function safeFilename(value: string): string {
  return value.replace(/[\\/:*?"<>|\r\n\t]+/g, "-").trim().slice(0, 180);
}

function assertSafeDimensions(width: number, height: number): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new Error("The image has invalid dimensions.");
  }
  if (width > MAX_SIDE || height > MAX_SIDE) {
    throw new Error(`${width}×${height} exceeds the ${MAX_SIDE}×${MAX_SIDE} pixel limit.`);
  }
}

/* ============================================================
   Image loading / decoding
   ============================================================ */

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
      // Fall back to HTMLImageElement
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
  return !type && /\.(png|jpe?g|webp|gif)$/i.test(file.name);
}

/* ============================================================
   Operation parsing / normalization
   ============================================================ */

function readBound(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return clamp(Math.round(value), 0, MAX_SIDE);
}

function readQuality(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0.9;
  return clamp(value, 0.1, 1);
}

function readOpacity(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  return clamp(value, 0, 1);
}

function readInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return clamp(Math.round(value), min, max);
}

function readString(value: unknown, fallback: string, maxLen = 120): string {
  if (typeof value !== "string") return fallback;
  return value.slice(0, maxLen);
}

function readEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  if (typeof value === "string" && allowed.includes(value as T)) return value as T;
  return fallback;
}

function readHexColor(value: unknown, fallback: string): string {
  if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)) return value;
  return fallback;
}

function parseOperation(raw: unknown): Operation | null {
  if (!isRecord(raw)) return null;
  const type = typeof raw.type === "string" ? raw.type : "";
  const enabled = raw.enabled !== false;

  switch (type) {
    case "resize": {
      const fit = readEnum(raw.fit, FIT_MODES, "contain");
      return {
        id: uid(),
        type: "resize",
        enabled,
        maxWidth: readBound(raw.maxWidth),
        maxHeight: readBound(raw.maxHeight),
        fit,
        noUpscale: raw.noUpscale === true,
      };
    }
    case "format": {
      const format = readEnum(raw.format, OUTPUT_FORMATS, "png");
      return {
        id: uid(),
        type: "format",
        enabled,
        format,
        quality: readQuality(raw.quality),
      };
    }
    case "rename": {
      return {
        id: uid(),
        type: "rename",
        enabled,
        prefix: readString(raw.prefix, ""),
        suffix: readString(raw.suffix, ""),
        indexPad: readInt(raw.indexPad, 3, 1, 6),
        extOverride: readString(raw.extOverride, "", 10).toLowerCase(),
      };
    }
    case "rotate": {
      const mode = readEnum(raw.mode, ROTATE_MODES, "0");
      return {
        id: uid(),
        type: "rotate",
        enabled,
        mode,
      };
    }
    case "crop": {
      const mode = readEnum(raw.mode, CROP_MODES, "px");
      return {
        id: uid(),
        type: "crop",
        enabled,
        mode,
        top: readInt(raw.top, 0, 0, 10000),
        right: readInt(raw.right, 0, 0, 10000),
        bottom: readInt(raw.bottom, 0, 0, 10000),
        left: readInt(raw.left, 0, 0, 10000),
        aspectW: readInt(raw.aspectW, 1, 1, 100),
        aspectH: readInt(raw.aspectH, 1, 1, 100),
      };
    }
    case "watermark": {
      const kind = readEnum(raw.kind, WATERMARK_TYPES, "text");
      const position = readEnum(raw.position, WATERMARK_POSITIONS, "br");
      return {
        id: uid(),
        type: "watermark",
        enabled,
        kind,
        text: readString(raw.text, "WICKED STUDIO"),
        fontSize: readInt(raw.fontSize, 24, 8, 200),
        fontFamily: readString(raw.fontFamily, "system-ui, sans-serif", 80),
        color: readHexColor(raw.color, "#ffffff"),
        opacity: readOpacity(raw.opacity),
        position,
        offsetX: readInt(raw.offsetX, 10, 0, 1000),
        offsetY: readInt(raw.offsetY, 10, 0, 1000),
        imageDataUrl: typeof raw.imageDataUrl === "string" ? raw.imageDataUrl : "",
        imageScale: readQuality(raw.imageScale) * 100,
      };
    }
    case "adjust": {
      return {
        id: uid(),
        type: "adjust",
        enabled,
        brightness: readInt(raw.brightness, 0, -100, 100),
        contrast: readInt(raw.contrast, 0, -100, 100),
        saturation: readInt(raw.saturation, 0, -100, 100),
        blur: readInt(raw.blur, 0, 0, 50),
      };
    }
    default:
      return null;
  }
}

function parsePipeline(raw: unknown): Operation[] {
  if (!Array.isArray(raw)) return [];
  const ops: Operation[] = [];
  for (const item of raw) {
    const parsed = parseOperation(item);
    if (parsed) ops.push(parsed);
  }
  return ops;
}

function parseProject(value: unknown): BatchProject | null {
  if (
    !isRecord(value) ||
    value.format !== "wicked-batch-project" ||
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
    format: "wicked-batch-project",
    version: 1,
    pipeline: parsePipeline(value.pipeline),
    files,
  };
}

function capProjectData(project: BatchProject): BatchProject | undefined {
  const files: ProjectFile[] = [];
  let used = 0;
  for (const file of project.files) {
    if (files.length >= RECENT_MAX_FILES || used + file.dataUrl.length > RECENT_CHAR_BUDGET) break;
    files.push(file);
    used += file.dataUrl.length;
  }
  return files.length ? { ...project, files } : undefined;
}

function supportsMime(format: OutputFormat): boolean {
  if (typeof document === "undefined") return false;
  try {
    const probe = document.createElement("canvas");
    probe.width = 1;
    probe.height = 1;
    const mime = format === "jpeg" ? "image/jpeg" : `image/${format}`;
    return probe.toDataURL(mime).startsWith(`data:${mime};`);
  } catch {
    return false;
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: OutputFormat,
  quality: number,
): Promise<Blob | null> {
  return new Promise<Blob | null>((resolve) => {
    try {
      const mime = format === "jpeg" ? "image/jpeg" : `image/${format}`;
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

/* ============================================================
   Pipeline application
   ============================================================ */

function computeResize(
  srcW: number,
  srcH: number,
  op: ResizeOp,
): { width: number; height: number } {
  const boundW = op.maxWidth > 0 ? op.maxWidth : srcW;
  const boundH = op.maxHeight > 0 ? op.maxHeight : srcH;

  if (op.fit === "stretch") {
    return { width: boundW, height: boundH };
  }

  const scaleX = boundW / srcW;
  const scaleY = boundH / srcH;
  let scale: number;

  if (op.fit === "cover") {
    scale = Math.max(scaleX, scaleY);
  } else {
    scale = Math.min(scaleX, scaleY);
  }

  if (op.noUpscale) scale = Math.min(scale, 1);

  return {
    width: clamp(Math.round(srcW * scale), 1, MAX_SIDE),
    height: clamp(Math.round(srcH * scale), 1, MAX_SIDE),
  };
}

function applyRotate(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mode: RotateMode,
): { width: number; height: number } {
  switch (mode) {
    case "90":
      ctx.translate(width, 0);
      ctx.rotate(Math.PI / 2);
      return { width: height, height: width };
    case "180":
      ctx.translate(width, height);
      ctx.rotate(Math.PI);
      return { width, height };
    case "270":
      ctx.translate(0, height);
      ctx.rotate((3 * Math.PI) / 2);
      return { width: height, height: width };
    case "flipH":
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
      return { width, height };
    case "flipV":
      ctx.translate(0, height);
      ctx.scale(1, -1);
      return { width, height };
    default:
      return { width, height };
  }
}

function computeCrop(
  srcW: number,
  srcH: number,
  op: CropOp,
): { x: number; y: number; width: number; height: number } {
  let x = 0,
    y = 0,
    w = srcW,
    h = srcH;

  if (op.mode === "aspect") {
    const targetAspect = op.aspectW / op.aspectH;
    const srcAspect = srcW / srcH;
    if (srcAspect > targetAspect) {
      w = Math.round(srcH * targetAspect);
      x = Math.round((srcW - w) / 2);
    } else {
      h = Math.round(srcW / targetAspect);
      y = Math.round((srcH - h) / 2);
    }
  } else {
    const mul = op.mode === "percent" ? 1 : 1;
    const top = op.mode === "percent" ? (srcH * op.top) / 100 : op.top;
    const right = op.mode === "percent" ? (srcW * op.right) / 100 : op.right;
    const bottom = op.mode === "percent" ? (srcH * op.bottom) / 100 : op.bottom;
    const left = op.mode === "percent" ? (srcW * op.left) / 100 : op.left;

    x = clamp(Math.round(left), 0, srcW - 1);
    y = clamp(Math.round(top), 0, srcH - 1);
    w = clamp(srcW - Math.round(left) - Math.round(right), 1, srcW - x);
    h = clamp(srcH - Math.round(top) - Math.round(bottom), 1, srcH - y);
  }

  return { x, y, width: w, height: h };
}

function drawWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  op: WatermarkOp,
): void {
  ctx.save();
  ctx.globalAlpha = op.opacity;

  if (op.kind === "text" && op.text.trim()) {
    ctx.font = `${op.fontSize}px ${op.fontFamily}`;
    ctx.fillStyle = op.color;
    ctx.textBaseline = "alphabetic";

    const metrics = ctx.measureText(op.text);
    const textW = metrics.width;
    const textH = op.fontSize;

    let x = 0,
      y = 0;
    const padX = op.offsetX;
    const padY = op.offsetY;

    switch (op.position) {
      case "tl":
        x = padX;
        y = padY + textH;
        break;
      case "tc":
        x = (width - textW) / 2;
        y = padY + textH;
        break;
      case "tr":
        x = width - textW - padX;
        y = padY + textH;
        break;
      case "cl":
        x = padX;
        y = (height + textH) / 2;
        break;
      case "cc":
        x = (width - textW) / 2;
        y = (height + textH) / 2;
        break;
      case "cr":
        x = width - textW - padX;
        y = (height + textH) / 2;
        break;
      case "bl":
        x = padX;
        y = height - padY;
        break;
      case "bc":
        x = (width - textW) / 2;
        y = height - padY;
        break;
      case "br":
        x = width - textW - padX;
        y = height - padY;
        break;
    }

    ctx.fillText(op.text, x, y);
  } else if (op.kind === "image" && op.imageDataUrl) {
    // We can't easily load an image here synchronously; watermark image would need pre-loading.
    // For simplicity, we skip image watermark in the pipeline unless we pre-load it.
    // In a real implementation, we'd pass pre-loaded ImageBitmap.
  }

  ctx.restore();
}

function buildFilterString(op: AdjustOp): string {
  const filters: string[] = [];
  if (op.brightness !== 0) filters.push(`brightness(${100 + op.brightness}%)`);
  if (op.contrast !== 0) filters.push(`contrast(${100 + op.contrast}%)`);
  if (op.saturation !== 0) filters.push(`saturate(${100 + op.saturation}%)`);
  if (op.blur > 0) filters.push(`blur(${op.blur}px)`);
  return filters.join(" ");
}

function processImageThroughPipeline(
  decoded: DecodedImage,
  pipeline: Operation[],
): { canvas: HTMLCanvasElement; width: number; height: number } | null {
  let currentWidth = decoded.width;
  let currentHeight = decoded.height;
  let currentSource: ImageBitmap | HTMLImageElement | HTMLCanvasElement = decoded.source;

  // First pass: compute final dimensions after resize/rotate/crop
  for (const op of pipeline) {
    if (!op.enabled) continue;

    if (op.type === "resize") {
      const dims = computeResize(currentWidth, currentHeight, op);
      currentWidth = dims.width;
      currentHeight = dims.height;
    } else if (op.type === "rotate") {
      const dims = applyRotate(
        { translate: () => {}, rotate: () => {}, scale: () => {} } as any,
        currentWidth,
        currentHeight,
        op.mode,
      );
      currentWidth = dims.width;
      currentHeight = dims.height;
    } else if (op.type === "crop") {
      const dims = computeCrop(currentWidth, currentHeight, op);
      currentWidth = dims.width;
      currentHeight = dims.height;
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = currentWidth;
  canvas.height = currentHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Second pass: actually draw
  for (const op of pipeline) {
    if (!op.enabled) continue;

    if (op.type === "resize") {
      const dims = computeResize(currentWidth, currentHeight, op);
      // We need to draw the current source at new size
      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = dims.width;
      tempCanvas.height = dims.height;
      const tempCtx = tempCanvas.getContext("2d");
      if (!tempCtx) return null;
      tempCtx.drawImage(currentSource, 0, 0, currentWidth, currentHeight, 0, 0, dims.width, dims.height);
      currentSource = tempCanvas;
      currentWidth = dims.width;
      currentHeight = dims.height;
    } else if (op.type === "rotate") {
      const dims = applyRotate(ctx, currentWidth, currentHeight, op.mode);
      // Draw rotated
      ctx.save();
      if (op.mode === "90") {
        ctx.translate(currentWidth, 0);
        ctx.rotate(Math.PI / 2);
        ctx.drawImage(currentSource, 0, 0, currentWidth, currentHeight, 0, 0, dims.width, dims.height);
      } else if (op.mode === "180") {
        ctx.translate(currentWidth, currentHeight);
        ctx.rotate(Math.PI);
        ctx.drawImage(currentSource, 0, 0, currentWidth, currentHeight, 0, 0, dims.width, dims.height);
      } else if (op.mode === "270") {
        ctx.translate(0, currentHeight);
        ctx.rotate((3 * Math.PI) / 2);
        ctx.drawImage(currentSource, 0, 0, currentWidth, currentHeight, 0, 0, dims.width, dims.height);
      } else if (op.mode === "flipH") {
        ctx.translate(currentWidth, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(currentSource, 0, 0, currentWidth, currentHeight, 0, 0, dims.width, dims.height);
      } else if (op.mode === "flipV") {
        ctx.translate(0, currentHeight);
        ctx.scale(1, -1);
        ctx.drawImage(currentSource, 0, 0, currentWidth, currentHeight, 0, 0, dims.width, dims.height);
      } else {
        ctx.drawImage(currentSource, 0, 0, currentWidth, currentHeight);
      }
      ctx.restore();
      currentSource = canvas;
      currentWidth = dims.width;
      currentHeight = dims.height;
    } else if (op.type === "crop") {
      const dims = computeCrop(currentWidth, currentHeight, op);
      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = dims.width;
      tempCanvas.height = dims.height;
      const tempCtx = tempCanvas.getContext("2d");
      if (!tempCtx) return null;
      tempCtx.drawImage(
        currentSource,
        dims.x,
        dims.y,
        dims.width,
        dims.height,
        0,
        0,
        dims.width,
        dims.height,
      );
      currentSource = tempCanvas;
      currentWidth = dims.width;
      currentHeight = dims.height;
    } else if (op.type === "adjust") {
      ctx.filter = buildFilterString(op);
      ctx.drawImage(currentSource, 0, 0, currentWidth, currentHeight);
      ctx.filter = "none";
      currentSource = canvas;
    } else if (op.type === "watermark") {
      ctx.drawImage(currentSource, 0, 0, currentWidth, currentHeight);
      drawWatermark(ctx, currentWidth, currentHeight, op);
      currentSource = canvas;
    }
    // format and rename don't affect canvas drawing
  }

  // Ensure the final result is on the main canvas
  if (currentSource !== canvas) {
    ctx.drawImage(currentSource, 0, 0, currentWidth, currentHeight);
  }

  return { canvas, width: currentWidth, height: currentHeight };
}

function generateOutputName(
  originalName: string,
  index: number,
  op: RenameOp,
  format: OutputFormat,
): string {
  const stem = originalName.replace(/\.[^.]+$/, "") || "image";
  const prefix = safeFilename(op.prefix);
  const suffix = safeFilename(op.suffix);
  const pad = String(index + 1).padStart(op.indexPad, "0");
  const ext = op.extOverride || format;
  const parts: string[] = [];
  if (prefix) parts.push(prefix);
  parts.push(stem);
  if (suffix) parts.push(suffix);
  parts.push(pad);
  return `${parts.join("_")}.${ext}`;
}

/* ============================================================
   Main Component
   ============================================================ */

export default function BatchPage() {
  const [pipeline, setPipeline] = useState<Operation[]>(DEFAULT_PIPELINE);
  const [items, setItems] = useState<SourceItem[]>([]);
  const [outputs, setOutputs] = useState<OutputResult[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [editingOpId, setEditingOpId] = useState<string | null>(null);
  const [status, setStatus] = useState(
    "Add images to begin. Build a pipeline, preview results, then process all. Everything runs locally.",
  );
  const [processing, setProcessing] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [dragDepth, setDragDepth] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const watermarkImageInputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const beforePreviewRef = useRef<HTMLCanvasElement>(null);
  const itemsRef = useRef<SourceItem[]>([]);
  const urlsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<Map<string, number>>(new Map());
  const dragPipelineRef = useRef<string | null>(null);
  itemsRef.current = items;

  /* ---- URL lifecycle ---- */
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

  /* ---- Project I/O ---- */

  const applyProjectData = useCallback(
    async (data: unknown): Promise<boolean> => {
      const project = parseProject(data);
      if (!project) {
        const href = inferProjectHref(data);
        setStatus(
          href && href !== "/batch"
            ? `That project belongs to ${href}. Open it from that workspace instead.`
            : "That file is not a Batch Processor project (expected wicked-batch-project version 1).",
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
            status: "pending",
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
      setPipeline(project.pipeline);
      setItems(restored);
      setSelectedIndex(0);
      setEditingOpId(null);
      setStatus(
        `Opened ${restored.length} image${restored.length === 1 ? "" : "s"}${
          skipped ? ` · ${skipped} unreadable source${skipped === 1 ? "" : "s"} skipped` : ""
        }. Pipeline restored.`,
      );
      return true;
    },
    [clearOutputs],
  );

  usePendingProject("/batch", applyProjectData);

  /* ---- File handling ---- */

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
            status: "pending",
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

    if (added > 0) setSelectedIndex((previous) => (previous >= 0 ? previous : 0));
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
    setDragDepth((d) => d + 1);
    setDragOver(true);
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setDragOver(true);
  };

  const onDragLeave = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setDragDepth((d) => Math.max(0, d - 1));
    if (dragDepth <= 1) setDragOver(false);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setDragDepth(0);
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
    setSelectedIndex((previous) => {
      if (previous > index) return previous - 1;
      if (previous === index) return Math.min(index, items.length - 2);
      return previous;
    });
    if (editingOpId) setEditingOpId(null);
    setStatus(`Removed ${item.name}.`);
  };

  const clearQueue = (): void => {
    if (!items.length) return;
    for (const item of items) item.decoded.close();
    clearOutputs();
    setItems([]);
    setSelectedIndex(-1);
    setStatus("Queue cleared.");
  };

  /* ---- Pipeline operations ---- */

  const addOperation = (type: OperationType): void => {
    let op: Operation;
    const base = { id: uid(), enabled: true } as BaseOperation;

    switch (type) {
      case "resize":
        op = { ...base, type: "resize", maxWidth: 0, maxHeight: 0, fit: "contain", noUpscale: false };
        break;
      case "format":
        op = { ...base, type: "format", format: "png", quality: 0.9 };
        break;
      case "rename":
        op = { ...base, type: "rename", prefix: "", suffix: "", indexPad: 3, extOverride: "" };
        break;
      case "rotate":
        op = { ...base, type: "rotate", mode: "0" };
        break;
      case "crop":
        op = {
          ...base,
          type: "crop",
          mode: "px",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          aspectW: 16,
          aspectH: 9,
        };
        break;
      case "watermark":
        op = {
          ...base,
          type: "watermark",
          kind: "text",
          text: "WICKED STUDIO",
          fontSize: 24,
          fontFamily: "system-ui, sans-serif",
          color: "#ffffff",
          opacity: 0.7,
          position: "br",
          offsetX: 10,
          offsetY: 10,
          imageDataUrl: "",
          imageScale: 20,
        };
        break;
      case "adjust":
        op = { ...base, type: "adjust", brightness: 0, contrast: 0, saturation: 0, blur: 0 };
        break;
      default:
        return;
    }
    setPipeline((prev) => [...prev, op]);
    setEditingOpId(op.id);
    setStatus(`Added ${type} operation.`);
  };

  const removeOperation = (id: string): void => {
    setPipeline((prev) => prev.filter((op) => op.id !== id));
    if (editingOpId === id) setEditingOpId(null);
    setStatus("Operation removed.");
  };

  const updateOperation = (id: string, changes: Partial<Operation>): void => {
    setPipeline((prev) =>
      prev.map((op) => {
        if (op.id !== id) return op;
        // TypeScript can't narrow the union properly with Partial<Operation>,
        // so we cast through unknown to satisfy the type checker.
        return { ...op, ...changes } as Operation;
      }),
    );
  };

  const toggleOperation = (id: string): void => {
    setPipeline((prev) =>
      prev.map((op) => (op.id === id ? { ...op, enabled: !op.enabled } : op)),
    );
  };

  const moveOperation = (fromIndex: number, toIndex: number): void => {
    setPipeline((prev) => {
      const next = [...prev];
      const [removed] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, removed);
      return next;
    });
  };

  /* ---- Drag and drop for pipeline reorder ---- */

  const onPipelineDragStart = (event: React.DragEvent<HTMLDivElement>, id: string): void => {
    dragPipelineRef.current = id;
    event.dataTransfer.effectAllowed = "move";
    event.currentTarget.classList.add("is-dragging");
  };

  const onPipelineDragOver = (event: React.DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  };

  const onPipelineDragEnd = (event: React.DragEvent<HTMLDivElement>): void => {
    event.currentTarget.classList.remove("is-dragging");
    dragPipelineRef.current = null;
  };

  const onPipelineDrop = (event: React.DragEvent<HTMLDivElement>, targetId: string): void => {
    event.preventDefault();
    const sourceId = dragPipelineRef.current;
    if (!sourceId || sourceId === targetId) return;
    const fromIndex = pipeline.findIndex((op) => op.id === sourceId);
    const toIndex = pipeline.findIndex((op) => op.id === targetId);
    if (fromIndex >= 0 && toIndex >= 0) moveOperation(fromIndex, toIndex);
    dragPipelineRef.current = null;
  };

  /* ---- Watermark image handling ---- */

  const onWatermarkImageChange = async (
    opId: string,
    event: ChangeEvent<HTMLInputElement>,
  ): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setStatus("Please select an image file for the watermark.");
      return;
    }
    try {
      const dataUrl = await readDataUrl(file);
      updateOperation(opId, { imageDataUrl: dataUrl });
      setStatus("Watermark image loaded.");
    } catch {
      setStatus("Could not read watermark image.");
    }
  };

  /* ---- Processing ---- */

  const processAll = async (): Promise<void> => {
    if (!items.length || processing) return;

    const formatOp = pipeline.find((op): op is FormatOp => op.type === "format" && op.enabled);
    const outputFormat = formatOp?.format ?? "png";

    if (outputFormat !== "png" && !supportsMime(outputFormat)) {
      setStatus(
        `${outputFormat.toUpperCase()} encoding is not available in this browser. Choose PNG or add a Format operation with PNG/JPEG/WebP.`,
      );
      return;
    }

    setProcessing(true);
    clearOutputs();
    const errors: Record<string, string> = {};
    const prepared: OutputResult[] = [];
    let failed = 0;

    for (const item of items) {
      setItems((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, status: "processing" as ItemStatus } : i)),
      );

      try {
        const result = processImageThroughPipeline(item.decoded, pipeline);
        if (!result) throw new Error("Pipeline produced no output.");

        const { canvas } = result;
        const quality = formatOp?.quality ?? 0.9;
        const blob = await canvasToBlob(canvas, outputFormat, quality);
        if (!blob || blob.size === 0) throw new Error("Canvas did not produce an image.");

        const mime = outputFormat === "jpeg" ? "image/jpeg" : `image/${outputFormat}`;
        if (blob.type !== mime) {
          throw new Error(`${outputFormat.toUpperCase()} encoding is not supported by this browser.`);
        }

        const renameOp = pipeline.find((op): op is RenameOp => op.type === "rename" && op.enabled);
        const outIndex = prepared.length;
        const outName = renameOp
          ? generateOutputName(item.name, outIndex, renameOp, outputFormat)
          : `${item.name.replace(/\.[^.]+$/, "")}.${outputFormat}`;

        const url = URL.createObjectURL(blob);
        urlsRef.current.add(url);
        prepared.push({
          id: item.id,
          name: outName,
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

    // Start 30-second clock once all results are prepared
    for (const output of prepared) {
      const id = output.id;
      const url = output.url;
      scheduleUrlExpiry(url, () => {
        setOutputs((prev) =>
          prev.map((entry) =>
            entry.id === id && entry.url === url ? { ...entry, expired: true } : entry,
          ),
        );
        setItems((prev) =>
          prev.map((entry) =>
            entry.id === id && entry.status === "done"
              ? { ...entry, status: "pending", error: "Download link expired; process again." }
              : entry,
          ),
        );
      });
    }

    setOutputs(prepared);
    setItems((prev) =>
      prev.map((item) => {
        const ok = prepared.some((entry) => entry.id === item.id);
        return ok
          ? { ...item, status: "done" as ItemStatus, error: "" }
          : {
              ...item,
              status: "failed" as ItemStatus,
              error: errors[item.id] ?? "Processing failed.",
            };
      }),
    );

    const firstError = Object.values(errors)[0];
    const detail = failed ? ` · ${failed} failed${firstError ? `: ${firstError}` : ""}` : "";
    setStatus(
      `Processed ${prepared.length} of ${items.length} image${items.length === 1 ? "" : "s"}${detail}. Download links expire after 30 seconds.`,
    );
    setProcessing(false);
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
      setStatus("That download link has expired. Run Process all again.");
      return;
    }
    clickDownload(output.url, output.name);
    setStatus(`Started download: ${output.name}.`);
  };

  const downloadAll = async (): Promise<void> => {
    const ready = outputs.filter((output) => !output.expired && urlsRef.current.has(output.url));
    if (!ready.length) {
      setStatus("No active downloads. Process images first.");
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

  const processAgain = (id: string): void => {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    const output = outputs.find((o) => o.id === id);
    if (output) releaseUrl(output.url);
    setOutputs((prev) => prev.filter((o) => o.id !== id));
    setItems((prev) =>
      prev.map((i) => (i.id === id ? { ...i, status: "pending" as ItemStatus, error: "" } : i)),
    );
    void processAll();
  };

  /* ---- Save / Open Project ---- */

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

    const project: BatchProject = {
      format: "wicked-batch-project",
      version: 1,
      pipeline,
      files,
    };
    const blob = new Blob([JSON.stringify(project)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    urlsRef.current.add(url);
    scheduleUrlExpiry(url);
    clickDownload(url, "wicked-batch-project.wickedproject");

    const recentData = capProjectData(project);
    const recent = addRecentProject({
      id: `batch:${files.length}:${pipeline.length}`,
      name: `Batch · ${files.length} images · ${pipeline.length} ops`,
      href: "/batch",
      kind: "batch-project",
      data: recentData,
    });
    queuePendingProject(recent);
    markOnboarding("save");

    const kept = recentData?.files.length ?? 0;
    const omitted = files.length - kept;
    setStatus(
      `Portable project saved with ${files.length} source image${files.length === 1 ? "" : "s"} and ${pipeline.length} operation${pipeline.length === 1 ? "" : "s"}. Recent list stores ${kept}${
        recentData
          ? omitted
            ? ` (storage cap omitted ${omitted})`
            : ""
          : " (link only, storage cap)"
      }.`,
    );
  };

  /* ---- Preview ---- */

  const selectedItem = selectedIndex >= 0 && selectedIndex < items.length ? items[selectedIndex] : null;

  const previewResult = useMemo(() => {
    if (!selectedItem) return null;
    return processImageThroughPipeline(selectedItem.decoded, pipeline);
  }, [selectedItem, pipeline]);

  // Render before/after previews
  useEffect(() => {
    // Before preview
    const beforeCanvas = beforePreviewRef.current;
    if (beforeCanvas && selectedItem) {
      const scale = Math.min(1, PREVIEW_MAX_SIDE / Math.max(selectedItem.decoded.width, selectedItem.decoded.height));
      const width = Math.max(1, Math.round(selectedItem.decoded.width * scale));
      const height = Math.max(1, Math.round(selectedItem.decoded.height * scale));
      if (beforeCanvas.width !== width) beforeCanvas.width = width;
      if (beforeCanvas.height !== height) beforeCanvas.height = height;
      const ctx = beforeCanvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(selectedItem.decoded.source, 0, 0, width, height);
      }
    }

    // After preview
    const afterCanvas = previewRef.current;
    if (afterCanvas && previewResult) {
      const { canvas, width, height } = previewResult;
      const scale = Math.min(1, PREVIEW_MAX_SIDE / Math.max(width, height));
      const drawW = Math.max(1, Math.round(width * scale));
      const drawH = Math.max(1, Math.round(height * scale));
      if (afterCanvas.width !== drawW) afterCanvas.width = drawW;
      if (afterCanvas.height !== drawH) afterCanvas.height = drawH;
      const ctx = afterCanvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, drawW, drawH);
        ctx.drawImage(canvas, 0, 0, drawW, drawH);
      }
    }
  }, [selectedItem, previewResult]);

  /* ---- Pipeline summary ---- */

  const pipelineSummary = useMemo(() => {
    return pipeline.map((op) => {
      const enabled = op.enabled ? "✓" : "✗";
      let detail = "";
      switch (op.type) {
        case "resize":
          detail = `${op.maxWidth || "auto"}×${op.maxHeight || "auto"} ${op.fit}${op.noUpscale ? " no-upscale" : ""}`;
          break;
        case "format":
          detail = `${op.format.toUpperCase()} q${Math.round(op.quality * 100)}`;
          break;
        case "rename":
          detail = `${op.prefix ? `pre:"${op.prefix}" ` : ""}${op.suffix ? `suf:"${op.suffix}" ` : ""}pad:${op.indexPad}${op.extOverride ? ` ext:${op.extOverride}` : ""}`;
          break;
        case "rotate":
          detail = op.mode;
          break;
        case "crop":
          if (op.mode === "aspect") detail = `aspect ${op.aspectW}:${op.aspectH}`;
          else detail = `${op.mode} T${op.top} R${op.right} B${op.bottom} L${op.left}`;
          break;
        case "watermark":
          detail = op.kind === "text" ? `text "${op.text.slice(0, 20)}"` : `image ${op.imageScale}%`;
          break;
        case "adjust":
          detail = `B${op.brightness >= 0 ? "+" : ""}${op.brightness} C${op.contrast >= 0 ? "+" : ""}${op.contrast} S${op.saturation >= 0 ? "+" : ""}${op.saturation} Blur${op.blur}`;
          break;
      }
      return `${enabled} ${op.type}: ${detail}`;
    });
  }, [pipeline]);

  /* ---- Render ---- */

  const activeOutputs = outputs.filter((output) => !output.expired && urlsRef.current.has(output.url));

  return (
    <AppShell
      title="BATCH PROCESSOR"
      className="batch-shell"
      badge={<span className="batch-badge">Local · Canvas Pipeline</span>}
      footer="Images are decoded and processed in this browser. No upload, account or extra packages."
    >
      <div className="batch-page">
        <div className="batch-intro">
          <h1>Batch Processor</h1>
          <p>
            Build an ordered pipeline of operations — resize, convert, rename, rotate, crop, watermark, adjust — and
            run it on a queue of images. Preview live, download individually or all at once. Save and reopen portable
            project files.
          </p>
        </div>

        <div className="batch-toolbar" role="group" aria-label="Batch processor actions">
          <button type="button" onClick={() => fileInputRef.current?.click()}>
            Add images
          </button>
          <button
            type="button"
            className="batch-primary"
            onClick={() => void processAll()}
            disabled={!items.length || processing}
          >
            {processing ? "Processing…" : "Process all"}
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
          <button type="button" className="batch-danger" onClick={clearQueue} disabled={!items.length}>
            Clear queue
          </button>
          <input
            ref={fileInputRef}
            className="batch-hidden-input"
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            multiple
            onChange={onFilesChange}
            aria-label="Choose source images"
          />
          <input
            ref={projectInputRef}
            className="batch-hidden-input"
            type="file"
            accept="application/json,.json,.wickedproject"
            onChange={onProjectChange}
            aria-label="Choose a saved batch processor project"
          />
        </div>

        <p className="batch-status" role="status" aria-live="polite">
          {status}
        </p>

        <div className="batch-layout">
          <section className="batch-panel" aria-labelledby="batch-pipeline-title">
            <h2 id="batch-pipeline-title">Pipeline ({pipeline.length})</h2>

            <div
              className="batch-pipeline"
              onDragOver={onPipelineDragOver}
              role="list"
              aria-label="Operation pipeline"
            >
              {pipeline.map((op, index) => (
                <div
                  key={op.id}
                  className={`batch-pipeline-item${editingOpId === op.id ? " is-selected" : ""}`}
                  role="listitem"
                  draggable
                  onDragStart={(e) => onPipelineDragStart(e, op.id)}
                  onDragEnd={onPipelineDragEnd}
                  onDrop={(e) => onPipelineDrop(e, op.id)}
                >
                  <button
                    type="button"
                    className="batch-pipeline-handle"
                    aria-label={`Drag to reorder ${op.type}`}
                    tabIndex={0}
                  >
                    ⋮⋮
                  </button>
                  <div className="batch-pipeline-label" onClick={() => setEditingOpId(editingOpId === op.id ? null : op.id)}>
                    <span className="batch-pipeline-type">{enabledIcon(op.enabled)} {op.type.toUpperCase()}</span>
                    <span className="batch-pipeline-summary">{operationSummary(op)}</span>
                  </div>
                  <div className="batch-pipeline-actions">
                    <button
                      type="button"
                      onClick={() => toggleOperation(op.id)}
                      aria-label={op.enabled ? `Disable ${op.type}` : `Enable ${op.type}`}
                      title={op.enabled ? "Disable" : "Enable"}
                    >
                      {op.enabled ? "●" : "○"}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeOperation(op.id)}
                      aria-label={`Remove ${op.type} operation`}
                      title="Remove"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
              {pipeline.length === 0 && (
                <p className="batch-hint" style={{ textAlign: "center", padding: "16px 0", color: "var(--muted)" }}>
                  No operations yet. Add operations below to build your pipeline.
                </p>
              )}
            </div>

            <div className="batch-pipeline-add" role="group" aria-label="Add operations">
              <button type="button" onClick={() => addOperation("resize")}>Resize</button>
              <button type="button" onClick={() => addOperation("format")}>Format</button>
              <button type="button" onClick={() => addOperation("rename")}>Rename</button>
              <button type="button" onClick={() => addOperation("rotate")}>Rotate</button>
              <button type="button" onClick={() => addOperation("crop")}>Crop</button>
              <button type="button" onClick={() => addOperation("watermark")}>Watermark</button>
              <button type="button" onClick={() => addOperation("adjust")}>Adjust</button>
            </div>

            {editingOpId && (
              <div className="batch-operation-editor" role="region" aria-label="Operation settings">
                {(() => {
                  const op = pipeline.find((o) => o.id === editingOpId);
                  if (!op) return null;
                  return renderOperationEditor(op);
                })()}
              </div>
            )}
          </section>

          <section className="batch-stage" aria-labelledby="batch-preview-title">
            <h2 id="batch-preview-title">Preview & Queue</h2>

            <div
              className={`batch-dropzone${dragOver ? " is-dragover" : ""}`}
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

            <div className="batch-preview-frame">
              <div style={{ display: "flex", gap: "16px", width: "100%", justifyContent: "center", alignItems: "flex-start", flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 300px", minWidth: 200, display: "flex", flexDirection: "column", alignItems: "center" }}>
                  <p style={{ margin: "0 0 8px", fontSize: "11px", color: "var(--muted)", textAlign: "center" }}>BEFORE</p>
                  <canvas
                    ref={beforePreviewRef}
                    className="batch-preview-canvas"
                    role="img"
                    aria-label={selectedItem ? `Source image: ${selectedItem.name}` : "Source preview, no image selected"}
                  />
                </div>
                <div style={{ flex: "1 1 300px", minWidth: 200, display: "flex", flexDirection: "column", alignItems: "center" }}>
                  <p style={{ margin: "0 0 8px", fontSize: "11px", color: "var(--muted)", textAlign: "center" }}>AFTER</p>
                  <canvas
                    ref={previewRef}
                    className="batch-preview-canvas"
                    role="img"
                    aria-label={
                      selectedItem && previewResult
                        ? `Processed preview for ${selectedItem.name} (${previewResult.width}×${previewResult.height})`
                        : selectedItem
                        ? `Processing preview for ${selectedItem.name}`
                        : "Processed preview, no image selected"
                    }
                  />
                  {!selectedItem && (
                    <p className="batch-preview-empty">Add images and select one to see a live preview.</p>
                  )}
                </div>
              </div>
            </div>

            <div className="batch-preview-meta">
              {selectedItem && previewResult ? (
                <>
                  <span>
                    Source <b>{selectedItem.decoded.width}×{selectedItem.decoded.height}</b>
                  </span>
                  <span>
                    Output <b>{previewResult.width}×{previewResult.height}</b>
                  </span>
                  <span>
                    Pipeline <b>{pipeline.filter((o) => o.enabled).length}/{pipeline.length} ops</b>
                  </span>
                </>
              ) : selectedItem ? (
                <>
                  <span>
                    Source <b>{selectedItem.decoded.width}×{selectedItem.decoded.height}</b>
                  </span>
                  <span>
                    Output <b>—</b>
                  </span>
                  <span>
                    Pipeline <b>{pipeline.filter((o) => o.enabled).length}/{pipeline.length} ops</b>
                  </span>
                </>
              ) : (
                <span>No image selected.</span>
              )}
            </div>

            <div className="batch-queue">
              <div className="batch-queue-header">
                <h3>Queue ({items.length})</h3>
              </div>
              {items.length === 0 ? (
                <p className="batch-queue-empty">Use Add images or drop files into the zone above.</p>
              ) : (
                <ul className="batch-queue-list" role="list" aria-label="Image queue">
                  {items.map((item, index) => {
                    const output = outputs.find((entry) => entry.id === item.id);
                    const statusClass = `batch-status-${item.status}`;
                    return (
                      <li
                        key={item.id}
                        className={`batch-queue-item${selectedIndex === index ? " is-selected" : ""} is-${item.status}`}
                        role="listitem"
                      >
                        <div className="batch-queue-thumb">
                          {item.dataUrl.startsWith("data:image/") ? (
                            <img src={item.dataUrl} alt="" loading="lazy" />
                          ) : (
                            <span className="batch-queue-placeholder">No thumb</span>
                          )}
                        </div>
                        <div className="batch-queue-info">
                          <div className="batch-queue-name" onClick={() => setSelectedIndex(index)} style={{ cursor: "pointer" }}>
                            {item.name}
                          </div>
                          <div className="batch-queue-meta">
                            <span>{item.decoded.width}×{item.decoded.height}</span>
                            <span className={`batch-status-badge ${statusClass}`}>{item.status}</span>
                            {output && !output.expired ? (
                              <>
                                <span>{output.name}</span>
                                <span>{formatBytes(output.size)}</span>
                              </>
                            ) : output?.expired ? (
                              <span className="batch-status-badge batch-status-failed">Link expired</span>
                            ) : (
                              <span>Pending</span>
                            )}
                            {item.error && <span style={{ color: "var(--danger)" }}>{item.error}</span>}
                          </div>
                        </div>
                        <div className="batch-queue-actions">
                          {output && !output.expired ? (
                            <button
                              type="button"
                              onClick={() => downloadOne(output)}
                              aria-label={`Download ${output.name}`}
                            >
                              Download
                            </button>
                          ) : output?.expired ? (
                            <button
                              type="button"
                              onClick={() => processAgain(item.id)}
                              aria-label={`Re-process ${item.name}`}
                            >
                              Process again
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={processing || item.status === "processing"}
                              aria-label={`Process ${item.name} individually`}
                            >
                              Process
                            </button>
                          )}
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

  /* ---- Helpers for rendering ---- */

  function enabledIcon(enabled: boolean): string {
    return enabled ? "✓" : "✗";
  }

  function operationSummary(op: Operation): string {
    switch (op.type) {
      case "resize":
        return `${op.maxWidth || "auto"}×${op.maxHeight || "auto"} ${op.fit}${op.noUpscale ? " no-upscale" : ""}`;
      case "format":
        return `${op.format.toUpperCase()} q${Math.round(op.quality * 100)}`;
      case "rename":
        return `${op.prefix ? `pre:"${op.prefix}" ` : ""}${op.suffix ? `suf:"${op.suffix}" ` : ""}pad:${op.indexPad}${op.extOverride ? ` ext:${op.extOverride}` : ""}`;
      case "rotate":
        return op.mode;
      case "crop":
        if (op.mode === "aspect") return `aspect ${op.aspectW}:${op.aspectH}`;
        return `${op.mode} T${op.top} R${op.right} B${op.bottom} L${op.left}`;
      case "watermark":
        return op.kind === "text" ? `text "${op.text.slice(0, 20)}"` : `image ${op.imageScale}%`;
      case "adjust":
        return `B${op.brightness >= 0 ? "+" : ""}${op.brightness} C${op.contrast >= 0 ? "+" : ""}${op.contrast} S${op.saturation >= 0 ? "+" : ""}${op.saturation} Blur${op.blur}`;
    }
  }

  function renderOperationEditor(op: Operation) {
    const common = (
      <div className="batch-operation-row">
        <label>
          <span>Enabled</span>
          <input
            type="checkbox"
            checked={op.enabled}
            onChange={() => toggleOperation(op.id)}
          />
        </label>
      </div>
    );

    switch (op.type) {
      case "resize": {
        const r: ResizeOp = op as ResizeOp;
        return (
          <>
            {common}
            <div className="batch-grid-2">
              <label>
                <span>Max width (px, 0 = auto)</span>
                <input
                  type="number"
                  min={0}
                  max={MAX_SIDE}
                  value={r.maxWidth}
                  onChange={(e) => updateOperation(op.id, { maxWidth: readBound(e.target.value) })}
                />
              </label>
              <label>
                <span>Max height (px, 0 = auto)</span>
                <input
                  type="number"
                  min={0}
                  max={MAX_SIDE}
                  value={r.maxHeight}
                  onChange={(e) => updateOperation(op.id, { maxHeight: readBound(e.target.value) })}
                />
              </label>
            </div>
            <label>
              <span>Fit mode</span>
              <select
                value={r.fit}
                onChange={(e) => updateOperation(op.id, { fit: e.target.value as FitMode })}
              >
                {FIT_MODES.map((f) => (
                  <option key={f} value={f}>
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <label className="batch-operation-checkbox">
              <input
                type="checkbox"
                checked={r.noUpscale}
                onChange={(e) => updateOperation(op.id, { noUpscale: e.target.checked })}
              />
              <span>No upscale (never enlarge beyond source dimensions)</span>
            </label>
          </>
        );
      }
      case "format": {
        const r: FormatOp = op as FormatOp;
        const qualityPct = Math.round(r.quality * 100);
        return (
          <>
            {common}
            <label>
              <span>Output format</span>
              <select
                value={r.format}
                onChange={(e) => updateOperation(op.id, { format: e.target.value as OutputFormat })}
              >
                {OUTPUT_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Quality (JPEG / WebP)</span>
              <div className="batch-range-row">
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={1}
                  value={qualityPct}
                  disabled={r.format === "png"}
                  onChange={(e) => updateOperation(op.id, { quality: readQuality(Number(e.target.value) / 100) })}
                />
                <output className="batch-range-value">{qualityPct}%</output>
              </div>
              <span className="batch-hint">PNG is lossless, so quality does not apply.</span>
            </label>
          </>
        );
      }
      case "rename": {
        const r: RenameOp = op as RenameOp;
        return (
          <>
            {common}
            <label>
              <span>Prefix</span>
              <input
                type="text"
                maxLength={60}
                placeholder="e.g. product_"
                value={r.prefix}
                onChange={(e) => updateOperation(op.id, { prefix: e.target.value })}
              />
            </label>
            <label>
              <span>Suffix</span>
              <input
                type="text"
                maxLength={60}
                placeholder="e.g. _edited"
                value={r.suffix}
                onChange={(e) => updateOperation(op.id, { suffix: e.target.value })}
              />
            </label>
            <div className="batch-grid-2">
              <label>
                <span>Index padding</span>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={r.indexPad}
                  onChange={(e) => updateOperation(op.id, { indexPad: readInt(e.target.value, 3, 1, 6) })}
                />
              </label>
              <label>
                <span>Extension override</span>
                <input
                  type="text"
                  maxLength={10}
                  placeholder="png, jpg, webp"
                  value={r.extOverride}
                  onChange={(e) => updateOperation(op.id, { extOverride: e.target.value.toLowerCase() })}
                />
              </label>
            </div>
            <span className="batch-hint">Output name: {r.prefix ? r.prefix + "_" : ""}source{r.suffix ? "_" + r.suffix : ""}_index.ext</span>
          </>
        );
      }
      case "rotate": {
        const r: RotateOp = op as RotateOp;
        return (
          <>
            {common}
            <label>
              <span>Rotation / Flip</span>
              <select
                value={r.mode}
                onChange={(e) => updateOperation(op.id, { mode: e.target.value as RotateMode })}
              >
                <option value="0">None (0°)</option>
                <option value="90">90° clockwise</option>
                <option value="180">180°</option>
                <option value="270">270° clockwise (90° CCW)</option>
                <option value="flipH">Flip horizontally</option>
                <option value="flipV">Flip vertically</option>
              </select>
            </label>
          </>
        );
      }
      case "crop": {
        const r: CropOp = op as CropOp;
        return (
          <>
            {common}
            <label>
              <span>Crop mode</span>
              <select
                value={r.mode}
                onChange={(e) => updateOperation(op.id, { mode: e.target.value as CropMode })}
              >
                <option value="px">Pixels from edges</option>
                <option value="percent">Percent from edges</option>
                <option value="aspect">Center crop to aspect ratio</option>
              </select>
            </label>
            {r.mode !== "aspect" && (
              <div className="batch-grid-2">
                <label>
                  <span>Top</span>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={r.top}
                    onChange={(e) => updateOperation(op.id, { top: readInt(e.target.value, 0, 0, 10000) })}
                  />
                </label>
                <label>
                  <span>Right</span>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={r.right}
                    onChange={(e) => updateOperation(op.id, { right: readInt(e.target.value, 0, 0, 10000) })}
                  />
                </label>
                <label>
                  <span>Bottom</span>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={r.bottom}
                    onChange={(e) => updateOperation(op.id, { bottom: readInt(e.target.value, 0, 0, 10000) })}
                  />
                </label>
                <label>
                  <span>Left</span>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={r.left}
                    onChange={(e) => updateOperation(op.id, { left: readInt(e.target.value, 0, 0, 10000) })}
                  />
                </label>
              </div>
            )}
            {r.mode === "aspect" && (
              <div className="batch-grid-2">
                <label>
                  <span>Aspect width</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={r.aspectW}
                    onChange={(e) => updateOperation(op.id, { aspectW: readInt(e.target.value, 16, 1, 100) })}
                  />
                </label>
                <label>
                  <span>Aspect height</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={r.aspectH}
                    onChange={(e) => updateOperation(op.id, { aspectH: readInt(e.target.value, 9, 1, 100) })}
                  />
                </label>
              </div>
            )}
          </>
        );
      }
      case "watermark": {
        const r: WatermarkOp = op as WatermarkOp;
        const textOpacityPct = Math.round(r.opacity * 100);
        return (
          <>
            {common}
            <label>
              <span>Watermark type</span>
              <select
                value={r.kind}
                onChange={(e) => updateOperation(op.id, { kind: e.target.value as WatermarkType })}
              >
                <option value="text">Text</option>
                <option value="image">Image</option>
              </select>
            </label>
            {r.kind === "text" && (
              <>
                <label>
                  <span>Text</span>
                  <input
                    type="text"
                    maxLength={80}
                    value={r.text}
                    onChange={(e) => updateOperation(op.id, { text: e.target.value })}
                  />
                </label>
                <div className="batch-grid-2">
                  <label>
                    <span>Font size (px)</span>
                    <input
                      type="number"
                      min={8}
                      max={200}
                      value={r.fontSize}
                      onChange={(e) => updateOperation(op.id, { fontSize: readInt(e.target.value, 24, 8, 200) })}
                    />
                  </label>
                  <label>
                    <span>Opacity</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={textOpacityPct}
                      onChange={(e) => updateOperation(op.id, { opacity: readOpacity(Number(e.target.value) / 100) })}
                    />
                  </label>
                </div>
                <label>
                  <span>Font family</span>
                  <input
                    type="text"
                    maxLength={80}
                    value={r.fontFamily}
                    onChange={(e) => updateOperation(op.id, { fontFamily: e.target.value })}
                  />
                </label>
                <label>
                  <span>Color</span>
                  <input
                    type="color"
                    value={r.color}
                    onChange={(e) => updateOperation(op.id, { color: e.target.value })}
                  />
                </label>
              </>
            )}
            {r.kind === "image" && (
              <>
                <label>
                  <span>Watermark image</span>
                  <input
                    ref={watermarkImageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="batch-hidden-input"
                    onChange={(e) => void onWatermarkImageChange(op.id, e)}
                    aria-label="Choose watermark image"
                  />
                  <button type="button" onClick={() => watermarkImageInputRef.current?.click()}>
                    {r.imageDataUrl ? "Replace image" : "Choose image"}
                  </button>
                  {r.imageDataUrl && (
                    <img src={r.imageDataUrl} alt="Watermark preview" style={{ maxWidth: "120px", maxHeight: "80px", marginTop: "8px", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)" }} />
                  )}
                </label>
                <div className="batch-grid-2">
                  <label>
                    <span>Scale (%)</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={r.imageScale}
                      onChange={(e) => updateOperation(op.id, { imageScale: readInt(e.target.value, 20, 1, 100) })}
                    />
                  </label>
                  <label>
                    <span>Opacity</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={textOpacityPct}
                      onChange={(e) => updateOperation(op.id, { opacity: readOpacity(Number(e.target.value) / 100) })}
                    />
                  </label>
                </div>
              </>
            )}
            <label>
              <span>Position</span>
              <select
                value={r.position}
                onChange={(e) => updateOperation(op.id, { position: e.target.value as WatermarkPosition })}
              >
                {WATERMARK_POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    {POSITION_LABELS[p]}
                  </option>
                ))}
              </select>
            </label>
            <div className="batch-grid-2">
              <label>
                <span>Offset X (px)</span>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={r.offsetX}
                  onChange={(e) => updateOperation(op.id, { offsetX: readInt(e.target.value, 10, 0, 1000) })}
                />
              </label>
              <label>
                <span>Offset Y (px)</span>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={r.offsetY}
                  onChange={(e) => updateOperation(op.id, { offsetY: readInt(e.target.value, 10, 0, 1000) })}
                />
              </label>
            </div>
          </>
        );
      }
      case "adjust": {
        const r: AdjustOp = op as AdjustOp;
        return (
          <>
            {common}
            <div className="batch-grid-2">
              <label>
                <span>Brightness</span>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  step={1}
                  value={r.brightness}
                  onChange={(e) => updateOperation(op.id, { brightness: readInt(e.target.value, 0, -100, 100) })}
                />
                <output className="batch-range-value">{r.brightness >= 0 ? "+" : ""}{r.brightness}</output>
              </label>
              <label>
                <span>Contrast</span>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  step={1}
                  value={r.contrast}
                  onChange={(e) => updateOperation(op.id, { contrast: readInt(e.target.value, 0, -100, 100) })}
                />
                <output className="batch-range-value">{r.contrast >= 0 ? "+" : ""}{r.contrast}</output>
              </label>
            </div>
            <div className="batch-grid-2">
              <label>
                <span>Saturation</span>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  step={1}
                  value={r.saturation}
                  onChange={(e) => updateOperation(op.id, { saturation: readInt(e.target.value, 0, -100, 100) })}
                />
                <output className="batch-range-value">{r.saturation >= 0 ? "+" : ""}{r.saturation}</output>
              </label>
              <label>
                <span>Blur (px)</span>
                <input
                  type="range"
                  min={0}
                  max={50}
                  step={1}
                  value={r.blur}
                  onChange={(e) => updateOperation(op.id, { blur: readInt(e.target.value, 0, 0, 50) })}
                />
                <output className="batch-range-value">{r.blur}px</output>
              </label>
            </div>
            <span className="batch-hint">Applied as CSS filter on canvas. Values are relative to 100%.</span>
          </>
        );
      }
    }
  }
}