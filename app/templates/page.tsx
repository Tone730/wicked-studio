"use client";

import Link from "next/link";
import AppShell from "../../components/AppShell";
import { queuePendingProject } from "../../lib/studioStorage";
import "./templates.css";

type Starter = {
  title: string;
  workspace: string;
  href: string;
  tag: string;
  description: string;
  prompts: string[];
  project: () => Record<string, unknown>;
};

const whitePixel = () => {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 1, 1);
  }
  return canvas.toDataURL("image/png");
};

const starters: Starter[] = [
  {
    title: "Poster layout",
    workspace: "Poster Studio",
    href: "/poster",
    tag: "PRINT & SOCIAL",
    description: "Opens a balanced square poster with a headline, subtitle and badge you can replace.",
    prompts: ["Headline hierarchy", "Print-ready export"],
    project: () => ({
      format: "wicked-poster-project",
      version: 1,
      preset: "square",
      title: "MAKE IT WICKED",
      subtitle: "A local-first design studio",
      badge: "STUDIO EDITION",
      bgA: "#312e81",
      bgB: "#db2777",
      pattern: "grid",
      layers: [
        { id: "headline", type: "text", name: "Headline", x: 90, y: 340, w: 820, h: 140, color: "#ffffff", text: "MAKE IT WICKED", fontSize: 96, fontWeight: 800, opacity: 1 },
        { id: "subtitle", type: "text", name: "Subtitle", x: 90, y: 500, w: 820, h: 70, color: "#e9d5ff", text: "A local-first design studio", fontSize: 38, fontWeight: 500, opacity: 1 },
        { id: "badge-layer", type: "text", name: "Badge", x: 90, y: 90, w: 460, h: 60, color: "#22d3ee", text: "STUDIO EDITION", fontSize: 28, fontWeight: 700, opacity: 1 },
      ],
      selected: "headline",
    }),
  },
  {
    title: "ASCII presets",
    workspace: "ASCII Art & Video",
    href: "/ascii",
    tag: "TEXT ART",
    description: "Opens with a dense character ramp, duo-tone color and HTML output ready for an image.",
    prompts: ["Character ramps", "Duo-tone output"],
    project: () => ({
      format: "wicked-ascii-project",
      version: 2,
      settings: {
        width: 120,
        charAspect: 0.55,
        contrast: 1.3,
        dither: "floyd",
        colorMode: "duo",
        palette: "neon",
        format: "html",
        enabled: "@%#*+=-:. ",
        motionFrames: 12,
      },
      sourceFrames: [],
    }),
  },
  {
    title: "Video → ASCII",
    workspace: "ASCII Art & Video",
    href: "/ascii",
    tag: "VIDEO TO ASCII",
    description: "Opens ASCII Studio tuned for live video: dense ramp, mono colour and 16 captured motion frames, ready for WebM export.",
    prompts: ["Live video playback", "Video → WebM export"],
    project: () => ({
      format: "wicked-ascii-project",
      version: 2,
      settings: {
        width: 100,
        charAspect: 0.5,
        contrast: 1.2,
        dither: "bayer",
        colorMode: "mono",
        palette: "neon",
        format: "html",
        enabled: "@%#*+=-:. ",
        motionFrames: 16,
      },
      sourceFrames: [],
    }),
  },
  {
    title: "Pixel sprite sheet",
    workspace: "Pixel Art Studio",
    href: "/pixel",
    tag: "GAME ASSETS",
    description: "Starts on a clean 16 × 16 grid with one blank frame, ready for pencil and fill.",
    prompts: ["16 × 16 grid", "Pencil & fill tools"],
    project: () => {
      const frame = whitePixel();
      return {
        format: "wicked-pixel-project",
        version: 2,
        schema: "wicked.pixel.project/2",
        grid: 16,
        color: "#8b5cf6",
        showGrid: true,
        fps: 8,
        tool: "pencil",
        brush: 1,
        onion: true,
        activeFrame: 0,
        frames: [frame],
        image: frame,
      };
    },
  },
  {
    title: "Multi-track sequence",
    workspace: "Multi-track Timeline",
    href: "/timeline",
    tag: "MOTION",
    description: "Opens the four-track timeline at a comfortable zoom with an empty arrangement.",
    prompts: ["Four-track layout", "Playhead trimming"],
    project: () => ({
      format: "wicked-timeline-project",
      version: 2,
      schema: "wicked.timeline.project/2",
      tracks: [
        { id: "video", name: "Video 1", kind: "video" },
        { id: "overlay", name: "Overlay", kind: "overlay" },
        { id: "audio", name: "Audio 1", kind: "audio" },
      ],
      clips: [],
      playhead: 0,
      zoom: 70,
    }),
  },
  {
    title: "Color palette",
    workspace: "Palette Studio",
    href: "/palette",
    tag: "COLOR",
    description: "Opens five tuned swatches with contrast colors and a matching 135° gradient.",
    prompts: ["Five swatches", "Contrast checks"],
    project: () => ({
      format: "wicked-palette-project",
      version: 1,
      harmony: "analogous",
      base: "#7c3aed",
      swatches: [
        { color: "#4c1d95", locked: false },
        { color: "#6d28d9", locked: false },
        { color: "#7c3aed", locked: false },
        { color: "#a78bfa", locked: false },
        { color: "#22d3ee", locked: false },
      ],
      gradA: "#7c3aed",
      gradB: "#22d3ee",
      angle: 135,
      contrastFg: "#ffffff",
      contrastBg: "#1f2937",
    }),
  },
  {
    title: "Wallpaper set",
    workspace: "Wallpaper Studio",
    href: "/wallpaper",
    tag: "DEVICES",
    description: "Opens a layered mesh wallpaper at 1920 × 1080 with a text overlay to edit.",
    prompts: ["Layered gradients", "Device-friendly sizes"],
    project: () => ({
      format: "wicked-wallpaper-project",
      version: 2,
      preset: "1080p",
      source: "mesh",
      a: "#0f172a",
      b: "#7c3aed",
      c: "#22d3ee",
      angle: 135,
      shapeCount: 8,
      blur: 0,
      tint: "#000000",
      tintAlpha: 0.2,
      overlayText: "WICKED STUDIO",
      textColor: "#ffffff",
      textSize: 72,
    }),
  },
];

