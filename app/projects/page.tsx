"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import AppShell from "../../components/AppShell";
import {
  addRecentProject,
  clearRecentProjects,
  inferProjectHref,
  queuePendingProject,
  readRecentProjects,
  readSettings,
  removeRecentProject,
  renameRecentProject,
  type RecentProject,
} from "../../lib/studioStorage";
import "./projects.css";

type ImportableProject = Omit<RecentProject, "ts" | "restorable">;

const RECENT_STORAGE_KEY = "wicked-recent-projects";
const SETTINGS_STORAGE_KEY = "wicked-settings";
const LOADING_STATUS = "Loading saved projects…";
const IDLE_STATUS = "Projects saved in this browser are listed below.";

const WORKSPACE_LABELS: Record<string, string> = {
  "/": "GIF Creator",
  "/ascii": "ASCII Art & Video",
  "/timeline": "Multi-track Timeline",
  "/design": "Design & Compositing",
  "/pixel": "Pixel Art Studio",
  "/typography": "Typography & Logo",
  "/texture": "Texture Studio",
  "/sound": "Sound Design",
  "/collage": "Collage Maker",
  "/poster": "Poster Designer",
  "/palette": "Palette Studio",
  "/logo": "Logo Maker",
  "/qr": "QR Studio",
  "/wallpaper": "Wallpaper Studio",
  "/convert": "Media Converter",
};

function projectCount(count: number): string {
  return `${count} project${count === 1 ? "" : "s"}`;
}

/** Match the path validation used by storage, before any navigation or import. */
function isSafeHref(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//") && /^\/[A-Za-z0-9\-/_?=&%#]*$/.test(href);
}

function formatSaved(ts: number): string {
  if (!Number.isFinite(ts)) return "Unknown date";
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return "Unknown date";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function safeFileName(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return cleaned.length > 0 ? cleaned : "project";
}

function parseWrapper(value: unknown): ImportableProject | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const { id, name, href, kind, ts, restorable, data } = raw;

  if (typeof id !== "string" || id.trim().length === 0) return null;
  if (typeof name !== "string" || name.trim().length === 0) return null;
  if (typeof href !== "string" || !isSafeHref(href)) return null;
  if (typeof kind !== "string" || kind.trim().length === 0) return null;
  if (typeof ts !== "number" || !Number.isFinite(ts)) return null;
  if (typeof restorable !== "boolean") return null;
  if (restorable === true && data === undefined) return null;

  return {
    id: id.trim().slice(0, 120),
    name: name.trim().slice(0, 120),
    href,
    kind: kind.trim().slice(0, 120),
    data: restorable === true ? data : undefined,
  };
}

