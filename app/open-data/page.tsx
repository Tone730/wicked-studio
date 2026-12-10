"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AppShell from "../../components/AppShell";
import { addRecentProject, queuePendingProject } from "../../lib/studioStorage";
import { usePendingProject } from "../../lib/usePendingProject";
import "./open-data.css";

type SourceId = "commons" | "nasa" | "books" | "models" | "repos" | "wiki" | "weather";

type Result = {
  id: string;
  title: string;
  subtitle: string;
  description?: string;
  url?: string;
  image?: string;
  meta?: Record<string, string | number>;
};

type Project = {
  format: "wicked-open-data-project";
  version: 1;
  source: SourceId;
  query: string;
  results: Result[];
};

const SOURCES: { id: SourceId; label: string; note: string; placeholder: string }[] = [
  { id: "commons", label: "Wikimedia Images", note: "Free images from Wikimedia Commons", placeholder: "flower, city, galaxy…" },
  { id: "nasa", label: "NASA Images", note: "Public NASA image library", placeholder: "nebula, mars, apollo…" },
  { id: "books", label: "Open Library", note: "Book metadata and covers", placeholder: "science fiction, python…" },
  { id: "models", label: "Hugging Face", note: "Open ML models", placeholder: "text-generation, vision…" },
  { id: "repos", label: "GitHub", note: "Open-source repositories", placeholder: "ascii, generative art…" },
  { id: "wiki", label: "Wikipedia", note: "Article search", placeholder: "glyph, typography…" },
  { id: "weather", label: "Open-Meteo", note: "Live weather by coordinates", placeholder: "40.7,-74.0" },
];

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

async function getJson(url: string): Promise<Record<string, unknown>> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return asRecord(await response.json());
}

