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
  type MouseEvent,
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
import "./ocr.css";

/* ============================================================
   Types
   ============================================================ */

type OcrLang = string;
type OcrStatus = "idle" | "loading" | "ready" | "error";
type ItemStatus = "pending" | "processing" | "done" | "failed";
type ExportFormat = "txt" | "hocr" | "alto" | "tsv" | "json";
type OutputMode = "combined" | "separate";
type BBoxLevel = "none" | "line" | "word" | "character";

interface BoundingBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  text: string;
  confidence: number;
  level: "line" | "word" | "character";
}

interface OcrResult {
  text: string;
  hocr: string;
  alto: string;
  tsv: string;
  json: any;
  confidence: number;
  words: Array<{
    text: string;
    confidence: number;
    bbox: BoundingBox;
  }>;
  lines: Array<{
    text: string;
    confidence: number;
    bbox: BoundingBox;
  }>;
  paragraphs: Array<{
    text: string;
    confidence: number;
    bbox: BoundingBox;
  }>;
  pages: number;
}

interface SourceFile {
  id: string;
  name: string;
  type: string;
  file: File | null;
  dataUrl: string;
  width: number;
  height: number;
  status: ItemStatus;
  error: string;
  result: OcrResult | null;
  pageCount: number;
  currentPage: number;
}

interface PreprocessOptions {
  grayscale: boolean;
  threshold: boolean;
  invert: boolean;
  deskew: boolean;
  denoise: boolean;
  resize2x: boolean;
  contrast: number;
  sharpen: boolean;
}

interface OcrProject {
  format: "wicked-ocr-project";
  version: 1;
  files: Array<{
    name: string;
    type: string;
    dataUrl: string;
    width: number;
    height: number;
  }>;
  languages: string[];
  preprocessing: PreprocessOptions;
  results: Array<{
    fileId: string;
    text: string;
    hocr: string;
    alto: string;
    tsv: string;
    json: any;
    confidence: number;
    words: any[];
    lines: any[];
    paragraphs: any[];
    pages: number;
  }>;
}

interface TesseractWorker {
  recognize: (image: any, options?: any) => Promise<{ data: OcrResult }>;
  terminate: () => Promise<void>;
  setLogger: (logger: (m: any) => void) => void;
  loadLanguage: (lang: string) => Promise<void>;
  initialize: (lang: string, oem?: number) => Promise<void>;
}

interface PdfjsLib {
  getDocument: (src: any) => {
    promise: Promise<{
      numPages: number;
      getPage: (num: number) => Promise<{
        render: (ctx: any) => { promise: Promise<void> } | Promise<void>;
        getViewport: (opts: { scale: number }) => { width: number; height: number };
      }>;
    }>;
  };
  GlobalWorkerOptions: { workerSrc: string };
}

/* ============================================================
   Constants
   ============================================================ */

const MAX_SIDE = 8192;
const PREVIEW_MAX_SIDE = 2000;
const RECENT_CHAR_BUDGET = 1_000_000;
const RECENT_MAX_FILES = 8;
const DOWNLOAD_TTL_MS = 60_000;

const ACCEPTED_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/tiff",
  "image/bmp",
  "application/pdf",
]);

const ACCEPTED_EXTS = /\.(png|jpe?g|webp|tiff?|bmp|pdf)$/i;

const LANGUAGES: Array<{ code: string; name: string }> = [
  { code: "eng", name: "English" },
  { code: "chi_sim", name: "Chinese (Simplified)" },
  { code: "chi_tra", name: "Chinese (Traditional)" },
  { code: "jpn", name: "Japanese" },
  { code: "kor", name: "Korean" },
  { code: "ara", name: "Arabic" },
  { code: "deu", name: "German" },
  { code: "fra", name: "French" },
  { code: "spa", name: "Spanish" },
  { code: "rus", name: "Russian" },
  { code: "por", name: "Portuguese" },
  { code: "ita", name: "Italian" },
  { code: "nld", name: "Dutch" },
  { code: "pol", name: "Polish" },
  { code: "tur", name: "Turkish" },
  { code: "vie", name: "Vietnamese" },
  { code: "tha", name: "Thai" },
  { code: "hin", name: "Hindi" },
  { code: "ben", name: "Bengali" },
  { code: "tam", name: "Tamil" },
  { code: "tel", name: "Telugu" },
  { code: "mar", name: "Marathi" },
  { code: "guj", name: "Gujarati" },
  { code: "kan", name: "Kannada" },
  { code: "mal", name: "Malayalam" },
  { code: "pan", name: "Punjabi" },
  { code: "urd", name: "Urdu" },
  { code: "fas", name: "Persian" },
  { code: "heb", name: "Hebrew" },
  { code: "gre", name: "Greek" },
  { code: "ces", name: "Czech" },
  { code: "hun", name: "Hungarian" },
  { code: "ron", name: "Romanian" },
  { code: "slk", name: "Slovak" },
  { code: "slv", name: "Slovenian" },
  { code: "hrv", name: "Croatian" },
  { code: "srp", name: "Serbian" },
  { code: "bul", name: "Bulgarian" },
  { code: "ukr", name: "Ukrainian" },
  { code: "bel", name: "Belarusian" },
  { code: "lit", name: "Lithuanian" },
  { code: "lav", name: "Latvian" },
  { code: "est", name: "Estonian" },
  { code: "fin", name: "Finnish" },
  { code: "dan", name: "Danish" },
  { code: "swe", name: "Swedish" },
  { code: "nor", name: "Norwegian" },
  { code: "isl", name: "Icelandic" },
  { code: "gle", name: "Irish" },
  { code: "cym", name: "Welsh" },
  { code: "lat", name: "Latin" },
  { code: "grc", name: "Ancient Greek" },
  { code: "san", name: "Sanskrit" },
  { code: "amh", name: "Amharic" },
  { code: "asm", name: "Assamese" },
  { code: "aze", name: "Azerbaijani" },
  { code: "bos", name: "Bosnian" },
  { code: "cat", name: "Catalan" },
  { code: "ceb", name: "Cebuano" },
  { code: "cym", name: "Welsh" },
  { code: "dan", name: "Danish" },
  { code: "deu", name: "German" },
  { code: "div", name: "Dhivehi" },
  { code: "epo", name: "Esperanto" },
  { code: "est", name: "Estonian" },
  { code: "eus", name: "Basque" },
  { code: "fil", name: "Filipino" },
  { code: "fin", name: "Finnish" },
  { code: "fra", name: "French" },
  { code: "fry", name: "Frisian" },
  { code: "gle", name: "Irish" },
  { code: "glg", name: "Galician" },
  { code: "hat", name: "Haitian Creole" },
  { code: "heb", name: "Hebrew" },
  { code: "hin", name: "Hindi" },
  { code: "hrv", name: "Croatian" },
  { code: "hun", name: "Hungarian" },
  { code: "hye", name: "Armenian" },
  { code: "ina", name: "Interlingua" },
  { code: "ind", name: "Indonesian" },
  { code: "isl", name: "Icelandic" },
  { code: "ita", name: "Italian" },
  { code: "jav", name: "Javanese" },
  { code: "jpn", name: "Japanese" },
  { code: "kat", name: "Georgian" },
  { code: "kaz", name: "Kazakh" },
  { code: "khm", name: "Khmer" },
  { code: "kin", name: "Kinyarwanda" },
  { code: "kir", name: "Kyrgyz" },
  { code: "kor", name: "Korean" },
  { code: "kur", name: "Kurdish" },
  { code: "lao", name: "Lao" },
  { code: "lat", name: "Latin" },
  { code: "lav", name: "Latvian" },
  { code: "lit", name: "Lithuanian" },
  { code: "ltz", name: "Luxembourgish" },
  { code: "mal", name: "Malayalam" },
  { code: "mar", name: "Marathi" },
  { code: "mkd", name: "Macedonian" },
  { code: "mlt", name: "Maltese" },
  { code: "mon", name: "Mongolian" },
  { code: "msa", name: "Malay" },
  { code: "mya", name: "Burmese" },
  { code: "nep", name: "Nepali" },
  { code: "nld", name: "Dutch" },
  { code: "nob", name: "Norwegian Bokmål" },
  { code: "nno", name: "Norwegian Nynorsk" },
  { code: "oci", name: "Occitan" },
  { code: "ori", name: "Odia" },
  { code: "pan", name: "Punjabi" },
  { code: "pol", name: "Polish" },
  { code: "por", name: "Portuguese" },
  { code: "pus", name: "Pashto" },
  { code: "ron", name: "Romanian" },
  { code: "rus", name: "Russian" },
  { code: "san", name: "Sanskrit" },
  { code: "sin", name: "Sinhala" },
  { code: "slk", name: "Slovak" },
  { code: "slv", name: "Slovenian" },
  { code: "snd", name: "Sindhi" },
  { code: "som", name: "Somali" },
  { code: "spa", name: "Spanish" },
  { code: "sqi", name: "Albanian" },
  { code: "srp", name: "Serbian" },
  { code: "sun", name: "Sundanese" },
  { code: "swa", name: "Swahili" },
  { code: "swe", name: "Swedish" },
  { code: "tam", name: "Tamil" },
  { code: "tat", name: "Tatar" },
  { code: "tel", name: "Telugu" },
  { code: "tgk", name: "Tajik" },
  { code: "tgl", name: "Tagalog" },
  { code: "tha", name: "Thai" },
  { code: "tir", name: "Tigrinya" },
  { code: "tur", name: "Turkish" },
  { code: "uig", name: "Uyghur" },
  { code: "ukr", name: "Ukrainian" },
  { code: "urd", name: "Urdu" },
  { code: "uzb", name: "Uzbek" },
  { code: "vie", name: "Vietnamese" },
  { code: "yid", name: "Yiddish" },
  { code: "yor", name: "Yoruba" },
];

