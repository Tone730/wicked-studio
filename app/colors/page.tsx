"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject, inferProjectHref, queuePendingProject } from "../../lib/studioStorage";
import { markOnboarding } from "../../components/OnboardingChecklist";
import { usePendingProject } from "../../lib/usePendingProject";
import "./colors.css";

/* ======================= Types ======================= */

type Tool = "contrast" | "blindness" | "extractor" | "gradient";

type ContrastState = {
  textColor: string;
  bgColor: string;
  format: "hex" | "rgb" | "hsl";
};

type BlindnessState = {
  singleColor: string;
  imageDataUrl: string | null;
  imageFile: File | null;
};

type ExtractorState = {
  imageDataUrl: string | null;
  imageFile: File | null;
  colorCount: number;
  palette: string[];
};

type GradientStop = { color: string; position: number };
type GradientState = {
  stops: GradientStop[];
  type: "linear" | "radial" | "conic";
  angle: number;
  centerX: number;
  centerY: number;
  radius: number;
};

type Project = {
  format: "wicked-colors-project";
  version: 1;
  tool: Tool;
  contrast?: ContrastState;
  blindness?: BlindnessState;
  extractor?: ExtractorState;
  gradient?: GradientState;
};

/* ======================= Color Utilities ======================= */

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

function isHex(color: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(color);
}

function parseHex(hex: string): { r: number; g: number; b: number } | null {
  const m = hex.replace("#", "");
  if (m.length !== 6) return null;
  return {
    r: parseInt(m.slice(0, 2), 16),
    g: parseInt(m.slice(2, 4), 16),
    b: parseInt(m.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  return parseHex(hex);
}

function hexToHsl(hex: string): { h: number; s: number; l: number } | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const r = rgb.r / 255, g = rgb.g / 255, b = rgb.b / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      default: h = (r - g) / d + 4;
    }
    h /= 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  h = ((h % 360) + 360) % 360;
  s /= 100; l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

function hslToHex(h: number, s: number, l: number): string {
  const { r, g, b } = hslToRgb(h, s, l);
  return rgbToHex(r, g, b);
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  return hexToHsl(rgbToHex(r, g, b)) ?? { h: 0, s: 0, l: 0 };
}

function parseColorInput(value: string, format: "hex" | "rgb" | "hsl"): string | null {
  value = value.trim();
  if (format === "hex") {
    if (/^#[0-9a-f]{3}$/i.test(value)) {
      return "#" + value[1] + value[1] + value[2] + value[2] + value[3] + value[3];
    }
    return isHex(value) ? value : null;
  }
  if (format === "rgb") {
    const m = value.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (m) return rgbToHex(+m[1], +m[2], +m[3]);
    const m2 = value.match(/^(\d+)\s*,\s*(\d+)\s*,\s*(\d+)$/);
    if (m2) return rgbToHex(+m2[1], +m2[2], +m2[3]);
    return null;
  }
  if (format === "hsl") {
    const m = value.match(/hsla?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)%\s*,\s*(\d+(?:\.\d+)?)%/i);
    if (m) return hslToHex(+m[1], +m[2], +m[3]);
    const m2 = value.match(/^(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)%\s*,\s*(\d+(?:\.\d+)?)%$/);
    if (m2) return hslToHex(+m2[1], +m2[2], +m2[3]);
    return null;
  }
  return null;
}

function formatColor(hex: string, format: "hex" | "rgb" | "hsl"): string {
  if (format === "hex") return hex.toUpperCase();
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  if (format === "rgb") return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
  const hsl = hexToHsl(hex);
  if (!hsl) return hex;
  return `hsl(${Math.round(hsl.h)}, ${Math.round(hsl.s)}%, ${Math.round(hsl.l)}%)`;
}

/* ======================= Contrast (WCAG 2.1) ======================= */

function relativeLuminance(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) return 0;
  const srgb = [rgb.r / 255, rgb.g / 255, rgb.b / 255].map(v =>
    v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

function wcagStatus(ratio: number) {
  const aaaNormal = ratio >= 7;
  const aaNormal = ratio >= 4.5;
  const aaLarge = ratio >= 3;
  const aaaLarge = ratio >= 4.5;
  return {
    aaaNormal,
    aaNormal,
    aaLarge,
    aaaLarge,
    text: aaaNormal ? "AAA" : aaNormal ? "AA" : aaLarge ? "AA Large" : "Fail",
  };
}

/* ======================= Color Blindness Simulation Matrices ======================= */

// Source: Machado et al. / Vienot et al. matrices for CVD simulation
const CVD_MATRICES: Record<string, number[][]> = {
  protanopia: [
    [0.567, 0.433, 0],
    [0.558, 0.442, 0],
    [0, 0.242, 0.758],
  ],
  deuteranopia: [
    [0.625, 0.375, 0],
    [0.7, 0.3, 0],
    [0, 0.3, 0.7],
  ],
  tritanopia: [
    [0.95, 0.05, 0],
    [0, 0.433, 0.567],
    [0, 0.475, 0.525],
  ],
  achromatopsia: [
    [0.299, 0.587, 0.114],
    [0.299, 0.587, 0.114],
    [0.299, 0.587, 0.114],
  ],
};

function applyCvdMatrix(r: number, g: number, b: number, matrix: number[][]): { r: number; g: number; b: number } {
  const nr = matrix[0][0] * r + matrix[0][1] * g + matrix[0][2] * b;
  const ng = matrix[1][0] * r + matrix[1][1] * g + matrix[1][2] * b;
  const nb = matrix[2][0] * r + matrix[2][1] * g + matrix[2][2] * b;
  return { r: clamp(nr, 0, 255), g: clamp(ng, 0, 255), b: clamp(nb, 0, 255) };
}

function simulateColorBlindness(hex: string, type: keyof typeof CVD_MATRICES): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const transformed = applyCvdMatrix(rgb.r, rgb.g, rgb.b, CVD_MATRICES[type]);
  return rgbToHex(transformed.r, transformed.g, transformed.b);
}