export default function TemplatesPage() {
  const openStarter = (starter: Starter) => {
    queuePendingProject({
      id: `starter:${starter.href}`,
      name: starter.title,
      href: starter.href,
      kind: "starter template",
      ts: Date.now(),
      restorable: true,
      data: starter.project(),
    });
  };

  return (
    <AppShell
      title="STARTER TEMPLATES"
      badge="CURATED ENTRY POINTS"
      footer={
        <>
          Every starter opens a local, editable workspace · Read the <Link href="/help">help guide</Link> for shortcuts
        </>
      }
    >
      <section className="templatesHero">
        <p className="eyebrow">START SOMETHING</p>
        <h1>A head start, <em>made yours.</em></h1>
        <p>
          Pick a starting point and the matching studio opens with a real editable project
          already applied. Nothing is uploaded: every template stays on your device.
        </p>
      </section>

      <div className="templatesGrid">
        {starters.map((starter) => (
          <article className="templateCard" key={starter.title}>
            <div className="templateCardTop">
              <span>{starter.tag}</span>
              <span className="templateWorkspace">{starter.workspace}</span>
            </div>
            <h2>{starter.title}</h2>
            <p>{starter.description}</p>
            <ul className="templatePrompts">
              {starter.prompts.map((prompt) => <li key={prompt}>{prompt}</li>)}
            </ul>
            <Link
              className="templateLink"
              href={starter.href}
              onClick={() => openStarter(starter)}
            >
              Open in {starter.workspace} <span aria-hidden="true">↗</span>
            </Link>
          </article>
        ))}
      </div>

      <section className="templatesNote">
        <h2>Looking for another tool?</h2>
        <p>
          The <Link href="/dashboard">Creator Dashboard</Link> lists every studio,
          including collage, logo, QR, texture, typography, sound and design. See the{" "}
          <Link href="/changelog">changelog</Link> for what is new.
        </p>
      </section>
    </AppShell>
  );
}
