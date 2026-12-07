"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject, queuePendingProject, inferProjectHref } from "../../lib/studioStorage";
import { usePendingProject } from "../../lib/usePendingProject";
import { markOnboarding } from "../../components/OnboardingChecklist";
import "./fonts.css";

const FORMAT = "wicked-fonts-project";
const VERSION = 1;
const MAX_RECENT_BYTES = 1_500_000;

type LoadedFont = {
  id: string;
  family: string;
  style: string;
  weight: string;
  unicodeRange: string;
  dataUrl: string;
  blob: Blob;
  fontFace: FontFace;
};

type PreviewSettings = {
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  color: string;
  backgroundColor: string;
  fontWeight: string;
};

type PairingSettings = {
  headingFontId: string | null;
  bodyFontId: string | null;
  headingText: string;
  bodyText: string;
};

type ProjectData = {
  format: string;
  version: number;
  fonts: Array<{
    family: string;
    style: string;
    weight: string;
    dataUrl: string;
  }>;
  previewText: string;
  settings: PreviewSettings;
  pairing: PairingSettings;
};

const DEFAULT_PREVIEW_SETTINGS: PreviewSettings = {
  fontSize: 24,
  lineHeight: 1.5,
  letterSpacing: 0,
  color: "#f0ebf8",
  backgroundColor: "#0b0911",
  fontWeight: "400",
};

const DEFAULT_PAIRING: PairingSettings = {
  headingFontId: null,
  bodyFontId: null,
  headingText: "Heading Text",
  bodyText: "Body text goes here. This is a longer paragraph to show how the font looks in extended reading.",
};

const SYSTEM_FONTS = [
  { id: "system-sans", family: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif", label: "System Sans" },
  { id: "system-serif", family: "Georgia, Cambria, Times New Roman, Times, serif", label: "System Serif" },
  { id: "system-mono", family: "ui-monospace, SFMono-Regular, Consolas, monospace", label: "System Mono" },
];

function arrayBufferToDataUrl(buffer: ArrayBuffer, mime: string): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `data:${mime};base64,${btoa(binary)}`;
}

function getMimeType(name: string): string {
  const ext = name.toLowerCase().split(".").pop();
  switch (ext) {
    case "woff": return "font/woff";
    case "woff2": return "font/woff2";
    case "ttf": return "font/ttf";
    case "otf": return "font/otf";
    default: return "application/octet-stream";
  }
}

