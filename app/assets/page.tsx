"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject, queuePendingProject, inferProjectHref, type RecentProject } from "../../lib/studioStorage";
import { usePendingProject } from "../../lib/usePendingProject";
import { markOnboarding } from "../../components/OnboardingChecklist";
import "./assets.css";

type SourceTab = "unsplash" | "picsum" | "local" | "saved";

type Asset = {
  id: string;
  name: string;
  source: "unsplash" | "picsum" | "local" | "saved";
  url: string;
  dataUrl?: string;
  width: number;
  height: number;
  type: string;
  tags: string[];
  blobUrl?: string;
};

type SavedProject = {
  format: "wicked-assets-project";
  version: 1;
  assets: Asset[];
};

const SAVED_ASSETS_KEY = "wicked-assets";
const UID = () => Math.random().toString(36).slice(2, 10);
const CLAMP = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const UNSPLASH_CATEGORIES = [
  "nature", "technology", "people", "architecture", "animals", "travel",
  "business", "food", "fashion", "sports", "arts", "backgrounds"
] as const;

const UNSLASH_RESOLUTIONS = [300, 600, 1200, 1600] as const;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image could not be loaded"));
    img.src = src;
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

function revokeBlobUrls(urls: string[]) {
  urls.forEach((u) => { if (u.startsWith("blob:")) URL.revokeObjectURL(u); });
}

function readSavedAssets(): Asset[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SAVED_ASSETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((a): a is Asset =>
      a && typeof a === "object" &&
      typeof a.id === "string" &&
      typeof a.name === "string" &&
      typeof a.source === "string" &&
      typeof a.url === "string" &&
      typeof a.width === "number" &&
      typeof a.height === "number" &&
      typeof a.type === "string" &&
      Array.isArray(a.tags)
    );
  } catch {
    return [];
  }
}

function writeSavedAssets(assets: Asset[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SAVED_ASSETS_KEY, JSON.stringify(assets));
  } catch {
    /* ignore quota */
  }
}