async function searchSource(source: SourceId, query: string): Promise<Result[]> {
  const q = encodeURIComponent(query.trim());
  if (source === "commons") {
    const data = await getJson(`https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${q}&gsrnamespace=6&gsrlimit=18&prop=imageinfo&iiprop=url&iiurlwidth=400&format=json&origin=*`);
    const pages = asRecord(data.query).pages;
    return Object.values(asRecord(pages)).map((raw, i) => {
      const page = asRecord(raw);
      const info = asRecord(Array.isArray(page.imageinfo) ? page.imageinfo[0] : undefined);
      return { id: `commons-${i}`, title: String(page.title || "Image"), subtitle: "Wikimedia Commons", image: String(info.thumburl || info.url || ""), url: String(info.descriptionurl || info.url || "") };
    }).filter((r) => r.image);
  }
  if (source === "nasa") {
    const data = await getJson(`https://images-api.nasa.gov/search?q=${q}&media_type=image&page_size=18`);
    const collection = asRecord(data.collection).items;
    return (Array.isArray(collection) ? collection : []).map((raw, i) => {
      const item = asRecord(raw);
      const links = asRecord(Array.isArray(item.links) ? item.links[0] : undefined);
      const data0 = asRecord(Array.isArray(item.data) ? item.data[0] : undefined);
      return { id: `nasa-${i}`, title: String(data0.title || "NASA image"), subtitle: String(data0.date_created || "NASA"), description: typeof data0.description === "string" ? data0.description.slice(0, 300) : undefined, image: String(links.href || ""), url: String(links.href || "") };
    }).filter((r) => r.image);
  }
  if (source === "books") {
    const data = await getJson(`https://openlibrary.org/search.json?q=${q}&limit=18&fields=key,title,author_name,cover_i,first_publish_year`);
    const docs = data.docs;
    return (Array.isArray(docs) ? docs : []).map((raw, i) => {
      const doc = asRecord(raw);
      const authors = Array.isArray(doc.author_name) ? doc.author_name.slice(0, 2).join(", ") : "Unknown author";
      const cover = doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : "";
      return { id: `book-${i}`, title: String(doc.title || "Book"), subtitle: authors, image: cover, url: `https://openlibrary.org${String(doc.key || "")}`, meta: { year: Number(doc.first_publish_year || 0) } };
    });
  }
  if (source === "models") {
    const data = await getJson(`https://huggingface.co/api/models?search=${q}&limit=18&sort=downloads&direction=-1`);
    const list = Array.isArray(data) ? data : [];
    return list.map((raw, i) => {
      const model = asRecord(raw);
      return { id: `model-${i}`, title: String(model.id || "Model"), subtitle: `${model.pipeline_tag || "model"} · ${Math.round(Number(model.downloads || 0)).toLocaleString()} downloads`, url: `https://huggingface.co/${String(model.id || "")}`, meta: { likes: Number(model.likes || 0) } };
    });
  }
  if (source === "repos") {
    const data = await getJson(`https://api.github.com/search/repositories?q=${q}&per_page=18`);
    const items = data.items;
    return (Array.isArray(items) ? items : []).map((raw, i) => {
      const repo = asRecord(raw);
      return { id: `repo-${i}`, title: String(repo.full_name || "Repository"), subtitle: String(repo.description || "No description").slice(0, 180), url: String(repo.html_url || ""), meta: { stars: Number(repo.stargazers_count || 0), language: String(repo.language || "") } };
    });
  }
  if (source === "wiki") {
    const data = await getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${q}&srlimit=18&format=json&origin=*`);
    const query = asRecord(data.query);
    const list = query.search;
    return (Array.isArray(list) ? list : []).map((raw, i) => {
      const item = asRecord(raw);
      return { id: `wiki-${i}`, title: String(item.title || "Article"), subtitle: String(item.snippet || "").replace(/<[^>]*>/g, "").slice(0, 180), url: `https://en.wikipedia.org/?curid=${String(item.pageid || "")}` };
    });
  }
  const parts = query.split(",").map((n) => Number(n.trim()));
  const lat = parts[0];
  const lon = parts[1];
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("Enter latitude and longitude, e.g. 40.7,-74.0");
  const data = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&timezone=auto`);
  const current = asRecord(data.current);
  return [{ id: "weather-now", title: `Weather at ${lat}, ${lon}`, subtitle: `${current.temperature_2m}°C · ${current.relative_humidity_2m}% humidity`, meta: { wind: Number(current.wind_speed_10m || 0), code: Number(current.weather_code || 0), time: String(current.time || "") } }];
}

export default function OpenDataPage() {
  const router = useRouter();
  const [source, setSource] = useState<SourceId>("commons");
  const [query, setQuery] = useState("nature");
  const [results, setResults] = useState<Result[]>([]);
  const [status, setStatus] = useState("Pick a keyless source and search. Nothing is uploaded from your machine.");
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Result | null>(null);

  const applyProject = useCallback((raw: unknown): boolean => {
    if (!raw || typeof raw !== "object") return false;
    const data = raw as Partial<Project>;
    if (data.format !== "wicked-open-data-project") return false;
    if (data.source && SOURCES.some((s) => s.id === data.source)) setSource(data.source ?? "commons");
    if (typeof data.query === "string") setQuery(data.query);
    if (Array.isArray(data.results)) setResults(data.results);
    setStatus("Open Data project restored.");
    return true;
  }, []);
  usePendingProject("/open-data", applyProject);

  const run = useCallback(async () => {
    if (!query.trim()) { setStatus("Enter a search query."); return; }
    setLoading(true);
    setStatus(`Searching ${SOURCES.find((s) => s.id === source)?.label}…`);
    try {
      const found = await searchSource(source, query);
      setResults(found);
      setSelected(null);
      setStatus(found.length ? `${found.length} result(s) from a public keyless API.` : "No results found. Try a different query.");
    } catch (error) {
      setResults([]);
      setStatus(error instanceof Error ? error.message : "That source could not be reached. It may be offline or blocked by CORS.");
    } finally {
      setLoading(false);
    }
  }, [source, query]);

  useEffect(() => { void run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const saveProject = useCallback(() => {
    const data: Project = { format: "wicked-open-data-project", version: 1, source, query, results };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "wicked-open-data-project.json";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    addRecentProject({ id: "open-data-project", name: "Open Data", href: "/open-data", kind: "open-data-project", data });
    setStatus("Search results saved as a project.");
  }, [source, query, results]);

  const exportJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(results, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `wicked-${source}-results.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }, [results, source]);

  const sendToGlyph = useCallback(async (result: Result) => {
    if (!result.image) { setStatus("This result has no image to send."); return; }
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Image host did not allow canvas access"));
        img.src = result.image as string;
      });
      const cv = document.createElement("canvas");
      cv.width = Math.min(img.naturalWidth, 1600);
      cv.height = Math.min(img.naturalHeight, 1600);
      cv.getContext("2d")?.drawImage(img, 0, 0, cv.width, cv.height);
      const dataUrl = cv.toDataURL("image/png");
      queuePendingProject({
        id: "glyph-project",
        name: result.title,
        href: "/glyph-lab",
        kind: "glyph-project",
        ts: Date.now(),
        restorable: true,
        data: {
          format: "wicked-glyph-project",
          version: 1,
          settings: {
            cols: 110, speed: 1, bloom: 0.4, ramp: " .:-=+*#%@", motion: "wave",
            amount: 0.6, contrast: 1.15, saturate: 1, invert: false, colorMode: "source",
            foreground: "#e8dcff", background: "#08060c", colorA: "#b69aff", colorB: "#7c3aed",
          },
          source: { kind: "image", name: result.title, dataUrl },
        },
      });
      setStatus(`${result.title} queued. Opening Glyph Motion Studio…`);
      router.push("/glyph-lab");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not send that image to Glyph Motion.");
    }
  }, [router]);

  const current = SOURCES.find((s) => s.id === source) ?? SOURCES[0];

  return (
    <AppShell
      title="OPEN DATA"
      badge="KEYLESS PUBLIC APIS · NO ACCOUNT"
      footer="These are public, keyless services. Your searches stay in your browser; results can be saved locally or sent to the studio."
    >
      <section className="od-intro">
        <p className="eyebrow">OPEN SOURCES</p>
        <h1>Pull from the <em>public web.</em></h1>
        <p>Search free image, book, model, repository, article and weather sources without keys or accounts, then bring the results into your projects.</p>
      </section>

      <div className="od-layout">
        <aside className="od-panel">
          <h2>Source</h2>
          <div className="od-sources">
            {SOURCES.map((s) => (
              <button type="button" key={s.id} className={source === s.id ? "active" : ""} onClick={() => { setSource(s.id); setQuery(s.id === "weather" ? "40.7,-74.0" : "nature"); setResults([]); }}>
                <strong>{s.label}</strong><small>{s.note}</small>
              </button>
            ))}
          </div>
          <h2>Search</h2>
          <input className="od-input" value={query} placeholder={current.placeholder} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void run(); }} />
          <button type="button" className="primary od-search" onClick={() => void run()} disabled={loading}>{loading ? "Searching…" : "Search"}</button>
          <div className="od-actions">
            <button type="button" onClick={exportJson} disabled={!results.length}>Export JSON</button>
            <button type="button" onClick={saveProject} disabled={!results.length}>Save project</button>
          </div>
          <p className="od-note">Sources respond directly from their public endpoints. If one is offline or blocks browser requests, try another.</p>
        </aside>

        <section className="od-stage">
          <div className="od-stage-head"><strong>{current.label}</strong><span>{results.length} result(s)</span></div>
          {results.length === 0 ? (
            <div className="od-empty">No results yet. Choose a source and search.</div>
          ) : (
            <div className="od-results">
              {results.map((result) => (
                <article className="od-card" key={result.id}>
                  {result.image && <button type="button" className="od-thumb" onClick={() => setSelected(result)}><img src={result.image} alt={result.title} loading="lazy" /></button>}
                  <div className="od-card-body">
                    <strong>{result.title}</strong>
                    <small>{result.subtitle}</small>
                    {result.description && <p>{result.description}</p>}
                    <div className="od-card-actions">
                      {result.url && <a href={result.url} target="_blank" rel="noreferrer">Open source</a>}
                      {result.image && <button type="button" onClick={() => void sendToGlyph(result)}>Use in Glyph Motion</button>}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
          <p className="od-status" role="status" aria-live="polite">{status}</p>
        </section>
      </div>

      {selected && (
        <div className="od-modal" role="dialog" aria-modal="true" aria-label="Result preview" onClick={() => setSelected(null)}>
          <div className="od-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="od-modal-head"><strong>{selected.title}</strong><button type="button" onClick={() => setSelected(null)} aria-label="Close preview">✕</button></div>
            {selected.image && <img src={selected.image} alt={selected.title} />}
            <p>{selected.subtitle}</p>
            <div className="od-card-actions">
              {selected.url && <a href={selected.url} target="_blank" rel="noreferrer">Open source</a>}
              {selected.image && <button type="button" onClick={() => void sendToGlyph(selected)}>Use in Glyph Motion</button>}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
