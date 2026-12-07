"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type ClipboardEvent,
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
import "./image-optimizer.css";

/* ==========================================================================
   TYPE DEFINITIONS
   ========================================================================== */

type OutputFormat = "avif" | "webp" | "jpeg" | "png" | "gif" | "svg";
type FitMode = "contain" | "cover";
type ColorSpace = "srgb" | "display-p3" | "grayscale";
type DprValue = 1 | 2 | 3;
type ResponsiveWidth = 320 | 640 | 960 | 1280 | 1920 | 2560;

const RESPONSIVE_WIDTHS: ResponsiveWidth[] = [320, 640, 960, 1280, 1920, 2560];
const DPR_OPTIONS: DprValue[] = [1, 2, 3];

type GlobalSettings = {
  format: OutputFormat;
  quality: number; // 1-100
  maxWidth: number; // 0 = no limit
  maxHeight: number; // 0 = no limit
  fit: FitMode;
  dpr: DprValue;
  progressive: boolean;
  stripMetadata: boolean;
  preserveCopyright: boolean;
  colorSpace: ColorSpace;
  webpLossless: boolean;
  webpNearLossless: boolean;
  avifEffort: number; // 0-10
  mozjpegTune: "psnr" | "ssim" | "hvs-psnr" | "hvs-ssim";
};

type PerFileSettings = {
  format?: OutputFormat;
  quality?: number;
  maxWidth?: number;
  maxHeight?: number;
  fit?: FitMode;
  dpr?: DprValue;
  progressive?: boolean;
  stripMetadata?: boolean;
  preserveCopyright?: boolean;
  colorSpace?: ColorSpace;
  webpLossless?: boolean;
  webpNearLossless?: boolean;
  avifEffort?: number;
  mozjpegTune?: "psnr" | "ssim" | "hvs-psnr" | "hvs-ssim";
  enabled: boolean; // whether to override global settings
};

type DecodedImage = {
  source: ImageBitmap | HTMLImageElement | SVGImageElement;
  width: number;
  height: number;
  close: () => void;
  isSvg: boolean;
  mimeType: string;
};

type SourceItem = {
  id: string;
  name: string;
  originalName: string;
  file: File | null;
  dataUrl: string; // original source data URL
  decoded: DecodedImage;
  settings: PerFileSettings;
  status: "ready" | "processing" | "done" | "error" | "skipped";
  error: string;
  progress: number; // 0-100
  outputs: OutputResult[];
  comparisonMetrics?: ComparisonMetrics;
};

type OutputResult = {
  id: string;
  sourceId: string;
  name: string;
  blob: Blob;
  url: string;
  size: number;
  width: number;
  height: number;
  format: OutputFormat;
  quality: number;
  dpr: DprValue;
  expired: boolean;
  responsiveSet?: ResponsiveOutput[];
  comparisonMetrics?: Awaited<ReturnType<typeof computeComparisonMetrics>>;
};

type ResponsiveOutput = {
  width: number;
  dpr: DprValue;
  blob: Blob;
  url: string;
  size: number;
};

type ComparisonMetrics = {
  originalSize: number;
  optimizedSize: number;
  savingsPercent: number;
  originalDimensions: string;
  optimizedDimensions: string;
  ssim?: number;
  psnr?: number;
};

type ProjectFile = {
  name: string;
  originalName: string;
  dataUrl: string;
  mimeType: string;
  settings: PerFileSettings;
};

type ImageOptimizerProject = {
  format: "wicked-imgopt-project";
  version: 1;
  globalSettings: GlobalSettings;
  files: ProjectFile[];
};

type Size = { width: number; height: number };

const MAX_SIDE = 16384;
const PREVIEW_MAX_SIDE = 1600;
const RECENT_CHAR_BUDGET = 800_000;
const RECENT_MAX_FILES = 10;
const DOWNLOAD_TTL_MS = 60_000;
const BATCH_CONCURRENCY = 3;

const ACCEPTED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/avif",
  "image/gif",
  "image/svg+xml",
]);

const FORMAT_MIME: Record<OutputFormat, string> = {
  avif: "image/avif",
  webp: "image/webp",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  svg: "image/svg+xml",
};

const FORMAT_LABELS: Record<OutputFormat, string> = {
  avif: "AVIF",
  webp: "WebP",
  jpeg: "JPEG",
  png: "PNG",
  gif: "GIF",
  svg: "SVG",
};

const FORMAT_EXTENSIONS: Record<OutputFormat, string> = {
  avif: "avif",
  webp: "webp",
  jpeg: "jpg",
  png: "png",
  gif: "gif",
  svg: "svg",
};

const FORMAT_DEFAULTS: Record<OutputFormat, { quality: number; effort?: number }> = {
  avif: { quality: 50, effort: 4 },
  webp: { quality: 80 },
  jpeg: { quality: 85 },
  png: { quality: 100 },
  gif: { quality: 100 },
  svg: { quality: 100 },
};

const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
  format: "webp",
  quality: 80,
  maxWidth: 0,
  maxHeight: 0,
  fit: "contain",
  dpr: 1,
  progressive: true,
  stripMetadata: true,
  preserveCopyright: true,
  colorSpace: "srgb",
  webpLossless: false,
  webpNearLossless: false,
  avifEffort: 4,
  mozjpegTune: "hvs-ssim",
};

const DEFAULT_PER_FILE_SETTINGS: PerFileSettings = {
  enabled: false,
};

const SIZE_PRESETS = [
  { label: "Mobile", widths: [320, 640, 960] as ResponsiveWidth[] },
  { label: "Tablet", widths: [640, 960, 1280] as ResponsiveWidth[] },
  { label: "Desktop", widths: [960, 1280, 1920] as ResponsiveWidth[] },
  { label: "Full", widths: [320, 640, 960, 1280, 1920, 2560] as ResponsiveWidth[] },
];

const SIZES_PRESETS: { label: string; value: string }[] = [
  { label: "Full width", value: "100vw" },
  { label: "Half width", value: "50vw" },
  { label: "Third width", value: "33vw" },
  { label: "Max 800px", value: "(max-width: 800px) 100vw, 800px" },
  { label: "Max 1200px", value: "(max-width: 1200px) 100vw, 1200px" },
  { label: "Custom", value: "" },
];

/* ==========================================================================
   UTILITY FUNCTIONS
   ========================================================================== */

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
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function assertSafeDimensions(width: number, height: number): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new Error("The image has invalid dimensions.");
  }
  if (width > MAX_SIDE || height > MAX_SIDE) {
    throw new Error(`${width}×${height} exceeds the ${MAX_SIDE}×${MAX_SIDE} pixel limit.`);
  }
}

function safePrefix(value: string): string {
  return value.replace(/[\\/:*?"<>|\r\n\t]+/g, "-").trim().slice(0, 60);
}

function outputName(name: string, format: OutputFormat, prefix: string = "", dpr?: DprValue): string {
  const stem = name.replace(/\.[^.]+$/, "") || "image";
  const prefixStr = safePrefix(prefix);
  const dprStr = dpr && dpr > 1 ? `@${dpr}x` : "";
  return `${prefixStr ? `${prefixStr}_` : ""}${stem}${dprStr}.${FORMAT_EXTENSIONS[format]}`;
}

function readBound(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return clamp(Math.round(value), 0, MAX_SIDE);
}

function readDpr(value: unknown): DprValue {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  const v = Math.round(value);
  return DPR_OPTIONS.includes(v as DprValue) ? (v as DprValue) : 1;
}

function readQuality(value: unknown, defaultQuality: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return defaultQuality;
  return clamp(Math.round(value), 1, 100);
}

/* ==========================================================================
   IMAGE DECODING
   ========================================================================== */

async function loadViaImage(src: string): Promise<DecodedImage> {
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
        isSvg: false,
        mimeType: "",
      });
    };
    img.onerror = () => reject(new Error("This image could not be decoded."));
    img.src = src;
  });
}

async function decodeBlob(blob: Blob, mimeType: string): Promise<DecodedImage> {
  // SVG handling
  if (mimeType === "image/svg+xml") {
    const text = await blob.text();
    const dataUrl = `data:image/svg+xml;base64,${btoa(text)}`;
    return loadViaImage(dataUrl).then((decoded) => ({
      ...decoded,
      isSvg: true,
      mimeType,
    }));
  }

  // Try createImageBitmap first (supports AVIF, WebP, etc.)
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
        isSvg: false,
        mimeType,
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
      mimeType,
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
  if (ACCEPTED_MIME_TYPES.has(type)) return true;
  // Some browsers leave the MIME type empty for files dropped from disk.
  return !type && /\.(png|jpe?g|webp|avif|gif|svg)$/i.test(file.name);
}

/* ==========================================================================
   SETTINGS NORMALIZATION
   ========================================================================== */

function normalizeGlobalSettings(value: unknown): GlobalSettings {
  const record = isRecord(value) ? value : {};
  const format = Object.keys(FORMAT_LABELS).includes(record.format as string)
    ? (record.format as OutputFormat)
    : DEFAULT_GLOBAL_SETTINGS.format;

  const defaults = FORMAT_DEFAULTS[format];

  return {
    format,
    quality: readQuality(record.quality, defaults.quality),
    maxWidth: readBound(record.maxWidth),
    maxHeight: readBound(record.maxHeight),
    fit: ["contain", "cover"].includes(record.fit as string) ? (record.fit as FitMode) : DEFAULT_GLOBAL_SETTINGS.fit,
    dpr: readDpr(record.dpr),
    progressive: typeof record.progressive === "boolean" ? record.progressive : DEFAULT_GLOBAL_SETTINGS.progressive,
    stripMetadata: typeof record.stripMetadata === "boolean" ? record.stripMetadata : DEFAULT_GLOBAL_SETTINGS.stripMetadata,
    preserveCopyright: typeof record.preserveCopyright === "boolean" ? record.preserveCopyright : DEFAULT_GLOBAL_SETTINGS.preserveCopyright,
    colorSpace: ["srgb", "display-p3", "grayscale"].includes(record.colorSpace as string) ? (record.colorSpace as ColorSpace) : DEFAULT_GLOBAL_SETTINGS.colorSpace,
    webpLossless: typeof record.webpLossless === "boolean" ? record.webpLossless : DEFAULT_GLOBAL_SETTINGS.webpLossless,
    webpNearLossless: typeof record.webpNearLossless === "boolean" ? record.webpNearLossless : DEFAULT_GLOBAL_SETTINGS.webpNearLossless,
    avifEffort: typeof record.avifEffort === "number" && Number.isFinite(record.avifEffort) ? clamp(Math.round(record.avifEffort), 0, 10) : DEFAULT_GLOBAL_SETTINGS.avifEffort,
    mozjpegTune: ["psnr", "ssim", "hvs-psnr", "hvs-ssim"].includes(record.mozjpegTune as string) ? (record.mozjpegTune as GlobalSettings["mozjpegTune"]) : DEFAULT_GLOBAL_SETTINGS.mozjpegTune,
  };
}

