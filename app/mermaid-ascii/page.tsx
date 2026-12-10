"use client";

import { useCallback, useMemo, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject } from "../../lib/studioStorage";
import { usePendingProject } from "../../lib/usePendingProject";
import "./mermaid-ascii.css";

type Settings = { asciiOnly: boolean; paddingX: number; paddingY: number; boxPad: number };

const DEFAULT_SETTINGS: Settings = { asciiOnly: false, paddingX: 5, paddingY: 3, boxPad: 1 };

type Project = { format: "wicked-mermaid-ascii-project"; version: 1; source: string; settings: Settings };

const EXAMPLES: Record<string, string> = {
  Flowchart: `graph TD
A[Start] --> B[Check auth]
B -->|ok| C[Handle request]
B -->|denied| D[Return 401]
C --> E[Respond]`,
  "Multiple links": `graph LR
A --> B & C
B --> C & D
D --> C`,
  Subgraphs: `flowchart LR
subgraph Client
  UI[Browser UI] --> SW[Service worker]
end
subgraph Server
  API[API gateway] --> DB[Postgres]
end
SW -->|HTTPS| API`,
  Sequence: `sequenceDiagram
participant U as User
participant B as Browser
participant W as WASM module
U->>B: Edit source
B->>W: renderMermaidAscii()
W-->>B: ASCII art
B-->>U: Rendered diagram`,
  "Alt fragment": `sequenceDiagram
participant C as Client
participant S as Server
C->>S: POST /login
alt valid credentials
  S-->>C: 200 OK + token
else invalid
  S-->>C: 401 Unauthorized
end`,
  "Loop + note": `sequenceDiagram
Alice->>Bob: Are you there?
loop every minute
  Bob-->>Alice: heartbeat
end
Note over Alice,Bob: This continues all day`,
};

function cleanLabel(raw: string) {
  return raw.trim().replace(/^\[|\]$/g, "").replace(/<br\s*\/?>/gi, " ").replace(/\[|\]/g, "").slice(0, 40);
}

function renderFlowchart(source: string, settings: Settings) {
  const lines = source.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("%%"));
  const nodes = new Map<string, string>();
  const edges: { from: string; to: string; label: string }[] = [];
  for (const line of lines) {
    if (/^(graph|flowchart|subgraph|end|classDef|direction|style)/i.test(line)) continue;
    const match = line.match(/^([A-Za-z0-9_-]+)(?:\[([^\]]*)\])?\s*(?:-->\||-->|---|--\s*)(?:\|([^|]*)\|\s*)?([A-Za-z0-9_-]+)(?:\[([^\]]*)\])?/);
    if (!match) continue;
    const [, from, fromLabel, edgeLabel, to, toLabel] = match;
    if (!nodes.has(from)) nodes.set(from, cleanLabel(fromLabel || from));
    if (!nodes.has(to)) nodes.set(to, cleanLabel(toLabel || to));
    edges.push({ from, to, label: (edgeLabel || "").trim() });
  }
  if (!nodes.size) return "No diagram nodes found. Try: A[Start] --> B[End]";

  // Layer nodes by longest path from roots.
  const depth = new Map<string, number>();
  for (const id of nodes.keys()) depth.set(id, 0);
  for (let pass = 0; pass < nodes.size; pass++) {
    for (const edge of edges) {
      const next = (depth.get(edge.from) || 0) + 1;
      if (next > (depth.get(edge.to) || 0)) depth.set(edge.to, next);
    }
  }
  const layers = new Map<number, string[]>();
  for (const id of nodes.keys()) {
    const d = depth.get(id) || 0;
    layers.set(d, [...(layers.get(d) || []), id]);
  }
  const hLine = settings.asciiOnly ? "-" : "─";
  const vLine = settings.asciiOnly ? "|" : "│";
  const arrow = settings.asciiOnly ? ">" : "▶";
  const box = (text: string) => {
    const width = Math.max(6, text.length + settings.boxPad * 2);
    const bar = (settings.asciiOnly ? "+" : "┌") + hLine.repeat(width - 2) + (settings.asciiOnly ? "+" : "┐");
    const bar2 = (settings.asciiOnly ? "+" : "└") + hLine.repeat(width - 2) + (settings.asciiOnly ? "+" : "┘");
    const side = settings.asciiOnly ? "|" : "│";
    const pad = " ".repeat(Math.max(0, Math.floor((width - 2 - text.length) / 2)));
    return [bar, side + pad + text + pad + " ".repeat(Math.max(0, width - 2 - text.length - pad.length)) + side, bar2];
  };

  const maxDepth = Math.max(...layers.keys());
  const rendered = new Map<string, string[]>();
  for (const [id, label] of nodes) rendered.set(id, box(label));
  const heights = Math.max(...[...rendered.values()].map((b) => b.length));
  const widthOf = (id: string) => rendered.get(id)?.[0].length || 8;
  const rows: string[] = [];
  const gap = " ".repeat(settings.paddingX);
  const connector = `${hLine.repeat(Math.max(3, settings.paddingX - 1))}${arrow}`;

  for (let d = 0; d <= maxDepth; d += 1) {
    const ids = layers.get(d) || [];
    const boxes = ids.map((id) => rendered.get(id) || []);
    for (let r = 0; r < heights; r += 1) {
      rows.push(boxes.map((b) => (b[r] || " ".repeat(widthOf(ids[boxes.indexOf(b)] || ""))).padEnd(widthOf(ids[boxes.indexOf(b)] || ""))).join(gap));
    }
    if (d < maxDepth) {
      const nextIds = layers.get(d + 1) || [];
      for (let r = 0; r < settings.paddingY; r += 1) {
        const parts: string[] = [];
        for (const id of ids) {
          const target = edges.find((e) => e.from === id && nextIds.includes(e.to));
          parts.push((target ? " " + vLine + " " : " ".repeat(3)).padEnd(widthOf(id)));
        }
        rows.push(parts.join(gap));
      }
      const connectorRow = ids.map((id, i) => {
        const target = edges.find((e) => e.from === id && nextIds.includes(e.to));
        const label = target?.label || "";
        const text = `${label}${connector}`;
        return text.padEnd(Math.max(widthOf(id), text.length));
      }).join(gap);
      rows.push(connectorRow);
    }
  }
  return rows.join("\n");
}