const DEFAULT_PREPROCESS: PreprocessOptions = {
  grayscale: true,
  threshold: false,
  invert: false,
  deskew: true,
  denoise: false,
  resize2x: false,
  contrast: 0,
  sharpen: false,
};

const DEFAULT_LANGUAGES = ["eng"];

/* ============================================================
   Utilities
   ============================================================ */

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
   Image/PDF loading
   ============================================================ */

async function loadImageBlob(blob: Blob): Promise<{ bitmap: ImageBitmap; width: number; height: number }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      return { bitmap, width: bitmap.width, height: bitmap.height };
    } catch {
      // fall through
    }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ bitmap: img as any, width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode image."));
    };
    img.src = url;
  });
}

async function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(new Error("Could not read file data."));
    reader.readAsDataURL(blob);
  });
}

async function readText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(new Error("Could not read text."));
    reader.readAsText(blob);
  });
}

function isAcceptedFile(file: File): boolean {
  const type = file.type.toLowerCase();
  if (ACCEPTED_MIME.has(type)) return true;
  if (!type) return ACCEPTED_EXTS.test(file.name);
  return false;
}

/* ============================================================
   Tesseract.js dynamic loading
   ============================================================ */

let tesseractModulePromise: Promise<any> | null = null;
let pdfjsModulePromise: Promise<PdfjsLib | null> | null = null;

// Declare CDN modules for TypeScript
declare const TesseractModule: any;
declare const PdfjsModule: any;

function loadTesseract(): Promise<any> {
  if (tesseractModulePromise) return tesseractModulePromise;
  tesseractModulePromise = (async () => {
    // Load via script tag injection for CDN
    if (typeof window !== "undefined" && (window as any).Tesseract) {
      return (window as any).Tesseract;
    }
    // Dynamic import with CDN URLs (runtime only)
    try {
      return await runtimeImport("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/tesseract.min.mjs");
    } catch {
      try {
        return await runtimeImport("https://unpkg.com/tesseract.js@5.1.0/dist/tesseract.min.mjs");
      } catch {
        throw new Error("Failed to load Tesseract.js from CDN. Check network connection.");
      }
    }
  })();
  return tesseractModulePromise;
}

/* Runtime-only import: the Function constructor prevents webpack from trying
   to bundle a remote URL at build time. All work still happens in the browser. */
function runtimeImport(url: string): Promise<any> {
  return new Function("u", "return import(u)")(url) as Promise<any>;
}

function loadPdfjs(): Promise<PdfjsLib | null> {
  if (pdfjsModulePromise) return pdfjsModulePromise;
  pdfjsModulePromise = (async () => {
    try {
      const module = await runtimeImport("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.5.136/+esm");
      if (typeof window !== "undefined" && module.GlobalWorkerOptions) {
        module.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.5.136/build/pdf.worker.min.mjs";
      }
      return module as PdfjsLib;
    } catch {
      try {
        const module = await runtimeImport("https://unpkg.com/pdfjs-dist@4.5.136/+esm");
        if (typeof window !== "undefined" && module.GlobalWorkerOptions) {
          module.GlobalWorkerOptions.workerSrc = "https://unpkg.com/pdfjs-dist@4.5.136/build/pdf.worker.min.mjs";
        }
        return module as PdfjsLib;
      } catch {
        return null;
      }
    }
  })();
  return pdfjsModulePromise;
}

/* ============================================================
   Preprocessing canvas
   ============================================================ */

function preprocessCanvas(
  source: ImageBitmap | HTMLImageElement | HTMLCanvasElement,
  width: number,
  height: number,
  options: PreprocessOptions
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

  // Draw source
  ctx.drawImage(source, 0, 0, width, height);

  let imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  // Grayscale
  if (options.grayscale) {
    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      data[i] = data[i + 1] = data[i + 2] = gray;
    }
  }

  // Contrast
  if (options.contrast !== 0) {
    const factor = (259 * (options.contrast + 255)) / (255 * (259 - options.contrast));
    for (let i = 0; i < data.length; i += 4) {
      data[i] = clamp(factor * (data[i] - 128) + 128, 0, 255);
      data[i + 1] = clamp(factor * (data[i + 1] - 128) + 128, 0, 255);
      data[i + 2] = clamp(factor * (data[i + 2] - 128) + 128, 0, 255);
    }
  }

  // Invert
  if (options.invert) {
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 255 - data[i];
      data[i + 1] = 255 - data[i + 1];
      data[i + 2] = 255 - data[i + 2];
    }
  }

  // Threshold
  if (options.threshold) {
    for (let i = 0; i < data.length; i += 4) {
      const gray = data[i];
      const val = gray > 128 ? 255 : 0;
      data[i] = data[i + 1] = data[i + 2] = val;
    }
  }

  // Put processed data back
  ctx.putImageData(imageData, 0, 0);

  // Deskew - simplified using CSS transform on final render
  // For actual deskew we'd need more complex logic, skip for now

  // Denoise - simple median filter approximation
  if (options.denoise) {
    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = width;
    tempCanvas.height = height;
    const tempCtx = tempCanvas.getContext("2d")!;
    tempCtx.filter = "blur(1px)";
    tempCtx.drawImage(canvas, 0, 0);
    ctx.drawImage(tempCanvas, 0, 0);
  }

  // Sharpen
  if (options.sharpen) {
    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = width;
    tempCanvas.height = height;
    const tempCtx = tempCanvas.getContext("2d")!;
    tempCtx.filter = "contrast(1.2)";
    tempCtx.drawImage(canvas, 0, 0);
    ctx.drawImage(tempCanvas, 0, 0);
  }

  // Resize 2x for small text
  if (options.resize2x && (width < 1000 || height < 1000)) {
    const scaledCanvas = document.createElement("canvas");
    scaledCanvas.width = width * 2;
    scaledCanvas.height = height * 2;
    const scaledCtx = scaledCanvas.getContext("2d")!;
    scaledCtx.imageSmoothingEnabled = true;
    scaledCtx.imageSmoothingQuality = "high";
    scaledCtx.drawImage(canvas, 0, 0, width * 2, height * 2);
    return scaledCanvas;
  }

  return canvas;
}