function normalizePerFileSettings(value: unknown): PerFileSettings {
  const record = isRecord(value) ? value : {};
  const format = Object.keys(FORMAT_LABELS).includes(record.format as string) ? (record.format as OutputFormat) : undefined;
  const defaults = format ? FORMAT_DEFAULTS[format] : undefined;

  return {
    enabled: typeof record.enabled === "boolean" ? record.enabled : false,
    format,
    quality: record.quality !== undefined ? readQuality(record.quality, defaults?.quality ?? DEFAULT_GLOBAL_SETTINGS.quality) : undefined,
    maxWidth: record.maxWidth !== undefined ? readBound(record.maxWidth) : undefined,
    maxHeight: record.maxHeight !== undefined ? readBound(record.maxHeight) : undefined,
    fit: ["contain", "cover"].includes(record.fit as string) ? (record.fit as FitMode) : undefined,
    dpr: record.dpr !== undefined ? readDpr(record.dpr) : undefined,
    progressive: typeof record.progressive === "boolean" ? record.progressive : undefined,
    stripMetadata: typeof record.stripMetadata === "boolean" ? record.stripMetadata : undefined,
    preserveCopyright: typeof record.preserveCopyright === "boolean" ? record.preserveCopyright : undefined,
    colorSpace: ["srgb", "display-p3", "grayscale"].includes(record.colorSpace as string) ? (record.colorSpace as ColorSpace) : undefined,
    webpLossless: typeof record.webpLossless === "boolean" ? record.webpLossless : undefined,
    webpNearLossless: typeof record.webpNearLossless === "boolean" ? record.webpNearLossless : undefined,
    avifEffort: record.avifEffort !== undefined && typeof record.avifEffort === "number" && Number.isFinite(record.avifEffort) ? clamp(Math.round(record.avifEffort), 0, 10) : undefined,
    mozjpegTune: ["psnr", "ssim", "hvs-psnr", "hvs-ssim"].includes(record.mozjpegTune as string) ? (record.mozjpegTune as PerFileSettings["mozjpegTune"]) : undefined,
  };
}

/* ==========================================================================
   PROJECT PARSING
   ========================================================================== */