function renderSequence(source: string, settings: Settings) {
  const lines = source.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("%%"));
  const participants: string[] = [];
  const events: { from: string; to: string; label: string; kind: "msg" | "note" | "alt" }[] = [];
  const aliases = new Map<string, string>();
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    const p = line.match(/^participant\s+(\S+)\s+as\s+(.+)$/i);
    if (p) { participants.push(p[1]); aliases.set(p[1], p[2].trim()); continue; }
    const m = line.match(/^(\S+)\s*(-->>|->>|-->|->)\s*(\S+)\s*:\s*(.*)$/);
    if (m) {
      for (const id of [m[1], m[3]]) if (!participants.includes(id)) participants.push(id);
      events.push({ from: m[1], to: m[3], label: m[4].trim(), kind: "msg" });
      continue;
    }
    const n = line.match(/^Note\s+over\s+(\S+),(\S+)\s*:\s*(.*)$/i);
    if (n) { events.push({ from: n[1], to: n[2], label: n[3].trim(), kind: "note" }); continue; }
    if (/^(alt|else|end|loop|par|and|opt)/i.test(line)) events.push({ from: "", to: "", label: line, kind: "alt" });
  }
  if (participants.length < 2) return "No sequence participants found. Try: Alice->>Bob: Hello";
  const colW = Math.max(18, Math.max(...participants.map((p) => (aliases.get(p) || p).length + 4)));
  const gap = " ".repeat(settings.paddingX);
  const header = participants.map((p) => (aliases.get(p) || p).padEnd(colW)).join(gap);
  const rule = participants.map(() => (settings.asciiOnly ? "-" : "─").repeat(colW)).join(gap);
  const rows = [header, rule];
  const lineChar = settings.asciiOnly ? "|" : "│";
  const arrow = settings.asciiOnly ? ">" : "▶";
  for (const event of events) {
    if (event.kind === "alt") { rows.push(`  ${event.label}`); continue; }
    const from = participants.indexOf(event.from);
    const to = participants.indexOf(event.to);
    const cells = participants.map((_, i) => (i === from || i === to ? lineChar.padEnd(colW) : " ".repeat(colW)));
    if (event.kind === "note") {
      cells[Math.min(from, to)] = `[${event.label}]`.slice(0, colW).padEnd(colW);
    } else {
      const lo = Math.min(from, to);
      const hi = Math.max(from, to);
      const arrowCell = `${arrow} ${event.label}`.slice(0, colW).padEnd(colW);
      cells[lo] = arrowCell;
      for (let i = lo + 1; i <= hi; i++) cells[i] = (settings.asciiOnly ? "-" : "─").repeat(colW);
    }
    rows.push(cells.join(gap));
  }
  return rows.join("\n");
}