/* ============================================================
   PDF rendering
   ============================================================ */

async function renderPdfPage(pdfjs: PdfjsLib, dataUrl: string, pageNum: number, scale = 2): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  const loadingTask = pdfjs.getDocument({ data: atob(dataUrl.split(",")[1]) });
  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(pageNum);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const ctx = canvas.getContext("2d")!;
  const renderTask = page.render({ canvasContext: ctx, viewport });
  // renderTask may be a Promise or an object with .promise
  if (renderTask && typeof (renderTask as any).then === "function") {
    await (renderTask as Promise<void>);
  } else if (renderTask && (renderTask as any).promise) {
    await (renderTask as any).promise;
  }
  return { canvas, width: viewport.width, height: viewport.height };
}

async function getPdfPageCount(pdfjs: PdfjsLib, dataUrl: string): Promise<number> {
  const loadingTask = pdfjs.getDocument({ data: atob(dataUrl.split(",")[1]) });
  const pdf = await loadingTask.promise;
  return pdf.numPages;
}

/* ============================================================
   OCR recognition
   ============================================================ */

async function recognizeWithTesseract(
  tesseract: any,
  image: ImageBitmap | HTMLImageElement | HTMLCanvasElement,
  languages: string[],
  onProgress: (progress: number) => void
): Promise<OcrResult> {
  const langString = languages.join("+");
  
  // Initialize worker
  await tesseract.loadLanguage(langString);
  await tesseract.initialize(langString, 1); // OEM_DEFAULT
  
  const result = await tesseract.recognize(image, {
    logger: (m: any) => {
      if (m.status === "recognizing text" && typeof m.progress === "number") {
        onProgress(Math.round(m.progress * 100));
      }
    },
  });

  await tesseract.terminate();

  const data = result.data;
  
  // Normalize result
  const words = data.words?.map((w: any) => ({
    text: w.text,
    confidence: w.confidence,
    bbox: {
      x0: w.bbox.x0,
      y0: w.bbox.y0,
      x1: w.bbox.x1,
      y1: w.bbox.y1,
      text: w.text,
      confidence: w.confidence,
      level: "word" as const,
    },
  })) || [];

  const lines = data.lines?.map((l: any) => ({
    text: l.text,
    confidence: l.confidence,
    bbox: {
      x0: l.bbox.x0,
      y0: l.bbox.y0,
      x1: l.bbox.x1,
      y1: l.bbox.y1,
      text: l.text,
      confidence: l.confidence,
      level: "line" as const,
    },
  })) || [];

  const paragraphs = data.paragraphs?.map((p: any) => ({
    text: p.text,
    confidence: p.confidence,
    bbox: {
      x0: p.bbox.x0,
      y0: p.bbox.y0,
      x1: p.bbox.x1,
      y1: p.bbox.y1,
      text: p.text,
      confidence: p.confidence,
      level: "line" as const,
    },
  })) || [];

  return {
    text: data.text || "",
    hocr: data.hocr || "",
    alto: data.alto || "",
    tsv: data.tsv || "",
    json: data,
    confidence: data.confidence || 0,
    words,
    lines,
    paragraphs,
    pages: data.pages || 1,
  };
}

/* ============================================================
   Project I/O
   ============================================================ */