function parseFontFace(fontFace: FontFace): { family: string; style: string; weight: string; unicodeRange: string } {
  const family = fontFace.family.replace(/^["']|["']$/g, "");
  const style = fontFace.style || "normal";
  const weight = fontFace.weight || "400";
  const unicodeRange = fontFace.unicodeRange || "U+0-10FFFF";
  return { family, style, weight, unicodeRange };
}

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export default function FontsStudio() {
  const [loadedFonts, setLoadedFonts] = useState<LoadedFont[]>([]);
  const [previewText, setPreviewText] = useState("The quick brown fox jumps over the lazy dog\nABCDEFGHIJKLMNOPQRSTUVWXYZ\nabcdefghijklmnopqrstuvwxyz\n0123456789 !@#$%^&*()");
  const [previewSettings, setPreviewSettings] = useState<PreviewSettings>(DEFAULT_PREVIEW_SETTINGS);
  const [previewFontId, setPreviewFontId] = useState<string | null>(null);
  const [pairing, setPairing] = useState<PairingSettings>(DEFAULT_PAIRING);
  const [charMapFontId, setCharMapFontId] = useState<string | null>(null);
  const [status, setStatus] = useState("Ready. Drop font files or click to browse.");
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const previewRenderRef = useRef<HTMLDivElement>(null);
  const pairingHeadingRef = useRef<HTMLDivElement>(null);
  const pairingBodyRef = useRef<HTMLDivElement>(null);

  // Apply loaded fonts to preview/preview panes
  const getFontFamily = useCallback((fontId: string | null): string => {
    if (!fontId) return "system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif";
    if (fontId === "system-sans") return "system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif";
    if (fontId === "system-serif") return "Georgia, Cambria, Times New Roman, Times, serif";
    if (fontId === "system-mono") return "ui-monospace, SFMono-Regular, Consolas, monospace";
    const font = loadedFonts.find((f) => f.id === fontId);
    return font ? `"${font.family}"` : "system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif";
  }, [loadedFonts]);

  const getFontFace = useCallback((fontId: string | null): FontFace | null => {
    if (!fontId) return null;
    const font = loadedFonts.find((f) => f.id === fontId);
    return font?.fontFace ?? null;
  }, [loadedFonts]);

  // Ensure font is loaded for rendering
  const ensureFontLoaded = useCallback(async (fontId: string | null) => {
    const fontFace = getFontFace(fontId);
    if (fontFace && fontFace.status !== "loaded") {
      try {
        await fontFace.load();
      } catch {
        // ignore
      }
    }
  }, [getFontFace]);

  // Update preview render style
  useEffect(() => {
    if (previewRenderRef.current) {
      const el = previewRenderRef.current;
      const fontFamily = getFontFamily(previewFontId);
      el.style.fontFamily = fontFamily;
      el.style.fontSize = `${previewSettings.fontSize}px`;
      el.style.lineHeight = String(previewSettings.lineHeight);
      el.style.letterSpacing = `${previewSettings.letterSpacing}px`;
      el.style.color = previewSettings.color;
      el.style.backgroundColor = previewSettings.backgroundColor;
      ensureFontLoaded(previewFontId);
    }
  }, [previewFontId, previewSettings, previewText, getFontFamily, ensureFontLoaded]);

  // Update pairing panes
  useEffect(() => {
    if (pairingHeadingRef.current) {
      const el = pairingHeadingRef.current;
      const fontFamily = getFontFamily(pairing.headingFontId);
      el.style.fontFamily = fontFamily;
      el.style.fontSize = "32px";
      el.style.fontWeight = "700";
      el.style.lineHeight = "1.2";
      el.style.letterSpacing = "0.5px";
      el.style.color = previewSettings.color;
      ensureFontLoaded(pairing.headingFontId);
    }
    if (pairingBodyRef.current) {
      const el = pairingBodyRef.current;
      const fontFamily = getFontFamily(pairing.bodyFontId);
      el.style.fontFamily = fontFamily;
      el.style.fontSize = "16px";
      el.style.fontWeight = "400";
      el.style.lineHeight = "1.6";
      el.style.color = previewSettings.color;
      ensureFontLoaded(pairing.bodyFontId);
    }
  }, [pairing.headingFontId, pairing.bodyFontId, pairing.headingText, pairing.bodyText, previewSettings.color, getFontFamily, ensureFontLoaded]);

  // Character map ranges: Basic Latin 32-126, Extended Latin 160-383
  const charMapCodepoints = useRef<number[]>([]);
  useEffect(() => {
    const points: number[] = [];
    for (let i = 32; i <= 126; i++) points.push(i);
    for (let i = 160; i <= 383; i++) points.push(i);
    charMapCodepoints.current = points;
  }, []);

  const handleCopyChar = (char: string) => {
    navigator.clipboard.writeText(char).then(() => {
      setStatus(`Copied "${char}" to clipboard`);
    }).catch(() => {
      setStatus("Failed to copy");
    });
  };

  const handleFileDrop = useCallback(async (files: FileList | File[]) => {
    const validFiles = Array.from(files).filter((f) => {
      const ext = f.name.toLowerCase().split(".").pop();
      return ["ttf", "otf", "woff", "woff2"].includes(ext ?? "");
    });

    if (!validFiles.length) {
      setStatus("No valid font files (.ttf, .otf, .woff, .woff2)");
      return;
    }

    let loaded = 0;
    for (const file of validFiles) {
      try {
        const arrayBuffer = await file.arrayBuffer();
        const dataUrl = arrayBufferToDataUrl(arrayBuffer, getMimeType(file.name));
        const fontFace = new FontFace(file.name, `url(${dataUrl})`);
        await fontFace.load();
        document.fonts.add(fontFace);
        const { family, style, weight, unicodeRange } = parseFontFace(fontFace);
        setLoadedFonts((prev) => [
          ...prev,
          {
            id: generateId(),
            family,
            style,
            weight,
            unicodeRange,
            dataUrl,
            blob: file,
            fontFace,
          },
        ]);
        loaded++;
      } catch (err) {
        console.error("Failed to load font:", file.name, err);
        setStatus(`Failed to load ${file.name}`);
      }
    }
    if (loaded > 0) {
      setStatus(`Loaded ${loaded} font${loaded > 1 ? "s" : ""}`);
      if (!previewFontId) {
        setLoadedFonts((prev) => {
          if (prev.length > 0) {
            setPreviewFontId(prev[prev.length - 1].id);
          }
          return prev;
        });
      }
      markOnboarding("open");
    }
  }, [previewFontId]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files.length) handleFileDrop(e.dataTransfer.files);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) handleFileDrop(e.target.files);
    e.target.value = "";
  };

  const removeFont = (id: string) => {
    setLoadedFonts((prev) => {
      const font = prev.find((f) => f.id === id);
      if (font) {
        try {
          document.fonts.delete(font.fontFace);
        } catch {
          // ignore
        }
      }
      const next = prev.filter((f) => f.id !== id);
      if (previewFontId === id) {
        setPreviewFontId(next[0]?.id ?? null);
      }
      if (pairing.headingFontId === id) {
        setPairing((p) => ({ ...p, headingFontId: next[0]?.id ?? null }));
      }
      if (pairing.bodyFontId === id) {
        setPairing((p) => ({ ...p, bodyFontId: next[0]?.id ?? null }));
      }
      if (charMapFontId === id) {
        setCharMapFontId(next[0]?.id ?? null);
      }
      return next;
    });
    setStatus("Font removed");
  };

  const exportCSS = () => {
    if (!loadedFonts.length) {
      setStatus("No fonts loaded to export");
      return;
    }
    let css = "/* Generated by Wicked Studio Font Viewer */\n\n";
    for (const font of loadedFonts) {
      css += `@font-face {\n`;
      css += `  font-family: "${font.family}";\n`;
      css += `  src: url("${font.dataUrl}") format("${font.dataUrl.includes("woff2") ? "woff2" : font.dataUrl.includes("woff") ? "woff" : font.dataUrl.includes("ttf") ? "truetype" : "opentype"}");\n`;
      css += `  font-weight: ${font.weight};\n`;
      css += `  font-style: ${font.style};\n`;
      css += `  font-display: swap;\n`;
      css += `  unicode-range: ${font.unicodeRange};\n`;
      css += `}\n\n`;
    }
    css += `/* Usage example */\n`;
    css += `.heading { font-family: "${loadedFonts[0].family}", sans-serif; }\n`;
    css += `.body { font-family: "${loadedFonts[Math.min(1, loadedFonts.length - 1)].family}", sans-serif; }\n`;

    const blob = new Blob([css], { type: "text/css" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "wicked-fonts.css";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    markOnboarding("export");
    setStatus("CSS exported");
  };

  const exportHTML = () => {
    if (!loadedFonts.length) {
      setStatus("No fonts loaded to export");
      return;
    }
    const fontFamilies = loadedFonts.map((f) => `"${f.family}"`).join(", ");
    let html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Font Preview</title>
  <style>
`;
    for (const font of loadedFonts) {
      html += `  @font-face {\n`;
      html += `    font-family: "${font.family}";\n`;
      html += `    src: url("${font.dataUrl}") format("${font.dataUrl.includes("woff2") ? "woff2" : font.dataUrl.includes("woff") ? "woff" : font.dataUrl.includes("ttf") ? "truetype" : "opentype"}");\n`;
      html += `    font-weight: ${font.weight};\n`;
      html += `    font-style: ${font.style};\n`;
      html += `    font-display: swap;\n`;
      html += `    unicode-range: ${font.unicodeRange};\n`;
      html += `  }\n`;
    }
    html += `  body { font-family: ${fontFamilies}, system-ui, sans-serif; margin: 2rem; line-height: 1.6; }\n`;
    html += `  h1 { font-family: "${loadedFonts[0].family}", ${fontFamilies}, sans-serif; }\n`;
    html += `  .preview { white-space: pre-wrap; }\n`;
    html += `</style>
</head>
<body>
  <h1>${loadedFonts[0].family}</h1>
  <div class="preview">${previewText.replace(/&/g, "&").replace(/</g, "<").replace(/>/g, ">")}</div>
  <hr>
  <h2>All Loaded Fonts</h2>
  <ul>
`;
    for (const font of loadedFonts) {
      html += `    <li style="font-family: '${font.family}', sans-serif;">${font.family} — ${font.weight} ${font.style} (${font.unicodeRange})</li>\n`;
    }
    html += `  </ul>
</body>
</html>`;

    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "wicked-fonts.html";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    markOnboarding("export");
    setStatus("HTML exported");
  };

  const exportPNG = () => {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setStatus("Canvas not supported");
      return;
    }
    const width = 800;
    const height = 600;
    canvas.width = width;
    canvas.height = height;

    ctx.fillStyle = previewSettings.backgroundColor;
    ctx.fillRect(0, 0, width, height);

    const fontFamily = getFontFamily(previewFontId);
    ctx.font = `${previewSettings.fontWeight || "400"} ${previewSettings.fontSize}px "${fontFamily}"`;
    ctx.fillStyle = previewSettings.color;
    ctx.textBaseline = "top";

    const lines = previewText.split("\n");
    const lineHeight = previewSettings.fontSize * previewSettings.lineHeight;
    let y = 40;
    for (const line of lines) {
      ctx.fillText(line, 40, y);
      y += lineHeight;
      if (y > height - 40) break;
    }

    canvas.toBlob((blob) => {
      if (!blob) {
        setStatus("PNG export failed");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "wicked-font-preview.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      markOnboarding("export");
      setStatus("PNG exported");
    }, "image/png");
  };

  const saveProject = () => {
    const data: ProjectData = {
      format: FORMAT,
      version: VERSION,
      fonts: loadedFonts.map((f) => ({
        family: f.family,
        style: f.style,
        weight: f.weight,
        dataUrl: f.dataUrl,
      })),
      previewText,
      settings: previewSettings,
      pairing,
    };

    const json = JSON.stringify(data);
    if (utf8Bytes(json) > MAX_RECENT_BYTES) {
      setStatus("Project too large for recent list (metadata only)");
    }

    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "wicked-fonts.wickedproject";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);

    addRecentProject({
      id: generateId(),
      name: previewText.trim().slice(0, 40) || "Font Viewer project",
      href: "/fonts",
      kind: "fonts-project",
      data,
    });
    markOnboarding("save");
    setStatus("Project saved");
  };

  const openProject = async (file?: File) => {
    if (!file) return;
    try {
      const text = await file.text();
      const d = JSON.parse(text) as ProjectData;
      if (!d || d.format !== FORMAT || (d.version ?? 1) > VERSION) {
        setStatus("Not a valid Wicked Fonts project");
        return;
      }

      // Load fonts from dataUrls
      const restoredFonts: LoadedFont[] = [];
      for (const fontData of d.fonts) {
        try {
          const fontFace = new FontFace(fontData.family, `url(${fontData.dataUrl})`);
          await fontFace.load();
          document.fonts.add(fontFace);
          restoredFonts.push({
            id: generateId(),
            family: fontData.family,
            style: fontData.style,
            weight: fontData.weight,
            unicodeRange: "U+0-10FFFF",
            dataUrl: fontData.dataUrl,
            blob: new Blob([]),
            fontFace,
          });
        } catch (err) {
          console.error("Failed to restore font:", fontData.family, err);
        }
      }

      setLoadedFonts(restoredFonts);
      if (restoredFonts.length > 0) {
        setPreviewFontId(restoredFonts[0].id);
        setPairing((p) => ({
          ...p,
          headingFontId: (p.headingFontId && restoredFonts.find((f) => f.family === loadedFonts.find((lf) => lf.id === p.headingFontId)?.family)?.id) ?? restoredFonts[0].id,
          bodyFontId: (p.bodyFontId && restoredFonts.find((f) => f.family === loadedFonts.find((lf) => lf.id === p.bodyFontId)?.family)?.id) ?? restoredFonts[Math.min(1, restoredFonts.length - 1)].id,
        }));
        setCharMapFontId(restoredFonts[0].id);
      }

      if (typeof d.previewText === "string") setPreviewText(d.previewText);
      if (d.settings) setPreviewSettings({ ...DEFAULT_PREVIEW_SETTINGS, ...d.settings });
      if (d.pairing) setPairing({ ...DEFAULT_PAIRING, ...d.pairing });

      setStatus(`Project opened · ${restoredFonts.length} font${restoredFonts.length !== 1 ? "s" : ""} restored`);
    } catch {
      setStatus("Could not open project");
    }
  };

  const applyProjectData = async (data: unknown) => {
    await openProject(new File([JSON.stringify(data)], "wicked-pending-project.json", { type: "application/json" }));
  };

  usePendingProject("/fonts", applyProjectData);

  const swapPairing = () => {
    setPairing((p) => ({ ...p, headingFontId: p.bodyFontId, bodyFontId: p.headingFontId }));
    setStatus("Fonts swapped");
  };

  const randomPair = () => {
    const available = loadedFonts.filter((f) => f.id);
    if (available.length < 2) {
      setStatus("Need at least 2 loaded fonts for random pair");
      return;
    }
    const shuffled = [...available].sort(() => Math.random() - 0.5);
    setPairing((p) => ({ ...p, headingFontId: shuffled[0].id, bodyFontId: shuffled[1].id }));
    setStatus("Random pair applied");
  };

  const allFontOptions = [
    ...SYSTEM_FONTS.map((f) => ({ id: f.id, label: f.label })),
    ...loadedFonts.map((f) => ({ id: f.id, label: `${f.family} (${f.weight} ${f.style})` })),
  ];

  return (
    <AppShell
      title="FONT VIEWER"
      className="fontsApp"
      badge={
        <>
          <input
            ref={projectInputRef}
            type="file"
            accept=".wickedproject,.json,application/json"
            style={{ display: "none" }}
            onChange={(e) => {
              openProject(e.target.files?.[0]);
              e.currentTarget.value = "";
            }}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept=".ttf,.otf,.woff,.woff2"
            multiple
            style={{ display: "none" }}
            onChange={handleFileInputChange}
          />
          <button onClick={() => fileInputRef.current?.click()}>Load Fonts</button>
          <button onClick={() => projectInputRef.current?.click()}>Open Project</button>
          <button className="primary" onClick={saveProject}>Save Project</button>
          <button onClick={exportCSS}>Export CSS</button>
          <button onClick={exportHTML}>Export HTML</button>
          <button onClick={exportPNG}>Export PNG</button>
        </>
      }
      footer="Wicked Studio Font Viewer · Local font loading, preview, pairing, character map, and export — all client-side."
    >
      <header className="fontsHeader">
        <a href="/dashboard">← Back to Dashboard</a>
        <div>
          <strong>FONT VIEWER</strong>
          <small>Load, preview, pair & export local fonts</small>
        </div>
        <span>Drop .ttf .otf .woff .woff2 files</span>
      </header>

      <div className="fontsToolbar">
        <div>
          <button onClick={exportCSS}>Export CSS</button>
          <button onClick={exportHTML}>Export HTML</button>
          <button onClick={exportPNG}>Export PNG</button>
        </div>
        <div>
          <button onClick={() => projectInputRef.current?.click()}>Open Project</button>
          <button className="primary" onClick={saveProject}>Save Project</button>
        </div>
      </div>

      <div className="fontsLayout">
        {/* Left Panel: Font Loader & Loaded Fonts */}
        <aside className="fontsPanel">
          <h3>FONT LOADER</h3>
          <label>
            Drop or click to add fonts
            <div
              className={`fontDropZone ${dragActive ? "dragActive" : ""}`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              aria-label="Drop zone for font files"
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInputRef.current?.click(); } }}
            >
              <input type="file" accept=".ttf,.otf,.woff,.woff2" multiple onChange={handleFileInputChange} aria-hidden="true" />
              <div>Drag & drop font files here</div>
              <div style={{ fontSize: 10, marginTop: 4, color: "var(--muted-dim)" }}>.ttf .otf .woff .woff2</div>
            </div>
          </label>

          <hr />

          <h3>LOADED FONTS ({loadedFonts.length})</h3>
          {loadedFonts.length === 0 ? (
            <p style={{ color: "var(--muted-dim)", fontSize: 11 }}>No fonts loaded yet.</p>
          ) : (
            <div className="loadedFontsList" role="list" aria-label="Loaded fonts">
              {loadedFonts.map((font) => (
                <div key={font.id} className="loadedFontItem" role="listitem">
                  <div className="loadedFontItemInfo">
                    <div className="loadedFontItemName" style={{ fontFamily: `"${font.family}"` }}>{font.family}</div>
                    <div className="loadedFontItemMeta">
                      {font.weight} {font.style} · {font.unicodeRange}
                    </div>
                  </div>
                  <div className="loadedFontItemActions">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewFontId(font.id);
                        setStatus(`Previewing ${font.family}`);
                      }}
                      aria-label={`Preview ${font.family}`}
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCharMapFontId(font.id);
                        setStatus(`Character map: ${font.family}`);
                      }}
                      aria-label={`Character map for ${font.family}`}
                    >
                      Charmap
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFont(font.id)}
                      aria-label={`Remove ${font.family}`}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* Center Stage: Preview, Pairing, Character Map */}
        <main className="fontsStage">
          <div style={{ display: "grid", gap: 14 }}>
            {/* Preview Panel */}
            <section aria-labelledby="preview-heading">
              <div className="previewPaneHeader">
                <span id="preview-heading" className="previewPaneTitle">PREVIEW</span>
                <select
                  className="previewFontSelect"
                  value={previewFontId ?? ""}
                  onChange={(e) => setPreviewFontId(e.target.value || null)}
                  aria-label="Select font for preview"
                >
                  <option value="">— Select a font —</option>
                  {SYSTEM_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>{f.label}</option>
                  ))}
                  {loadedFonts.map((f) => (
                    <option key={f.id} value={f.id}>{f.family} ({f.weight} {f.style})</option>
                  ))}
                </select>
              </div>
              <label style={{ display: "grid", gap: 6, color: "var(--label)", fontSize: 11 }}>
                Preview Text
                <textarea
                  className="previewTextArea"
                  value={previewText}
                  onChange={(e) => setPreviewText(e.target.value)}
                  placeholder="Type or paste text to preview…"
                  aria-label="Preview text input"
                />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 10, fontSize: 11, color: "var(--label)" }}>
                <label>Font size · {previewSettings.fontSize}px<input type="range" min="8" max="120" value={previewSettings.fontSize} onChange={(e) => setPreviewSettings((s) => ({ ...s, fontSize: +e.target.value }))} /></label>
                <label>Line height · {previewSettings.lineHeight.toFixed(2)}×<input type="range" min="0.5" max="3" step="0.05" value={previewSettings.lineHeight} onChange={(e) => setPreviewSettings((s) => ({ ...s, lineHeight: +e.target.value }))} /></label>
                <label>Letter spacing · {previewSettings.letterSpacing}px<input type="range" min="-4" max="20" step="0.5" value={previewSettings.letterSpacing} onChange={(e) => setPreviewSettings((s) => ({ ...s, letterSpacing: +e.target.value }))} /></label>
                <label>Text color<input type="color" value={previewSettings.color} onChange={(e) => setPreviewSettings((s) => ({ ...s, color: e.target.value }))} /></label>
                <label>Background<input type="color" value={previewSettings.backgroundColor} onChange={(e) => setPreviewSettings((s) => ({ ...s, backgroundColor: e.target.value }))} /></label>
              </div>
              <div
                ref={previewRenderRef}
                className="previewRender"
                role="region"
                aria-label="Font preview"
                style={{
                  fontFamily: getFontFamily(previewFontId),
                  fontSize: `${previewSettings.fontSize}px`,
                  lineHeight: String(previewSettings.lineHeight),
                  letterSpacing: `${previewSettings.letterSpacing}px`,
                  color: previewSettings.color,
                  backgroundColor: previewSettings.backgroundColor,
                }}
              >
                <div className="previewRenderText">{previewText}</div>
              </div>
            </section>

            {/* Font Pairing */}
            <section aria-labelledby="pairing-heading">
              <div className="previewPaneHeader">
                <span id="pairing-heading" className="previewPaneTitle">FONT PAIRING</span>
              </div>
              <div className="pairingGrid">
                <div className="pairingPane">
                  <span className="pairingPaneLabel">HEADING</span>
                  <select
                    className="pairingPaneSelect"
                    value={pairing.headingFontId ?? ""}
                    onChange={(e) => setPairing((p) => ({ ...p, headingFontId: e.target.value || null }))}
                    aria-label="Heading font"
                  >
                    <option value="">— Select heading font —</option>
                    {SYSTEM_FONTS.map((f) => (
                      <option key={f.id} value={f.id}>{f.label}</option>
                    ))}
                    {loadedFonts.map((f) => (
                      <option key={f.id} value={f.id}>{f.family} ({f.weight} {f.style})</option>
                    ))}
                  </select>
                  <label style={{ display: "grid", gap: 4, fontSize: 11, color: "var(--label)" }}>
                    Text
                    <input
                      type="text"
                      value={pairing.headingText}
                      onChange={(e) => setPairing((p) => ({ ...p, headingText: e.target.value }))}
                      placeholder="Heading text"
                      style={{ background: "var(--surface-raised)", color: "var(--input-text)", border: "1px solid var(--border-strong)", borderRadius: 6, padding: 7 }}
                    />
                  </label>
                  <div
                    ref={pairingHeadingRef}
                    className="pairingPanePreview"
                    role="region"
                    aria-label="Heading preview"
                  >
                    <div className="pairingPreviewText">{pairing.headingText}</div>
                  </div>
                </div>
                <div className="pairingPane">
                  <span className="pairingPaneLabel">BODY</span>
                  <select
                    className="pairingPaneSelect"
                    value={pairing.bodyFontId ?? ""}
                    onChange={(e) => setPairing((p) => ({ ...p, bodyFontId: e.target.value || null }))}
                    aria-label="Body font"
                  >
                    <option value="">— Select body font —</option>
                    {SYSTEM_FONTS.map((f) => (
                      <option key={f.id} value={f.id}>{f.label}</option>
                    ))}
                    {loadedFonts.map((f) => (
                      <option key={f.id} value={f.id}>{f.family} ({f.weight} {f.style})</option>
                    ))}
                  </select>
                  <label style={{ display: "grid", gap: 4, fontSize: 11, color: "var(--label)" }}>
                    Text
                    <textarea
                      value={pairing.bodyText}
                      onChange={(e) => setPairing((p) => ({ ...p, bodyText: e.target.value }))}
                      placeholder="Body text"
                      rows={3}
                      style={{ background: "var(--surface-raised)", color: "var(--input-text)", border: "1px solid var(--border-strong)", borderRadius: 6, padding: 7, resize: "vertical" }}
                    />
                  </label>
                  <div
                    ref={pairingBodyRef}
                    className="pairingPanePreview"
                    role="region"
                    aria-label="Body preview"
                  >
                    <div className="pairingPreviewText">{pairing.bodyText}</div>
                  </div>
                </div>
              </div>
              <div className="pairingActions">
                <button onClick={swapPairing} disabled={loadedFonts.length < 2}>Swap Fonts</button>
                <button onClick={randomPair} disabled={loadedFonts.length < 2}>Random Pair</button>
              </div>
            </section>

            {/* Character Map */}
            <section aria-labelledby="charmap-heading">
              <div className="previewPaneHeader">
                <span id="charmap-heading" className="previewPaneTitle">CHARACTER MAP</span>
                <select
                  className="previewFontSelect"
                  value={charMapFontId ?? ""}
                  onChange={(e) => setCharMapFontId(e.target.value || null)}
                  aria-label="Select font for character map"
                >
                  <option value="">— Select a font —</option>
                  {SYSTEM_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>{f.label}</option>
                  ))}
                  {loadedFonts.map((f) => (
                    <option key={f.id} value={f.id}>{f.family} ({f.weight} {f.style})</option>
                  ))}
                </select>
              </div>
              {charMapFontId ? (
                <div
                  className="charMap"
                  role="grid"
                  aria-label={`Character map for ${loadedFonts.find((f) => f.id === charMapFontId)?.family ?? "selected font"}`}
                  style={{ fontFamily: getFontFamily(charMapFontId) }}
                >
                  {charMapCodepoints.current.map((cp) => (
                    <button
                      key={cp}
                      className="charMapGlyph"
                      type="button"
                      data-codepoint={`U+${cp.toString(16).toUpperCase().padStart(4, "0")}`}
                      onClick={() => handleCopyChar(String.fromCodePoint(cp))}
                      aria-label={`Character ${String.fromCodePoint(cp)} (U+${cp.toString(16).toUpperCase().padStart(4, "0")})`}
                    >
                      {String.fromCodePoint(cp)}
                    </button>
                  ))}
                </div>
              ) : (
                <p style={{ color: "var(--muted-dim)", fontSize: 11, textAlign: "center", padding: 20 }}>Select a font to view its character map.</p>
              )}
            </section>
          </div>
        </main>

        {/* Right Panel: Quick Actions & Info */}
        <aside className="fontsPanel fontsPanelRight">
          <h3>QUICK ACTIONS</h3>
          <button onClick={exportCSS} style={{ width: "100%", marginBottom: 8 }}>Export @font-face CSS</button>
          <button onClick={exportHTML} style={{ width: "100%", marginBottom: 8 }}>Export Sample HTML</button>
          <button onClick={exportPNG} style={{ width: "100%", marginBottom: 8 }}>Export Preview PNG</button>
          <hr />
          <button onClick={saveProject} className="primary" style={{ width: "100%", marginBottom: 8 }}>Save Project</button>
          <button onClick={() => projectInputRef.current?.click()} style={{ width: "100%" }}>Open Project</button>
          <hr />
          <h3>INFO</h3>
          <p style={{ fontSize: 11, color: "var(--muted)", lineHeight: 1.6 }}>
            Fonts are loaded locally via the FontFace API. No files leave your browser.
            Project files store fonts as data URLs for portability.
          </p>
          <p style={{ fontSize: 11, color: "var(--muted)", lineHeight: 1.6, marginTop: 10 }}>
            <strong>Loaded:</strong> {loadedFonts.length} font{loadedFonts.length !== 1 ? "s" : ""}
            <br />
            <strong>Preview font:</strong> {previewFontId ? (loadedFonts.find((f) => f.id === previewFontId)?.family ?? "System") : "System"}
          </p>
        </aside>
      </div>

      <footer className="fontsStatus" role="status" aria-live="polite" aria-atomic="true">
        <span className="fontsStatusLive">{status}</span>
        <span style={{ fontSize: 10, color: "var(--muted-dim)" }}>
          {loadedFonts.length} font{loadedFonts.length !== 1 ? "s" : ""} loaded · {previewText.length} chars in preview
        </span>
      </footer>
    </AppShell>
  );
}

function utf8Bytes(value: string): number {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(value).length;
  return value.length;
}