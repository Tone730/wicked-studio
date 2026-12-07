"use client";

import { useState } from "react";
import AppShell from "../../components/AppShell";
import "./cli.css";

const COMMANDS = [
  {
    label: "Single image → six viewable formats",
    command: "python tools/wicked-cli/wicked_ascii.py convert art.png -o out --cols 120 --ramp dense --dither floyd --format txt,html,png,jpg,webp,svg",
  },
  {
    label: "Animated GIF from a still picture",
    command: "python tools/wicked-cli/wicked_ascii.py convert art.png -o out --animate --motion wave --frames 24 --duration 90 --format gif",
  },
  {
    label: "Animated WebP with strong motion",
    command: "python tools/wicked-cli/wicked_ascii.py convert art.png -o out --animate --motion ripple --amount 1.2 --frames 30 --format webp",
  },
  {
    label: "Batch a whole folder",
    command: 'python tools/wicked-cli/wicked_ascii.py convert "photos/*.jpg" -o out --cols 90 --ramp blocks --format png',
  },
  {
    label: "Watch a folder and convert new files",
    command: 'python tools/wicked-cli/wicked_ascii.py watch "inbox/*.png" -o out --cols 100 --format png,txt',
  },
  {
    label: "Export a project the browser can reopen",
    command: "python tools/wicked-cli/wicked_ascii.py convert art.png -o out --project out/art-project.json",
  },
];

export default function CliPage() {
  const [copied, setCopied] = useState<string | null>(null);

  return (
    <AppShell
      title="WICKED CLI"
      badge="PYTHON · LOCAL · KEYLESS"
      footer="Requires Python 3.10+ and Pillow. Everything runs on your machine — no account, key or upload."
    >
      <section className="cli-intro">
        <p className="eyebrow">BROWSER + COMMAND LINE</p>
        <h1>Take the studio <em>to your terminal.</em></h1>
        <p>The Python companion batch-renders ASCII/glyph art, animates still images into GIF or WebP, watches folders, and writes project files the browser app can reopen.</p>
      </section>

      <div className="cli-grid">
        <section className="cli-card">
          <h2>Why use it</h2>
          <ul>
            <li>Process hundreds of images without opening a browser.</li>
            <li>Export real files: TXT, HTML, PNG, JPG, WebP, SVG, animated GIF.</li>
            <li>12 motion types for turning a still picture into animated glyph art.</li>
            <li>Project JSON is compatible with ASCII Studio in this app.</li>
            <li>No cloud service, no API key, no dependencies beyond Pillow.</li>
          </ul>
          <h2>Launcher</h2>
          <p><strong>Windows EXE:</strong> <code>tools/wicked-cli/dist/wicked-ascii.exe</code> is a single file with Python and Pillow bundled — no install needed. Double-click it or run:</p>
          <pre className="cli-code">tools\wicked-cli\dist\wicked-ascii.exe --help
tools\wicked-cli\dist\wicked-ascii.exe convert art.png -o out --animate --motion wave --format gif</pre>
          <p>With Python installed, <code>wicked.cmd</code> uses the EXE when present and falls back to the script:</p>
          <pre className="cli-code">tools\wicked-cli\wicked.cmd --help</pre>
        </section>

        <section className="cli-card">
          <h2>Recipes</h2>
          {COMMANDS.map((item) => (
            <div className="cli-recipe" key={item.label}>
              <div className="cli-recipe-head">
                <strong>{item.label}</strong>
                <button type="button" onClick={() => {
                  navigator.clipboard?.writeText(item.command).then(
                    () => setCopied(item.label),
                    () => setCopied(null),
                  );
                }}>Copy</button>
              </div>
              <code>{item.command}</code>
              {copied === item.label && <small>Copied to clipboard.</small>}
            </div>
          ))}
        </section>
      </div>

      <section className="cli-card cli-wide">
        <h2>Full reference</h2>
        <p>Open <code>tools/wicked-cli/README.md</code> in this repo for every flag, ramp, colour mode and motion type.</p>
        <pre className="cli-code">{`--cols N           glyph columns (16-240)
--ramp NAME        classic | fine | dense | minimal | blocks | braille | code | kana
--dither MODE      none | floyd | atkinson | bayer
--color MODE       source | mono | duotone | palette
--animate          render a frame sequence from a still image
--motion NAME      drift | wave | ripple | glitch | pulse | scanline | swirl | zoom | shake | kaleido | flip
--frames N         number of animation frames
--duration MS      milliseconds per frame`}</pre>
      </section>
    </AppShell>
  );
}