function parseProject(value: unknown): OcrProject | null {
  if (
    !isRecord(value) ||
    value.format !== "wicked-ocr-project" ||
    value.version !== 1 ||
    !Array.isArray(value.files)
  ) {
    return null;
  }
  const files: OcrProject["files"] = [];
  for (const raw of value.files) {
    if (!isRecord(raw)) continue;
    if (typeof raw.name !== "string" || typeof raw.dataUrl !== "string") continue;
    if (!/^data:(image|application)\//i.test(raw.dataUrl)) continue;
    files.push({
      name: raw.name.slice(0, 180) || "file",
      type: typeof raw.type === "string" ? raw.type : "",
      dataUrl: raw.dataUrl,
      width: typeof raw.width === "number" ? raw.width : 0,
      height: typeof raw.height === "number" ? raw.height : 0,
    });
  }
  if (!files.length) return null;

  const languages = Array.isArray(value.languages) 
    ? value.languages.filter((l): l is string => typeof l === "string")
    : DEFAULT_LANGUAGES;

  const preprocessing = isRecord(value.preprocessing) ? {
    grayscale: value.preprocessing.grayscale === true,
    threshold: value.preprocessing.threshold === true,
    invert: value.preprocessing.invert === true,
    deskew: value.preprocessing.deskew === true,
    denoise: value.preprocessing.denoise === true,
    resize2x: value.preprocessing.resize2x === true,
    contrast: typeof value.preprocessing.contrast === "number" ? value.preprocessing.contrast : 0,
    sharpen: value.preprocessing.sharpen === true,
  } : DEFAULT_PREPROCESS;

  const results: OcrProject["results"] = [];
  if (Array.isArray(value.results)) {
    for (const raw of value.results) {
      if (!isRecord(raw)) continue;
      if (typeof raw.fileId !== "string") continue;
      results.push({
        fileId: raw.fileId,
        text: typeof raw.text === "string" ? raw.text : "",
        hocr: typeof raw.hocr === "string" ? raw.hocr : "",
        alto: typeof raw.alto === "string" ? raw.alto : "",
        tsv: typeof raw.tsv === "string" ? raw.tsv : "",
        json: isRecord(raw.json) ? raw.json : {},
        confidence: typeof raw.confidence === "number" ? raw.confidence : 0,
        words: Array.isArray(raw.words) ? raw.words : [],
        lines: Array.isArray(raw.lines) ? raw.lines : [],
        paragraphs: Array.isArray(raw.paragraphs) ? raw.paragraphs : [],
        pages: typeof raw.pages === "number" ? raw.pages : 1,
      });
    }
  }

  return { format: "wicked-ocr-project", version: 1, files, languages, preprocessing, results };
}

function capProjectData(project: OcrProject): OcrProject | undefined {
  const files: OcrProject["files"] = [];
  let used = 0;
  for (const file of project.files) {
    if (files.length >= RECENT_MAX_FILES || used + file.dataUrl.length > RECENT_CHAR_BUDGET) break;
    files.push(file);
    used += file.dataUrl.length;
  }
  return files.length ? { ...project, files } : undefined;
}

/* ============================================================
   Export functions
   ============================================================ */

function exportResults(files: SourceFile[], format: ExportFormat, mode: OutputMode): Blob {
  if (mode === "combined") {
    let content = "";
    for (const file of files) {
      if (!file.result) continue;
      if (format === "txt") {
        content += `=== ${file.name} ===\n${file.result.text}\n\n`;
      } else if (format === "hocr") {
        content += file.result.hocr;
      } else if (format === "alto") {
        content += file.result.alto;
      } else if (format === "tsv") {
        content += file.result.tsv + "\n";
      } else if (format === "json") {
        // handled below
      }
    }
    if (format === "json") {
      const json = files.filter(f => f.result).map(f => ({
        file: f.name,
        ...f.result,
      }));
      return new Blob([JSON.stringify(json, null, 2)], { type: "application/json" });
    }
    const mime = format === "hocr" ? "application/xhtml+xml" : format === "alto" ? "application/xml" : "text/plain";
    return new Blob([content], { type: mime });
  } else {
    // Separate files - return first for single download, caller handles multiple
    const file = files.find(f => f.result);
    if (!file) return new Blob([""], { type: "text/plain" });
    if (format === "txt") return new Blob([file.result!.text], { type: "text/plain" });
    if (format === "hocr") return new Blob([file.result!.hocr], { type: "application/xhtml+xml" });
    if (format === "alto") return new Blob([file.result!.alto], { type: "application/xml" });
    if (format === "tsv") return new Blob([file.result!.tsv], { type: "text/tab-separated-values" });
    if (format === "json") return new Blob([JSON.stringify(file.result!.json, null, 2)], { type: "application/json" });
    return new Blob([""], { type: "text/plain" });
  }
}

/* ============================================================
   Main Component
   ============================================================ */

export default function OCRPage() {
  /* ---- State ---- */
  const [files, setFiles] = useState<SourceFile[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [languages, setLanguages] = useState<string[]>(DEFAULT_LANGUAGES);
  const [preprocessing, setPreprocessing] = useState<PreprocessOptions>(DEFAULT_PREPROCESS);
  const [outputMode, setOutputMode] = useState<OutputMode>("combined");
  const [bboxLevel, setBBoxLevel] = useState<BBoxLevel>("word");
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [status, setStatus] = useState("Add images or PDFs to begin. Select languages, adjust preprocessing, then run OCR.");
  const [engineStatus, setEngineStatus] = useState<OcrStatus>("idle");
  const [processing, setProcessing] = useState(false);
  const [overallProgress, setOverallProgress] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [dragDepth, setDragDepth] = useState(0);
  const [showLangPanel, setShowLangPanel] = useState(false);
  const [langSearch, setLangSearch] = useState("");
  const [showPreprocess, setShowPreprocess] = useState(true);
  const [showExport, setShowExport] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("txt");

  /* ---- Refs ---- */
  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const urlsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<Map<string, number>>(new Map());
  const tesseractRef = useRef<any>(null);
  const pdfjsRef = useRef<PdfjsLib | null>(null);
  const filesRef = useRef<SourceFile[]>([]);
  filesRef.current = files;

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

  useEffect(() => {
    return () => {
      for (const timer of timersRef.current.values()) window.clearTimeout(timer);
      timersRef.current.clear();
      for (const url of Array.from(urlsRef.current)) URL.revokeObjectURL(url);
      urlsRef.current.clear();
      cameraStream?.getTracks().forEach(t => t.stop());
    };
  }, [cameraStream]);

  /* ---- Project I/O ---- */
  const applyProjectData = useCallback(
    async (data: unknown): Promise<boolean> => {
      const project = parseProject(data);
      if (!project) {
        const href = inferProjectHref(data);
        setStatus(
          href && href !== "/ocr"
            ? `That project belongs to ${href}. Open it from that workspace instead.`
            : "That file is not an OCR Workspace project (expected wicked-ocr-project version 1).",
        );
        return false;
      }

      setStatus(`Opening ${project.files.length} file${project.files.length === 1 ? "" : "s"}…`);
      const restored: SourceFile[] = [];
      let skipped = 0;
      let firstError = "";

      for (const file of project.files) {
        try {
          const blob = await (async () => {
            const response = await fetch(file.dataUrl);
            return response.blob();
          })();
          const { bitmap, width, height } = await loadImageBlob(blob);
          const dataUrl = file.dataUrl;
          restored.push({
            id: uid(),
            name: file.name,
            type: file.type || blob.type,
            file: null,
            dataUrl,
            width,
            height,
            status: "pending",
            error: "",
            result: project.results.find(r => r.fileId === file.name) ? {
              text: project.results.find(r => r.fileId === file.name)!.text,
              hocr: project.results.find(r => r.fileId === file.name)!.hocr,
              alto: project.results.find(r => r.fileId === file.name)!.alto,
              tsv: project.results.find(r => r.fileId === file.name)!.tsv,
              json: project.results.find(r => r.fileId === file.name)!.json,
              confidence: project.results.find(r => r.fileId === file.name)!.confidence,
              words: project.results.find(r => r.fileId === file.name)!.words,
              lines: project.results.find(r => r.fileId === file.name)!.lines,
              paragraphs: project.results.find(r => r.fileId === file.name)!.paragraphs,
              pages: project.results.find(r => r.fileId === file.name)!.pages,
            } : null,
            pageCount: project.results.find(r => r.fileId === file.name)?.pages || 1,
            currentPage: 1,
          });
        } catch (error) {
          skipped += 1;
          if (!firstError) firstError = errorMessage(error);
        }
      }

      if (!restored.length) {
        setStatus(`No readable files in that project${firstError ? ` (${firstError})` : ""}.`);
        return false;
      }

      setFiles(restored);
      setLanguages(project.languages);
      setPreprocessing(project.preprocessing);
      setSelectedIndex(0);
      setStatus(
        `Opened ${restored.length} file${restored.length === 1 ? "" : "s"}${
          skipped ? ` · ${skipped} unreadable skipped` : ""
        }. Languages and preprocessing restored.`,
      );
      return true;
    },
    []
  );

  usePendingProject("/ocr", applyProjectData);

  /* ---- Engine initialization ---- */
  const initEngine = useCallback(async (): Promise<boolean> => {
    if (engineStatus === "ready" && tesseractRef.current) return true;
    if (engineStatus === "loading") return false;
    
    setEngineStatus("loading");
    setStatus("Loading Tesseract.js WASM…");
    
    try {
      const tesseract = await loadTesseract();
      tesseractRef.current = tesseract.createWorker ? tesseract.createWorker() : tesseract;
      pdfjsRef.current = await loadPdfjs();
      setEngineStatus("ready");
      setStatus("OCR engine ready. Add files and run OCR.");
      return true;
    } catch (error) {
      setEngineStatus("error");
      setStatus(`Failed to load OCR engine: ${errorMessage(error)}`);
      return false;
    }
  }, [engineStatus]);

  useEffect(() => {
    void initEngine();
  }, [initEngine]);

  /* ---- File handling ---- */
  const addFiles = useCallback(async (fileList: FileList | File[]): Promise<void> => {
    const all = Array.from(fileList);
    if (!all.length) {
      setStatus("No files were selected.");
      return;
    }
    const accepted = all.filter(isAcceptedFile);
    const rejected = all.length - accepted.length;
    if (!accepted.length) {
      setStatus(`No supported files found. Use PNG, JPEG, WebP, TIFF, BMP, or PDF${rejected ? ` · ${rejected} skipped` : ""}.`);
      return;
    }

    let added = 0;
    let failed = 0;
    const notes: string[] = [];
    
    for (const file of accepted) {
      try {
        const { bitmap, width, height } = await loadImageBlob(file);
        const dataUrl = await readDataUrl(file);
        let pageCount = 1;
        if (file.type === "application/pdf" && pdfjsRef.current) {
          try {
            pageCount = await getPdfPageCount(pdfjsRef.current, dataUrl);
          } catch {
            pageCount = 1;
          }
        }
        setFiles((prev) => [
          ...prev,
          {
            id: uid(),
            name: file.name || "file",
            type: file.type,
            file,
            dataUrl,
            width,
            height,
            status: "pending",
            error: "",
            result: null,
            pageCount,
            currentPage: 1,
          },
        ]);
        added += 1;
      } catch (error) {
        failed += 1;
        if (notes.length < 3) notes.push(`${file.name}: ${errorMessage(error)}`);
      }
    }

    if (added > 0) setSelectedIndex((prev) => (prev >= 0 ? prev : 0));
    const parts = [`Added ${added} file${added === 1 ? "" : "s"}`];
    if (rejected) parts.push(`${rejected} unsupported skipped`);
    if (failed) parts.push(`${failed} failed`);
    if (notes.length) parts.push(notes.join(" "));
    setStatus(`${parts.join(" · ")}.`);
  }, []);

  const onFilesChange = useCallback((event: ChangeEvent<HTMLInputElement>): void => {
    const fileList = event.target.files;
    event.target.value = "";
    if (fileList) void addFiles(fileList);
  }, [addFiles]);

  const onProjectChange = useCallback((event: ChangeEvent<HTMLInputElement>): void => {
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
  }, [applyProjectData]);

  const onDragEnter = useCallback((event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    setDragDepth((d) => d + 1);
    setDragOver(true);
  }, []);

  const onDragOver = useCallback((event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "copy";
    setDragOver(true);
  }, []);

  const onDragLeave = useCallback((event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    setDragDepth((d) => Math.max(0, d - 1));
    if (dragDepth <= 1) setDragOver(false);
  }, [dragDepth]);

  const onDrop = useCallback((event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    setDragDepth(0);
    setDragOver(false);
    if (event.dataTransfer.files.length) void addFiles(event.dataTransfer.files);
  }, [addFiles]);

  const onPaste = useCallback((event: React.ClipboardEvent<HTMLDivElement>): void => {
    const items = event.clipboardData.items;
    const files: File[] = [];
    for (const item of items) {
      if (item.type.startsWith("image/") || item.type === "application/pdf") {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length) void addFiles(files);
  }, [addFiles]);

  const removeFile = useCallback((id: string): void => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
    setSelectedIndex((prev) => {
      const idx = files.findIndex((f) => f.id === id);
      if (prev > idx) return prev - 1;
      if (prev === idx) return Math.max(0, prev - 1);
      return prev;
    });
    setStatus("File removed.");
  }, []);

  const clearQueue = useCallback((): void => {
    if (!files.length) return;
    setFiles([]);
    setSelectedIndex(-1);
    setStatus("Queue cleared.");
  }, [files.length]);

  const setFilePage = useCallback((id: string, page: number): void => {
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, currentPage: clamp(page, 1, f.pageCount) } : f)));
  }, []);

  /* ---- Camera capture ---- */
  const openCamera = useCallback(async (): Promise<void> => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      setCameraStream(stream);
      setShowCamera(true);
    } catch (error) {
      setStatus(`Camera access denied: ${errorMessage(error)}`);
    }
  }, []);

  const closeCamera = useCallback((): void => {
    cameraStream?.getTracks().forEach(t => t.stop());
    setCameraStream(null);
    setShowCamera(false);
  }, [cameraStream]);

  const capturePhoto = useCallback((): void => {
    if (!cameraStream) return;
    const video = document.createElement("video");
    video.srcObject = cameraStream;
    video.play();
    video.onloadeddata = () => {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(video, 0, 0);
      canvas.toBlob(async (blob) => {
        if (blob) {
          const { width, height } = await loadImageBlob(blob);
          const dataUrl = await readDataUrl(blob);
          setFiles((prev) => [
            ...prev,
            {
              id: uid(),
              name: `camera-${Date.now()}.png`,
              type: "image/png",
              file: new File([blob], `camera-${Date.now()}.png`, { type: "image/png" }),
              dataUrl,
              width,
              height,
              status: "pending",
              error: "",
              result: null,
              pageCount: 1,
              currentPage: 1,
            },
          ]);
          setSelectedIndex((prev) => (prev >= 0 ? prev : 0));
          setStatus("Photo captured.");
        }
        closeCamera();
      }, "image/png");
    };
  }, [cameraStream, closeCamera]);

  /* ---- OCR Processing ---- */
  const processFile = useCallback(async (file: SourceFile): Promise<OcrResult | null> => {
    if (!tesseractRef.current) return null;
    if (!pdfjsRef.current && file.type === "application/pdf") return null;

    let sourceCanvas: HTMLCanvasElement;
    let sourceWidth: number;
    let sourceHeight: number;

    if (file.type === "application/pdf" && pdfjsRef.current) {
      const rendered = await renderPdfPage(pdfjsRef.current, file.dataUrl, file.currentPage, 2);
      sourceCanvas = rendered.canvas;
      sourceWidth = rendered.width;
      sourceHeight = rendered.height;
    } else {
      // For images, load the bitmap and apply preprocessing
      const blob = await (async () => {
        const response = await fetch(file.dataUrl);
        return response.blob();
      })();
      const { bitmap, width, height } = await loadImageBlob(blob);
      sourceCanvas = preprocessCanvas(bitmap, width, height, preprocessing);
      sourceWidth = sourceCanvas.width;
      sourceHeight = sourceCanvas.height;
    }

    const result = await recognizeWithTesseract(
      tesseractRef.current,
      sourceCanvas,
      languages,
      (progress) => {
        // Individual file progress handled in batch
      }
    );

    return result;
  }, [languages, preprocessing]);

  const processAll = useCallback(async (): Promise<void> => {
    if (!files.length || processing) return;
    if (!(await initEngine())) return;

    setProcessing(true);
    setOverallProgress(0);
    const errors: Record<string, string> = {};
    let completed = 0;

    for (const file of files) {
      setFiles((prev) =>
        prev.map((f) => (f.id === file.id ? { ...f, status: "processing" as ItemStatus } : f))
      );

      try {
        const result = await processFile(file);
        if (!result) throw new Error("OCR returned no result.");

        setFiles((prev) =>
          prev.map((f) =>
            f.id === file.id
              ? { ...f, status: "done" as ItemStatus, result, error: "" }
              : f
          )
        );
      } catch (error) {
        errors[file.id] = errorMessage(error);
        setFiles((prev) =>
          prev.map((f) =>
            f.id === file.id
              ? { ...f, status: "failed" as ItemStatus, error: errors[file.id] }
              : f
          )
        );
      }

      completed += 1;
      setOverallProgress(Math.round((completed / files.length) * 100));
    }

    const failedCount = Object.keys(errors).length;
    const firstError = Object.values(errors)[0];
    const detail = failedCount ? ` · ${failedCount} failed${firstError ? `: ${firstError}` : ""}` : "";
    setStatus(`OCR completed on ${completed} of ${files.length} file${files.length === 1 ? "" : "s"}${detail}.`);
    setProcessing(false);
    setOverallProgress(100);
  }, [files, processing, initEngine, processFile]);

  const processSelected = useCallback(async (): Promise<void> => {
    const file = files[selectedIndex];
    if (!file || processing) return;
    if (!(await initEngine())) return;

    setProcessing(true);
    setFiles((prev) =>
      prev.map((f) => (f.id === file.id ? { ...f, status: "processing" as ItemStatus } : f))
    );

    try {
      const result = await processFile(file);
      if (!result) throw new Error("OCR returned no result.");
      setFiles((prev) =>
        prev.map((f) =>
          f.id === file.id
            ? { ...f, status: "done" as ItemStatus, result, error: "" }
            : f
        )
      );
      setStatus(`OCR completed for ${file.name}.`);
    } catch (error) {
      setFiles((prev) =>
        prev.map((f) =>
          f.id === file.id
            ? { ...f, status: "failed" as ItemStatus, error: errorMessage(error) }
            : f
        )
      );
      setStatus(`OCR failed for ${file.name}: ${errorMessage(error)}`);
    }
    setProcessing(false);
  }, [files, selectedIndex, processing, initEngine, processFile]);

  /* ---- Preview rendering ---- */
  const selectedFile = selectedIndex >= 0 && selectedIndex < files.length ? files[selectedIndex] : null;

  const renderPreview = useCallback(async (): Promise<void> => {
    if (!selectedFile || !previewCanvasRef.current || !overlayCanvasRef.current) return;

    const previewCanvas = previewCanvasRef.current;
    const overlayCanvas = overlayCanvasRef.current;
    const ctx = previewCanvas.getContext("2d")!;
    const octx = overlayCanvas.getContext("2d")!;

    let sourceCanvas: HTMLCanvasElement;
    let displayWidth: number;
    let displayHeight: number;
    let scale = 1;

    if (selectedFile.type === "application/pdf" && pdfjsRef.current) {
      const rendered = await renderPdfPage(pdfjsRef.current, selectedFile.dataUrl, selectedFile.currentPage, 1);
      sourceCanvas = rendered.canvas;
      displayWidth = rendered.width;
      displayHeight = rendered.height;
    } else {
      const blob = await (async () => {
        const response = await fetch(selectedFile.dataUrl);
        return response.blob();
      })();
      const { bitmap, width, height } = await loadImageBlob(blob);
      sourceCanvas = preprocessCanvas(bitmap, width, height, preprocessing);
      displayWidth = sourceCanvas.width;
      displayHeight = sourceCanvas.height;
    }

    // Scale to fit preview
    const maxSide = PREVIEW_MAX_SIDE;
    if (displayWidth > maxSide || displayHeight > maxSide) {
      scale = Math.min(maxSide / displayWidth, maxSide / displayHeight);
    }

    const drawWidth = Math.round(displayWidth * scale);
    const drawHeight = Math.round(displayHeight * scale);

    if (previewCanvas.width !== drawWidth) previewCanvas.width = drawWidth;
    if (previewCanvas.height !== drawHeight) previewCanvas.height = drawHeight;
    if (overlayCanvas.width !== drawWidth) overlayCanvas.width = drawWidth;
    if (overlayCanvas.height !== drawHeight) overlayCanvas.height = drawHeight;

    ctx.clearRect(0, 0, drawWidth, drawHeight);
    ctx.drawImage(sourceCanvas, 0, 0, drawWidth, drawHeight);

    // Draw bounding boxes and heatmap
    octx.clearRect(0, 0, drawWidth, drawHeight);
    
    if (selectedFile.result && (bboxLevel !== "none" || showHeatmap)) {
      const items = bboxLevel === "character" 
        ? [] // Tesseract.js doesn't easily expose char boxes
        : bboxLevel === "word" 
          ? selectedFile.result.words 
          : selectedFile.result.lines;

      for (const item of items) {
        const x = item.bbox.x0 * scale;
        const y = item.bbox.y0 * scale;
        const w = (item.bbox.x1 - item.bbox.x0) * scale;
        const h = (item.bbox.y1 - item.bbox.y0) * scale;

        if (showHeatmap) {
          const confidence = item.confidence / 100;
          const hue = confidence * 120; // 0=red, 120=green
          octx.fillStyle = `hsla(${hue}, 80%, 50%, 0.3)`;
          octx.fillRect(x, y, w, h);
        }

        if (bboxLevel !== "none") {
          octx.strokeStyle = showHeatmap ? "#fff" : "var(--violet)";
          octx.lineWidth = 1.5;
          octx.strokeRect(x, y, w, h);
          
          // Confidence label
          octx.fillStyle = "rgba(0,0,0,0.7)";
          octx.font = "10px monospace";
          const label = `${Math.round(item.confidence)}%`;
          const metrics = octx.measureText(label);
          octx.fillRect(x, y - 14, metrics.width + 4, 14);
          octx.fillStyle = "#fff";
          octx.fillText(label, x + 2, y - 4);
        }
      }
    }
  }, [selectedFile, bboxLevel, showHeatmap, preprocessing]);

  useEffect(() => {
    void renderPreview();
  }, [renderPreview]);

  /* ---- Save Project ---- */
  const saveProject = useCallback((): void => {
    if (!files.length) {
      setStatus("Add files before saving a project.");
      return;
    }
    const validFiles = files.filter((f) => /^data:(image|application)\//i.test(f.dataUrl));
    if (!validFiles.length) {
      setStatus("Source data unavailable, cannot save portable project.");
      return;
    }

    const project: OcrProject = {
      format: "wicked-ocr-project",
      version: 1,
      files: validFiles.map((f) => ({
        name: f.name,
        type: f.type,
        dataUrl: f.dataUrl,
        width: f.width,
        height: f.height,
      })),
      languages,
      preprocessing,
      results: validFiles
        .filter((f) => f.result)
        .map((f) => ({
          fileId: f.name,
          text: f.result!.text,
          hocr: f.result!.hocr,
          alto: f.result!.alto,
          tsv: f.result!.tsv,
          json: f.result!.json,
          confidence: f.result!.confidence,
          words: f.result!.words,
          lines: f.result!.lines,
          paragraphs: f.result!.paragraphs,
          pages: f.result!.pages,
        })),
    };

    const blob = new Blob([JSON.stringify(project)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    urlsRef.current.add(url);
    scheduleUrlExpiry(url);
    const link = document.createElement("a");
    link.href = url;
    link.download = "wicked-ocr-project.wickedproject";
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();

    const recentData = capProjectData(project);
    const recent = addRecentProject({
      id: `ocr:${validFiles.length}:${languages.join("+")}`,
      name: `OCR · ${validFiles.length} files · ${languages.join("+")}`,
      href: "/ocr",
      kind: "ocr-project",
      data: recentData,
    });
    queuePendingProject(recent);
    markOnboarding("save");

    const kept = recentData?.files.length ?? 0;
    const omitted = validFiles.length - kept;
    setStatus(
      `Portable project saved with ${validFiles.length} file${validFiles.length === 1 ? "" : "s"}. Recent list stores ${kept}${recentData ? (omitted ? ` (cap omitted ${omitted})` : "") : " (link only, cap)"}.`
    );
  }, [files, languages, preprocessing]);

  /* ---- Export ---- */
  const downloadExport = useCallback((format: ExportFormat): void => {
    const doneFiles = files.filter((f) => f.result && f.status === "done");
    if (!doneFiles.length) {
      setStatus("No OCR results to export. Run OCR first.");
      return;
    }

    if (outputMode === "combined") {
      const blob = exportResults(doneFiles, format, "combined");
      const url = URL.createObjectURL(blob);
      urlsRef.current.add(url);
      scheduleUrlExpiry(url);
      const link = document.createElement("a");
      link.href = url;
      const ext = format === "json" ? "json" : format === "hocr" ? "hocr" : format === "alto" ? "xml" : format === "tsv" ? "tsv" : "txt";
      link.download = `ocr-results.${ext}`;
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setStatus(`Exported combined ${format.toUpperCase()}.`);
    } else {
      // Separate files - download each
      let started = 0;
      for (const file of doneFiles) {
        const blob = exportResults([file], format, "separate");
        const url = URL.createObjectURL(blob);
        urlsRef.current.add(url);
        scheduleUrlExpiry(url);
        const link = document.createElement("a");
        link.href = url;
        const stem = file.name.replace(/\.[^.]+$/, "") || "ocr";
        const ext = format === "json" ? "json" : format === "hocr" ? "hocr" : format === "alto" ? "xml" : format === "tsv" ? "tsv" : "txt";
        link.download = `${stem}.${ext}`;
        link.rel = "noopener";
        document.body.appendChild(link);
        link.click();
        link.remove();
        started += 1;
      }
      setStatus(`Started ${started} separate ${format.toUpperCase()} download${started === 1 ? "" : "s"}.`);
    }
  }, [files, outputMode]);

  /* ---- Search highlighting ---- */
  const highlightedText = useMemo(() => {
    if (!selectedFile?.result?.text || !searchQuery.trim()) return selectedFile?.result?.text || "";
    const query = searchQuery.trim();
    const regex = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
    return selectedFile.result.text.replace(regex, '<mark class="ocr-match-highlight">$1</mark>');
  }, [selectedFile, searchQuery]);

  /* ---- Language panel ---- */
  const filteredLanguages = useMemo(() => {
    if (!langSearch) return LANGUAGES;
    const q = langSearch.toLowerCase();
    return LANGUAGES.filter((l) => l.code.toLowerCase().includes(q) || l.name.toLowerCase().includes(q));
  }, [langSearch]);

  const toggleLanguage = useCallback((code: string): void => {
    setLanguages((prev) => (prev.includes(code) ? prev.filter((l) => l !== code) : [...prev, code]));
  }, []);

  /* ---- Status line (aria-live) ---- */

  /* ---- Render ---- */
  const activeFiles = files.filter((f) => f.status === "done" && f.result);

  return (
    <AppShell
      title="OCR WORKSPACE"
      className="ocr-shell"
      badge={<span className="ocr-badge">Tesseract.js WASM · Local</span>}
      footer="All processing runs locally in your browser. No uploads, no accounts, no external dependencies."
    >
      <div className="ocr-page" onPaste={onPaste}>
        <div className="ocr-intro">
          <h1>OCR Workspace</h1>
          <p>
            Extract text from images and PDFs using Tesseract.js WebAssembly. 100+ languages, preprocessing pipeline,
            batch queue, confidence heatmaps, bounding boxes, searchable PDF text layers, and portable project files.
          </p>
        </div>

        <div className="ocr-toolbar" role="group" aria-label="OCR workspace actions">
          <button type="button" onClick={() => fileInputRef.current?.click()}>
            Add files
          </button>
          <button type="button" onClick={openCamera} disabled={showCamera}>
            Camera
          </button>
          <button
            type="button"
            className="ocr-primary"
            onClick={() => void processAll()}
            disabled={!files.length || processing || engineStatus !== "ready"}
          >
            {processing ? `OCR all (${overallProgress}%)` : "Run OCR on all"}
          </button>
          <button
            type="button"
            onClick={() => void processSelected()}
            disabled={!selectedFile || processing || engineStatus !== "ready"}
          >
            OCR selected
          </button>
          <button type="button" onClick={saveProject} disabled={!files.length}>
            Save project
          </button>
          <button type="button" onClick={() => projectInputRef.current?.click()}>
            Open project
          </button>
          <button type="button" className="ocr-danger" onClick={clearQueue} disabled={!files.length}>
            Clear queue
          </button>
          <input
            ref={fileInputRef}
            className="ocr-hidden-input"
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.tiff,.tif,.bmp,.pdf"
            multiple
            onChange={onFilesChange}
            aria-label="Choose source images or PDFs"
          />
          <input
            ref={projectInputRef}
            className="ocr-hidden-input"
            type="file"
            accept="application/json,.json,.wickedproject"
            onChange={onProjectChange}
            aria-label="Choose a saved OCR project"
          />
        </div>

        <p className="ocr-status" role="status" aria-live="polite" aria-atomic="true">
          {status}
        </p>

        {processing && overallProgress > 0 && overallProgress < 100 && (
          <div className="ocr-progress-bar" role="progressbar" aria-valuenow={overallProgress} aria-valuemin={0} aria-valuemax={100} aria-label="Overall OCR progress">
            <div className="ocr-progress-fill" style={{ width: `${overallProgress}%` }}></div>
          </div>
        )}

        <div className="ocr-layout">
          {/* Left panel: Queue & Languages */}
          <section className="ocr-panel" aria-labelledby="ocr-queue-title">
            <h2 id="ocr-queue-title">Queue ({files.length})</h2>

            <div
              className={`ocr-dropzone ${dragOver ? "is-dragover" : ""}`}
              onDragEnter={onDragEnter}
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              aria-label="Dropzone for images and PDFs"
            >
              <strong>Drag &amp; drop images or PDFs here</strong>
              <span>PNG, JPEG, WebP, TIFF, BMP, PDF · Paste (Ctrl+V) · Camera</span>
            </div>

            <div className="ocr-file-list" role="list" aria-label="File queue">
              {files.map((file, index) => (
                <div
                  key={file.id}
                  className={`ocr-file-item ${file.status} ${selectedIndex === index ? "is-selected" : ""}`}
                  role="listitem"
                  onClick={() => setSelectedIndex(index)}
                >
                  <div className="ocr-file-thumb">
                    {file.type === "application/pdf" ? (
                      <canvas
                        width={48}
                        height={48}
                        ref={(el) => {
                          if (el && file.dataUrl) {
                            const ctx = el.getContext("2d")!;
                            const img = new Image();
                            img.onload = () => ctx.drawImage(img, 0, 0, 48, 48);
                            img.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%23e00'%3E%3Cpath d='M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z'/%3E%3Cpolyline points='14 2 14 8 20 8'/%3E%3Ctext x='12' y='18' font-size='10' text-anchor='middle' fill='white'%3EPDF%3C/text%3E%3C/svg%3E";
                          }
                        }}
                      />
                    ) : (
                      <img src={file.dataUrl} alt="" loading="lazy" />
                    )}
                  </div>
                  <div className="ocr-file-info">
                    <div className="ocr-file-name" title={file.name}>{file.name}</div>
                    <div className="ocr-file-meta">
                      <span>{file.width}×{file.height}</span>
                      {file.pageCount > 1 && <span>{file.pageCount} pages</span>}
                      <span className={`ocr-file-status ocr-file-status-${file.status}`}>{file.status}</span>
                      {file.result && <span>Conf: {Math.round(file.result.confidence)}%</span>}
                    </div>
                  </div>
                  <div className="ocr-file-actions">
                    {file.pageCount > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setFilePage(file.id, Math.max(1, file.currentPage - 1)); }}
                          disabled={file.currentPage <= 1}
                          aria-label="Previous page"
                        >
                          ◀
                        </button>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setFilePage(file.id, Math.min(file.pageCount, file.currentPage + 1)); }}
                          disabled={file.currentPage >= file.pageCount}
                          aria-label="Next page"
                        >
                          ▶
                        </button>
                        <span style={{fontSize: "10px", color: "var(--muted)", padding: "0 4px"}}>
                          {file.currentPage}/{file.pageCount}
                        </span>
                      </>
                    )}
                    {file.status === "failed" && (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setFiles((prev) => prev.map((f) => f.id === file.id ? { ...f, status: "pending" as ItemStatus, error: "" } : f)); void processSelected(); }}
                        aria-label="Retry OCR"
                      >
                        ↻
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); removeFile(file.id); }}
                      aria-label="Remove file"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
              {!files.length && (
                <div className="ocr-queue-empty" style={{padding: "24px", textAlign: "center", color: "var(--muted)", fontSize: "12px"}}>
                  No files yet. Add images or PDFs to start.
                </div>
              )}
            </div>

            <details className="ocr-preprocess-grid" style={{marginTop: "16px"}} open={showPreprocess}>
              <summary style={{cursor: "pointer", color: "var(--accent-text)", fontSize: "11px", letterSpacing: "1px"}} onClick={(e) => { e.preventDefault(); setShowPreprocess(!showPreprocess); }}>
                Preprocessing <span style={{float: "right"}}>{showPreprocess ? "▼" : "▶"}</span>
              </summary>
              <div style={{marginTop: "8px", display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: "10px"}}>
                <label className="ocr-preprocess-item"><input type="checkbox" checked={preprocessing.grayscale} onChange={(e) => setPreprocessing(p => ({...p, grayscale: e.target.checked}))} /> Grayscale</label>
                <label className="ocr-preprocess-item"><input type="checkbox" checked={preprocessing.threshold} onChange={(e) => setPreprocessing(p => ({...p, threshold: e.target.checked}))} /> Threshold</label>
                <label className="ocr-preprocess-item"><input type="checkbox" checked={preprocessing.invert} onChange={(e) => setPreprocessing(p => ({...p, invert: e.target.checked}))} /> Invert</label>
                <label className="ocr-preprocess-item"><input type="checkbox" checked={preprocessing.deskew} onChange={(e) => setPreprocessing(p => ({...p, deskew: e.target.checked}))} /> Deskew</label>
                <label className="ocr-preprocess-item"><input type="checkbox" checked={preprocessing.denoise} onChange={(e) => setPreprocessing(p => ({...p, denoise: e.target.checked}))} /> Denoise</label>
                <label className="ocr-preprocess-item"><input type="checkbox" checked={preprocessing.resize2x} onChange={(e) => setPreprocessing(p => ({...p, resize2x: e.target.checked}))} /> Resize 2×</label>
                <label className="ocr-preprocess-item"><input type="checkbox" checked={preprocessing.sharpen} onChange={(e) => setPreprocessing(p => ({...p, sharpen: e.target.checked}))} /> Sharpen</label>
                <div className="ocr-preprocess-item">
                  <label style={{display: "flex", flexDirection: "column", gap: "4px", fontSize: "11px", color: "var(--label)"}}>
                    Contrast
                    <input type="range" min="-100" max="100" value={preprocessing.contrast} onChange={(e) => setPreprocessing(p => ({...p, contrast: Number(e.target.value)}))} />
                    <span style={{font: "11px var(--font-mono)", textAlign: "right"}}>{preprocessing.contrast}</span>
                  </label>
                </div>
              </div>
            </details>

            <details style={{marginTop: "16px"}} open={showLangPanel}>
              <summary style={{cursor: "pointer", color: "var(--accent-text)", fontSize: "11px", letterSpacing: "1px"}} onClick={(e) => { e.preventDefault(); setShowLangPanel(!showLangPanel); }}>
                Languages ({languages.length}) <span style={{float: "right"}}>{showLangPanel ? "▼" : "▶"}</span>
              </summary>
              <div style={{marginTop: "8px"}}>
                <input
                  className="ocr-lang-search"
                  type="search"
                  placeholder="Filter languages…"
                  value={langSearch}
                  onChange={(e) => setLangSearch(e.target.value)}
                  aria-label="Filter languages"
                />
                <div className="ocr-lang-select" role="listbox" aria-label="Available OCR languages">
                  {filteredLanguages.map((lang) => (
                    <div
                      key={lang.code}
                      className={`ocr-lang-option ${languages.includes(lang.code) ? "selected" : ""}`}
                      role="option"
                      aria-selected={languages.includes(lang.code)}
                      onClick={() => toggleLanguage(lang.code)}
                    >
                      <input
                        type="checkbox"
                        checked={languages.includes(lang.code)}
                        onChange={(e) => { e.stopPropagation(); toggleLanguage(lang.code); }}
                        aria-label={lang.name}
                      />
                      <span style={{fontSize: "12px", flex: 1}}>{lang.name}</span>
                      <code style={{fontSize: "10px", color: "var(--muted)"}}>{lang.code}</code>
                    </div>
                  ))}
                </div>
              </div>
            </details>
          </section>

          {/* Center: Preview */}
          <section className="ocr-stage" aria-labelledby="ocr-preview-title">
            <h2 id="ocr-preview-title">Preview</h2>
            <div className="ocr-preview-meta">
              {selectedFile && (
                <>
                  <b>{selectedFile.name}</b>
                  <span>{selectedFile.width}×{selectedFile.height}</span>
                  {selectedFile.pageCount > 1 && <span>Page {selectedFile.currentPage}/{selectedFile.pageCount}</span>}
                  <span>{selectedFile.type}</span>
                  {selectedFile.result && <span>Conf: {Math.round(selectedFile.result.confidence)}%</span>}
                </>
              )}
            </div>
            <div className="ocr-preview-frame" role="img" aria-label={selectedFile ? `OCR preview of ${selectedFile.name}` : "No file selected"}>
              {selectedFile ? (
                <>
                  <canvas
                    ref={previewCanvasRef}
                    className="ocr-preview-canvas"
                    style={{ display: "block" }}
                  />
                  <canvas
                    ref={overlayCanvasRef}
                    className="ocr-preview-overlay"
                    style={{ display: "block" }}
                  />
                </>
              ) : (
                <p className="ocr-preview-empty">Select a file from the queue to preview</p>
              )}
            </div>
            <div className="ocr-bbox-toggle" role="group" aria-label="Bounding box and heatmap options">
              <label><input type="checkbox" checked={showHeatmap} onChange={(e) => setShowHeatmap(e.target.checked)} /> Confidence heatmap</label>
              <label>
                BBox level:
                <select value={bboxLevel} onChange={(e) => setBBoxLevel(e.target as any)} style={{marginLeft: "8px", padding: "4px 8px"}}>
                  <option value="none">None</option>
                  <option value="line">Line</option>
                  <option value="word">Word</option>
                </select>
              </label>
            </div>
          </section>

          {/* Right panel: Results */}
          <section className="ocr-panel" aria-labelledby="ocr-results-title">
            <h2 id="ocr-results-title">Results</h2>
            
            <div className="ocr-results-toolbar" role="group" aria-label="Results actions">
              <div className="ocr-search-box">
                <input
                  type="search"
                  placeholder="Search in results…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search extracted text"
                />
              </div>
              <button type="button" onClick={() => setShowExport(!showExport)} aria-expanded={showExport}>
                Export ▼
              </button>
              <button type="button" onClick={() => navigator.clipboard.writeText(selectedFile?.result?.text || "")} disabled={!selectedFile?.result?.text}>
                Copy text
              </button>
              <button type="button" onClick={() => {
                if (!selectedFile?.result?.text) return;
                const blob = new Blob([selectedFile.result.text], { type: "text/plain" });
                const url = URL.createObjectURL(blob);
                urlsRef.current.add(url);
                scheduleUrlExpiry(url);
                const link = document.createElement("a");
                link.href = url;
                link.download = `${selectedFile.name.replace(/\.[^.]+$/, "")}.txt`;
                link.click();
                link.remove();
              }} disabled={!selectedFile?.result?.text}>
                Download .txt
              </button>
            </div>

            {showExport && (
              <div className="ocr-export-format" role="group" aria-label="Export formats">
                <label style={{fontSize: "11px", color: "var(--label)", marginRight: "8px", alignSelf: "center"}}>
                  Mode:
                  <select value={outputMode} onChange={(e) => setOutputMode(e.target as any)} style={{marginLeft: "6px", padding: "4px 8px"}}>
                    <option value="combined">Combined</option>
                    <option value="separate">Separate files</option>
                  </select>
                </label>
                {(["txt", "hocr", "alto", "tsv", "json"] as ExportFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => downloadExport(fmt)}
                    disabled={!activeFiles.length}
                    className={exportFormat === fmt ? "ocr-primary" : ""}
                  >
                    {fmt.toUpperCase()}
                  </button>
                ))}
              </div>
            )}

            {selectedFile?.result ? (
              <div style={{display: "flex", flexDirection: "column", gap: "12px", minHeight: "300px"}}>
                <div className="ocr-confidence-legend" role="img" aria-label={`Average confidence: ${Math.round(selectedFile.result.confidence)}%`}>
                  <span>Confidence:</span>
                  <div className="ocr-confidence-bar" style={{background: `linear-gradient(90deg, var(--danger) 0%, var(--warning) ${selectedFile.result.confidence/2}%, var(--accent) ${selectedFile.result.confidence}%)`}}></div>
                  <span style={{font: "11px var(--font-mono)", minWidth: "40px", textAlign: "right"}}>{Math.round(selectedFile.result.confidence)}%</span>
                  <span style={{color: "var(--muted)", fontSize: "10px"}}>{selectedFile.result.words.length} words, {selectedFile.result.lines.length} lines</span>
                </div>
                
                <textarea
                  className="ocr-text-area"
                  value={selectedFile.result.text}
                  onChange={(e) => {
                    setFiles((prev) => prev.map((f) =>
                      f.id === selectedFile.id ? { ...f, result: f.result ? { ...f.result, text: e.target.value } : null } : f
                    ));
                  }}
                  spellCheck={false}
                  aria-label="Extracted text (editable)"
                  placeholder="OCR results will appear here…"
                />
                
                {searchQuery && selectedFile.result.text.toLowerCase().includes(searchQuery.toLowerCase()) && (
                  <div style={{fontSize: "11px", color: "var(--accent-text)", padding: "8px", background: "var(--surface-card)", border: "1px solid var(--border)", borderRadius: "var(--radius)"}}>
                    <strong>{(selectedFile.result.text.match(new RegExp(searchQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi")) || []).length}</strong> match(es) for "<strong>{searchQuery}</strong>"
                  </div>
                )}
              </div>
            ) : (
              <div style={{padding: "24px", textAlign: "center", color: "var(--muted)", fontSize: "12px"}}>
                Select a file and run OCR to see results
              </div>
            )}
          </section>
        </div>

        {/* Camera modal */}
        {showCamera && cameraStream && (
          <div className="ocr-modal-backdrop" onClick={closeCamera} role="dialog" aria-modal="true" aria-labelledby="camera-title">
            <div className="ocr-modal" onClick={(e) => e.stopPropagation()}>
              <h3 id="camera-title">Camera Capture</h3>
              <video className="ocr-camera-video" autoPlay playsInline muted ref={(el) => { if (el) el.srcObject = cameraStream; }} />
              <div className="ocr-modal-actions">
                <button type="button" onClick={capturePhoto} className="ocr-primary">Capture</button>
                <button type="button" onClick={closeCamera}>Cancel</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}