export default function AssetsPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const unsplashInputRef = useRef<HTMLInputElement>(null);
  const picsumInputRef = useRef<HTMLInputElement>(null);
  const localInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<SourceTab>("unsplash");
  const [status, setStatus] = useState("Browse assets from multiple sources. Click an asset to preview.");

  // Unsplash state
  const [unsplashQuery, setUnsplashQuery] = useState("");
  const [unsplashCategory, setUnsplashCategory] = useState<string>("nature");
  const [unsplashResolution, setUnsplashResolution] = useState(600);
  const [unsplashPage, setUnsplashPage] = useState(1);
  const [unsplashAssets, setUnsplashAssets] = useState<Asset[]>([]);
  const [unsplashLoading, setUnsplashLoading] = useState(false);
  const [unsplashHasMore, setUnsplashHasMore] = useState(true);
  const unsplashAbortRef = useRef<AbortController | null>(null);

  // Picsum state
  const [picsumWidth, setPicsumWidth] = useState(600);
  const [picsumHeight, setPicsumHeight] = useState(400);
  const [picsumGrayscale, setPicsumGrayscale] = useState(false);
  const [picsumBlur, setPicsumBlur] = useState(0);
  const [picsumSpecificId, setPicsumSpecificId] = useState("");
  const [picsumCount, setPicsumCount] = useState(12);
  const [picsumAssets, setPicsumAssets] = useState<Asset[]>([]);
  const [picsumLoading, setPicsumLoading] = useState(false);

  // Local files state
  const [localAssets, setLocalAssets] = useState<Asset[]>([]);
  const [localDragOver, setLocalDragOver] = useState(false);
  const localBlobUrlsRef = useRef<string[]>([]);

  // Saved assets state
  const [savedAssets, setSavedAssets] = useState<Asset[]>([]);

  // Preview modal state
  const [previewAsset, setPreviewAsset] = useState<Asset | null>(null);
  const [previewExiting, setPreviewExiting] = useState(false);

  // Selection state (multi-select for batch operations)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Load saved assets on mount
  useEffect(() => {
    setSavedAssets(readSavedAssets());
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      revokeBlobUrls(localBlobUrlsRef.current);
      localAssets.forEach((a) => { if (a.blobUrl) URL.revokeObjectURL(a.blobUrl); });
      unsplashAssets.forEach((a) => { if (a.blobUrl) URL.revokeObjectURL(a.blobUrl); });
      picsumAssets.forEach((a) => { if (a.blobUrl) URL.revokeObjectURL(a.blobUrl); });
      savedAssets.forEach((a) => { if (a.blobUrl) URL.revokeObjectURL(a.blobUrl); });
    };
  }, [localAssets, unsplashAssets, picsumAssets, savedAssets]);

  // Close preview with animation
  const closePreview = useCallback(() => {
    setPreviewExiting(true);
    const timer = window.setTimeout(() => {
      setPreviewAsset(null);
      setPreviewExiting(false);
    }, 200);
    return () => window.clearTimeout(timer);
  }, []);

  // ---------- Unsplash Source ----------
  const fetchUnsplash = useCallback(async (page: number, append = false) => {
    if (unsplashLoading) return;
    if (unsplashAbortRef.current) unsplashAbortRef.current.abort();
    const controller = new AbortController();
    unsplashAbortRef.current = controller;

    setUnsplashLoading(true);
    setStatus(`Loading Unsplash images for "${unsplashCategory || unsplashQuery || "random"}"...`);

    try {
      const params = new URLSearchParams();
      if (unsplashQuery.trim()) params.set("query", unsplashQuery.trim());
      else if (unsplashCategory) params.set("query", unsplashCategory);
      params.set("w", String(unsplashResolution));
      params.set("h", String(Math.round(unsplashResolution * 0.66)));
      params.set("page", String(page));
      params.set("per_page", "20");

      // source.unsplash.com doesn't support search API, we use direct image URLs
      // For a grid, we generate multiple URLs with random signatures
      const newAssets: Asset[] = [];
      const count = 20;
      for (let i = 0; i < count; i++) {
        const sig = Math.random().toString(36).slice(2, 10);
        const baseUrl = `https://source.unsplash.com/${unsplashResolution}x${Math.round(unsplashResolution * 0.66)}`;
        const url = unsplashQuery.trim()
          ? `${baseUrl}/?${unsplashQuery.trim().replace(/\s+/g, ",")}&sig=${sig}`
          : unsplashCategory
            ? `${baseUrl}/?${unsplashCategory}&sig=${sig}`
            : `${baseUrl}/?sig=${sig}`;

        // Try to load image to get dimensions
        try {
          const img = await loadImage(url);
          newAssets.push({
            id: UID(),
            name: unsplashQuery.trim() || unsplashCategory || `Unsplash ${page}-${i + 1}`,
            source: "unsplash",
            url,
            width: img.naturalWidth,
            height: img.naturalHeight,
            type: "image/jpeg",
            tags: unsplashQuery.trim() ? [unsplashQuery.trim()] : [unsplashCategory],
            blobUrl: url,
          });
        } catch {
          // If load fails, still add with estimated dimensions
          newAssets.push({
            id: UID(),
            name: unsplashQuery.trim() || unsplashCategory || `Unsplash ${page}-${i + 1}`,
            source: "unsplash",
            url,
            width: unsplashResolution,
            height: Math.round(unsplashResolution * 0.66),
            type: "image/jpeg",
            tags: unsplashQuery.trim() ? [unsplashQuery.trim()] : [unsplashCategory],
            blobUrl: url,
          });
        }
      }

      if (!controller.signal.aborted) {
        setUnsplashAssets((prev) => append ? [...prev, ...newAssets] : newAssets);
        setUnsplashHasMore(true); // source.unsplash.com is infinite
        setUnsplashPage(page);
        setStatus(`Loaded ${newAssets.length} images from Unsplash Source.`);
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setStatus(e instanceof Error ? e.message : "Failed to load Unsplash images.");
      }
    } finally {
      if (!controller.signal.aborted) setUnsplashLoading(false);
    }
  }, [unsplashQuery, unsplashCategory, unsplashResolution, unsplashLoading]);

  const handleUnsplashSearch = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    setUnsplashPage(1);
    fetchUnsplash(1, false);
  }, [fetchUnsplash]);

  const handleUnsplashCategory = useCallback((cat: string) => {
    setUnsplashCategory(cat);
    setUnsplashQuery("");
    setUnsplashPage(1);
    fetchUnsplash(1, false);
  }, [fetchUnsplash]);

  const handleUnsplashLoadMore = useCallback(() => {
    fetchUnsplash(unsplashPage + 1, true);
  }, [fetchUnsplash, unsplashPage]);

  // ---------- Lorem Picsum ----------
  const fetchPicsum = useCallback(async () => {
    if (picsumLoading) return;
    setPicsumLoading(true);
    setStatus("Generating Lorem Picsum images...");

    try {
      const newAssets: Asset[] = [];
      const count = CLAMP(picsumCount, 1, 50);

      for (let i = 0; i < count; i++) {
        let url: string;
        if (picsumSpecificId.trim()) {
          const id = CLAMP(parseInt(picsumSpecificId.trim(), 10) + i, 0, 10000);
          url = `https://picsum.photos/id/${id}/${picsumWidth}/${picsumHeight}`;
        } else {
          url = `https://picsum.photos/${picsumWidth}/${picsumHeight}?random=${Date.now() + i}`;
        }
        if (picsumGrayscale) url += "&grayscale";
        if (picsumBlur > 0) url += `&blur=${picsumBlur}`;

        try {
          const img = await loadImage(url);
          newAssets.push({
            id: UID(),
            name: picsumSpecificId.trim() ? `Picsum ID ${picsumSpecificId}` : `Picsum Random ${i + 1}`,
            source: "picsum",
            url,
            width: img.naturalWidth,
            height: img.naturalHeight,
            type: "image/jpeg",
            tags: ["picsum", picsumGrayscale ? "grayscale" : "", picsumBlur > 0 ? `blur${picsumBlur}` : ""].filter(Boolean),
            blobUrl: url,
          });
        } catch {
          newAssets.push({
            id: UID(),
            name: picsumSpecificId.trim() ? `Picsum ID ${picsumSpecificId}` : `Picsum Random ${i + 1}`,
            source: "picsum",
            url,
            width: picsumWidth,
            height: picsumHeight,
            type: "image/jpeg",
            tags: ["picsum", picsumGrayscale ? "grayscale" : "", picsumBlur > 0 ? `blur${picsumBlur}` : ""].filter(Boolean),
            blobUrl: url,
          });
        }
      }

      setPicsumAssets(newAssets);
      setStatus(`Generated ${newAssets.length} Lorem Picsum images.`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Failed to generate Picsum images.");
    } finally {
      setPicsumLoading(false);
    }
  }, [picsumWidth, picsumHeight, picsumGrayscale, picsumBlur, picsumSpecificId, picsumCount]);

  // ---------- Local Files ----------
  const handleLocalFiles = useCallback(async (files: FileList | File[]) => {
    const imgs = Array.from(files).filter((f) => f.type.startsWith("image/") || /\.(png|webp|jpe?g|gif|svg)$/i.test(f.name));
    if (!imgs.length) { setStatus("No image files found."); return; }

    const next: Asset[] = [];
    let failed = 0;
    for (const file of imgs) {
      try {
        const dataUrl = await fileToDataUrl(file);
        const blobUrl = URL.createObjectURL(file);
        localBlobUrlsRef.current.push(blobUrl);
        const img = await loadImage(dataUrl);
        next.push({
          id: UID(),
          name: file.name,
          source: "local",
          url: blobUrl,
          dataUrl,
          width: img.naturalWidth,
          height: img.naturalHeight,
          type: file.type || "image/" + file.name.split(".").pop()?.toLowerCase(),
          tags: ["local"],
          blobUrl,
        });
      } catch {
        failed += 1;
      }
    }
    if (next.length) setLocalAssets((prev) => [...prev, ...next]);
    setStatus(`Added ${next.length} local image${next.length === 1 ? "" : "s"}${failed ? ` · ${failed} could not be read` : ""}.`);
  }, []);

  const handleLocalDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setLocalDragOver(false);
    handleLocalFiles(e.dataTransfer.files);
  }, [handleLocalFiles]);

  const handleLocalDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setLocalDragOver(true);
  }, []);

  const handleLocalDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setLocalDragOver(false);
  }, []);

  const removeLocalAsset = useCallback((id: string) => {
    setLocalAssets((prev) => {
      const asset = prev.find((a) => a.id === id);
      if (asset?.blobUrl) URL.revokeObjectURL(asset.blobUrl);
      localBlobUrlsRef.current = localBlobUrlsRef.current.filter((u) => u !== asset?.blobUrl);
      return prev.filter((a) => a.id !== id);
    });
    setStatus("Local asset removed.");
  }, []);

  const clearLocalAssets = useCallback(() => {
    localAssets.forEach((a) => { if (a.blobUrl) URL.revokeObjectURL(a.blobUrl); });
    localBlobUrlsRef.current = [];
    setLocalAssets([]);
    setStatus("All local assets cleared.");
  }, [localAssets]);

  // ---------- Saved Assets ----------
  const saveAssetToStorage = useCallback((asset: Asset) => {
    const saved = readSavedAssets();
    const exists = saved.some((a) => a.id === asset.id);
    if (!exists) {
      const toSave = { ...asset, source: "saved" as const };
      writeSavedAssets([toSave, ...saved]);
      setSavedAssets(readSavedAssets());
      setStatus(`Saved "${asset.name}" to Saved Assets.`);
    } else {
      setStatus("Asset already in Saved Assets.");
    }
  }, []);

  const removeSavedAsset = useCallback((id: string) => {
    const saved = readSavedAssets();
    const asset = saved.find((a) => a.id === id);
    if (asset?.blobUrl) URL.revokeObjectURL(asset.blobUrl);
    const next = saved.filter((a) => a.id !== id);
    writeSavedAssets(next);
    setSavedAssets(next);
    setStatus("Saved asset removed.");
  }, []);

  const renameSavedAsset = useCallback((id: string, newName: string) => {
    const clean = newName.trim().slice(0, 120);
    if (!clean) return;
    const saved = readSavedAssets().map((a) => a.id === id ? { ...a, name: clean } : a);
    writeSavedAssets(saved);
    setSavedAssets(saved);
    setStatus("Asset renamed.");
  }, []);

  const exportSavedAsset = useCallback((asset: Asset) => {
    const url = asset.dataUrl || asset.url;
    const a = document.createElement("a");
    a.href = url;
    a.download = asset.name;
    a.click();
    markOnboarding("export");
    setStatus(`Exported "${asset.name}".`);
  }, []);

  // ---------- Preview & Import ----------
  const openPreview = useCallback((asset: Asset) => {
    setPreviewAsset(asset);
    setStatus(`Preview: ${asset.name} (${asset.width}×${asset.height})`);
  }, []);

  const downloadAsset = useCallback((asset: Asset) => {
    const url = asset.dataUrl || asset.url;
    const a = document.createElement("a");
    a.href = url;
    a.download = asset.name;
    a.click();
    markOnboarding("export");
    setStatus(`Downloaded "${asset.name}".`);
  }, []);

  const importToProject = useCallback((asset: Asset, targetWorkspace: string) => {
    const projectData = {
      format: "wicked-assets-project",
      version: 1,
      assets: [{
        id: asset.id,
        name: asset.name,
        source: asset.source,
        url: asset.url,
        dataUrl: asset.dataUrl,
        width: asset.width,
        height: asset.height,
        type: asset.type,
        tags: asset.tags,
      }],
    };
    const recent: Omit<RecentProject, "ts" | "restorable"> & { data?: unknown } = {
      id: `asset-import-${UID()}`,
      name: `Asset: ${asset.name}`,
      href: targetWorkspace,
      kind: "asset-import",
      data: projectData,
    };
    const saved = addRecentProject(recent);
    queuePendingProject(saved);
    markOnboarding("save");
    closePreview();
    setStatus(`Sent "${asset.name}" to ${targetWorkspace}. Open that workspace to use it.`);
  }, [closePreview]);

  // ---------- Project Save/Open ----------
  const getAllAssets = useCallback((): Asset[] => {
    return [
      ...unsplashAssets,
      ...picsumAssets,
      ...localAssets,
      ...savedAssets,
    ];
  }, [unsplashAssets, picsumAssets, localAssets, savedAssets]);

  const saveProject = useCallback(async () => {
    const allAssets = getAllAssets();
    if (!allAssets.length) { setStatus("No assets to save."); return; }
    try {
      const project: SavedProject = {
        format: "wicked-assets-project",
        version: 1,
        assets: allAssets.map((a) => ({
          id: a.id,
          name: a.name,
          source: a.source,
          url: a.url,
          dataUrl: a.dataUrl,
          width: a.width,
          height: a.height,
          type: a.type,
          tags: a.tags,
        })),
      };
      const blob = new Blob([JSON.stringify(project)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "wicked-assets.wickedproject";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      const recent = addRecentProject({
        id: "assets-project",
        name: "Asset Browser project",
        href: "/assets",
        kind: "assets-project",
        data: project,
      });
      queuePendingProject(recent);
      markOnboarding("save");
      setStatus(`Project saved${recent.restorable ? " and remembered in Recent" : " · download only (too large for Recent)"}.`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not save project.");
    }
  }, [getAllAssets]);

  const applyProjectData = useCallback(async (data: unknown): Promise<boolean> => {
    try {
      const d = data as Partial<SavedProject>;
      if (d.format !== "wicked-assets-project" || d.version !== 1 || !Array.isArray(d.assets)) {
        throw new Error("Not a valid assets project.");
      }
      // Categorize assets by source
      const bySource: Record<string, Asset[]> = { unsplash: [], picsum: [], local: [], saved: [] };
      for (const asset of d.assets) {
        if (asset.source === "local" && asset.dataUrl) {
          const blobUrl = URL.createObjectURL(
            new Blob([Uint8Array.from(atob(asset.dataUrl.split(",")[1]), (c) => c.charCodeAt(0))], { type: asset.type })
          );
          localBlobUrlsRef.current.push(blobUrl);
          bySource.local.push({ ...asset, blobUrl, url: blobUrl });
        } else if (asset.source === "saved") {
          bySource.saved.push({ ...asset });
        } else if (asset.source === "unsplash") {
          bySource.unsplash.push({ ...asset });
        } else if (asset.source === "picsum") {
          bySource.picsum.push({ ...asset });
        }
      }
      setUnsplashAssets(bySource.unsplash);
      setPicsumAssets(bySource.picsum);
      setLocalAssets(bySource.local);
      setSavedAssets(bySource.saved);
      writeSavedAssets(bySource.saved);
      setStatus(`Project opened with ${d.assets.length} asset${d.assets.length === 1 ? "" : "s"}.`);
      return true;
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not open project.");
      return false;
    }
  }, []);

  const openProject = useCallback(async (file?: File) => {
    if (!file) return;
    try {
      await applyProjectData(JSON.parse(await file.text()));
    } catch {
      setStatus("That project file could not be read.");
    }
  }, [applyProjectData]);

  usePendingProject("/assets", applyProjectData);

  // Selection helpers
  const toggleSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    const currentAssets = getAllAssets();
    setSelectedIds(new Set(currentAssets.map((a) => a.id)));
  }, [getAllAssets]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const batchImport = useCallback((targetWorkspace: string) => {
    const allAssets = getAllAssets();
    const toImport = allAssets.filter((a) => selectedIds.has(a.id));
    if (!toImport.length) { setStatus("No assets selected."); return; }
    toImport.forEach((asset) => importToProject(asset, targetWorkspace));
    clearSelection();
  }, [getAllAssets, selectedIds, importToProject, clearSelection]);

  const batchSaveToStorage = useCallback(() => {
    const allAssets = getAllAssets();
    const toSave = allAssets.filter((a) => selectedIds.has(a.id));
    if (!toSave.length) { setStatus("No assets selected."); return; }
    const saved = readSavedAssets();
    const newAssets = toSave.filter((a) => !saved.some((s) => s.id === a.id));
    writeSavedAssets([...newAssets.map((a) => ({ ...a, source: "saved" as const })), ...saved]);
    setSavedAssets(readSavedAssets());
    clearSelection();
    setStatus(`Saved ${newAssets.length} asset${newAssets.length === 1 ? "" : "s"} to Saved Assets.`);
  }, [getAllAssets, selectedIds, clearSelection]);

  // Current assets for active tab
  const currentAssets = useMemo(() => {
    switch (activeTab) {
      case "unsplash": return unsplashAssets;
      case "picsum": return picsumAssets;
      case "local": return localAssets;
      case "saved": return savedAssets;
    }
  }, [activeTab, unsplashAssets, picsumAssets, localAssets, savedAssets]);

  const currentLoading = activeTab === "unsplash" ? unsplashLoading : activeTab === "picsum" ? picsumLoading : false;

  // Render asset grid/list
  const renderAssets = () => {
    if (activeTab === "picsum") {
      // List view for Picsum
      return (
        <div className="asset-list" role="list" aria-label="Picsum images">
          {currentAssets.map((asset) => (
            <div
              key={asset.id}
              className={`asset-list-item ${selectedIds.has(asset.id) ? "selected" : ""}`}
              role="listitem"
              onClick={() => openPreview(asset)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openPreview(asset); } }}
              tabIndex={0}
            >
              <img
                className="asset-list-thumb"
                src={asset.url}
                alt=""
                loading="lazy"
                onError={(e) => { e.currentTarget.style.display = "none"; }}
              />
              <div className="asset-list-info">
                <div className="asset-list-name">{asset.name}</div>
                <div className="asset-list-meta">
                  {asset.width}×{asset.height} · {asset.type}
                  {asset.tags.length && ` · ${asset.tags.join(", ")}`}
                </div>
              </div>
              <div className="asset-list-controls">
                <button
                  className="asset-action-btn"
                  onClick={(e) => { e.stopPropagation(); toggleSelection(asset.id); }}
                  aria-pressed={selectedIds.has(asset.id)}
                  aria-label={selectedIds.has(asset.id) ? "Deselect" : "Select"}
                >
                  {selectedIds.has(asset.id) ? "✓" : "☐"}
                </button>
                <button
                  className="asset-action-btn"
                  onClick={(e) => { e.stopPropagation(); downloadAsset(asset); }}
                  aria-label={`Download ${asset.name}`}
                >
                  ↓
                </button>
                <button
                  className="asset-action-btn"
                  onClick={(e) => { e.stopPropagation(); saveAssetToStorage(asset); }}
                  aria-label={`Save ${asset.name} to Saved Assets`}
                >
                  ★
                </button>
              </div>
            </div>
          ))}
          {!currentAssets.length && !currentLoading && (
            <div style={{ color: "var(--muted-dim)", fontSize: 11, padding: "var(--space-4)", textAlign: "center" }}>
              Click "Generate" to create Lorem Picsum images.
            </div>
          )}
        </div>
      );
    }

    // Grid view for other tabs
    return (
      <div className="asset-grid" role="list" aria-label={`${activeTab} assets`}>
        {currentAssets.map((asset) => (
          <div
            key={asset.id}
            className={`asset-card ${selectedIds.has(asset.id) ? "selected" : ""}`}
            role="listitem"
            onClick={() => openPreview(asset)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openPreview(asset); } }}
            tabIndex={0}
          >
            <span className="asset-source-badge">{asset.source === "unsplash" ? "Unsplash" : asset.source === "picsum" ? "Picsum" : asset.source === "local" ? "Local" : "Saved"}</span>
            <img
              className="asset-thumb"
              src={asset.url}
              alt=""
              loading="lazy"
              onError={(e) => { e.currentTarget.style.display = "none"; }}
            />
            <div className="asset-card-info">
              <div className="asset-name" title={asset.name}>{asset.name}</div>
              <div className="asset-meta">{asset.width}×{asset.height} · {asset.type}</div>
            </div>
            <div className="asset-actions">
              <button
                className="asset-action-btn"
                onClick={(e) => { e.stopPropagation(); toggleSelection(asset.id); }}
                aria-pressed={selectedIds.has(asset.id)}
                aria-label={selectedIds.has(asset.id) ? "Deselect" : "Select"}
              >
                {selectedIds.has(asset.id) ? "✓" : "☐"}
              </button>
              <button
                className="asset-action-btn"
                onClick={(e) => { e.stopPropagation(); downloadAsset(asset); }}
                aria-label={`Download ${asset.name}`}
              >
                ↓
              </button>
              <button
                className="asset-action-btn"
                onClick={(e) => { e.stopPropagation(); saveAssetToStorage(asset); }}
                aria-label={`Save ${asset.name} to Saved Assets`}
              >
                ★
              </button>
            </div>
          </div>
        ))}
        {!currentAssets.length && !currentLoading && (
          <div style={{ gridColumn: "1 / -1", color: "var(--muted-dim)", fontSize: 11, padding: "var(--space-4)", textAlign: "center" }}>
            {activeTab === "unsplash" ? "Search or pick a category to load Unsplash images." :
             activeTab === "local" ? "Drag & drop or click to add local image files." :
             "Saved assets appear here. Save assets from other tabs using the ★ button."}
          </div>
        )}
      </div>
    );
  };

  // Load initial data for active tab
  useEffect(() => {
    if (activeTab === "unsplash" && !unsplashAssets.length) fetchUnsplash(1, false);
    if (activeTab === "picsum" && !picsumAssets.length) fetchPicsum();
  }, [activeTab, unsplashAssets.length, picsumAssets.length, fetchUnsplash, fetchPicsum]);

  // Mark onboarding when opening workspace
  useEffect(() => {
    markOnboarding("open");
  }, []);

  const workspaces = [
    { href: "/collage", label: "Collage" },
    { href: "/design", label: "Design" },
    { href: "/poster", label: "Poster" },
    { href: "/wallpaper", label: "Wallpaper" },
    { href: "/sprites", label: "Sprites" },
  ] as const;

  return (
    <AppShell
      title="ASSET BROWSER"
      className="assets-shell"
      badge={<span>{currentAssets.length} assets · {selectedIds.size} selected</span>}
    >
      <div className="assets-layout">
        <aside className="assets-panel" aria-label="Asset browser controls">
          {/* Source Tabs */}
          <div className="source-tabs" role="tablist" aria-label="Asset sources">
            <button
              role="tab"
              aria-selected={activeTab === "unsplash"}
              className={`source-tab ${activeTab === "unsplash" ? "active" : ""}`}
              onClick={() => setActiveTab("unsplash")}
            >
              Unsplash Source
            </button>
            <button
              role="tab"
              aria-selected={activeTab === "picsum"}
              className={`source-tab ${activeTab === "picsum" ? "active" : ""}`}
              onClick={() => setActiveTab("picsum")}
            >
              Lorem Picsum
            </button>
            <button
              role="tab"
              aria-selected={activeTab === "local"}
              className={`source-tab ${activeTab === "local" ? "active" : ""}`}
              onClick={() => setActiveTab("local")}
            >
              Local Files
            </button>
            <button
              role="tab"
              aria-selected={activeTab === "saved"}
              className={`source-tab ${activeTab === "saved" ? "active" : ""}`}
              onClick={() => setActiveTab("saved")}
            >
              Saved Assets
            </button>
          </div>

          {/* Unsplash Controls */}
          {activeTab === "unsplash" && (
            <>
              <form onSubmit={handleUnsplashSearch}>
                <label>
                  Search keyword
                  <div className="search-box">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
                    <input
                      ref={unsplashInputRef}
                      type="text"
                      value={unsplashQuery}
                      onChange={(e) => setUnsplashQuery(e.target.value)}
                      placeholder="e.g. mountains, coding, sunset..."
                      aria-label="Unsplash search keyword"
                    />
                  </div>
                </label>
              </form>
              <label>Category</label>
              <div className="category-chips" role="group" aria-label="Unsplash categories">
                {UNSPLASH_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`category-chip ${unsplashCategory === cat ? "active" : ""}`}
                    onClick={() => handleUnsplashCategory(cat)}
                    aria-pressed={unsplashCategory === cat}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <label>Resolution (width)
                <select value={unsplashResolution} onChange={(e) => { setUnsplashResolution(+e.target.value); setUnsplashPage(1); fetchUnsplash(1, false); }}>
                  {UNSLASH_RESOLUTIONS.map((w) => <option key={w} value={w}>{w}px</option>)}
                </select>
              </label>
            </>
          )}

          {/* Picsum Controls */}
          {activeTab === "picsum" && (
            <>
              <div className="assets-row">
                <label style={{ flex: 1 }}>Width<input type="number" min={100} max={2000} value={picsumWidth} onChange={(e) => setPicsumWidth(CLAMP(+e.target.value || 100, 100, 2000))} /></label>
                <label style={{ flex: 1 }}>Height<input type="number" min={100} max={2000} value={picsumHeight} onChange={(e) => setPicsumHeight(CLAMP(+e.target.value || 100, 100, 2000))} /></label>
              </div>
              <label>Count<input type="number" min={1} max={50} value={picsumCount} onChange={(e) => setPicsumCount(CLAMP(+e.target.value || 1, 1, 50))} /></label>
              <label>
                <input type="checkbox" checked={picsumGrayscale} onChange={(e) => setPicsumGrayscale(e.target.checked)} />
                Grayscale
              </label>
              <label>Blur<input type="range" min={0} max={10} value={picsumBlur} onChange={(e) => setPicsumBlur(+e.target.value)} />{picsumBlur}</label>
              <label>Specific ID (optional)<input type="text" value={picsumSpecificId} onChange={(e) => setPicsumSpecificId(e.target.value)} placeholder="e.g. 1015 for a specific image" /></label>
              <div className="assets-row" style={{ marginTop: "var(--space-3)" }}>
                <button className="primary" onClick={fetchPicsum} disabled={picsumLoading}>
                  {picsumLoading ? "Generating…" : "Generate Images"}
                </button>
              </div>
            </>
          )}

          {/* Local Files Controls */}
          {activeTab === "local" && (
            <>
              <label>
                Add images (PNG, JPEG, WebP, GIF, SVG)
                <input
                  ref={localInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                  multiple
                  onChange={(e) => { handleLocalFiles(e.target.files || []); e.currentTarget.value = ""; }}
                />
              </label>
              <div
                ref={(el) => { /* drop zone ref */ }}
                className={`drop-zone ${localDragOver ? "drag-over" : ""}`}
                onDragOver={handleLocalDragOver}
                onDragLeave={handleLocalDragLeave}
                onDrop={handleLocalDrop}
                tabIndex={0}
                role="button"
                aria-label="Drop zone for local images"
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); localInputRef.current?.click(); } }}
              >
                {localAssets.length > 0 ? `${localAssets.length} local image${localAssets.length === 1 ? "" : "s"} loaded. Drop more or click to add.` : "Drop images here or click to browse"}
              </div>
              {localAssets.length > 0 && (
                <div className="assets-row" style={{ marginTop: "var(--space-3)" }}>
                  <button className="danger" onClick={clearLocalAssets}>Clear All</button>
                </div>
              )}
            </>
          )}

          {/* Saved Assets Controls */}
          {activeTab === "saved" && (
            <>
              {savedAssets.length === 0 ? (
                <div className="saved-empty">No saved assets yet. Use the ★ button on other tabs to save assets here.</div>
              ) : (
                <>
                  <div className="assets-row" style={{ marginBottom: "var(--space-3)" }}>
                    <button onClick={selectAll} disabled={selectedIds.size === savedAssets.length}>Select All</button>
                    <button onClick={clearSelection} disabled={selectedIds.size === 0}>Clear Selection</button>
                  </div>
                  <div className="assets-row">
                    <button onClick={() => batchSaveToStorage()} disabled={selectedIds.size === 0}>
                      Save Selected ({selectedIds.size})
                    </button>
                  </div>
                </>
              )}
            </>
          )}

          {/* Batch Actions (visible when selection exists) */}
          {selectedIds.size > 0 && activeTab !== "saved" && (
            <div style={{ marginTop: "var(--space-4)", paddingTop: "var(--space-3)", borderTop: "1px solid var(--border)" }}>
              <h3>Batch Actions ({selectedIds.size} selected)</h3>
              <div style={{ display: "grid", gap: "var(--space-2)" }}>
                <button onClick={() => batchSaveToStorage()}>★ Save Selected to Saved Assets</button>
                {workspaces.map((ws) => (
                  <button key={ws.href} onClick={() => batchImport(ws.href)}>
                    Use in {ws.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Project Save/Open */}
          <h3 style={{ marginTop: "var(--space-4)" }}>PROJECT</h3>
          <input
            ref={projectInputRef}
            type="file"
            accept=".wickedproject,.json,application/json"
            style={{ display: "none" }}
            onChange={(e) => { openProject(e.target.files?.[0]); e.currentTarget.value = ""; }}
          />
          <div className="assets-row">
            <button onClick={saveProject} disabled={getAllAssets().length === 0}>Save Project</button>
            <button onClick={() => projectInputRef.current?.click()}>Open Project</button>
          </div>

          {/* Status line - aria-live */}
          <p className="assets-status" aria-live="polite" aria-atomic="true">{status}</p>
        </aside>

        <section className="assets-stage" aria-label="Asset browser">
          <div className="collage-stage-head" style={{ marginBottom: "var(--space-3)" }}>
            <span>{activeTab.toUpperCase()} ASSETS</span>
            <span>{currentAssets.length} asset{currentAssets.length === 1 ? "" : "s"}{currentLoading ? " · Loading…" : ""}</span>
          </div>
          <div style={{ minHeight: 420, display: "flex", flexDirection: "column" }}>
            {renderAssets()}
            {activeTab === "unsplash" && unsplashHasMore && !unsplashLoading && (
              <button className="load-more" onClick={handleUnsplashLoadMore}>Load More</button>
            )}
          </div>
        </section>
      </div>

      {/* Preview Modal */}
      {previewAsset && (
        <div
          className={`preview-overlay ${previewExiting ? "exiting" : ""}`}
          onClick={closePreview}
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-title"
        >
          <div
            className={`preview-modal ${previewExiting ? "exiting" : ""}`}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="preview-header">
              <h2 id="preview-title" className="preview-title">{previewAsset.name}</h2>
              <button className="preview-close" onClick={closePreview} aria-label="Close preview">✕</button>
            </header>
            <div className="preview-body">
              <div className="preview-image-wrap">
                <img
                  className="preview-image"
                  src={previewAsset.dataUrl || previewAsset.url}
                  alt={previewAsset.name}
                  onError={(e) => { e.currentTarget.alt = "Failed to load image"; }}
                />
              </div>
              <aside className="preview-sidebar">
                <div className="preview-meta">
                  <div className="preview-meta-row">
                    <span className="preview-meta-label">Source</span>
                    <span className="preview-meta-value">{previewAsset.source}</span>
                  </div>
                  <div className="preview-meta-row">
                    <span className="preview-meta-label">Dimensions</span>
                    <span className="preview-meta-value">{previewAsset.width} × {previewAsset.height} px</span>
                  </div>
                  <div className="preview-meta-row">
                    <span className="preview-meta-label">Type</span>
                    <span className="preview-meta-value">{previewAsset.type}</span>
                  </div>
                  <div className="preview-meta-row">
                    <span className="preview-meta-label">Tags</span>
                    <span className="preview-meta-value">{previewAsset.tags.join(", ") || "—"}</span>
                  </div>
                  <div className="preview-meta-row">
                    <span className="preview-meta-label">URL</span>
                    <span className="preview-meta-value">{previewAsset.url}</span>
                  </div>
                  {previewAsset.dataUrl && (
                    <div className="preview-meta-row">
                      <span className="preview-meta-label">Data URL</span>
                      <span className="preview-meta-value">Embedded ({Math.round(previewAsset.dataUrl.length / 1024)} KB)</span>
                    </div>
                  )}
                </div>
                {previewAsset.tags.length > 0 && (
                  <div style={{ marginTop: "var(--space-3)" }}>
                    <strong style={{ fontSize: 11, color: "var(--label)" }}>Tags</strong>
                    <div className="preview-tags" style={{ marginTop: "var(--space-2)" }}>
                      {previewAsset.tags.map((tag) => (
                        <span key={tag} className="preview-tag">{tag}</span>
                      ))}
                    </div>
                  </div>
                )}
                <div className="preview-actions">
                  <button className="preview-action-btn primary" onClick={() => downloadAsset(previewAsset)}>
                    ↓ Download
                  </button>
                  <button className="preview-action-btn" onClick={() => saveAssetToStorage(previewAsset)}>
                    ★ Save to Saved Assets
                  </button>
                  <div className="preview-dropdown">
                    <button
                      className="preview-action-btn preview-dropdown-btn"
                      aria-haspopup="true"
                      aria-expanded="false"
                      aria-label="Use in workspace"
                    >
                      Use in… ▾
                    </button>
                    <div className="preview-dropdown-menu" role="menu">
                      {workspaces.map((ws) => (
                        <button
                          key={ws.href}
                          className="preview-dropdown-item"
                          role="menuitem"
                          onClick={() => importToProject(previewAsset, ws.href)}
                        >
                          {ws.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}