function simulateImageData(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  type: keyof typeof CVD_MATRICES
): ImageData {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const matrix = CVD_MATRICES[type];
  for (let i = 0; i < data.length; i += 4) {
    const { r, g, b } = applyCvdMatrix(data[i], data[i + 1], data[i + 2], matrix);
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
  return imageData;
}

/* ======================= Palette Extraction (Quantization + K-means) ======================= */

function extractPalette(imageData: ImageData, colorCount: number): string[] {
  const data = imageData.data;
  const pixelCount = data.length / 4;

  // Simple quantization: divide RGB space into 8x8x8 = 512 bins
  const BINS = 8;
  const binSize = 256 / BINS;
  const bins = new Map<number, { count: number; r: number; g: number; b: number }>();

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const br = Math.floor(r / binSize);
    const bg = Math.floor(g / binSize);
    const bb = Math.floor(b / binSize);
    const key = (br * BINS + bg) * BINS + bb;
    const existing = bins.get(key);
    if (existing) {
      existing.count++;
      existing.r += r;
      existing.g += g;
      existing.b += b;
    } else {
      bins.set(key, { count: 1, r, g, b });
    }
  }

  // Get top bins by count
  const topBins = Array.from(bins.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, colorCount * 3); // Oversample for k-means

  if (topBins.length === 0) return ["#7c3aed", "#22d3ee", "#f472b6", "#a78bfa", "#4ade80"];

  // Initialize centroids from top bins
  let centroids = topBins.slice(0, colorCount).map(bin => ({
    r: bin.r / bin.count,
    g: bin.g / bin.count,
    b: bin.b / bin.count,
  }));

  // K-means refinement (few iterations)
  const pixels: { r: number; g: number; b: number }[] = [];
  for (let i = 0; i < data.length; i += 4) {
    pixels.push({ r: data[i], g: data[i + 1], b: data[i + 2] });
  }

  for (let iter = 0; iter < 10; iter++) {
    const clusters: { r: number; g: number; b: number; count: number }[] = centroids.map(() => ({ r: 0, g: 0, b: 0, count: 0 }));
    for (const p of pixels) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const centroid = centroids[c];
        const dr = p.r - centroid.r;
        const dg = p.g - centroid.g;
        const db = p.b - centroid.b;
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = c;
        }
      }
      clusters[bestIdx].r += p.r;
      clusters[bestIdx].g += p.g;
      clusters[bestIdx].b += p.b;
      clusters[bestIdx].count++;
    }
    let changed = false;
    for (let c = 0; c < centroids.length; c++) {
      if (clusters[c].count > 0) {
        const newR = clusters[c].r / clusters[c].count;
        const newG = clusters[c].g / clusters[c].count;
        const newB = clusters[c].b / clusters[c].count;
        if (Math.abs(newR - centroids[c].r) > 0.5 || Math.abs(newG - centroids[c].g) > 0.5 || Math.abs(newB - centroids[c].b) > 0.5) {
          changed = true;
        }
        centroids[c] = { r: newR, g: newG, b: newB };
      }
    }
    if (!changed) break;
  }

  // Sort by luminance (perceptual ordering)
  centroids.sort((a, b) => {
    const la = 0.2126 * a.r + 0.7152 * a.g + 0.0722 * b.b;
    const lb = 0.2126 * b.r + 0.7152 * b.g + 0.0722 * b.b;
    return la - lb;
  });

  return centroids.map(c => rgbToHex(Math.round(c.r), Math.round(c.g), Math.round(c.b)));
}

/* ======================= Gradient CSS Generation ======================= */

function generateGradientCss(state: GradientState): string {
  const { stops, type, angle, centerX, centerY, radius } = state;
  const sortedStops = [...stops].sort((a, b) => a.position - b.position);
  const stopStrings = sortedStops.map(s => `${s.color} ${s.position}%`).join(", ");

  if (type === "linear") {
    return `linear-gradient(${angle}deg, ${stopStrings})`;
  }
  if (type === "radial") {
    return `radial-gradient(circle at ${centerX}% ${centerY}%, ${stopStrings})`;
  }
  // conic
  return `conic-gradient(from ${angle}deg at ${centerX}% ${centerY}%, ${stopStrings})`;
}

function generateGradientSvg(state: GradientState, width = 800, height = 450): string {
  const { stops, type, angle, centerX, centerY, radius } = state;
  const sortedStops = [...stops].sort((a, b) => a.position - b.position);
  const stopElements = sortedStops.map(s =>
    `<stop offset="${s.position}%" stop-color="${s.color}"/>`
  ).join("");

  let gradientElement: string;
  if (type === "linear") {
    const rad = (angle * Math.PI) / 180;
    const x1 = 50 + 50 * Math.cos(rad);
    const y1 = 50 + 50 * Math.sin(rad);
    const x2 = 50 - 50 * Math.cos(rad);
    const y2 = 50 - 50 * Math.sin(rad);
    gradientElement = `<linearGradient id="grad" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%">${stopElements}</linearGradient>`;
  } else if (type === "radial") {
    gradientElement = `<radialGradient id="grad" cx="${centerX}%" cy="${centerY}%" r="${radius}%">${stopElements}</radialGradient>`;
  } else {
    // SVG doesn't have native conic; approximate with linear for export
    const rad = (angle * Math.PI) / 180;
    const x1 = 50 + 50 * Math.cos(rad);
    const y1 = 50 + 50 * Math.sin(rad);
    const x2 = 50 - 50 * Math.cos(rad);
    const y2 = 50 - 50 * Math.sin(rad);
    gradientElement = `<linearGradient id="grad" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%">${stopElements}</linearGradient>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>${gradientElement}</defs>
  <rect width="${width}" height="${height}" fill="url(#grad)"/>
</svg>`;
}

/* ======================= Export Helpers ======================= */

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function copyToClipboard(text: string, label: string, setStatus: (s: string) => void) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const input = document.createElement("textarea");
      input.value = text;
      input.setAttribute("readonly", "");
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      const ok = document.execCommand("copy");
      input.remove();
      if (!ok) throw new Error("Clipboard unavailable");
    }
    markOnboarding("export");
    setStatus(`${label} copied to clipboard.`);
  } catch {
    setStatus(`Could not copy ${label.toLowerCase()}. Select the field and copy manually.`);
  }
}

/* ======================= Main Component ======================= */