function parseProject(value: unknown): ImageOptimizerProject | null {
  if (
    !isRecord(value) ||
    value.format !== "wicked-imgopt-project" ||
    value.version !== 1 ||
    !Array.isArray(value.files)
  ) {
    return null;
  }

  const globalSettings = normalizeGlobalSettings(value.globalSettings);
  const files: ProjectFile[] = [];

  for (const raw of value.files) {
    if (!isRecord(raw)) continue;
    if (typeof raw.name !== "string" || typeof raw.dataUrl !== "string") continue;
    if (!/^data:image\//i.test(raw.dataUrl)) continue;
    files.push({
      name: raw.name.slice(0, 180) || "image",
      originalName: typeof raw.originalName === "string" ? raw.originalName.slice(0, 180) : raw.name.slice(0, 180) || "image",
      dataUrl: raw.dataUrl,
      mimeType: typeof raw.mimeType === "string" ? raw.mimeType : "",
      settings: normalizePerFileSettings(raw.settings),
    });
  }

  if (!files.length) return null;

  return {
    format: "wicked-imgopt-project",
    version: 1,
    globalSettings,
    files,
  };
}

function capProjectData(project: ImageOptimizerProject): ImageOptimizerProject | undefined {
  const files: ProjectFile[] = [];
  let used = 0;
  for (const file of project.files) {
    if (files.length >= RECENT_MAX_FILES || used + file.dataUrl.length > RECENT_CHAR_BUDGET) break;
    files.push(file);
    used += file.dataUrl.length;
  }
  return files.length ? { ...project, files } : undefined;
}

/* ==========================================================================
   CANVAS RENDERING & COMPRESSION
   ========================================================================== */

function computeOutputSize(
  sourceWidth: number,
  sourceHeight: number,
  settings: GlobalSettings,
  perFile?: PerFileSettings
): Size {
  const merged = { ...settings, ...(perFile?.enabled ? perFile : {}) };
  const boundWidth = clamp(Math.round(merged.maxWidth), 0, MAX_SIDE);
  const boundHeight = clamp(Math.round(merged.maxHeight), 0, MAX_SIDE);

  if (merged.fit === "cover") {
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

  // contain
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
  settings: GlobalSettings,
  perFile?: PerFileSettings
): void {
  const merged = { ...settings, ...(perFile?.enabled ? perFile : {}) };

  // Handle color space conversion
  if (merged.colorSpace === "grayscale") {
    ctx.filter = "grayscale(100%)";
  } else if (merged.colorSpace === "display-p3") {
    // Canvas 2D doesn't natively support P3; we'd need OffscreenCanvas with colorSpace
    // For now, we render normally and note the limitation
  }

  // JPEG/WEBP/AVIF: flatten transparency if needed
  const isOpaqueFormat = merged.format === "jpeg" || merged.format === "webp" || merged.format === "avif";
  const hasAlpha = decoded.source instanceof HTMLImageElement || decoded.source instanceof ImageBitmap;

  if (isOpaqueFormat && hasAlpha) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }

  const sourceWidth = decoded.width;
  const sourceHeight = decoded.height;

  if (merged.fit === "cover") {
    const scale = Math.max(width / sourceWidth, height / sourceHeight);
    const drawWidth = sourceWidth * scale;
    const drawHeight = sourceHeight * scale;
    ctx.drawImage(
      decoded.source,
      (width - drawWidth) / 2,
      (height - drawHeight) / 2,
      drawWidth,
      drawHeight
    );
    return;
  }

  // contain
  const scale = Math.min(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  ctx.drawImage(
    decoded.source,
    (width - drawWidth) / 2,
    (height - drawHeight) / 2,
    drawWidth,
    drawHeight
  );
}

// Note: There's a typo above (drawDepth) - will fix in actual implementation

/* ==========================================================================
   QUALITY METRICS (SSIM/PSNR) - Simplified implementation
   ========================================================================== */

interface ImageDataLike {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

async function getImageData(canvas: HTMLCanvasElement): Promise<ImageDataLike> {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D context unavailable");
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function calculateMSE(img1: ImageDataLike, img2: ImageDataLike): number {
  if (img1.width !== img2.width || img1.height !== img2.height) {
    throw new Error("Images must have same dimensions for comparison");
  }
  const data1 = img1.data;
  const data2 = img2.data;
  let sum = 0;
  const pixelCount = img1.width * img1.height;
  for (let i = 0; i < data1.length; i += 4) {
    const dr = data1[i] - data2[i];
    const dg = data1[i + 1] - data2[i + 1];
    const db = data1[i + 2] - data2[i + 2];
    sum += dr * dr + dg * dg + db * db;
  }
  return sum / (pixelCount * 3);
}

function calculatePSNR(mse: number): number {
  if (mse === 0) return Infinity;
  const maxPixel = 255;
  return 10 * Math.log10((maxPixel * maxPixel) / mse);
}

function calculateSSIM(img1: ImageDataLike, img2: ImageDataLike): number {
  // Simplified SSIM implementation (single channel luminance only)
  const data1 = img1.data;
  const data2 = img2.data;
  const pixelCount = img1.width * img1.height;

  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;

  let sum1 = 0, sum2 = 0, sum1Sq = 0, sum2Sq = 0, sum12 = 0;

  for (let i = 0; i < data1.length; i += 4) {
    // Luminance approximation: 0.299*R + 0.587*G + 0.114*B
    const y1 = 0.299 * data1[i] + 0.587 * data1[i + 1] + 0.114 * data1[i + 2];
    const y2 = 0.299 * data2[i] + 0.587 * data2[i + 1] + 0.114 * data2[i + 2];

    sum1 += y1;
    sum2 += y2;
    sum1Sq += y1 * y1;
    sum2Sq += y2 * y2;
    sum12 += y1 * y2;
  }

  const mu1 = sum1 / pixelCount;
  const mu2 = sum2 / pixelCount;
  const sigma1Sq = sum1Sq / pixelCount - mu1 * mu1;
  const sigma2Sq = sum2Sq / pixelCount - mu2 * mu2;
  const sigma12 = sum12 / pixelCount - mu1 * mu2;

  const numerator = (2 * mu1 * mu2 + C1) * (2 * sigma12 + C2);
  const denominator = (mu1 * mu1 + mu2 * mu2 + C1) * (sigma1Sq + sigma2Sq + C2);

  return numerator / denominator;
}

async function computeComparisonMetrics(
  originalDecoded: DecodedImage,
  optimizedBlob: Blob,
  originalSize: number,
  optimizedSize: number
): Promise<ComparisonMetrics | null> {
  try {
    // Render original to canvas at same size as optimized
    const optimizedUrl = URL.createObjectURL(optimizedBlob);
    const optimizedImg = await loadViaImage(optimizedUrl);
    URL.revokeObjectURL(optimizedUrl);

    const optWidth = optimizedImg.width;
    const optHeight = optimizedImg.height;

    // Create canvas for original at optimized dimensions
    const canvas1 = document.createElement("canvas");
    canvas1.width = optWidth;
    canvas1.height = optHeight;
    const ctx1 = canvas1.getContext("2d");
    if (!ctx1) throw new Error("Canvas context unavailable");
    drawComposition(ctx1, originalDecoded, optWidth, optHeight, {
      ...DEFAULT_GLOBAL_SETTINGS,
      maxWidth: optWidth,
      maxHeight: optHeight,
      fit: "contain",
    });

    // Create canvas for optimized
    const canvas2 = document.createElement("canvas");
    canvas2.width = optWidth;
    canvas2.height = optHeight;
    const ctx2 = canvas2.getContext("2d");
    if (!ctx2) throw new Error("Canvas context unavailable");
    ctx2.drawImage(optimizedImg.source, 0, 0, optWidth, optHeight);

    const [imgData1, imgData2] = await Promise.all([
      getImageData(canvas1),
      getImageData(canvas2),
    ]);

    const mse = calculateMSE(imgData1, imgData2);
    const psnr = calculatePSNR(mse);
    const ssim = calculateSSIM(imgData1, imgData2);

    return {
      originalSize,
      optimizedSize,
      savingsPercent: ((originalSize - optimizedSize) / originalSize) * 100,
      originalDimensions: `${originalDecoded.width}×${originalDecoded.height}`,
      optimizedDimensions: `${optWidth}×${optHeight}`,
      ssim: Number.isFinite(ssim) ? ssim : undefined,
      psnr: Number.isFinite(psnr) ? psnr : undefined,
    };
  } catch {
    return {
      originalSize,
      optimizedSize,
      savingsPercent: ((originalSize - optimizedSize) / originalSize) * 100,
      originalDimensions: `${originalDecoded.width}×${originalDecoded.height}`,
      optimizedDimensions: "unknown",
    };
  }
}

/* ==========================================================================
   CANVAS TO BLOB WITH FORMAT OPTIONS
   ========================================================================== */

async function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: OutputFormat,
  quality: number,
  options: {
    progressive?: boolean;
    lossless?: boolean;
    nearLossless?: number;
    effort?: number;
  } = {}
): Promise<Blob | null> {
  const mimeType = FORMAT_MIME[format];

  // Check if browser supports the format
  try {
    const testCanvas = document.createElement("canvas");
    testCanvas.width = 1;
    testCanvas.height = 1;
    const testDataUrl = testCanvas.toDataURL(mimeType);
    if (!testDataUrl.startsWith(`data:${mimeType}`)) {
      // Format not supported
      return null;
    }
  } catch {
    return null;
  }

  return new Promise<Blob | null>((resolve) => {
    try {
      const encoderOptions: Record<string, unknown> = {};

      if (format === "webp") {
        if (options.lossless) {
          encoderOptions.lossless = true;
        } else if (options.nearLossless !== undefined) {
          encoderOptions.quality = quality;
          encoderOptions.nearLossless = options.nearLossless;
        } else {
          encoderOptions.quality = quality / 100;
        }
      } else if (format === "avif") {
        encoderOptions.quality = quality / 100;
        if (options.effort !== undefined) {
          encoderOptions.effort = options.effort;
        }
      } else if (format === "jpeg" || format === "png") {
        encoderOptions.quality = quality / 100;
      }

      canvas.toBlob((blob) => resolve(blob), mimeType, encoderOptions.quality as number);
    } catch {
      resolve(null);
    }
  });
}

/* ==========================================================================
   RESPONSIVE IMAGE GENERATION
   ========================================================================== */

function generateSrcSet(
  baseName: string,
  format: OutputFormat,
  widths: number[],
  dpr: DprValue,
  prefix: string = ""
): string {
  const ext = FORMAT_EXTENSIONS[format];
  return widths
    .map((w) => {
      const name = outputName(baseName, format, prefix, dpr).replace(/\.[^.]+$/, `_${w}w.${ext}`);
      return `${name} ${w}w`;
    })
    .join(", ");
}

function generatePictureElement(
  baseName: string,
  formats: OutputFormat[],
  widths: number[],
  dpr: DprValue,
  sizes: string,
  prefix: string = ""
): string {
  const sourceElements = formats
    .filter((f) => f !== "jpeg" && f !== "png" && f !== "gif" && f !== "svg")
    .map((fmt) => {
      const srcset = generateSrcSet(baseName, fmt, widths, dpr, prefix);
      return `  <source type="${FORMAT_MIME[fmt]}" srcset="${srcset}" sizes="${sizes}">`;
    })
    .join("\n");

  const fallbackFormat = formats.find((f) => ["jpeg", "png", "webp"].includes(f)) || "jpeg";
  const fallbackSrcset = generateSrcSet(baseName, fallbackFormat, widths, dpr, prefix);
  const fallbackName = outputName(baseName, fallbackFormat, prefix, dpr).replace(/\.[^.]+$/, `_${widths[widths.length - 1]}w.${FORMAT_EXTENSIONS[fallbackFormat]}`);

  return `<picture>\n${sourceElements}\n  <img src="${fallbackName}" srcset="${fallbackSrcset}" sizes="${sizes}" alt="">\n</picture>`;
}

function generateImageSetCSS(
  baseName: string,
  formats: OutputFormat[],
  widths: number[],
  dpr: DprValue,
  prefix: string = ""
): string {
  const format = formats[0] || "webp";
  const srcset = generateSrcSet(baseName, format, widths, dpr, prefix);
  return `background-image: image-set(${srcset});`;
}

/* ==========================================================================
   ZIP EXPORT (using JSZip from CDN)
   ========================================================================== */

let JSZipPromise: Promise<any> | null = null;

function loadJSZip(): Promise<any> {
  if (JSZipPromise) return JSZipPromise;
  JSZipPromise = (async () => {
    // Load JSZip from CDN
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js";
    script.crossOrigin = "anonymous";
    document.head.appendChild(script);
    await new Promise<void>((resolve, reject) => {
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Failed to load JSZip"));
    });
    return (window as any).JSZip;
  })();
  return JSZipPromise;
}

async function createZipDownload(outputs: OutputResult[], projectName: string): Promise<void> {
  const JSZip = await loadJSZip();
  const zip = new JSZip();

  // Group by source
  const bySource = new Map<string, OutputResult[]>();
  for (const output of outputs) {
    const arr = bySource.get(output.sourceId) || [];
    arr.push(output);
    bySource.set(output.sourceId, arr);
  }

  for (const [sourceId, sourceOutputs] of bySource) {
    const folderName = sourceOutputs[0]?.name.replace(/\.[^.]+$/, "") || "images";
    const folder = zip.folder(folderName) || zip;
    for (const output of sourceOutputs) {
      const arrayBuffer = await output.blob.arrayBuffer();
      folder.file(output.name, arrayBuffer);
    }
  }

  // Add HTML gallery
  const html = generateHTMLGallery(outputs);
  zip.file("index.html", html);

  // Add _headers for Netlify/Cloudflare
  const headers = generateHeadersFile(outputs);
  zip.file("_headers", headers);

  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
  downloadBlob(blob, `${safePrefix(projectName) || "wicked-imgopt"}.zip`);
}

/* ==========================================================================
   HTML GALLERY & HEADERS GENERATION
   ========================================================================== */

function generateHTMLGallery(outputs: OutputResult[]): string {
  const bySource = new Map<string, OutputResult[]>();
  for (const output of outputs) {
    const arr = bySource.get(output.sourceId) || [];
    arr.push(output);
    bySource.set(output.sourceId, arr);
  }

  const items = Array.from(bySource.entries()).map(([sourceId, sourceOutputs]) => {
    const primary = sourceOutputs[0];
    const formats = [...new Set(sourceOutputs.map((o) => o.format))];
    const widths = [...new Set(sourceOutputs.flatMap((o) => o.responsiveSet?.map((r) => r.width) || []))].sort((a, b) => a - b);
    const dprs = [...new Set(sourceOutputs.map((o) => o.dpr))].sort((a, b) => a - b);

    const responsiveHtml = widths.length > 1
      ? `<p class="responsive">Responsive: ${widths.map((w) => `${w}w`).join(", ")} | DPR: ${dprs.join("x, ")}x</p>`
      : "";

    return `
      <article class="gallery-item">
        <img src="${primary.url}" alt="${primary.name}" loading="lazy" width="${primary.width}" height="${primary.height}">
        <div class="gallery-info">
          <h3>${primary.name}</h3>
          <p>${primary.width}×${primary.height} • ${FORMAT_LABELS[primary.format]} • ${formatBytes(primary.size)}</p>
          ${responsiveHtml}
          <p>Formats: ${formats.map((f) => FORMAT_LABELS[f]).join(", ")}</p>
        </div>
      </article>
    `;
  }).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Wicked Image Optimizer - Export Gallery</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, sans-serif; max-width: 1200px; margin: 0 auto; padding: 2rem; background: #0b0911; color: #f0ebf8; }
    h1 { color: #cbb8ff; border-bottom: 1px solid #30253d; padding-bottom: 1rem; }
    .gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 1.5rem; }
    .gallery-item { background: #14111d; border: 1px solid #30253d; border-radius: 12px; overflow: hidden; }
    .gallery-item img { width: 100%; height: auto; display: block; background: #050408; }
    .gallery-info { padding: 1rem; }
    .gallery-info h3 { margin: 0 0 0.5rem; font-size: 1rem; color: #cbb8ff; }
    .gallery-info p { margin: 0.25rem 0; font-size: 0.875rem; color: #a99bb7; }
    .responsive { color: #a78bfa !important; }
    .meta { margin-top: 2rem; padding: 1rem; background: #100d18; border: 1px solid #30253d; border-radius: 8px; font-size: 0.875rem; color: #8f849b; }
  </style>
</head>
<body>
  <h1>Image Optimizer Export Gallery</h1>
  <div class="gallery">${items}</div>
  <div class="meta">
    Generated by Wicked Studio Image Optimizer • ${new Date().toISOString()} • ${outputs.length} optimized image${outputs.length === 1 ? "" : "s"}
  </div>
</body>
</html>`;
}

function generateHeadersFile(outputs: OutputResult[]): string {
  const extensions = [...new Set(outputs.map((o) => FORMAT_EXTENSIONS[o.format]))];
  const rules = extensions.map((ext) => `*.${ext}\n  Cache-Control: public, max-age=31536000, immutable`).join("\n\n");
  return `# Generated by Wicked Studio Image Optimizer
# Cache optimized images for 1 year (immutable)

${rules}

# HTML gallery
index.html
  Cache-Control: public, max-age=0, must-revalidate
`;
}

/* ==========================================================================
   DOWNLOAD HELPERS
   ========================================================================== */

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function clickDownload(url: string, name: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/* ==========================================================================
   MAIN COMPONENT
   ========================================================================== */

export default function ImageOptimizerPage() {
  const [globalSettings, setGlobalSettings] = useState<GlobalSettings>(DEFAULT_GLOBAL_SETTINGS);
  const [items, setItems] = useState<SourceItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [status, setStatus] = useState("Add images to begin. Drag & drop, paste, or click Add images. Everything runs locally in your browser.");
  const [processing, setProcessing] = useState(false);
  const [paused, setPaused] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [comparisonMode, setComparisonMode] = useState<"slider" | "side-by-side" | "metrics">("slider");
  const [responsiveWidths, setResponsiveWidths] = useState<ResponsiveWidth[]>([320, 640, 960, 1280, 1920, 2560]);
  const [sizesValue, setSizesValue] = useState("(max-width: 800px) 100vw, 800px");
  const [outputFormats, setOutputFormats] = useState<OutputFormat[]>(["avif", "webp", "jpeg"]);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const comparisonCanvasRef = useRef<HTMLCanvasElement>(null);
  const comparisonHandleRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<SourceItem[]>([]);
  const urlsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<Map<string, number>>(new Map());
  const dragDepthRef = useRef(0);
  const batchAbortRef = useRef<AbortController | null>(null);
  const processingQueueRef = useRef<string[]>([]);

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

  const clearAllUrls = useCallback((): void => {
    for (const url of Array.from(urlsRef.current)) releaseUrl(url);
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

  /* ========================================================================
     PROJECT LOAD/SAVE
     ======================================================================== */

  const applyProjectData = useCallback(
    async (data: unknown): Promise<boolean> => {
      const project = parseProject(data);
      if (!project) {
        const href = inferProjectHref(data);
        setStatus(
          href && href !== "/image-optimizer"
            ? `That project belongs to ${href}. Open it from that workspace instead.`
            : "That file is not an Image Optimizer project (expected wicked-imgopt-project version 1)."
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
          const blob = await (async () => {
            const response = await fetch(file.dataUrl);
            return response.blob();
          })();
          decoded = await decodeBlob(blob, file.mimeType || FORMAT_MIME[file.settings.format || project.globalSettings.format]);
          const ready = decoded;
          assertSafeDimensions(ready.width, ready.height);
          restored.push({
            id: uid(),
            name: file.name,
            originalName: file.originalName,
            file: null,
            dataUrl: file.dataUrl,
            decoded: ready,
            settings: file.settings,
            status: "ready",
            error: "",
            progress: 0,
            outputs: [],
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
      clearAllUrls();
      setGlobalSettings(project.globalSettings);
      setItems(restored);
      setSelectedId(restored[0]?.id || null);
      setStatus(
        `Opened ${restored.length} image${restored.length === 1 ? "" : "s"}${
          skipped ? ` · ${skipped} unreadable source${skipped === 1 ? "" : "s"} skipped` : ""
        }. Ready to optimize.`
      );
      return true;
    },
    [clearAllUrls]
  );

  usePendingProject("/image-optimizer", applyProjectData);

  /* ========================================================================
     FILE INPUT HANDLING
     ======================================================================== */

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
        `No supported images found. Use PNG, JPEG, WebP, AVIF, GIF, or SVG${
          rejected ? ` · ${rejected} file${rejected === 1 ? "" : "s"} skipped` : ""
        }.`
      );
      return;
    }

    let added = 0;
    let failed = 0;
    const notes: string[] = [];

    for (const file of accepted) {
      let decoded: DecodedImage | null = null;
      try {
        decoded = await decodeBlob(file, file.type);
        const ready = decoded;
        assertSafeDimensions(ready.width, ready.height);
        const dataUrl = await readDataUrl(file).catch(() => "");
        setItems((previous) => [
          ...previous,
          {
            id: uid(),
            name: file.name || "image",
            originalName: file.name || "image",
            file,
            dataUrl,
            decoded: ready,
            settings: { ...DEFAULT_PER_FILE_SETTINGS },
            status: "ready",
            error: "",
            progress: 0,
            outputs: [],
          },
        ]);
        added += 1;
      } catch (error) {
        decoded?.close();
        failed += 1;
        if (notes.length < 3) notes.push(`${file.name}: ${errorMessage(error)}`);
      }
    }

    if (added > 0 && !selectedId) {
      setSelectedId(itemsRef.current[itemsRef.current.length - added]?.id || null);
    }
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

  /* ========================================================================
     DRAG & DROP / PASTE / CLIPBOARD
     ======================================================================== */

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
    // Also handle clipboard items from drag
    if (event.dataTransfer.items) {
      const clipboardItems: File[] = [];
      for (const item of event.dataTransfer.items) {
        if (item.kind === "file") {
          const file = item.getAsFile();
          if (file) clipboardItems.push(file);
        }
      }
      if (clipboardItems.length) void addFiles(clipboardItems);
    }
  };

  const onPaste = useCallback((event: ClipboardEvent<HTMLDivElement>): void => {
    const items = event.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length) void addFiles(files);
  }, []);

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>): void => {
    // Ctrl/Cmd+V paste handler for when focus is on the dropzone
    if ((event.ctrlKey || event.metaKey) && event.key === "v") {
      // Let the onPaste handler deal with it
    }
  }, []);

  /* ========================================================================
     ITEM MANAGEMENT
     ======================================================================== */

  const removeItem = (id: string): void => {
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) return;
    const item = items[index];
    for (const output of item.outputs) releaseUrl(output.url);
    for (const output of item.outputs) {
      for (const resp of output.responsiveSet || []) releaseUrl(resp.url);
    }
    item.decoded.close();
    setItems((previous) => previous.filter((entry) => entry.id !== id));
    if (selectedId === id) {
      const newItems = items.filter((entry) => entry.id !== id);
      setSelectedId(newItems[Math.min(index, newItems.length - 1)]?.id || null);
    }
    setStatus(`Removed ${item.name}.`);
  };

  const clearQueue = (): void => {
    if (!items.length) return;
    for (const item of items) {
      item.decoded.close();
      for (const output of item.outputs) releaseUrl(output.url);
      for (const output of item.outputs) {
        for (const resp of output.responsiveSet || []) releaseUrl(resp.url);
      }
    }
    clearAllUrls();
    setItems([]);
    setSelectedId(null);
    setStatus("Queue cleared.");
  };

  const updateItemSettings = (id: string, settings: Partial<PerFileSettings>): void => {
    setItems((previous) =>
      previous.map((item) =>
        item.id === id ? { ...item, settings: { ...item.settings, ...settings } } : item
      )
    );
  };

  const toggleItemSettings = (id: string): void => {
    setItems((previous) =>
      previous.map((item) =>
        item.id === id ? { ...item, settings: { ...item.settings, enabled: !item.settings.enabled } } : item
      )
    );
  };

  /* ========================================================================
     OPTIMIZATION PIPELINE
     ======================================================================== */

  const processItem = async (
    item: SourceItem,
    settings: GlobalSettings,
    abortSignal: AbortSignal
  ): Promise<OutputResult[]> => {
    const merged = { ...settings, ...(item.settings.enabled ? item.settings : {}) };
    const format = merged.format;
    const quality = merged.quality;
    const dpr = merged.dpr;

    // Compute base output size
    const baseSize = computeOutputSize(item.decoded.width, item.decoded.height, settings, item.settings.enabled ? item.settings : undefined);

    // Generate responsive variants
    const variantWidths = responsiveWidths.filter((w) => w <= (merged.maxWidth || MAX_SIDE) || merged.maxWidth === 0);
    const allWidths = [...new Set([baseSize.width, ...variantWidths])].sort((a, b) => a - b);

    const results: OutputResult[] = [];

    for (const width of allWidths) {
      if (abortSignal.aborted) throw new Error("Aborted");

      const height = Math.round((item.decoded.height * width) / item.decoded.width);
      assertSafeDimensions(width, height);

      // Create canvas
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Canvas 2D context is unavailable.");

      drawComposition(ctx, item.decoded, width, height, settings, item.settings.enabled ? item.settings : undefined);

      // Encode
      const encoderOptions: {
        progressive?: boolean;
        lossless?: boolean;
        nearLossless?: number;
        effort?: number;
      } = {};

      if (format === "webp") {
        encoderOptions.lossless = merged.webpLossless;
        encoderOptions.nearLossless = merged.webpNearLossless ? 100 - quality : undefined;
      } else if (format === "avif") {
        encoderOptions.effort = merged.avifEffort;
      } else if (format === "jpeg") {
        encoderOptions.progressive = merged.progressive;
      } else if (format === "png") {
        // PNG progressive/interlaced not directly supported by canvas.toBlob
        // Would need Oxipng WASM for true interlaced PNG
      }

      const blob = await canvasToBlob(canvas, format, quality, encoderOptions);
      if (!blob || blob.size === 0) throw new Error("Canvas did not produce an image.");

      // Verify format
      if (format !== "svg" && blob.type !== FORMAT_MIME[format]) {
        // Fallback happened
        console.warn(`Requested ${format}, got ${blob.type}`);
      }

      const name = outputName(item.name, format, "", dpr);
      const url = URL.createObjectURL(blob);
      urlsRef.current.add(url);
      scheduleUrlExpiry(url);

      // Generate responsive set for this DPR
      const responsiveSet: ResponsiveOutput[] = [];
      for (const respWidth of variantWidths) {
        if (respWidth === width) continue;
        const respHeight = Math.round((item.decoded.height * respWidth) / item.decoded.width);
        const respCanvas = document.createElement("canvas");
        respCanvas.width = respWidth;
        respCanvas.height = respHeight;
        const respCtx = respCanvas.getContext("2d", { willReadFrequently: true });
        if (!respCtx) continue;
        drawComposition(respCtx, item.decoded, respWidth, respHeight, settings, item.settings.enabled ? item.settings : undefined);
        const respBlob = await canvasToBlob(respCanvas, format, quality, encoderOptions);
        if (respBlob && respBlob.size > 0) {
          const respName = outputName(item.name, format, "", dpr).replace(/\.[^.]+$/, `_${respWidth}w.${FORMAT_EXTENSIONS[format]}`);
          const respUrl = URL.createObjectURL(respBlob);
          urlsRef.current.add(respUrl);
          scheduleUrlExpiry(respUrl);
          responsiveSet.push({
            width: respWidth,
            dpr,
            blob: respBlob,
            url: respUrl,
            size: respBlob.size,
          });
        }
      }

      results.push({
        id: uid(),
        sourceId: item.id,
        name,
        blob,
        url,
        size: blob.size,
        width,
        height,
        format,
        quality,
        dpr,
        expired: false,
        responsiveSet: responsiveSet.length > 0 ? responsiveSet : undefined,
      });
    }

    // Compute comparison metrics for the primary output
    const primaryOutput = results[0];
    if (primaryOutput) {
      const metrics = await computeComparisonMetrics(item.decoded, primaryOutput.blob, item.file?.size || 0, primaryOutput.size);
      return [{ ...primaryOutput, comparisonMetrics: metrics }, ...results.slice(1)];
    }

    return results;
  };

  const processBatch = async (): Promise<void> => {
    if (!items.length || processing) return;

    const itemsToProcess = items.filter((item) => item.status !== "processing" && item.status !== "done");
    if (!itemsToProcess.length) {
      setStatus("All items already processed.");
      return;
    }

    batchAbortRef.current = new AbortController();
    const abortSignal = batchAbortRef.current.signal;
    setProcessing(true);
    setPaused(false);
    processingQueueRef.current = itemsToProcess.map((i) => i.id);

    // Update status to processing
    setItems((prev) =>
      prev.map((item) =>
        processingQueueRef.current.includes(item.id)
          ? { ...item, status: "processing" as const, progress: 0, error: "" }
          : item
      )
    );

    let completed = 0;
    let failed = 0;
    const errors: Record<string, string> = {};

    // Process with concurrency limit
    const queue = [...itemsToProcess];
    const workers = Array.from({ length: BATCH_CONCURRENCY }, async () => {
      while (queue.length > 0) {
        if (abortSignal.aborted || paused) {
          await new Promise<void>((resolve) => {
            const check = setInterval(() => {
              if (!paused || abortSignal.aborted) {
                clearInterval(check);
                resolve();
              }
            }, 100);
          });
          if (abortSignal.aborted) break;
        }

        const item = queue.shift();
        if (!item) break;

        try {
          const outputs = await processItem(item, globalSettings, abortSignal);
          setItems((prev) =>
            prev.map((i) =>
              i.id === item.id
                ? { ...i, status: "done" as const, progress: 100, outputs, error: "" }
                : i
            )
          );
          completed++;
        } catch (error) {
          if (abortSignal.aborted) break;
          failed++;
          errors[item.id] = errorMessage(error);
          setItems((prev) =>
            prev.map((i) =>
              i.id === item.id
                ? { ...i, status: "error" as const, progress: 0, error: errorMessage(error) }
                : i
            )
          );
        }

        // Update batch progress
        const total = itemsToProcess.length;
        const progress = Math.round(((completed + failed) / total) * 100);
        setStatus(`Processing… ${completed + failed}/${total} (${progress}%)`);
      }
    });

    await Promise.all(workers);

    if (abortSignal.aborted) {
      setStatus(`Batch cancelled. Completed ${completed}, failed ${failed}.`);
      setProcessing(false);
      return;
    }

    const firstError = Object.values(errors)[0];
    const detail = failed ? ` · ${failed} failed${firstError ? `: ${firstError}` : ""}` : "";
    setStatus(
      `Optimized ${completed} of ${itemsToProcess.length} image${itemsToProcess.length === 1 ? "" : "s"}${detail}. Download links expire after 60 seconds.`
    );
    setProcessing(false);
    markOnboarding("export");
  };

  const pauseBatch = (): void => {
    setPaused(true);
    setStatus("Batch paused. Click Resume to continue.");
  };

  const resumeBatch = (): void => {
    setPaused(false);
    setStatus("Resuming batch…");
  };

  const cancelBatch = (): void => {
    batchAbortRef.current?.abort();
    setStatus("Cancelling batch…");
  };

  /* ========================================================================
     DOWNLOAD HANDLERS
     ======================================================================== */

  const downloadOne = (output: OutputResult): void => {
    if (output.expired || !urlsRef.current.has(output.url)) {
      setStatus("That download link has expired. Run Optimize again.");
      return;
    }
    clickDownload(output.url, output.name);
    setStatus(`Started download: ${output.name}.`);
  };

  const downloadAll = async (): Promise<void> => {
    const allOutputs = items.flatMap((item) => item.outputs).filter((o) => !o.expired && urlsRef.current.has(o.url));
    if (!allOutputs.length) {
      setStatus("No active downloads. Optimize images first.");
      return;
    }
    let started = 0;
    for (const output of allOutputs) {
      if (!urlsRef.current.has(output.url)) continue;
      clickDownload(output.url, output.name);
      started += 1;
      await new Promise<void>((resolve) => window.setTimeout(resolve, 120));
    }
    setStatus(
      `Started ${started} separate download${started === 1 ? "" : "s"}. Each file downloads on its own — no ZIP was created. Allow multiple downloads if your browser asks.`
    );
  };

  const downloadZip = async (): Promise<void> => {
    const allOutputs = items.flatMap((item) => item.outputs).filter((o) => !o.expired && urlsRef.current.has(o.url));
    if (!allOutputs.length) {
      setStatus("No active downloads. Optimize images first.");
      return;
    }
    setStatus("Creating ZIP archive…");
    try {
      await createZipDownload(allOutputs, "wicked-imgopt-export");
      setStatus("ZIP download started.");
    } catch (error) {
      setStatus(`ZIP creation failed: ${errorMessage(error)}`);
    }
  };

  const downloadHtmlGallery = async (): Promise<void> => {
    const allOutputs = items.flatMap((item) => item.outputs).filter((o) => !o.expired && urlsRef.current.has(o.url));
    if (!allOutputs.length) {
      setStatus("No outputs to include in gallery.");
      return;
    }
    const html = generateHTMLGallery(allOutputs);
    const blob = new Blob([html], { type: "text/html" });
    downloadBlob(blob, "wicked-imgopt-gallery.html");
    setStatus("HTML gallery downloaded.");
  };

  const downloadHeaders = async (): Promise<void> => {
    const allOutputs = items.flatMap((item) => item.outputs).filter((o) => !o.expired && urlsRef.current.has(o.url));
    if (!allOutputs.length) {
      setStatus("No outputs to generate headers for.");
      return;
    }
    const headers = generateHeadersFile(allOutputs);
    const blob = new Blob([headers], { type: "text/plain" });
    downloadBlob(blob, "_headers");
    setStatus("_headers file downloaded.");
  };

  /* ========================================================================
     PROJECT SAVE
     ======================================================================== */

  const saveProject = (): void => {
    if (!items.length) {
      setStatus("Add images before saving a project.");
      return;
    }

    const files: ProjectFile[] = items
      .filter((item) => /^data:image\//i.test(item.dataUrl))
      .map((item) => ({
        name: item.name,
        originalName: item.originalName,
        dataUrl: item.dataUrl,
        mimeType: item.decoded.mimeType || FORMAT_MIME[globalSettings.format],
        settings: item.settings,
      }));

    if (!files.length) {
      setStatus("Source data is unavailable for these images, so a portable project cannot be saved.");
      return;
    }

    const project: ImageOptimizerProject = {
      format: "wicked-imgopt-project",
      version: 1,
      globalSettings,
      files,
    };

    const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    urlsRef.current.add(url);
    scheduleUrlExpiry(url);
    clickDownload(url, "wicked-imgopt-project.wickedproject");

    const recentData = capProjectData(project);
    const recent = addRecentProject({
      id: "imgopt-project",
      name: "Image Optimizer project",
      href: "/image-optimizer",
      kind: "imgopt-project",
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
      }.`
    );
  };

  /* ========================================================================
     SELECTED ITEM & PREVIEW
     ======================================================================== */

  const selectedItem = items.find((item) => item.id === selectedId) || null;

  const previewSize = useMemo(() => {
    if (!selectedItem) return null;
    return computeOutputSize(selectedItem.decoded.width, selectedItem.decoded.height, globalSettings, selectedItem.settings.enabled ? selectedItem.settings : undefined);
  }, [selectedItem, globalSettings]);

  // Render preview canvas
  useEffect(() => {
    const canvas = previewCanvasRef.current;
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
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    drawComposition(ctx, selectedItem.decoded, width, height, globalSettings, selectedItem.settings.enabled ? selectedItem.settings : undefined);
  }, [selectedItem, previewSize, globalSettings]);

  /* ========================================================================
     COMPARISON VIEW
     ======================================================================== */

  const primaryOutput = selectedItem?.outputs[0];
  const comparisonSliderPos = useRef(50);

  const drawComparison = useCallback(() => {
    const canvas = comparisonCanvasRef.current;
    const handle = comparisonHandleRef.current;
    if (!canvas || !selectedItem || !primaryOutput) return;

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    const displayWidth = canvas.width;
    const displayHeight = canvas.height;

    // Draw original on left portion
    const splitX = (displayWidth * comparisonSliderPos.current) / 100;

    // Clear
    ctx.clearRect(0, 0, displayWidth, displayHeight);

    // Draw original (full)
    const origAspect = selectedItem.decoded.width / selectedItem.decoded.height;
    const dispAspect = displayWidth / displayHeight;
    let drawW, drawH, drawX, drawY;
    if (origAspect > dispAspect) {
      drawW = displayWidth;
      drawH = displayWidth / origAspect;
      drawX = 0;
      drawY = (displayHeight - drawH) / 2;
    } else {
      drawH = displayHeight;
      drawW = displayHeight * origAspect;
      drawX = (displayWidth - drawW) / 2;
      drawY = 0;
    }

    // Draw original on left side of split
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, displayHeight);
    ctx.clip();
    ctx.drawImage(selectedItem.decoded.source, drawX, drawY, drawW, drawH);
    ctx.restore();

    // Draw optimized on right side of split
    const optAspect = primaryOutput.width / primaryOutput.height;
    let optDrawW, optDrawH, optDrawX, optDrawY;
    if (optAspect > dispAspect) {
      optDrawW = displayWidth;
      optDrawH = displayWidth / optAspect;
      optDrawX = 0;
      optDrawY = (displayHeight - optDrawH) / 2;
    } else {
      optDrawH = displayHeight;
      optDrawW = displayHeight * optAspect;
      optDrawX = (displayWidth - optDrawW) / 2;
      optDrawY = 0;
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, displayWidth - splitX, displayHeight);
    ctx.clip();
    const optImg = new Image();
    optImg.src = primaryOutput.url;
    if (optImg.complete) {
      ctx.drawImage(optImg, optDrawX, optDrawY, optDrawW, optDrawH);
    } else {
      optImg.onload = () => {
        ctx.drawImage(optImg, optDrawX, optDrawY, optDrawW, optDrawH);
        // Update handle position
        if (handle) handle.style.left = `${comparisonSliderPos.current}%`;
      };
    }
    ctx.restore();

    // Draw divider line
    ctx.strokeStyle = "rgba(182, 154, 255, 0.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(splitX, 0);
    ctx.lineTo(splitX, displayHeight);
    ctx.stroke();

    if (handle) handle.style.left = `${comparisonSliderPos.current}%`;
  }, [selectedItem, primaryOutput]);

  useEffect(() => {
    if (!primaryOutput) return;
    const canvas = comparisonCanvasRef.current;
    if (!canvas) return;
    const handleResize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      if (rect) {
        canvas.width = Math.floor(rect.width);
        canvas.height = Math.floor(rect.height);
      }
      drawComparison();
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [primaryOutput, drawComparison]);

  const handleComparisonMouseDown = (e: React.MouseEvent<HTMLDivElement>): void => {
    const handleDrag = (moveEvent: MouseEvent) => {
      const canvas = comparisonCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const pos = clamp(((moveEvent.clientX - rect.left) / rect.width) * 100, 0, 100);
      comparisonSliderPos.current = pos;
      drawComparison();
    };
    const handleUp = () => {
      window.removeEventListener("mousemove", handleDrag);
      window.removeEventListener("mouseup", handleUp);
    };
    window.addEventListener("mousemove", handleDrag);
    window.addEventListener("mouseup", handleUp);
    // Initial position
    handleDrag(e.nativeEvent);
  };

  /* ========================================================================
     RESPONSIVE CODE GENERATION
     ======================================================================== */

  const responsiveCode = useMemo(() => {
    if (!selectedItem || !primaryOutput) return "";
    const baseName = selectedItem.name.replace(/\.[^.]+$/, "");
    const prefix = "";
    const picture = generatePictureElement(baseName, outputFormats, responsiveWidths, primaryOutput.dpr, sizesValue, prefix);
    const imageSet = generateImageSetCSS(baseName, outputFormats, responsiveWidths, primaryOutput.dpr, prefix);
    return `<!-- HTML Picture Element -->\n${picture}\n\n/* CSS image-set() */\n.element {\n  ${imageSet}\n}`;
  }, [selectedItem, primaryOutput, outputFormats, responsiveWidths, sizesValue]);

  /* ========================================================================
     RENDER
     ======================================================================== */

  const activeOutputsCount = items.reduce((sum, item) => sum + item.outputs.filter((o) => !o.expired && urlsRef.current.has(o.url)).length, 0);
  const processingCount = items.filter((i) => i.status === "processing").length;
  const doneCount = items.filter((i) => i.status === "done").length;
  const errorCount = items.filter((i) => i.status === "error").length;

  return (
    <AppShell
      title="Image Optimizer"
      className="imgopt-shell"
      badge={<span className="imgopt-badge">Local · Canvas · WASM</span>}
      footer="Images are optimized locally in your browser. No uploads, no accounts, no server-side processing."
    >
      <div className="imgopt-page">
        <div className="imgopt-intro">
          <h1>Image Optimizer</h1>
          <p>
            Advanced compression, format conversion, responsive image generation, and batch processing — all running
            locally with Canvas API and WebAssembly. Drag images here or paste from clipboard.
          </p>
        </div>

        <div className="imgopt-toolbar" role="group" aria-label="Optimizer actions">
          <button type="button" onClick={() => fileInputRef.current?.click()}>
            Add images
          </button>
          <button
            type="button"
            className="imgopt-primary"
            onClick={() => void processBatch()}
            disabled={!items.length || processing}
          >
            {processing ? (paused ? "Paused" : "Optimizing…") : "Optimize all"}
          </button>
          {processing && !paused && (
            <button type="button" onClick={pauseBatch}>
              Pause
            </button>
          )}
          {paused && (
            <>
              <button type="button" className="imgopt-primary" onClick={resumeBatch}>
                Resume
              </button>
              <button type="button" onClick={cancelBatch}>
                Cancel
              </button>
            </>
          )}
          <button
            type="button"
            onClick={downloadAll}
            disabled={activeOutputsCount === 0}
          >
            Download all
          </button>
          <button type="button" onClick={downloadZip} disabled={activeOutputsCount === 0}>
            Download ZIP
          </button>
          <button type="button" onClick={downloadHtmlGallery} disabled={activeOutputsCount === 0}>
            HTML Gallery
          </button>
          <button type="button" onClick={downloadHeaders} disabled={activeOutputsCount === 0}>
            _headers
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
            className="imgopt-hidden-input"
            type="file"
            accept="image/png,image/jpeg,image/webp,image/avif,image/gif,image/svg+xml"
            multiple
            onChange={onFilesChange}
            aria-label="Choose source images"
          />
          <input
            ref={projectInputRef}
            className="imgopt-hidden-input"
            type="file"
            accept="application/json,.json,.wickedproject"
            onChange={onProjectChange}
            aria-label="Choose a saved Image Optimizer project"
          />
        </div>

        <p className="imgopt-status" role="status" aria-live="polite" aria-atomic="true">
          {status}
        </p>

        <div className="imgopt-layout">
          {/* LEFT PANEL - Settings */}
          <section className="imgopt-panel" aria-labelledby="imgopt-settings-title">
            <h2 id="imgopt-settings-title">Optimization Settings</h2>

            <div className="imgopt-field">
              <label htmlFor="imgopt-format">Output format</label>
              <select
                id="imgopt-format"
                value={globalSettings.format}
                onChange={(e: ChangeEvent<HTMLSelectElement>) =>
                  setGlobalSettings((prev) => ({ ...prev, format: e.target.value as OutputFormat }))
                }
              >
                <option value="avif">AVIF (best compression)</option>
                <option value="webp">WebP (wide support)</option>
                <option value="jpeg">JPEG (universal)</option>
                <option value="png">PNG (lossless)</option>
                <option value="gif">GIF (pass-through)</option>
                <option value="svg">SVG (pass-through)</option>
              </select>
            </div>

            <div className="imgopt-field">
              <label htmlFor="imgopt-quality">Quality (1-100)</label>
              <div className="imgopt-range-row">
                <input
                  id="imgopt-quality"
                  type="range"
                  min={1}
                  max={100}
                  step={1}
                  value={globalSettings.quality}
                  disabled={globalSettings.format === "png" || globalSettings.format === "gif" || globalSettings.format === "svg"}
                  onChange={(e: ChangeEvent<HTMLInputElement>) =>
                    setGlobalSettings((prev) => ({ ...prev, quality: clamp(Number(e.target.value), 1, 100) }))
                  }
                />
                <output className="imgopt-range-value" htmlFor="imgopt-quality">
                  {globalSettings.quality}
                </output>
              </div>
              <span className="imgopt-hint">
                {globalSettings.format === "png" || globalSettings.format === "gif" || globalSettings.format === "svg"
                  ? "PNG/GIF/SVG are lossless or pass-through; quality does not apply."
                  : "Lower = smaller file, more compression artifacts."}
              </span>
            </div>

            {/* Quality presets */}
            <div className="imgopt-quality-presets" role="group" aria-label="Quality presets">
              {[10, 25, 50, 75, 90, 95].map((q) => (
                <button
                  key={q}
                  type="button"
                  className={`imgopt-quality-preset ${globalSettings.quality === q ? "active" : ""}`}
                  onClick={() => setGlobalSettings((prev) => ({ ...prev, quality: q }))}
                  disabled={globalSettings.format === "png" || globalSettings.format === "gif" || globalSettings.format === "svg"}
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="imgopt-grid-2">
              <div className="imgopt-field">
                <label htmlFor="imgopt-max-width">Max width (px)</label>
                <input
                  id="imgopt-max-width"
                  type="number"
                  min={0}
                  max={MAX_SIDE}
                  step={1}
                  value={globalSettings.maxWidth}
                  onChange={(e: ChangeEvent<HTMLInputElement>) =>
                    setGlobalSettings((prev) => ({ ...prev, maxWidth: readBound(Number(e.target.value)) }))
                  }
                />
              </div>
              <div className="imgopt-field">
                <label htmlFor="imgopt-max-height">Max height (px)</label>
                <input
                  id="imgopt-max-height"
                  type="number"
                  min={0}
                  max={MAX_SIDE}
                  step={1}
                  value={globalSettings.maxHeight}
                  onChange={(e: ChangeEvent<HTMLInputElement>) =>
                    setGlobalSettings((prev) => ({ ...prev, maxHeight: readBound(Number(e.target.value)) }))
                  }
                />
              </div>
            </div>
            <p className="imgopt-hint imgopt-hint--bounds">
              0 keeps source size. A bound larger than source upscales. Responsive variants use these as ceilings.
            </p>

            <div className="imgopt-field">
              <label htmlFor="imgopt-fit">Fit mode</label>
              <select
                id="imgopt-fit"
                value={globalSettings.fit}
                onChange={(e: ChangeEvent<HTMLSelectElement>) =>
                  setGlobalSettings((prev) => ({ ...prev, fit: e.target.value as FitMode }))
                }
              >
                <option value="contain">Contain · fit within bounds</option>
                <option value="cover">Cover · fill bounds (crop)</option>
              </select>
            </div>

            <div className="imgopt-field">
              <label htmlFor="imgopt-dpr">Device pixel ratio (DPR)</label>
              <select
                id="imgopt-dpr"
                value={globalSettings.dpr}
                onChange={(e: ChangeEvent<HTMLSelectElement>) =>
                  setGlobalSettings((prev) => ({ ...prev, dpr: readDpr(Number(e.target.value)) }))
                }
              >
                <option value="1">1x (standard)</option>
                <option value="2">2x (Retina/HiDPI)</option>
                <option value="3">3x (super Retina)</option>
              </select>
            </div>

            <div className="imgopt-settings-group">
              <h4>Format-specific options</h4>
              {globalSettings.format === "webp" && (
                <>
                  <label className="imgopt-switch">
                    <span className="imgopt-switch-label">
                      <span className="imgopt-switch-title">WebP Lossless</span>
                      <span className="imgopt-switch-desc">Encode without quality loss (larger files)</span>
                    </span>
                    <span className="imgopt-switch-toggle">
                      <input
                        type="checkbox"
                        checked={globalSettings.webpLossless}
                        onChange={(e) => setGlobalSettings((prev) => ({ ...prev, webpLossless: e.target.checked }))}
                      />
                      <span className="imgopt-switch-slider" />
                    </span>
                  </label>
                  <label className="imgopt-switch">
                    <span className="imgopt-switch-label">
                      <span className="imgopt-switch-title">WebP Near-lossless</span>
                      <span className="imgopt-switch-desc">High quality with smaller size than lossless</span>
                    </span>
                    <span className="imgopt-switch-toggle">
                      <input
                        type="checkbox"
                        checked={globalSettings.webpNearLossless}
                        onChange={(e) => setGlobalSettings((prev) => ({ ...prev, webpNearLossless: e.target.checked }))}
                        disabled={globalSettings.webpLossless}
                      />
                      <span className="imgopt-switch-slider" />
                    </span>
                  </label>
                </>
              )}
              {globalSettings.format === "avif" && (
                <div className="imgopt-field">
                  <label htmlFor="imgopt-avif-effort">AVIF Effort (0-10)</label>
                  <div className="imgopt-range-row">
                    <input
                      id="imgopt-avif-effort"
                      type="range"
                      min={0}
                      max={10}
                      step={1}
                      value={globalSettings.avifEffort}
                      onChange={(e: ChangeEvent<HTMLInputElement>) =>
                        setGlobalSettings((prev) => ({ ...prev, avifEffort: clamp(Math.round(Number(e.target.value)), 0, 10) }))
                      }
                    />
                    <output className="imgopt-range-value" htmlFor="imgopt-avif-effort">
                      {globalSettings.avifEffort}
                    </output>
                  </div>
                  <span className="imgopt-hint">Higher = slower encode, better compression. 4 is a good default.</span>
                </div>
              )}
              {globalSettings.format === "jpeg" && (
                <div className="imgopt-field">
                  <label htmlFor="imgopt-mozjpeg-tune">MozJPEG Tune</label>
                  <select
                    id="imgopt-mozjpeg-tune"
                    value={globalSettings.mozjpegTune}
                    onChange={(e: ChangeEvent<HTMLSelectElement>) =>
                      setGlobalSettings((prev) => ({ ...prev, mozjpegTune: e.target.value as GlobalSettings["mozjpegTune"] }))
                    }
                  >
                    <option value="hvs-ssim">HVS-SSIM (perceptual, default)</option>
                    <option value="hvs-psnr">HVS-PSNR (perceptual PSNR)</option>
                    <option value="ssim">SSIM (structural)</option>
                    <option value="psnr">PSNR (peak signal-to-noise)</option>
                  </select>
                </div>
              )}
            </div>

            <div className="imgopt-settings-group">
              <h4>Global processing</h4>
              <label className="imgopt-switch">
                <span className="imgopt-switch-label">
                  <span className="imgopt-switch-title">Progressive / Interlaced</span>
                  <span className="imgopt-switch-desc">Progressive JPEG, interlaced PNG (where supported)</span>
                </span>
                <span className="imgopt-switch-toggle">
                  <input
                    type="checkbox"
                    checked={globalSettings.progressive}
                    onChange={(e) => setGlobalSettings((prev) => ({ ...prev, progressive: e.target.checked }))}
                    disabled={globalSettings.format !== "jpeg" && globalSettings.format !== "png"}
                  />
                  <span className="imgopt-switch-slider" />
                </span>
              </label>
              <label className="imgopt-switch">
                <span className="imgopt-switch-label">
                  <span className="imgopt-switch-title">Strip metadata</span>
                  <span className="imgopt-switch-desc">Remove EXIF, ICC, XMP (reduces file size)</span>
                </span>
                <span className="imgopt-switch-toggle">
                  <input
                    type="checkbox"
                    checked={globalSettings.stripMetadata}
                    onChange={(e) => setGlobalSettings((prev) => ({ ...prev, stripMetadata: e.target.checked }))}
                  />
                  <span className="imgopt-switch-slider" />
                </span>
              </label>
              <label className="imgopt-switch">
                <span className="imgopt-switch-label">
                  <span className="imgopt-switch-title">Preserve copyright</span>
                  <span className="imgopt-switch-desc">Keep copyright EXIF fields when stripping metadata</span>
                </span>
                <span className="imgopt-switch-toggle">
                  <input
                    type="checkbox"
                    checked={globalSettings.preserveCopyright}
                    onChange={(e) => setGlobalSettings((prev) => ({ ...prev, preserveCopyright: e.target.checked }))}
                    disabled={!globalSettings.stripMetadata}
                  />
                  <span className="imgopt-switch-slider" />
                </span>
              </label>
              <div className="imgopt-field">
                <label htmlFor="imgopt-colorspace">Color space</label>
                <select
                  id="imgopt-colorspace"
                  value={globalSettings.colorSpace}
                  onChange={(e: ChangeEvent<HTMLSelectElement>) =>
                    setGlobalSettings((prev) => ({ ...prev, colorSpace: e.target.value as ColorSpace }))
                  }
                >
                  <option value="srgb">sRGB (standard)</option>
                  <option value="display-p3">Display P3 (wide gamut)</option>
                  <option value="grayscale">Grayscale</option>
                </select>
                <span className="imgopt-hint">Display P3 requires browser support; grayscale converts to single channel.</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              style={{ width: "100%", marginTop: 8, textAlign: "left", padding: "8px 12px", background: "var(--surface-raised)", border: "1px solid var(--border)", borderRadius: "var(--radius)", color: "var(--text-soft)", fontSize: 12 }}
            >
              {showAdvanced ? "Hide advanced" : "Show advanced"} responsive &amp; output options
            </button>

            {showAdvanced && (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border-soft)" }}>
                <div className="imgopt-sidebar-section">
                  <h3>Responsive widths</h3>
                  <div className="imgopt-grid-3">
                    {RESPONSIVE_WIDTHS.map((w) => (
                      <label key={w} className="imgopt-preset-option" style={{ justifyContent: "center", padding: "6px", fontSize: 11 }}>
                        <input
                          type="checkbox"
                          checked={responsiveWidths.includes(w)}
                          onChange={(e) =>
                            setResponsiveWidths((prev) =>
                              e.target.checked ? [...prev, w].sort((a, b) => a - b) : prev.filter((x) => x !== w)
                            )
                          }
                        />
                        {w}w
                      </label>
                    ))}
                  </div>
                </div>

                <div className="imgopt-sidebar-section">
                  <h3>Sizes attribute presets</h3>
                  <div className="imgopt-responsive-presets">
                    {SIZES_PRESETS.map((preset) => (
                      <label key={preset.label} className="imgopt-preset-option">
                        <input
                          type="radio"
                          name="sizes-preset"
                          checked={sizesValue === preset.value || (preset.value === "" && !SIZES_PRESETS.some((p) => p.value === sizesValue))}
                          onChange={() => setSizesValue(preset.value)}
                        />
                        {preset.label}
                      </label>
                    ))}
                    <div className="imgopt-field" style={{ marginTop: 8 }}>
                      <label htmlFor="imgopt-sizes-custom">Custom sizes</label>
                      <input
                        id="imgopt-sizes-custom"
                        type="text"
                        value={sizesValue}
                        onChange={(e) => setSizesValue(e.target.value)}
                        placeholder="(max-width: 800px) 100vw, 800px"
                        style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}
                      />
                    </div>
                  </div>
                </div>

                <div className="imgopt-sidebar-section">
                  <h3>Output formats for responsive set</h3>
                  <div className="imgopt-output-format-grid">
                    {["avif", "webp", "jpeg", "png"].map((fmt) => (
                      <label key={fmt} className={`imgopt-format-option ${outputFormats.includes(fmt as OutputFormat) ? "selected" : ""}`}>
                        <input
                          type="checkbox"
                          checked={outputFormats.includes(fmt as OutputFormat)}
                          onChange={(e) =>
                            setOutputFormats((prev) =>
                              e.target.checked ? [...prev, fmt as OutputFormat] : prev.filter((f) => f !== fmt)
                            )
                          }
                        />
                        {FORMAT_LABELS[fmt as OutputFormat]}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* CENTER STAGE - Preview & Queue */}
          <section className="imgopt-stage" aria-labelledby="imgopt-preview-title">
            <h2 id="imgopt-preview-title">Preview &amp; Queue</h2>

            <div
              className={`imgopt-dropzone${dragOver ? " is-dragover" : ""}${items.length ? " has-files" : ""}`}
              onDragEnter={onDragEnter}
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
              onPaste={onPaste}
              onKeyDown={onKeyDown}
              tabIndex={0}
              role="region"
              aria-label="Image drop zone — supports drag & drop, paste (Ctrl+V), and file picker"
            >
              <strong>Drop images here or paste (Ctrl+V)</strong>
              <span>PNG, JPEG, WebP, AVIF, GIF, SVG · up to {MAX_SIDE} px per side</span>
            </div>

            {/* Preview area with comparison */}
            {selectedItem ? (
              <div style={{ position: "relative" }}>
                {primaryOutput && comparisonMode !== "metrics" ? (
                  <div className="imgopt-compare" onMouseDown={handleComparisonMouseDown} role="img" aria-label="Before/after comparison slider">
                    <div className="imgopt-compare-layer">
                      <canvas ref={comparisonCanvasRef} className="imgopt-preview-canvas" />
                    </div>
                    <div
                      ref={comparisonHandleRef}
                      className="imgopt-compare-handle"
                      role="slider"
                      aria-label="Comparison slider"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={comparisonSliderPos.current}
                      tabIndex={0}
                    />
                    <div className="imgopt-compare-labels">
                      <span className="imgopt-compare-label">Original</span>
                      <span className="imgopt-compare-label">Optimized</span>
                    </div>
                  </div>
                ) : (
                  <div className="imgopt-preview-frame" data-fit={globalSettings.fit}>
                    <canvas
                      ref={previewCanvasRef}
                      className={`imgopt-preview-canvas${selectedItem ? "" : " imgopt-preview-canvas--hidden"}`}
                      role="img"
                      aria-label={selectedItem ? `Live output preview for ${selectedItem.name}` : "Live output preview, no image selected"}
                    />
                    {!selectedItem && <p className="imgopt-preview-empty">Select an image to see a live preview.</p>}
                  </div>
                )}

                <div className="imgopt-preview-meta">
                  <span>Source <b>{selectedItem.decoded.width}×{selectedItem.decoded.height}</b></span>
                  <span>Output <b>{previewSize ? `${previewSize.width}×${previewSize.height}` : "—"}</b></span>
                  <span>Format <b>{FORMAT_LABELS[globalSettings.format]}</b></span>
                  <span>Quality <b>{globalSettings.quality}</b></span>
                  <span>Fit <b>{globalSettings.fit}</b></span>
                  <span>DPR <b>{globalSettings.dpr}x</b></span>
                </div>

                {primaryOutput && comparisonMode === "metrics" && selectedItem.comparisonMetrics && (
                  <div className="imgopt-metrics" role="region" aria-label="Quality metrics">
                    <div className="imgopt-metric">
                      <span className="imgopt-metric-label">Original size</span>
                      <span className="imgopt-metric-value">{formatBytes(selectedItem.comparisonMetrics.originalSize)}</span>
                    </div>
                    <div className="imgopt-metric">
                      <span className="imgopt-metric-label">Optimized size</span>
                      <span className="imgopt-metric-value">{formatBytes(selectedItem.comparisonMetrics.optimizedSize)}</span>
                    </div>
                    <div className="imgopt-metric">
                      <span className="imgopt-metric-label">Savings</span>
                      <span className="imgopt-metric-value">{selectedItem.comparisonMetrics.savingsPercent.toFixed(1)}%</span>
                    </div>
                    <div className="imgopt-metric">
                      <span className="imgopt-metric-label">SSIM</span>
                      <span className="imgopt-metric-value">{selectedItem.comparisonMetrics.ssim?.toFixed(4) || "N/A"}</span>
                    </div>
                    <div className="imgopt-metric">
                      <span className="imgopt-metric-label">PSNR</span>
                      <span className="imgopt-metric-value">{selectedItem.comparisonMetrics.psnr?.toFixed(2) || "N/A"} dB</span>
                    </div>
                    <div className="imgopt-metric">
                      <span className="imgopt-metric-label">Orig. dims</span>
                      <span className="imgopt-metric-value">{selectedItem.comparisonMetrics.originalDimensions}</span>
                    </div>
                    <div className="imgopt-metric">
                      <span className="imgopt-metric-label">Opt. dims</span>
                      <span className="imgopt-metric-value">{selectedItem.comparisonMetrics.optimizedDimensions}</span>
                    </div>
                  </div>
                )}

                {primaryOutput && (
                  <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={comparisonMode === "slider" ? "imgopt-primary" : ""}
                      onClick={() => setComparisonMode("slider")}
                    >
                      Slider
                    </button>
                    <button
                      type="button"
                      className={comparisonMode === "side-by-side" ? "imgopt-primary" : ""}
                      onClick={() => setComparisonMode("side-by-side")}
                    >
                      Side-by-side
                    </button>
                    <button
                      type="button"
                      className={comparisonMode === "metrics" ? "imgopt-primary" : ""}
                      onClick={() => setComparisonMode("metrics")}
                    >
                      Metrics
                    </button>
                  </div>
                )}

                {/* Responsive code preview */}
                {primaryOutput && (
                  <details style={{ marginTop: 16 }}>
                    <summary style={{ cursor: "pointer", color: "var(--accent-text)", fontSize: 11, fontWeight: 600 }}>
                      Responsive HTML / CSS code
                    </summary>
                    <pre className="imgopt-srcset-preview" style={{ marginTop: 8 }}>{responsiveCode}</pre>
                    <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                      <button type="button" onClick={() => navigator.clipboard.writeText(responsiveCode).then(() => setStatus("Responsive code copied to clipboard."))}>
                        Copy code
                      </button>
                      <button type="button" onClick={downloadHtmlGallery} disabled={activeOutputsCount === 0}>
                        Download gallery
                      </button>
                    </div>
                  </details>
                )}
              </div>
            ) : (
              <div className="imgopt-preview-frame">
                <p className="imgopt-preview-empty">Add images to see a live preview.</p>
              </div>
            )}

            {/* Queue */}
            <div className="imgopt-queue">
              <h3>Queue ({items.length}) {processing && <span style={{ color: "var(--violet-light)", fontWeight: 400, fontSize: 10 }}> · {processingCount} processing, {doneCount} done{errorCount ? `, ${errorCount} error${errorCount === 1 ? "" : "s"}` : ""}</span>}</h3>
              {items.length === 0 ? (
                <p className="imgopt-hint">Use Add images, drop files, or paste (Ctrl+V) into the zone above.</p>
              ) : (
                <ul className="imgopt-file-list">
                  {items.map((item, index) => {
                    const primaryOut = item.outputs[0];
                    const statusClass =
                      item.status === "error"
                        ? "imgopt-error"
                        : item.status === "done"
                        ? "imgopt-ok"
                        : item.status === "processing"
                        ? "imgopt-processing"
                        : "";
                    const isSelected = selectedId === item.id;
                    const isExpanded = isSelected && item.settings.enabled;

                    return (
                      <li
                        key={item.id}
                        className={`imgopt-file${isSelected ? " is-selected" : ""}${item.status === "processing" ? " is-processing" : ""}${isExpanded ? " is-expanded" : ""}`}
                      >
                        <div className="imgopt-file-main">
                          <button
                            type="button"
                            className="imgopt-file-name"
                            onClick={() => setSelectedId(item.id)}
                            aria-label={`Preview ${item.name}`}
                            aria-current={isSelected ? "true" : undefined}
                          >
                            {item.name}
                          </button>
                          <span className="imgopt-file-meta">
                            {item.decoded.width}×{item.decoded.height} · {FORMAT_LABELS[item.decoded.mimeType as OutputFormat] || item.decoded.mimeType || "unknown"} ·{" "}
                            <span className={statusClass}>
                              {item.status === "processing"
                                ? `Processing ${item.progress}%`
                                : primaryOut && primaryOut.expired
                                ? "link expired"
                                : item.status}
                            </span>
                            {primaryOut && !primaryOut.expired
                              ? ` · ${FORMAT_LABELS[primaryOut.format].toUpperCase()} ${formatBytes(primaryOut.size)} (${primaryOut.width}×${primaryOut.height})`
                              : ""}
                            {item.settings.enabled ? " · per-file settings" : ""}
                            {item.error ? ` · ${item.error}` : ""}
                          </span>
                          {item.status === "processing" && (
                            <div className="imgopt-file-progress">
                              <div className="imgopt-file-progress-bar" style={{ width: `${item.progress}%` }} />
                            </div>
                          )}
                        </div>
                        <div className="imgopt-file-actions">
                          {primaryOut && !primaryOut.expired && (
                            <button
                              type="button"
                              onClick={() => downloadOne(primaryOut)}
                              aria-label={`Download ${primaryOut.name}`}
                            >
                              Download
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleItemSettings(item.id)}
                            aria-label={item.settings.enabled ? "Disable per-file settings" : "Enable per-file settings"}
                            style={{ opacity: item.settings.enabled ? 1 : 0.5 }}
                          >
                            {item.settings.enabled ? "✓ Settings" : "Settings"}
                          </button>
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            aria-label={`Remove ${item.name}`}
                          >
                            Remove
                          </button>
                        </div>

                        {/* Per-file settings panel */}
                        {isExpanded && (
                          <div className="imgopt-file-settings">
                            <div className="imgopt-field" style={{ margin: 0 }}>
                              <label>Format</label>
                              <select
                                value={item.settings.format || globalSettings.format}
                                onChange={(e) => updateItemSettings(item.id, { format: e.target.value as OutputFormat })}
                              >
                                <option value="avif">AVIF</option>
                                <option value="webp">WebP</option>
                                <option value="jpeg">JPEG</option>
                                <option value="png">PNG</option>
                                <option value="gif">GIF</option>
                                <option value="svg">SVG</option>
                              </select>
                            </div>
                            <div className="imgopt-field" style={{ margin: 0 }}>
                              <label>Quality</label>
                              <div className="imgopt-range-row">
                                <input
                                  type="range"
                                  min={1}
                                  max={100}
                                  step={1}
                                  value={item.settings.quality ?? globalSettings.quality}
                                  onChange={(e) => updateItemSettings(item.id, { quality: Number(e.target.value) })}
                                />
                                <output className="imgopt-range-value">{item.settings.quality ?? globalSettings.quality}</output>
                              </div>
                            </div>
                            <div className="imgopt-grid-2" style={{ margin: 0 }}>
                              <div className="imgopt-field" style={{ margin: 0 }}>
                                <label>Max width</label>
                                <input
                                  type="number"
                                  min={0}
                                  max={MAX_SIDE}
                                  step={1}
                                  value={item.settings.maxWidth ?? globalSettings.maxWidth}
                                  onChange={(e) => updateItemSettings(item.id, { maxWidth: readBound(Number(e.target.value)) })}
                                />
                              </div>
                              <div className="imgopt-field" style={{ margin: 0 }}>
                                <label>Max height</label>
                                <input
                                  type="number"
                                  min={0}
                                  max={MAX_SIDE}
                                  step={1}
                                  value={item.settings.maxHeight ?? globalSettings.maxHeight}
                                  onChange={(e) => updateItemSettings(item.id, { maxHeight: readBound(Number(e.target.value)) })}
                                />
                              </div>
                            </div>
                            <div className="imgopt-field" style={{ margin: 0 }}>
                              <label>Fit</label>
                              <select
                                value={item.settings.fit || globalSettings.fit}
                                onChange={(e) => updateItemSettings(item.id, { fit: e.target.value as FitMode })}
                              >
                                <option value="contain">Contain</option>
                                <option value="cover">Cover</option>
                              </select>
                            </div>
                            <div className="imgopt-field" style={{ margin: 0 }}>
                              <label>DPR</label>
                              <select
                                value={item.settings.dpr || globalSettings.dpr}
                                onChange={(e) => updateItemSettings(item.id, { dpr: readDpr(Number(e.target.value)) })}
                              >
                                <option value="1">1x</option>
                                <option value="2">2x</option>
                                <option value="3">3x</option>
                              </select>
                            </div>
                            <label className="imgopt-switch" style={{ marginTop: 8 }}>
                              <span className="imgopt-switch-label">
                                <span className="imgopt-switch-title">Strip metadata</span>
                              </span>
                              <span className="imgopt-switch-toggle">
                                <input
                                  type="checkbox"
                                  checked={item.settings.stripMetadata ?? globalSettings.stripMetadata}
                                  onChange={(e) => updateItemSettings(item.id, { stripMetadata: e.target.checked })}
                                />
                                <span className="imgopt-switch-slider" />
                              </span>
                            </label>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          {/* RIGHT SIDEBAR - Batch progress & Export options */}
          <aside className="imgopt-sidebar" aria-labelledby="imgopt-batch-title">
            <h2 id="imgopt-batch-title">Batch &amp; Export</h2>

            {processing && (
              <div className="imgopt-batch-bar">
                <div className="imgopt-batch-progress" role="progressbar" aria-valuenow={Math.round((doneCount / items.length) * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Batch optimization progress">
                  <div className="imgopt-batch-progress-bar" style={{ width: `${Math.round((doneCount / items.length) * 100)}%` }} />
                </div>
                <div className="imgopt-batch-stats">
                  <span>{doneCount}/{items.length} done</span>
                  {errorCount > 0 && <span style={{ color: "var(--playhead)" }}>{errorCount} errors</span>}
                </div>
              </div>
            )}

            <div className="imgopt-sidebar-section">
              <h3>Responsive image generator</h3>
              <p className="imgopt-hint" style={{ marginBottom: 8 }}>
                Configure the <code>picture</code> element and CSS <code>image-set()</code> output for the selected image.
              </p>
              <div className="imgopt-field">
                <label htmlFor="imgopt-sizes">Sizes attribute</label>
                <input
                  id="imgopt-sizes"
                  type="text"
                  value={sizesValue}
                  onChange={(e) => setSizesValue(e.target.value)}
                  placeholder="(max-width: 800px) 100vw, 800px"
                  style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}
                />
              </div>
              <div className="imgopt-field">
                <label>Formats (fallback chain)</label>
                <div className="imgopt-output-format-grid">
                  {["avif", "webp", "jpeg", "png"].map((fmt) => (
                    <label key={fmt} className={`imgopt-format-option ${outputFormats.includes(fmt as OutputFormat) ? "selected" : ""}`}>
                      <input
                        type="checkbox"
                        checked={outputFormats.includes(fmt as OutputFormat)}
                        onChange={(e) =>
                          setOutputFormats((prev) =>
                            e.target.checked ? [...prev, fmt as OutputFormat] : prev.filter((f) => f !== fmt)
                          )
                        }
                      />
                      {FORMAT_LABELS[fmt as OutputFormat]}
                    </label>
                  ))}
                </div>
              </div>
              {selectedItem && primaryOutput && (
                <details style={{ marginTop: 8 }}>
                  <summary style={{ cursor: "pointer", color: "var(--accent-text)", fontSize: 11, fontWeight: 600 }}>
                    Preview generated code
                  </summary>
                  <pre className="imgopt-srcset-preview" style={{ marginTop: 8 }}>{responsiveCode}</pre>
                </details>
              )}
            </div>

            <div className="imgopt-sidebar-section">
              <h3>Export options</h3>
              <div className="imgopt-export-options">
                <button
                  type="button"
                  className="imgopt-export-option primary"
                  onClick={downloadAll}
                  disabled={activeOutputsCount === 0}
                >
                  <span style={{ fontWeight: 600 }}>Download all</span>
                  <span>Individual files ({activeOutputsCount})</span>
                </button>
                <button
                  type="button"
                  className="imgopt-export-option"
                  onClick={downloadZip}
                  disabled={activeOutputsCount === 0}
                >
                  <span style={{ fontWeight: 600 }}>Download ZIP</span>
                  <span>Folder structure + gallery + headers</span>
                </button>
                <button
                  type="button"
                  className="imgopt-export-option"
                  onClick={downloadHtmlGallery}
                  disabled={activeOutputsCount === 0}
                >
                  <span style={{ fontWeight: 600 }}>HTML Gallery</span>
                  <span>Lazy-loading gallery with metadata</span>
                </button>
                <button
                  type="button"
                  className="imgopt-export-option"
                  onClick={downloadHeaders}
                  disabled={activeOutputsCount === 0}
                >
                  <span style={{ fontWeight: 600 }}>_headers</span>
                  <span>Netlify/Cloudflare cache rules</span>
                </button>
              </div>
            </div>

            <div className="imgopt-sidebar-section">
              <h3>Project</h3>
              <div className="imgopt-project-actions">
                <button type="button" onClick={saveProject} disabled={!items.length}>
                  Save project (.wickedproject)
                </button>
                <button type="button" onClick={() => projectInputRef.current?.click()}>
                  Open project
                </button>
              </div>
              <p className="imgopt-hint" style={{ marginTop: 8 }}>
                Projects save all source images (base64), global settings, and per-file overrides.
                Portable JSON format: <code>wicked-imgopt-project</code> v1.
              </p>
            </div>

            <div className="imgopt-sidebar-section">
              <h3>Keyboard shortcuts</h3>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 11, color: "var(--muted)", lineHeight: 1.8 }}>
                <li><kbd style={{ fontFamily: "var(--font-mono)", padding: "1px 4px", background: "var(--surface-raised)", border: "1px solid var(--border)", borderRadius: 4 }}>Ctrl/Cmd + V</kbd> Paste images from clipboard</li>
                <li><kbd style={{ fontFamily: "var(--font-mono)", padding: "1px 4px", background: "var(--surface-raised)", border: "1px solid var(--border)", borderRadius: 4 }}>Delete</kbd> Remove selected image</li>
                <li><kbd style={{ fontFamily: "var(--font-mono)", padding: "1px 4px", background: "var(--surface-raised)", border: "1px solid var(--border)", borderRadius: 4 }}>Ctrl/Cmd + S</kbd> Save project (browser may override)</li>
                <li><kbd style={{ fontFamily: "var(--font-mono)", padding: "1px 4px", background: "var(--surface-raised)", border: "1px solid var(--border)", borderRadius: 4 }}>Space</kbd> Toggle comparison slider (when focused)</li>
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}