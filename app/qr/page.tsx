"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../components/RecentProjectsMenu";
import { markOnboarding } from "../../components/OnboardingChecklist";
import { encodeQr, type EncodedQr, type QrErrorCorrection } from "../../lib/qr";
import { usePendingProject } from "../../lib/usePendingProject";
import "./qr.css";

type Project = {
  format: "wicked-qr-project";
  version: 2;
  text: string;
  fg: string;
  bg: string;
  size: number;
  quiet: number;
  ecc: QrErrorCorrection;
  logoText: string;
  logoScale: number;
  logoImg?: string;
};

const ECC_LABELS: Record<QrErrorCorrection, string> = {
  L: "L · 7% recovery",
  M: "M · 15% recovery",
  Q: "Q · 25% recovery",
  H: "H · 30% recovery",
};

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode the logo image."));
    img.src = src;
  });
}

function escapeXml(s: string) {
  return s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[c] as string));
}

export default function QrPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);

  const [text, setText] = useState("https://wickedstudio.local");
  const [fg, setFg] = useState("#111827");
  const [bg, setBg] = useState("#ffffff");
  const [size, setSize] = useState(720);
  const [quiet, setQuiet] = useState(4);
  const [ecc, setEcc] = useState<QrErrorCorrection>("H");
  const [logoText, setLogoText] = useState("");
  const [logoScale, setLogoScale] = useState(10);
  const [logoImg, setLogoImg] = useState<string | null>(null);
  const [logoImage, setLogoImage] = useState<HTMLImageElement | null>(null);
  const [status, setStatus] = useState("Real QR code generated locally with high error correction.");

  const encoded = useMemo<{ qr: EncodedQr | null; error: string }>(() => {
    if (!text.trim()) return { qr: null, error: "Enter text or a URL to encode." };
    try {
      return { qr: encodeQr(text, ecc), error: "" };
    } catch (e) {
      return { qr: null, error: e instanceof Error ? e.message : "This content is too long for a QR code." };
    }
  }, [text, ecc]);

  const qr = encoded.qr;
  const modules = qr?.modules ?? 21;
  const totalModules = modules + quiet * 2;
  const cell = size / totalModules;

  useEffect(() => {
    let cancelled = false;
    if (!logoImg) {
      setLogoImage(null);
      return;
    }
    loadImage(logoImg)
      .then((img) => {
        if (!cancelled) setLogoImage(img);
      })
      .catch((e) => {
        if (!cancelled) setStatus(e instanceof Error ? e.message : "Could not load the logo image.");
      });
    return () => {
      cancelled = true;
    };
  }, [logoImg]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    if (!qr) {
      ctx.fillStyle = "#ef4444";
      ctx.font = `600 ${Math.max(16, size * 0.035)}px system-ui,sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(encoded.error, size / 2, size / 2);
      return;
    }

    ctx.fillStyle = fg;
    for (let y = 0; y < modules; y++) {
      for (let x = 0; x < modules; x++) {
        if (qr.matrix[y][x]) {
          const px = Math.floor((x + quiet) * cell);
          const py = Math.floor((y + quiet) * cell);
          const pw = Math.max(1, Math.floor((x + quiet + 1) * cell) - px);
          const ph = Math.max(1, Math.floor((y + quiet + 1) * cell) - py);
          ctx.fillRect(px, py, pw, ph);
        }
      }
    }

    const hasLogo = !!logoImage || !!logoText.trim();
    if (hasLogo) {
      const cx = size / 2;
      const cy = size / 2;
      const r = (size * logoScale) / 100;
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.15, 0, Math.PI * 2);
      ctx.fill();
      if (logoImage) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(logoImage, cx - r, cy - r, r * 2, r * 2);
        ctx.restore();
      } else {
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = bg;
        ctx.font = `700 ${Math.max(12, r * 0.72)}px system-ui,sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(logoText.slice(0, 4), cx, cy);
      }
    }
  }, [qr, encoded.error, fg, bg, size, quiet, cell, modules, logoImage, logoText, logoScale]);

  const svgMarkup = useMemo(() => {
    const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${bg}"/>`;
    if (!qr) {
      return `${open}<text x="${size / 2}" y="${size / 2}" text-anchor="middle" dominant-baseline="middle" fill="#ef4444" font-family="system-ui,sans-serif" font-size="${Math.max(16, size * 0.035)}">${escapeXml(encoded.error)}</text></svg>`;
    }
    const rects: string[] = [];
    for (let y = 0; y < modules; y++) {
      for (let x = 0; x < modules; x++) {
        if (qr.matrix[y][x]) {
          const px = Math.floor((x + quiet) * cell);
          const py = Math.floor((y + quiet) * cell);
          const pw = Math.max(1, Math.floor((x + quiet + 1) * cell) - px);
          const ph = Math.max(1, Math.floor((y + quiet + 1) * cell) - py);
          rects.push(`<rect x="${px}" y="${py}" width="${pw}" height="${ph}" fill="${fg}"/>`);
        }
      }
    }
    const hasLogo = !!logoImage || !!logoText.trim();
    let logo = "";
    if (hasLogo) {
      const cx = size / 2;
      const cy = size / 2;
      const r = (size * logoScale) / 100;
      logo = logoImage
        ? `<clipPath id="logoClip"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath><circle cx="${cx}" cy="${cy}" r="${r * 1.15}" fill="${bg}"/><image href="${escapeXml(logoImg || "")}" x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" clip-path="url(#logoClip)"/>`
        : `<circle cx="${cx}" cy="${cy}" r="${r * 1.15}" fill="${bg}"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${fg}"/><text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="middle" fill="${bg}" font-size="${Math.max(12, r * 0.72)}" font-weight="700" font-family="system-ui,sans-serif">${escapeXml(logoText.slice(0, 4))}</text>`;
    }
    return `${open}${rects.join("")}${logo}</svg>`;
  }, [qr, encoded.error, fg, bg, size, quiet, cell, modules, logoImg, logoImage, logoText, logoScale]);

  useEffect(() => {
    if (svgRef.current) svgRef.current.innerHTML = svgMarkup;
  }, [svgMarkup]);

  function applyProjectData(data: unknown) {
    try {
      const d = data as Partial<Project>;
      if (d.format !== "wicked-qr-project") throw new Error("Not a valid QR project.");
      const nextEcc = ["L", "M", "Q", "H"].includes(String(d.ecc)) ? (d.ecc as QrErrorCorrection) : "H";
      const nextSize = Number(d.size);
      const nextQuiet = Number(d.quiet);
      const nextScale = Number(d.logoScale);
      const nextLogo = typeof d.logoImg === "string" && d.logoImg.startsWith("data:image/") ? d.logoImg : null;
      setText(String(d.text ?? ""));
      setFg(String(d.fg ?? "#111827"));
      setBg(String(d.bg ?? "#ffffff"));
      setSize(clamp(Number.isFinite(nextSize) ? nextSize : 720, 256, 2048));
      setQuiet(clamp(Number.isFinite(nextQuiet) ? nextQuiet : 4, 4, 16));
      setEcc(nextEcc);
      setLogoText(String(d.logoText ?? ""));
      setLogoScale(clamp(Number.isFinite(nextScale) ? nextScale : 10, 6, 18));
      setLogoImg(nextLogo);
      setStatus(nextLogo ? "Project opened with its embedded logo." : "Project opened.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not open project.");
    }
  }

  usePendingProject("/qr", applyProjectData);

  function downloadBlob(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function exportPng() {
    if (!qr) {
      setStatus(encoded.error || "Generate a QR code first.");
      return;
    }
    canvasRef.current?.toBlob((b) => {
      if (!b) {
        setStatus("PNG export failed.");
        return;
      }
      downloadBlob(b, "wicked-qr.png");
      markOnboarding("export");
      setStatus(`PNG exported · version ${qr.version} · ${ECC_LABELS[ecc]}.`);
    }, "image/png");
  }

  function exportSvg() {
    if (!qr) {
      setStatus(encoded.error || "Generate a QR code first.");
      return;
    }
    downloadBlob(new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" }), "wicked-qr.svg");
    markOnboarding("export");
    setStatus(`SVG exported · version ${qr.version} · ${ECC_LABELS[ecc]}.`);
  }

  function saveProject() {
    if (!qr) {
      setStatus(encoded.error || "Generate a QR code first.");
      return;
    }
    const project: Project = {
      format: "wicked-qr-project",
      version: 2,
      text,
      fg,
      bg,
      size,
      quiet,
      ecc,
      logoText,
      logoScale,
      logoImg: logoImg || undefined,
    };
    const blob = new Blob([JSON.stringify(project)], { type: "application/json" });
    downloadBlob(blob, "wicked-qr.wickedproject");
    addRecentProject(
      {
        id: `qr:${text.slice(0, 80)}:${ecc}`,
        name: `QR · ${text.slice(0, 28) || "empty"}`,
        href: "/qr",
        kind: "QR code",
        data: project,
      },
    );
    markOnboarding("save");
    setStatus(`Project saved${logoImage ? " with embedded logo" : hasLogo ? " with text logo" : " without a center logo"}.`);
  }

  async function openProject(file?: File) {
    if (!file) return;
    try {
      applyProjectData(JSON.parse(await file.text()));
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not open project.");
    }
  }

  function onLogo(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setLogoImg(String(reader.result));
      setStatus("Logo embedded in the project; High error correction is recommended.");
    };
    reader.onerror = () => setStatus("Could not read the logo image.");
    reader.readAsDataURL(file);
  }

  const hasLogo = !!logoImg || !!logoText.trim();
  const logoWarning = hasLogo && ecc !== "H";

  return (
    <AppShell title="QR CODE STUDIO" className="qr-shell" badge={<span>Real QR / Local</span>}>
      <div className="qr-layout">
        <aside className="qr-panel">
          <div className="qr-warning" role="status">
            <strong>Scannable QR:</strong> Encoded locally with a vendored MIT QR encoder. Keep a quiet zone, and use High recovery when placing a centered logo.
          </div>
          <h3>CONTENT</h3>
          <label>Text / URL<textarea value={text} onChange={(e) => setText(e.target.value)} /></label>
          <label>Error correction
            <select value={ecc} onChange={(e) => setEcc(e.target.value as QrErrorCorrection)}>
              {(Object.keys(ECC_LABELS) as QrErrorCorrection[]).map((k) => <option key={k} value={k}>{ECC_LABELS[k]}</option>)}
            </select>
          </label>
          <div className="qr-row"><label style={{ flex: 1 }}>Foreground<input type="color" value={fg} onChange={(e) => setFg(e.target.value)} /></label><label style={{ flex: 1 }}>Background<input type="color" value={bg} onChange={(e) => setBg(e.target.value)} /></label></div>
          <label>Size <input type="range" min={256} max={2048} step={16} value={size} onChange={(e) => setSize(+e.target.value)} />{size}px</label>
          <label>Quiet zone <input type="range" min={4} max={16} value={quiet} onChange={(e) => setQuiet(clamp(+e.target.value, 4, 16))} />{quiet} modules</label>
          <h3>CENTER LOGO</h3>
          <label>Logo text<input value={logoText} maxLength={4} onChange={(e) => setLogoText(e.target.value.toUpperCase())} /></label>
          <label>Logo image<input ref={logoInput} type="file" accept="image/*" onChange={(e) => { onLogo(e.target.files?.[0]); e.currentTarget.value = ""; }} /></label>
          <label>Logo size <input type="range" min={6} max={18} value={logoScale} onChange={(e) => setLogoScale(+e.target.value)} />{logoScale}%</label>
          <div className="qr-row"><button onClick={() => { setLogoImg(null); setLogoImage(null); }}>Clear Logo Image</button></div>
          {logoWarning && <p className="qr-warning" role="status">A centered logo with {ecc} recovery may not scan reliably. Choose H.</p>}
          <h3>EXPORT / PROJECT</h3>
          <div className="qr-row"><button className="primary" onClick={exportPng}>Export PNG</button><button onClick={exportSvg}>Export SVG</button></div>
          <input ref={projectInput} type="file" accept=".wickedproject,.json,application/json" style={{ display: "none" }} onChange={(e) => { openProject(e.target.files?.[0]); e.currentTarget.value = ""; }} />
          <div className="qr-row" style={{ marginTop: 8 }}><button onClick={saveProject}>Save</button><button onClick={() => projectInput.current?.click()}>Open</button></div>
          <p className="qr-status" aria-live="polite">{status}</p>
          {qr && <p className="qr-status" aria-live="polite">Version {qr.version} · {qr.modules}×{qr.modules} modules · {ECC_LABELS[ecc]}</p>}
        </aside>
        <section className="qr-stage">
          <div className="qr-canvas-wrap">
            <canvas ref={canvasRef} aria-label="Scannable QR code preview" />
            <svg ref={svgRef} style={{ display: "none" }} aria-hidden="true" />
          </div>
        </section>
      </div>
    </AppShell>
  );
}