export default function MermaidAsciiPage() {
  const [source, setSource] = useState(EXAMPLES.Flowchart);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState("Edit Mermaid source to render ASCII art locally. No server, key or WASM download.");

  const applyProject = useCallback((raw: unknown): boolean => {
    if (!raw || typeof raw !== "object") return false;
    const data = raw as Partial<Project>;
    if (data.format !== "wicked-mermaid-ascii-project") return false;
    if (typeof data.source === "string") setSource(data.source);
    if (data.settings && typeof data.settings === "object") setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    setStatus("Mermaid ASCII project restored.");
    return true;
  }, []);
  usePendingProject("/mermaid-ascii", applyProject);

  const output = useMemo(() => {
    if (!source.trim()) return "(blank input)";
    try {
      return /^\s*sequenceDiagram/i.test(source) ? renderSequence(source, settings) : renderFlowchart(source, settings);
    } catch (error) {
      return `Error: ${error instanceof Error ? error.message : "Could not render diagram"}`;
    }
  }, [source, settings]);

  const saveProject = useCallback(() => {
    const data: Project = { format: "wicked-mermaid-ascii-project", version: 1, source, settings };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "wicked-mermaid-ascii-project.json"; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    addRecentProject({ id: "mermaid-ascii-project", name: "Mermaid ASCII", href: "/mermaid-ascii", kind: "mermaid-ascii-project", data });
    setStatus("Mermaid ASCII project saved.");
  }, [source, settings]);

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(output);
      setCopied(true);
      setStatus("ASCII diagram copied to clipboard.");
      window.setTimeout(() => setCopied(false), 1400);
    } catch { setStatus("Clipboard unavailable — select the output manually."); }
  }, [output]);

  return (
    <AppShell title="MERMAID → ASCII" badge="KEYLESS · BROWSER ONLY" footer="A lightweight, original Mermaid-subset renderer. No external WASM, account or API key.">
      <section className="ma-intro"><p className="eyebrow">DIAGRAMS IN TEXT</p><h1>Mermaid in, <em>ASCII out.</em></h1><p>Write a flowchart or sequence diagram and get portable box-drawing art you can paste anywhere.</p></section>
      <div className="ma-examples">
        {Object.entries(EXAMPLES).map(([name, example]) => (
          <button type="button" key={name} className={source === example ? "active" : ""} onClick={() => setSource(example)}>{name}</button>
        ))}
      </div>
      <textarea className="ma-input" value={source} spellCheck={false} aria-label="Mermaid source" onChange={(e) => setSource(e.target.value)} />
      <div className="ma-controls">
        <label><input type="checkbox" checked={settings.asciiOnly} onChange={(e) => setSettings({ ...settings, asciiOnly: e.target.checked })} /> ASCII only</label>
        <label>Padding X <select value={settings.paddingX} onChange={(e) => setSettings({ ...settings, paddingX: Number(e.target.value) })}><option value={2}>2</option><option value={5}>5</option><option value={8}>8</option><option value={12}>12</option></select></label>
        <label>Padding Y <select value={settings.paddingY} onChange={(e) => setSettings({ ...settings, paddingY: Number(e.target.value) })}><option value={2}>2</option><option value={3}>3</option><option value={5}>5</option><option value={8}>8</option></select></label>
        <label>Box pad <select value={settings.boxPad} onChange={(e) => setSettings({ ...settings, boxPad: Number(e.target.value) })}><option value={1}>1</option><option value={2}>2</option><option value={3}>3</option></select></label>
        <button type="button" onClick={() => void copy()}>{copied ? "Copied!" : "Copy as text"}</button>
        <button type="button" onClick={saveProject}>Save project</button>
      </div>
      <div className="ma-output-wrap"><pre className="ma-output" aria-live="polite">{output}</pre></div>
      <p className="ma-status" role="status" aria-live="polite">{status}</p>
    </AppShell>
  );
}