export default function ColorsPage() {
  const [activeTool, setActiveTool] = useState<Tool>("contrast");
  const [status, setStatus] = useState("Color Tools ready. Pick a tool from the tabs above.");
  const projectInputRef = useRef<HTMLInputElement>(null);

  // Contrast state
  const [contrastState, setContrastState] = useState<ContrastState>({
    textColor: "#ffffff",
    bgColor: "#1f2937",
    format: "hex",
  });

  // Blindness state
  const [blindnessState, setBlindnessState] = useState<BlindnessState>({
    singleColor: "#7c3aed",
    imageDataUrl: null,
    imageFile: null,
  });
  const blindnessCanvasesRef = useRef<(HTMLCanvasElement | null)[]>([null, null, null, null, null]);
  const blindnessSingleCanvasRef = useRef<HTMLCanvasElement>(null);

  // Extractor state
  const [extractorState, setExtractorState] = useState<ExtractorState>({
    imageDataUrl: null,
    imageFile: null,
    colorCount: 8,
    palette: [],
  });
  const extractorCanvasRef = useRef<HTMLCanvasElement>(null);

  // Gradient state
  const [gradientState, setGradientState] = useState<GradientState>({
    stops: [
      { color: "#7c3aed", position: 0 },
      { color: "#22d3ee", position: 50 },
      { color: "#f472b6", position: 100 },
    ],
    type: "linear",
    angle: 135,
    centerX: 50,
    centerY: 50,
    radius: 50,
  });
  const gradientCanvasRef = useRef<HTMLCanvasElement>(null);

  // Derived values
  const contrastRatioValue = useMemo(
    () => contrastRatio(contrastState.textColor, contrastState.bgColor),
    [contrastState.textColor, contrastState.bgColor]
  );
  const wcag = useMemo(() => wcagStatus(contrastRatioValue), [contrastRatioValue]);

  const gradientCss = useMemo(() => generateGradientCss(gradientState), [gradientState]);
  const gradientSvg = useMemo(() => generateGradientSvg(gradientState), [gradientState]);

  // Blindness simulation for single color
  const blindnessSingleColors = useMemo(() => {
    const types: (keyof typeof CVD_MATRICES)[] = ["protanopia", "deuteranopia", "tritanopia", "achromatopsia"];
    return [blindnessState.singleColor, ...types.map(t => simulateColorBlindness(blindnessState.singleColor, t))];
  }, [blindnessState.singleColor]);

  // Blindness simulation for image (run when image or single color changes)
  useEffect(() => {
    if (!blindnessState.imageDataUrl) return;
    const img = new Image();
    img.onload = () => {
      const maxDim = 300;
      let w = img.width, h = img.height;
      if (w > maxDim || h > maxDim) {
        const scale = Math.min(maxDim / w, maxDim / h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }
      const types: (keyof typeof CVD_MATRICES)[] = ["protanopia", "deuteranopia", "tritanopia", "achromatopsia"];
      // Original
      const canvases = blindnessCanvasesRef.current;
      canvases[0]?.getContext("2d")?.clearRect(0, 0, w, h);
      canvases[0]?.getContext("2d")?.drawImage(img, 0, 0, w, h);
      // Simulations
      types.forEach((type, idx) => {
        const canvas = canvases[idx + 1];
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        canvas.width = w;
        canvas.height = h;
        ctx.drawImage(img, 0, 0, w, h);
        const imageData = simulateImageData(ctx, w, h, type);
        ctx.putImageData(imageData, 0, 0);
      });
    };
    img.src = blindnessState.imageDataUrl;
  }, [blindnessState.imageDataUrl]);

  // Extractor: process image
  useEffect(() => {
    if (!extractorState.imageDataUrl) {
      setExtractorState(s => ({ ...s, palette: [] }));
      return;
    }
    const img = new Image();
    img.onload = () => {
      const canvas = extractorCanvasRef.current;
      if (!canvas) return;
      const maxDim = 400;
      let w = img.width, h = img.height;
      if (w > maxDim || h > maxDim) {
        const scale = Math.min(maxDim / w, maxDim / h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const palette = extractPalette(imageData, extractorState.colorCount);
      setExtractorState(s => ({ ...s, palette }));
      setStatus(`Extracted ${palette.length} colors from image.`);
    };
    img.src = extractorState.imageDataUrl;
  }, [extractorState.imageDataUrl, extractorState.colorCount]);

  // Gradient: render to canvas
  useEffect(() => {
    const canvas = gradientCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = 800 * dpr;
    canvas.height = 450 * dpr;
    ctx.scale(dpr, dpr);
    const gradient = generateCanvasGradient(ctx, gradientState, 800, 450);
    if (gradient) {
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 800, 450);
    }
  }, [gradientState]);

  // Pending project restore
  const applyProjectData = useCallback((data: unknown) => {
    try {
      const d = data as Partial<Project>;
      if (d.format !== "wicked-colors-project") throw new Error("Not a valid Colors project.");
      if (d.contrast) setContrastState(d.contrast);
      if (d.blindness) {
        setBlindnessState(prev => ({ ...prev, ...d.blindness }));
        // Note: imageFile cannot be restored from JSON; user must re-upload
      }
      if (d.extractor) {
        setExtractorState(prev => ({ ...prev, ...d.extractor, imageFile: null }));
      }
      if (d.gradient) setGradientState(d.gradient);
      if (d.tool) setActiveTool(d.tool);
      setStatus("Project opened successfully.");
      return true;
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not open project.");
      return false;
    }
  }, []);

  usePendingProject("/colors", applyProjectData);

  /* ======================= Event Handlers ======================= */

  // Contrast
  function handleContrastColorChange(field: "textColor" | "bgColor", value: string) {
    setContrastState(prev => ({ ...prev, [field]: value }));
  }
  function handleContrastFormatChange(format: "hex" | "rgb" | "hsl") {
    setContrastState(prev => ({ ...prev, format }));
  }
  function handleContrastSwap() {
    setContrastState(prev => ({ ...prev, textColor: prev.bgColor, bgColor: prev.textColor }));
  }
  function handleContrastCopyRatio() {
    copyToClipboard(`${contrastRatioValue.toFixed(2)}:1`, "Contrast ratio", setStatus);
  }
  function handleContrastCopyColors() {
    const text = `Text: ${contrastState.textColor}\nBackground: ${contrastState.bgColor}\nRatio: ${contrastRatioValue.toFixed(2)}:1`;
    copyToClipboard(text, "Colors & ratio", setStatus);
  }

  // Blindness
  function handleBlindnessSingleColorChange(value: string) {
    setBlindnessState(prev => ({ ...prev, singleColor: value }));
  }
  function handleBlindnessImageUpload(file: File | null) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setBlindnessState(prev => ({
        ...prev,
        imageDataUrl: String(reader.result),
        imageFile: file,
      }));
      setStatus("Image loaded. Simulations updated.");
    };
    reader.readAsDataURL(file);
  }
  function handleBlindnessDragOver(e: React.DragEvent) {
    e.preventDefault();
    e.currentTarget.classList.add("dragover");
  }
  function handleBlindnessDragLeave(e: React.DragEvent) {
    e.currentTarget.classList.remove("dragover");
  }
  function handleBlindnessDrop(e: React.DragEvent) {
    e.preventDefault();
    e.currentTarget.classList.remove("dragover");
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith("image/")) handleBlindnessImageUpload(file);
  }
  function handleBlindnessClearImage() {
    setBlindnessState(prev => ({ ...prev, imageDataUrl: null, imageFile: null }));
  }

  // Extractor
  function handleExtractorImageUpload(file: File | null) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setExtractorState(prev => ({
        ...prev,
        imageDataUrl: String(reader.result),
        imageFile: file,
        palette: [],
      }));
      setStatus("Image loaded. Extracting palette...");
    };
    reader.readAsDataURL(file);
  }
  function handleExtractorDragOver(e: React.DragEvent) {
    e.preventDefault();
    e.currentTarget.classList.add("dragover");
  }
  function handleExtractorDragLeave(e: React.DragEvent) {
    e.currentTarget.classList.remove("dragover");
  }
  function handleExtractorDrop(e: React.DragEvent) {
    e.preventDefault();
    e.currentTarget.classList.remove("dragover");
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith("image/")) handleExtractorImageUpload(file);
  }
  function handleExtractorClearImage() {
    setExtractorState(prev => ({ ...prev, imageDataUrl: null, imageFile: null, palette: [] }));
  }
  function handleExtractorColorCountChange(count: number) {
    setExtractorState(prev => ({ ...prev, colorCount: clamp(count, 2, 16) }));
  }
  function handleExtractorCopyPalette() {
    const text = extractorState.palette.join("\n");
    copyToClipboard(text, "Palette (hex)", setStatus);
  }
  function handleExtractorExportCss() {
    const vars = extractorState.palette.map((c, i) => `  --color-${i + 1}: ${c};`).join("\n");
    const css = `:root {\n${vars}\n}`;
    copyToClipboard(css, "CSS variables", setStatus);
  }
  function handleExtractorExportJson() {
    const json = JSON.stringify({
      palette: extractorState.palette.map((hex, i) => {
        const hsl = hexToHsl(hex);
        const rgb = parseHex(hex);
        return {
          index: i + 1,
          hex,
          rgb: rgb ? `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` : "",
          hsl: hsl ? `hsl(${Math.round(hsl.h)}, ${Math.round(hsl.s)}%, ${Math.round(hsl.l)}%)` : "",
        };
      }),
    }, null, 2);
    copyToClipboard(json, "JSON", setStatus);
  }
  function handleExtractorExportSvg() {
    const swatchSize = 100;
    const gap = 10;
    const width = extractorState.palette.length * (swatchSize + gap) + gap;
    const height = swatchSize + gap * 2;
    const rects = extractorState.palette.map((c, i) =>
      `<rect x="${gap + i * (swatchSize + gap)}" y="${gap}" width="${swatchSize}" height="${swatchSize}" fill="${c}"/>`
    ).join("");
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  ${rects}
</svg>`;
    copyToClipboard(svg, "SVG", setStatus);
  }
  function handleExtractorExportAse() {
    // Adobe Swatch Exchange (ASE) format - simplified text representation
    const lines = [
      "ASE Format (text representation):",
      "Version: 1.0",
      `Color Count: ${extractorState.palette.length}`,
      "",
      ...extractorState.palette.map((hex, i) => {
        const rgb = parseHex(hex);
        if (!rgb) return `${i + 1}. ${hex}`;
        return `${i + 1}. ${hex}  |  RGB(${rgb.r}, ${rgb.g}, ${rgb.b})`;
      }),
    ];
    copyToClipboard(lines.join("\n"), "ASE (text)", setStatus);
  }

  // Gradient
  function handleGradientStopColorChange(index: number, color: string) {
    setGradientState(prev => ({
      ...prev,
      stops: prev.stops.map((s, i) => (i === index ? { ...s, color } : s)),
    }));
  }
  function handleGradientStopPositionChange(index: number, position: number) {
    const clamped = clamp(Math.round(position), 0, 100);
    setGradientState(prev => ({
      ...prev,
      stops: prev.stops.map((s, i) => (i === index ? { ...s, position: clamped } : s)),
    }));
  }
  function handleGradientAddStop() {
    setGradientState(prev => {
      const stops = [...prev.stops];
      // Insert in middle of last two stops
      const lastIdx = stops.length - 1;
      const prevStop = stops[lastIdx - 1];
      const newPos = prevStop ? Math.round((stops[lastIdx].position + prevStop.position) / 2) : 50;
      const newColor = hslToHex(
        (hexToHsl(stops[lastIdx].color)?.h ?? 0 + 30) % 360,
        70,
        60
      );
      stops.splice(lastIdx, 0, { color: newColor, position: newPos });
      return { ...prev, stops };
    });
  }
  function handleGradientRemoveStop(index: number) {
    setGradientState(prev => {
      if (prev.stops.length <= 2) return prev;
      return { ...prev, stops: prev.stops.filter((_, i) => i !== index) };
    });
  }
  function handleGradientReorderStop(fromIndex: number, toIndex: number) {
    setGradientState(prev => {
      const stops = [...prev.stops];
      const [removed] = stops.splice(fromIndex, 1);
      stops.splice(toIndex, 0, removed);
      return { ...prev, stops };
    });
  }
  function handleGradientTypeChange(type: "linear" | "radial" | "conic") {
    setGradientState(prev => ({ ...prev, type }));
  }
  function handleGradientAngleChange(angle: number) {
    setGradientState(prev => ({ ...prev, angle: clamp(angle, 0, 360) }));
  }
  function handleGradientCenterXChange(x: number) {
    setGradientState(prev => ({ ...prev, centerX: clamp(x, 0, 100) }));
  }
  function handleGradientCenterYChange(y: number) {
    setGradientState(prev => ({ ...prev, centerY: clamp(y, 0, 100) }));
  }
  function handleGradientRadiusChange(r: number) {
    setGradientState(prev => ({ ...prev, radius: clamp(r, 10, 100) }));
  }
  function handleGradientCopyCss() {
    copyToClipboard(gradientCss, "CSS gradient", setStatus);
  }
  function handleGradientCopySvg() {
    copyToClipboard(gradientSvg, "SVG gradient", setStatus);
  }
  async function handleGradientExportPng() {
    const canvas = gradientCanvasRef.current;
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
      if (blob) {
        downloadBlob(blob, "wicked-gradient.png");
        markOnboarding("export");
        setStatus("PNG exported.");
      } else {
        setStatus("PNG export failed.");
      }
    } catch {
      setStatus("PNG export failed.");
    }
  }

  // Project save/open
  function saveProject() {
    const project: Project = {
      format: "wicked-colors-project",
      version: 1,
      tool: activeTool,
      contrast: contrastState,
      blindness: {
        singleColor: blindnessState.singleColor,
        imageDataUrl: blindnessState.imageDataUrl,
        imageFile: null, // Cannot serialize File
      },
      extractor: {
        imageDataUrl: extractorState.imageDataUrl,
        imageFile: null,
        colorCount: extractorState.colorCount,
        palette: extractorState.palette,
      },
      gradient: gradientState,
    };
    const blob = new Blob([JSON.stringify(project)], { type: "application/json" });
    downloadBlob(blob, "wicked-colors.wickedproject");

    const recent = addRecentProject({
      id: `colors:${activeTool}:${Date.now()}`,
      name: `Colors · ${activeTool.charAt(0).toUpperCase() + activeTool.slice(1)}`,
      href: "/colors",
      kind: "Colors project",
      data: project,
    });
    queuePendingProject(recent);
    markOnboarding("save");
    setStatus(`Project saved${recent.restorable ? " and added to Recent" : " (too large for Recent)"}.`);
  }

  async function openProject(file?: File) {
    if (!file) return;
    try {
      const text = await file.text();
      applyProjectData(JSON.parse(text));
    } catch {
      setStatus("Could not read project file.");
    }
  }

  /* ======================= Render ======================= */

  return (
    <AppShell
      title="COLOR TOOLS"
      className="colors-shell"
      badge={<span>Contrast · CVD · Palette · Gradient</span>}
    >
      <div className="colors-layout">
        <aside className="colors-panel">
          <div className="colors-tabs" role="tablist" aria-label="Color tools">
            <button
              role="tab"
              aria-selected={activeTool === "contrast"}
              className={`colors-tab ${activeTool === "contrast" ? "active" : ""}`}
              onClick={() => setActiveTool("contrast")}
            >
              Contrast
            </button>
            <button
              role="tab"
              aria-selected={activeTool === "blindness"}
              className={`colors-tab ${activeTool === "blindness" ? "active" : ""}`}
              onClick={() => setActiveTool("blindness")}
            >
              CVD Sim
            </button>
            <button
              role="tab"
              aria-selected={activeTool === "extractor"}
              className={`colors-tab ${activeTool === "extractor" ? "active" : ""}`}
              onClick={() => setActiveTool("extractor")}
            >
              Palette
            </button>
            <button
              role="tab"
              aria-selected={activeTool === "gradient"}
              className={`colors-tab ${activeTool === "gradient" ? "active" : ""}`}
              onClick={() => setActiveTool("gradient")}
            >
              Gradient
            </button>
          </div>

          {/* Contrast Checker */}
          <section role="tabpanel" aria-labelledby="contrast-tab" className={`${activeTool === "contrast" ? "active" : ""}`}>
            <h3>CONTRAST CHECKER</h3>
            <div className="contrast-inputs">
              <div className="contrast-input-group">
                <label>Text Color</label>
                <input
                  type="color"
                  value={contrastState.textColor}
                  onChange={e => handleContrastColorChange("textColor", e.target.value)}
                  aria-label="Text color picker"
                />
                <div className="contrast-format-btns">
                  {(["hex", "rgb", "hsl"] as const).map(f => (
                    <button
                      key={f}
                      type="button"
                      className={`${contrastState.format === f ? "active" : ""}`}
                      onClick={() => handleContrastFormatChange(f)}
                    >
                      {f.toUpperCase()}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={formatColor(contrastState.textColor, contrastState.format)}
                  onChange={e => {
                    const parsed = parseColorInput(e.target.value, contrastState.format);
                    if (parsed) handleContrastColorChange("textColor", parsed);
                  }}
                  placeholder={contrastState.format === "hex" ? "#ffffff" : contrastState.format === "rgb" ? "rgb(255, 255, 255)" : "hsl(0, 0%, 100%)"}
                  aria-label={`Text color in ${contrastState.format.toUpperCase()}`}
                />
              </div>
              <div className="contrast-input-group">
                <label>Background Color</label>
                <input
                  type="color"
                  value={contrastState.bgColor}
                  onChange={e => handleContrastColorChange("bgColor", e.target.value)}
                  aria-label="Background color picker"
                />
                <div className="contrast-format-btns">
                  {(["hex", "rgb", "hsl"] as const).map(f => (
                    <button
                      key={f}
                      type="button"
                      className={`${contrastState.format === f ? "active" : ""}`}
                      onClick={() => handleContrastFormatChange(f)}
                    >
                      {f.toUpperCase()}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={formatColor(contrastState.bgColor, contrastState.format)}
                  onChange={e => {
                    const parsed = parseColorInput(e.target.value, contrastState.format);
                    if (parsed) handleContrastColorChange("bgColor", parsed);
                  }}
                  placeholder={contrastState.format === "hex" ? "#1f2937" : contrastState.format === "rgb" ? "rgb(31, 41, 55)" : "hsl(217, 33%, 17%)"}
                  aria-label={`Background color in ${contrastState.format.toUpperCase()}`}
                />
              </div>
            </div>

            <div className="contrast-sliders">
              <div className="contrast-slider-row">
                <label>
                  Text Lightness
                  <span>{hexToHsl(contrastState.textColor)?.l.toFixed(0) ?? 0}%</span>
                </label>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.round(hexToHsl(contrastState.textColor)?.l ?? 100)}
                  onChange={e => {
                    const hsl = hexToHsl(contrastState.textColor);
                    if (hsl) handleContrastColorChange("textColor", hslToHex(hsl.h, hsl.s, +e.target.value));
                  }}
                  aria-label="Text color lightness"
                />
              </div>
              <div className="contrast-slider-row">
                <label>
                  Background Lightness
                  <span>{hexToHsl(contrastState.bgColor)?.l.toFixed(0) ?? 0}%</span>
                </label>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.round(hexToHsl(contrastState.bgColor)?.l ?? 10)}
                  onChange={e => {
                    const hsl = hexToHsl(contrastState.bgColor);
                    if (hsl) handleContrastColorChange("bgColor", hslToHex(hsl.h, hsl.s, +e.target.value));
                  }}
                  aria-label="Background color lightness"
                />
              </div>
            </div>

            <div className="colors-row" style={{ marginTop: 8 }}>
              <button onClick={handleContrastSwap} aria-label="Swap text and background colors">Swap</button>
            </div>

            <div className="contrast-results">
              <div className="contrast-ratio" aria-live="polite">
                {contrastRatioValue.toFixed(2)}:1
              </div>
              <div className="contrast-wcag">
                <div className="contrast-wcag-item">
                  <div className="contrast-wcag-label">WCAG AA (Normal)</div>
                  <div className={`contrast-wcag-value ${wcag.aaNormal ? "pass" : "fail"}`}>
                    {wcag.aaNormal ? "✓ Pass" : "✗ Fail"}
                  </div>
                </div>
                <div className="contrast-wcag-item">
                  <div className="contrast-wcag-label">WCAG AAA (Normal)</div>
                  <div className={`contrast-wcag-value ${wcag.aaaNormal ? "pass" : "fail"}`}>
                    {wcag.aaaNormal ? "✓ Pass" : "✗ Fail"}
                  </div>
                </div>
                <div className="contrast-wcag-item">
                  <div className="contrast-wcag-label">WCAG AA (Large)</div>
                  <div className={`contrast-wcag-value ${wcag.aaLarge ? "pass" : "fail"}`}>
                    {wcag.aaLarge ? "✓ Pass" : "✗ Fail"}
                  </div>
                </div>
                <div className="contrast-wcag-item">
                  <div className="contrast-wcag-label">WCAG AAA (Large)</div>
                  <div className={`contrast-wcag-value ${wcag.aaaLarge ? "pass" : "fail"}`}>
                    {wcag.aaaLarge ? "✓ Pass" : "✗ Fail"}
                  </div>
                </div>
              </div>
              <div
                className="contrast-preview"
                style={{ background: contrastState.bgColor, color: contrastState.textColor }}
                aria-label="Live preview of text on background"
              >
                The quick brown fox jumps over the lazy dog
              </div>
              <div className="contrast-actions">
                <button onClick={handleContrastCopyRatio}>Copy Ratio</button>
                <button onClick={handleContrastCopyColors}>Copy Colors</button>
              </div>
            </div>
          </section>

          {/* Color Blindness Simulator */}
          <section role="tabpanel" aria-labelledby="blindness-tab" className={`${activeTool === "blindness" ? "active" : ""}`}>
            <h3>COLOR BLINDNESS SIMULATOR</h3>
            <label>Single Color Test<input type="color" value={blindnessState.singleColor} onChange={e => handleBlindnessSingleColorChange(e.target.value)} aria-label="Single color for CVD simulation" /></label>

            <div className="blindness-single-color">
              <div className="blindness-single-swatches" aria-label="Single color CVD simulations">
                {["Original", "Protanopia", "Deuteranopia", "Tritanopia", "Achromatopsia"].map((label, i) => (
                  <div key={label} className="blindness-swatch" style={{ background: blindnessSingleColors[i] }}>
                    <div className="blindness-swatch-label">{label}</div>
                  </div>
                ))}
              </div>
            </div>

            <h3 style={{ marginTop: 20 }}>IMAGE SIMULATION</h3>
            <div
              className={`blindness-upload ${blindnessState.imageDataUrl ? "has-image" : ""}`}
              onDragOver={handleBlindnessDragOver}
              onDragLeave={handleBlindnessDragLeave}
              onDrop={handleBlindnessDrop}
              onClick={() => projectInputRef.current?.click()}
              role="button"
              tabIndex={0}
              aria-label="Upload image for color blindness simulation"
            >
              <input
                ref={projectInputRef}
                type="file"
                accept="image/*"
                onChange={e => handleBlindnessImageUpload(e.target.files?.[0] ?? null)}
                style={{ display: "none" }}
              />
              {blindnessState.imageDataUrl ? (
                <>
                  <img src={blindnessState.imageDataUrl} alt="Uploaded image preview" className="extractor-preview" />
                  <button onClick={handleBlindnessClearImage} style={{ marginTop: 8 }}>Clear Image</button>
                </>
              ) : (
                <>
                  <div style={{ color: "#cbb8ff", marginBottom: 8 }}>Drag & drop an image or click to browse</div>
                  <div style={{ fontSize: 11, color: "#a99bb7" }}>PNG, JPG, WebP · Max ~2MB recommended</div>
                </>
              )}
            </div>

            {blindnessState.imageDataUrl && (
              <div className="blindness-previews" aria-label="Color blindness simulations">
                {["Original", "Protanopia", "Deuteranopia", "Tritanopia", "Achromatopsia"].map((label, i) => (
                  <div key={label} className="blindness-preview-item">
                    <div className="blindness-preview-label">{label}</div>
                    <canvas
                      ref={el => { blindnessCanvasesRef.current[i] = el; }}
                      className="blindness-canvas"
                      aria-hidden="true"
                    />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Palette Extractor */}
          <section role="tabpanel" aria-labelledby="extractor-tab" className={`${activeTool === "extractor" ? "active" : ""}`}>
            <h3>PALETTE EXTRACTOR</h3>
            <div
              className={`extractor-upload ${extractorState.imageDataUrl ? "has-image" : ""}`}
              onDragOver={handleExtractorDragOver}
              onDragLeave={handleExtractorDragLeave}
              onDrop={handleExtractorDrop}
              onClick={() => projectInputRef.current?.click()}
              role="button"
              tabIndex={0}
              aria-label="Upload image for palette extraction"
            >
              <input
                type="file"
                accept="image/*"
                onChange={e => handleExtractorImageUpload(e.target.files?.[0] ?? null)}
                style={{ display: "none" }}
              />
              {extractorState.imageDataUrl ? (
                <>
                  <img src={extractorState.imageDataUrl} alt="Uploaded image preview" className="extractor-preview" />
                  <button onClick={handleExtractorClearImage} style={{ marginTop: 8 }}>Clear Image</button>
                </>
              ) : (
                <>
                  <div style={{ color: "#cbb8ff", marginBottom: 8 }}>Drag & drop an image or click to browse</div>
                  <div style={{ fontSize: 11, color: "#a99bb7" }}>PNG, JPG, WebP · Max ~2MB recommended</div>
                </>
              )}
            </div>

            <div className="extractor-settings">
              <label>
                Color Count
                <input
                  type="range"
                  min="2"
                  max="16"
                  value={extractorState.colorCount}
                  onChange={e => handleExtractorColorCountChange(+e.target.value)}
                  aria-label="Number of colors to extract"
                />
                <span>{extractorState.colorCount} colors</span>
              </label>
            </div>

            {extractorState.palette.length > 0 && (
              <div className="extractor-palette">
                <h3 style={{ marginTop: 16 }}>EXTRACTED PALETTE</h3>
                <div className="extractor-swatches" aria-label="Extracted color palette">
                  {extractorState.palette.map((color, i) => {
                    const hsl = hexToHsl(color);
                    const rgb = parseHex(color);
                    const luminance = hsl?.l ?? 50;
                    const textColor = luminance > 60 ? "#000" : "#fff";
                    return (
                      <div key={i} className="extractor-swatch">
                        <div
                          className="extractor-swatch-color"
                          style={{ background: color }}
                        />
                        <div className="extractor-swatch-info">
                          <code className="extractor-swatch-hex">{color.toUpperCase()}</code>
                          {rgb && <div className="extractor-swatch-rgb">rgb({rgb.r}, {rgb.g}, {rgb.b})</div>}
                          {hsl && <div className="extractor-swatch-hsl">hsl({Math.round(hsl.h)}, {Math.round(hsl.s)}%, {Math.round(hsl.l)}%)</div>}
                        </div>
                        <div className="extractor-swatch-actions">
                          <button
                            onClick={() => copyToClipboard(color, `Color ${i + 1}`, setStatus)}
                            aria-label={`Copy ${color}`}
                          >
                            Copy
                          </button>
                          <button
                            onClick={() => copyToClipboard(
                              rgb ? `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` : color,
                              `Color ${i + 1} RGB`,
                              setStatus
                            )}
                            aria-label={`Copy RGB for ${color}`}
                          >
                            RGB
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="extractor-exports">
                  <h3 style={{ marginTop: 8, fontSize: 10, color: "#cbb8ff" }}>EXPORTS</h3>
                  <div className="extractor-export-field">
                    <label>CSS Variables</label>
                    <textarea readOnly value={extractorState.palette.map((c, i) => `  --color-${i + 1}: ${c};`).join("\n")} />
                    <button onClick={handleExtractorExportCss}>Copy CSS</button>
                  </div>
                  <div className="extractor-export-field">
                    <label>JSON</label>
                    <textarea readOnly value={JSON.stringify(extractorState.palette.map((hex, i) => {
                      const hsl = hexToHsl(hex);
                      const rgb = parseHex(hex);
                      return { index: i + 1, hex, rgb: rgb ? `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` : "", hsl: hsl ? `hsl(${Math.round(hsl.h)}, ${Math.round(hsl.s)}%, ${Math.round(hsl.l)}%)` : "" };
                    }), null, 2)} />
                    <button onClick={handleExtractorExportJson}>Copy JSON</button>
                  </div>
                  <div className="extractor-export-field">
                    <label>SVG</label>
                    <textarea readOnly value={(() => {
                      const swatchSize = 100, gap = 10;
                      const width = extractorState.palette.length * (swatchSize + gap) + gap;
                      const height = swatchSize + gap * 2;
                      const rects = extractorState.palette.map((c, i) =>
                        `<rect x="${gap + i * (swatchSize + gap)}" y="${gap}" width="${swatchSize}" height="${swatchSize}" fill="${c}"/>`
                      ).join("");
                      return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n  ${rects}\n</svg>`;
                    })()} />
                    <button onClick={handleExtractorExportSvg}>Copy SVG</button>
                  </div>
                  <div className="extractor-export-field">
                    <label>ASE (Text)</label>
                    <textarea readOnly value={[
                      "ASE Format (text representation):",
                      "Version: 1.0",
                      `Color Count: ${extractorState.palette.length}`,
                      "",
                      ...extractorState.palette.map((hex, i) => {
                        const rgb = parseHex(hex);
                        return `${i + 1}. ${hex}  |  RGB(${rgb?.r ?? 0}, ${rgb?.g ?? 0}, ${rgb?.b ?? 0})`;
                      }),
                    ].join("\n")} />
                    <button onClick={handleExtractorExportAse}>Copy ASE</button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Gradient Builder */}
          <section role="tabpanel" aria-labelledby="gradient-tab" className={`${activeTool === "gradient" ? "active" : ""}`}>
            <h3>GRADIENT BUILDER</h3>
            <div className="gradient-stops" aria-label="Gradient color stops">
              {gradientState.stops.map((stop, i) => (
                <div key={i} className="gradient-stop">
                  <input
                    type="color"
                    value={stop.color}
                    onChange={e => handleGradientStopColorChange(i, e.target.value)}
                    aria-label={`Stop ${i + 1} color`}
                  />
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={stop.position}
                    onChange={e => handleGradientStopPositionChange(i, +e.target.value)}
                    aria-label={`Stop ${i + 1} position %`}
                  />
                  <span style={{ fontSize: 11, color: "#a99bb7", minWidth: 25 }}>{stop.position}%</span>
                  {gradientState.stops.length > 2 && (
                    <button onClick={() => handleGradientRemoveStop(i)} aria-label={`Remove stop ${i + 1}`}>Remove</button>
                  )}
                  {i > 0 && (
                    <button onClick={() => handleGradientReorderStop(i, i - 1)} aria-label="Move left">←</button>
                  )}
                  {i < gradientState.stops.length - 1 && (
                    <button onClick={() => handleGradientReorderStop(i, i + 1)} aria-label="Move right">→</button>
                  )}
                </div>
              ))}
            </div>
            <div className="colors-row">
              <button onClick={handleGradientAddStop} style={{ flex: 1 }}>Add Stop</button>
            </div>

            <div className="gradient-controls">
              <div className="gradient-type-select" role="group" aria-label="Gradient type">
                {(["linear", "radial", "conic"] as const).map(type => (
                  <button
                    key={type}
                    type="button"
                    className={`${gradientState.type === type ? "active" : ""}`}
                    onClick={() => handleGradientTypeChange(type)}
                  >
                    {type.charAt(0).toUpperCase() + type.slice(1)}
                  </button>
                ))}
              </div>

              {(gradientState.type === "linear" || gradientState.type === "conic") && (
                <div className="gradient-angle">
                  <label>
                    Angle
                    <span>{gradientState.angle}°</span>
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="360"
                    value={gradientState.angle}
                    onChange={e => handleGradientAngleChange(+e.target.value)}
                    aria-label="Gradient angle"
                  />
                </div>
              )}

              {gradientState.type === "radial" && (
                <>
                  <div className="gradient-position">
                    <label>
                      Center X
                      <span>{gradientState.centerX}%</span>
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={gradientState.centerX}
                      onChange={e => handleGradientCenterXChange(+e.target.value)}
                      aria-label="Radial gradient center X"
                    />
                  </div>
                  <div className="gradient-position">
                    <label>
                      Center Y
                      <span>{gradientState.centerY}%</span>
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={gradientState.centerY}
                      onChange={e => handleGradientCenterYChange(+e.target.value)}
                      aria-label="Radial gradient center Y"
                    />
                  </div>
                  <div className="gradient-position">
                    <label>
                      Radius
                      <span>{gradientState.radius}%</span>
                    </label>
                    <input
                      type="range"
                      min="10"
                      max="100"
                      value={gradientState.radius}
                      onChange={e => handleGradientRadiusChange(+e.target.value)}
                      aria-label="Radial gradient radius"
                    />
                  </div>
                </>
              )}
            </div>
          </section>

          {/* Project Actions (always visible) */}
          <h3 style={{ marginTop: 20 }}>PROJECT</h3>
          <div className="colors-row">
            <button className="primary" onClick={saveProject}>Save Project</button>
            <label style={{ flex: 1 }}>
              <span style={{ display: "none" }}>Open project</span>
              <input
                type="file"
                accept=".wickedproject,.json,application/json"
                onChange={e => { openProject(e.target.files?.[0]); e.currentTarget.value = ""; }}
              />
              Open
            </label>
          </div>
          <p className="colors-status" aria-live="polite">{status}</p>
        </aside>

        <section className="colors-stage" aria-label="Live preview">
          {activeTool === "contrast" && (
            <div style={{ background: contrastState.bgColor, color: contrastState.textColor, borderRadius: 10, border: "1px solid #30253d", padding: 24, minHeight: 300, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", textAlign: "center" }}>
              <h2 style={{ margin: "0 0 16px", fontSize: 24 }}>Contrast Preview</h2>
              <p style={{ margin: 0, fontSize: 18, maxWidth: 400, lineHeight: 1.6 }}>
                The quick brown fox jumps over the lazy dog. Pack my box with five dozen liquor jugs.
              </p>
              <div style={{ marginTop: 24, fontSize: 12, color: "inherit", opacity: 0.8 }}>
                Ratio: {contrastRatioValue.toFixed(2)}:1 · {wcag.text}
              </div>
            </div>
          )}

          {activeTool === "blindness" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 12 }}>
              {["Original", "Protanopia", "Deuteranopia", "Tritanopia", "Achromatopsia"].map((label, i) => (
                <div key={label} style={{ background: "#100d17", border: "1px solid #30253d", borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column" }}>
                  <div style={{ padding: 8, fontSize: 10, color: "#cbb8ff", textTransform: "uppercase", letterSpacing: "0.5px", borderBottom: "1px solid #30253d", textAlign: "center" }}>
                    {label}
                  </div>
                  <canvas
                    ref={el => { blindnessCanvasesRef.current[i] = el; }}
                    style={{ width: "100%", height: "100%", minHeight: 200, flex: 1 }}
                    aria-hidden="true"
                  />
                  {i === 0 && !blindnessState.imageDataUrl && (
                    <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#a99bb7", fontSize: 12, padding: 16, textAlign: "center" }}>
                      Upload an image to see simulations
                    </div>
                  )}
                  {i > 0 && !blindnessState.imageDataUrl && (
                    <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#a99bb7", fontSize: 12, padding: 16, textAlign: "center" }}>
                      Upload an image
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {activeTool === "extractor" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {extractorState.imageDataUrl && (
                <div style={{ background: "#100d17", border: "1px solid #30253d", borderRadius: 10, overflow: "hidden" }}>
                  <img src={extractorState.imageDataUrl} alt="Source image" style={{ width: "100%", height: "auto", maxHeight: 300, objectFit: "contain", display: "block" }} />
                </div>
              )}
              {extractorState.palette.length > 0 && (
                <div style={{ background: "#100d17", border: "1px solid #30253d", borderRadius: 10, padding: 16 }}>
                  <h3 style={{ margin: "0 0 12px", fontSize: 10, color: "#cbb8ff", textTransform: "uppercase", letterSpacing: "1.5px" }}>Palette Preview</h3>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {extractorState.palette.map((color, i) => (
                      <div
                        key={i}
                        style={{
                          flex: "1 0 100px",
                          minWidth: 100,
                          height: 80,
                          background: color,
                          borderRadius: 8,
                          border: "1px solid #30253d",
                          position: "relative",
                        }}
                      >
                        <div style={{ position: "absolute", bottom: 4, left: 4, right: 4, fontSize: 9, color: hexToHsl(color)!.l > 60 ? "#000" : "#fff", textAlign: "center" }}>
                          {color.toUpperCase()}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {!extractorState.imageDataUrl && (
                <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#a99bb7", fontSize: 14, textAlign: "center", padding: 32 }}>
                  Upload an image to extract a color palette
                </div>
              )}
            </div>
          )}

          {activeTool === "gradient" && (
            <canvas
              ref={gradientCanvasRef}
              className="gradient-preview"
              aria-label="Gradient preview"
            />
          )}
        </section>
      </div>
    </AppShell>
  );
}

/* ======================= Canvas Gradient Helper ======================= */

function generateCanvasGradient(
  ctx: CanvasRenderingContext2D,
  state: GradientState,
  width: number,
  height: number
): CanvasGradient | null {
  const { stops, type, angle, centerX, centerY, radius } = state;
  const sortedStops = [...stops].sort((a, b) => a.position - b.position);

  if (type === "linear") {
    const rad = (angle * Math.PI) / 180;
    const cx = width / 2;
    const cy = height / 2;
    const halfW = width / 2;
    const halfH = height / 2;
    const x1 = cx - halfW * Math.cos(rad);
    const y1 = cy - halfH * Math.sin(rad);
    const x2 = cx + halfW * Math.cos(rad);
    const y2 = cy + halfH * Math.sin(rad);
    const grad = ctx.createLinearGradient(x1, y1, x2, y2);
    sortedStops.forEach(s => grad.addColorStop(s.position / 100, s.color));
    return grad;
  }

  if (type === "radial") {
    const cx = (width * centerX) / 100;
    const cy = (height * centerY) / 100;
    const r = Math.max(width, height) * (radius / 100);
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    sortedStops.forEach(s => grad.addColorStop(s.position / 100, s.color));
    return grad;
  }

  // Conic - canvas doesn't support native conic gradients; approximate with linear
  const rad = (angle * Math.PI) / 180;
  const cx = width / 2;
  const cy = height / 2;
  const halfW = width / 2;
  const halfH = height / 2;
  const x1 = cx - halfW * Math.cos(rad);
  const y1 = cy - halfH * Math.sin(rad);
  const x2 = cx + halfW * Math.cos(rad);
  const y2 = cy + halfH * Math.sin(rad);
  const grad = ctx.createLinearGradient(x1, y1, x2, y2);
  sortedStops.forEach(s => grad.addColorStop(s.position / 100, s.color));
  return grad;
}