function parseRawProject(value: unknown, fileName: string): ImportableProject | null {
  const href = inferProjectHref(value);
  if (href === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const raw = value as Record<string, unknown>;
  const format = typeof raw.format === "string" ? raw.format.trim() : "";
  const app = typeof raw.app === "string" ? raw.app.trim() : "";
  const fileBase = fileName.replace(/\.(json|wickedproject)$/i, "");
  const source = format.length > 0 ? format : app.length > 0 ? app : fileBase;
  const label = source
    .replace(/^wicked[- ]?/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+project$/i, "")
    .trim();
  const display = label.length > 0 ? label.charAt(0).toUpperCase() + label.slice(1) : "Imported";

  // addRecentProject supplies ts: Date.now() and derives restorable from this payload.
  return {
    id: `imported-${Date.now()}`,
    name: `${display} project`.slice(0, 120),
    href,
    kind: "imported project",
    data: value,
  };
}

/** A single wrapper, a backup array of wrappers, or a raw portable project file. */
function parseImportValue(value: unknown, fileName: string): ImportableProject[] {
  if (Array.isArray(value)) {
    const entries: ImportableProject[] = [];
    for (const item of value) {
      const wrapper = parseWrapper(item);
      if (wrapper !== null) entries.push(wrapper);
    }
    return entries;
  }
  const wrapper = parseWrapper(value);
  if (wrapper !== null) return [wrapper];
  const raw = parseRawProject(value, fileName);
  return raw !== null ? [raw] : [];
}

function claimImportId(entry: ImportableProject, claimed: Set<string>): ImportableProject {
  if (!claimed.has(entry.id)) {
    claimed.add(entry.id);
    return entry;
  }
  if (!entry.id.startsWith("imported-")) {
    // Re-importing a named wrapper intentionally replaces the same id + href entry.
    return entry;
  }
  let stamp = Date.now();
  while (claimed.has(`imported-${stamp}`)) stamp += 1;
  const id = `imported-${stamp}`;
  claimed.add(id);
  return { ...entry, id };
}

function downloadJson(fileName: string, value: unknown): boolean {
  try {
    const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<RecentProject[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [autosave, setAutosave] = useState(true);
  const [status, setStatus] = useState(LOADING_STATUS);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback((): RecentProject[] => {
    const next = readRecentProjects();
    setProjects(next);
    setAutosave(readSettings().autosave);
    setLoaded(true);
    setStatus((current) => (current === LOADING_STATUS ? IDLE_STATUS : current));
    return next;
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const onStorage = (event: StorageEvent): void => {
      if (
        event.key === RECENT_STORAGE_KEY ||
        event.key === SETTINGS_STORAGE_KEY ||
        event.key === null
      ) {
        refresh();
      }
    };
    const onFocus = (): void => { refresh(); };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  useEffect(() => {
    if (renameId === null) return;
    renameInputRef.current?.focus();
    renameInputRef.current?.select();
  }, [renameId]);

  const orderedProjects = useMemo(
    () =>
      [...projects].sort((a, b) => {
        const aTime = Number.isFinite(a.ts) ? a.ts : 0;
        const bTime = Number.isFinite(b.ts) ? b.ts : 0;
        return bTime - aTime;
      }),
    [projects],
  );

  const openProject = useCallback((project: RecentProject): boolean => {
    if (!isSafeHref(project.href)) {
      setStatus("This entry has an unsafe workspace path and cannot be opened.");
      return false;
    }
    if (project.restorable === true && project.data !== undefined) {
      queuePendingProject(project);
    }
    setStatus(`Opening ${project.name} in ${WORKSPACE_LABELS[project.href] ?? project.href}.`);
    router.push(project.href);
    return true;
  }, [router]);

  const startRename = (project: RecentProject): void => {
    setRenameId(project.id);
    setRenameValue(project.name);
    setConfirmId(null);
    setStatus(`Editing the name for ${project.name}.`);
  };

  const cancelRename = (project: RecentProject): void => {
    setRenameValue(project.name);
    setRenameId(null);
    setStatus(`Name change cancelled for ${project.name}.`);
  };

  const saveRename = (project: RecentProject): boolean => {
    const clean = renameValue.trim().slice(0, 120);
    if (clean.length === 0) {
      setStatus("A project name cannot be empty.");
      renameInputRef.current?.focus();
      return false;
    }
    if (clean === project.name) {
      setRenameId(null);
      setStatus("Name unchanged.");
      return true;
    }
    renameRecentProject(project.id, clean);
    setProjects((current) =>
      current.map((item) => (item.id === project.id ? { ...item, name: clean } : item)),
    );
    setRenameId(null);
    setStatus(`Renamed project to ${clean}.`);
    return true;
  };

  const onRenameKeyDown = (
    event: ReactKeyboardEvent<HTMLInputElement>,
    project: RecentProject,
  ): void => {
    if (event.key === "Enter") {
      event.preventDefault();
      saveRename(project);
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelRename(project);
    }
  };

  const beginDelete = (project: RecentProject): void => {
    setConfirmId(project.id);
    setRenameId(null);
    setStatus(`Remove ${project.name}? Choose Confirm to delete it.`);
  };

  const cancelDelete = (): void => {
    setConfirmId(null);
    setStatus("Removal cancelled.");
  };

  const confirmDelete = (project: RecentProject): boolean => {
    removeRecentProject(project.id);
    setProjects((current) => current.filter((item) => item.id !== project.id));
    setConfirmId(null);
    if (renameId === project.id) setRenameId(null);
    setStatus(`Removed ${project.name}.`);
    return true;
  };

  const clearAll = (): boolean => {
    const count = projects.length;
    clearRecentProjects();
    setProjects([]);
    setRenameId(null);
    setConfirmId(null);
    setStatus(count > 0 ? `Cleared ${projectCount(count)}.` : "The project library is already empty.");
    return true;
  };

  const exportOne = (project: RecentProject): boolean => {
    const ok = downloadJson(`${safeFileName(project.name)}.json`, project);
    setStatus(ok ? `Exported ${project.name} as JSON.` : "Could not create the export file.");
    return ok;
  };

  const exportAll = (): boolean => {
    const ok = downloadJson("wicked-studio-projects.json", projects);
    setStatus(
      ok ? `Exported ${projectCount(projects.length)} as JSON.` : "Could not create the export file.",
    );
    return ok;
  };

  const importFiles = async (event: ChangeEvent<HTMLInputElement>): Promise<boolean> => {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length === 0) {
      setStatus("Choose a .json or .wickedproject file to import.");
      return false;
    }

    const settings = readSettings();
    setAutosave(settings.autosave);

    const entries: ImportableProject[] = [];
    const failures: string[] = [];
    for (const file of files) {
      try {
        const value: unknown = JSON.parse(await file.text());
        const parsed = parseImportValue(value, file.name);
        if (parsed.length === 0) {
          failures.push(`${file.name}: not a Wicked Studio project`);
          continue;
        }
        entries.push(...parsed);
      } catch {
        failures.push(`${file.name}: invalid JSON`);
      }
    }

    const failureText =
      failures.length > 0
        ? ` Skipped: ${failures.join("; ")}.`
        : " None of the selected files were recognized.";

    if (entries.length === 0) {
      setStatus(`No projects imported.${failureText}`);
      return false;
    }

    if (!settings.autosave) {
      setStatus(
        `Autosave is off in Settings, so ${projectCount(entries.length)} could not be remembered here. Turn it on and import again.${failureText}`,
      );
      return false;
    }

    const claimed = new Set(readRecentProjects().map((item) => item.id));
    const submitted: ImportableProject[] = [];
    let restored = 0;
    for (const entry of entries) {
      const safeEntry = claimImportId(entry, claimed);
      submitted.push(safeEntry);
      const saved = addRecentProject(safeEntry);
      if (saved.restorable === true && saved.data !== undefined) restored += 1;
    }

    const stored = readRecentProjects();
    const storedKeys = new Set(stored.map((item) => `${item.id}\u0000${item.href}`));
    const storedCount = submitted.filter((entry) =>
      storedKeys.has(`${entry.id}\u0000${entry.href}`),
    ).length;
    setProjects(stored);

    if (storedCount === 0) {
      setStatus(
        `Could not save ${projectCount(submitted.length)} in this browser. Storage may be full or blocked.${failureText}`,
      );
      return false;
    }

    const detail =
      restored === storedCount
        ? "with saved project data."
        : `${restored} restorable, ${storedCount - restored} navigation-only.`;
    setStatus(`Imported ${projectCount(storedCount)} (${detail})${failureText}`);
    return true;
  };

  return (
    <AppShell
      title="PROJECT LIBRARY"
      className="projects-shell"
      badge={
        <>
          <span className="projects-badge">{projectCount(projects.length)}</span>
          <span className="projects-badge projects-badge--mode">
            {autosave ? "Autosave on" : "Autosave off"}
          </span>
        </>
      }
      footer={
        <span>
          Wicked Studio project entries stay in this browser. Export them to move or back them up.
        </span>
      }
    >
      <section className="projects-hero" aria-labelledby="projects-title">
        <p className="eyebrow">PROJECT LIBRARY</p>
        <h1 id="projects-title">
          Your saved <em>projects</em>
        </h1>
        <p>
          Open a project in its workspace, rename or remove an entry, or move projects between
          devices with JSON exports and imports.
        </p>
      </section>

      <div className="projects-toolbar" role="group" aria-label="Project library actions">
        <label className="projects-file-label" htmlFor="projects-import">
          <input
            id="projects-import"
            className="projects-file-input"
            type="file"
            accept=".json,.wickedproject"
            multiple
            onChange={(event) => { void importFiles(event); }}
          />
          <span>Import projects</span>
        </label>
        {projects.length > 0 && (
          <>
            <button type="button" onClick={exportAll}>
              Export all
            </button>
            <button type="button" className="projects-btn-danger-quiet" onClick={clearAll}>
              Clear all
            </button>
          </>
        )}
      </div>

      <p className="projects-status" role="status" aria-live="polite" aria-atomic="true">
        {status}
      </p>

      {loaded && projects.length === 0 ? (
        <section className="projects-empty" aria-labelledby="projects-empty-title">
          <h2 id="projects-empty-title">No saved projects yet</h2>
          <p>Save a project in a workspace or import a portable file to see it here.</p>
          <div className="projects-empty-links">
            <Link href="/dashboard">Browse workspaces</Link>
            <Link href="/templates">Explore templates</Link>
          </div>
        </section>
      ) : (
        <ul className="projects-grid" aria-label="Saved projects">
          {orderedProjects.map((project, index) => {
            const isRenaming = renameId === project.id;
            const isConfirming = confirmId === project.id;
            const canRestore = project.restorable === true && project.data !== undefined;
            const headingId = `projects-name-${index}`;
            const inputId = `projects-rename-${index}`;

            return (
              <li key={`${project.id}-${project.href}`} className="projects-card">
                <article aria-label={`Project ${project.name}`}>
                  <div className="projects-card-top">
                    <div className="projects-title-area">
                      {isRenaming ? (
                        <div className="projects-rename">
                          <label className="projects-visually-hidden" htmlFor={inputId}>
                            Project name for {project.name}
                          </label>
                          <input
                            ref={renameInputRef}
                            id={inputId}
                            className="projects-rename-input ws-input"
                            value={renameValue}
                            maxLength={120}
                            onChange={(event) => setRenameValue(event.target.value)}
                            onKeyDown={(event) => onRenameKeyDown(event, project)}
                          />
                          <div className="projects-inline-actions">
                            <button
                              type="button"
                              className="primary"
                              onClick={() => saveRename(project)}
                              aria-label={`Save name for ${project.name}`}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => cancelRename(project)}
                              aria-label={`Cancel rename for ${project.name}`}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <h2 id={headingId} className="projects-name">
                            {project.name}
                          </h2>
                          <button
                            type="button"
                            className="projects-link-btn"
                            onClick={() => startRename(project)}
                            aria-label={`Rename ${project.name}`}
                          >
                            Rename
                          </button>
                        </>
                      )}
                    </div>
                    <span
                      className={`projects-tag${canRestore ? " projects-tag--restore" : ""}`}
                    >
                      {canRestore ? "Restorable" : "Navigation only"}
                    </span>
                  </div>

                  <p className="projects-restore-note">
                    {canRestore
                      ? "Saved project data will be restored when this entry opens."
                      : "Saved data is unavailable; this entry opens the workspace only."}
                  </p>

                  <dl className="projects-meta">
                    <div>
                      <dt>Type</dt>
                      <dd>{project.kind}</dd>
                    </div>
                    <div>
                      <dt>Saved</dt>
                      <dd>{formatSaved(project.ts)}</dd>
                    </div>
                    <div>
                      <dt>Target workspace path</dt>
                      <dd>
                        <code>{project.href}</code>
                        <small>{WORKSPACE_LABELS[project.href] ?? "Workspace"}</small>
                      </dd>
                    </div>
                  </dl>

                  <div
                    className="projects-card-actions"
                    role="group"
                    aria-label={`Actions for ${project.name}`}
                  >
                    <button
                      type="button"
                      className="primary"
                      onClick={() => openProject(project)}
                      aria-label={`Open ${project.name}`}
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => exportOne(project)}
                      aria-label={`Export ${project.name} as JSON`}
                    >
                      Export
                    </button>
                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          className="projects-btn-danger"
                          onClick={() => confirmDelete(project)}
                          aria-label={`Confirm removal of ${project.name}`}
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={cancelDelete}
                          aria-label={`Cancel removal of ${project.name}`}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="projects-btn-danger-quiet"
                        onClick={() => beginDelete(project)}
                        aria-label={`Delete ${project.name}`}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </AppShell>
  );
}
