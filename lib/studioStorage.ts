export const THEME_KEY = "wicked-theme";
export const SETTINGS_KEY = "wicked-settings";
export const RECENT_KEY = "wicked-recent-projects";
export const ONBOARDING_KEY = "wicked-onboarding";
export const ONBOARDING_EVENT = "wicked:onboarding";
export const PENDING_PROJECT_KEY = "wicked-pending-project";
export const RECENT_PROJECT_EVENT = "wicked:recent-project";

const MAX_RECENT_BYTES = 1_500_000;
// A queued restore is only meant for the navigation that immediately follows a
// Recent-menu click. Anything older than this is stale and must not be applied.
const MAX_PENDING_AGE_MS = 2 * 60 * 1000;

export type ThemeMode = "dark" | "light" | "neon";
export type AppSettings = {
  reducedMotion: boolean;
  autosave: boolean;
};

export type RecentProject = {
  id: string;
  name: string;
  href: string;
  kind: string;
  ts: number;
  restorable: boolean;
  data?: unknown;
};

export const DEFAULT_SETTINGS: AppSettings = {
  reducedMotion: false,
  autosave: true,
};

function utf8Bytes(value: string) {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(value).length;
  return value.length;
}

function safeHref(href: string) {
  return /^\/[A-Za-z0-9\-/_?=&%#]*$/.test(href) && !href.startsWith("//") && !href.includes("\\");
}

function isRecentProject(value: unknown): value is RecentProject {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<RecentProject>;
  return (
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    typeof item.href === "string" &&
    safeHref(item.href) &&
    typeof item.kind === "string" &&
    typeof item.ts === "number" &&
    Number.isFinite(item.ts) &&
    typeof item.restorable === "boolean" &&
    (!item.restorable || item.data !== undefined)
  );
}

export function readSettings(): AppSettings {
  const stored = readStorage<Partial<AppSettings>>(SETTINGS_KEY, {});
  return {
    reducedMotion: typeof stored?.reducedMotion === "boolean" ? stored.reducedMotion : DEFAULT_SETTINGS.reducedMotion,
    autosave: typeof stored?.autosave === "boolean" ? stored.autosave : DEFAULT_SETTINGS.autosave,
  };
}

export function readStorage<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeStorage<T>(key: string, value: T): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Read only well-formed recent entries. Corrupted storage must never crash a page. */
export function readRecentProjects(): RecentProject[] {
  const stored = readStorage<unknown>(RECENT_KEY, []);
  if (!Array.isArray(stored)) return [];
  return stored.filter(isRecentProject).slice(0, 8);
}

export function clearRecentProjects() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(RECENT_KEY);
  } catch {
    /* ignore */
  }
  clearPendingProject();
  announceRecentProject();
}

/** Remove one entry from the Recent list. Invalid or stale ids are harmless. */
export function removeRecentProject(id: string) {
  if (typeof window === "undefined" || !id) return;
  const next = readRecentProjects().filter((project) => project.id !== id);
  try {
    if (next.length > 0) window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    else window.localStorage.removeItem(RECENT_KEY);
  } catch {
    /* ignore */
  }
  announceRecentProject();
}

/** Rename a Recent entry without touching its stored project payload. */
export function renameRecentProject(id: string, name: string) {
  const clean = typeof name === "string" ? name.trim().slice(0, 120) : "";
  if (typeof window === "undefined" || !id || !clean) return;
  const next = readRecentProjects().map((project) =>
    project.id === id ? { ...project, name: clean } : project,
  );
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  announceRecentProject();
}

/** Map a portable project file's format marker to the workspace that can open it. */
export function inferProjectHref(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const record = data as Record<string, unknown>;
  const format = typeof record.format === "string" ? record.format : "";
  const byFormat: Record<string, string> = {
    "wicked-ascii-project": "/ascii",
    "wicked-timeline-project": "/timeline",
    "wicked-design-project": "/design",
    "wicked-gif-project": "/",
    "wicked-video-project": "/",
    "wicked-pixel-project": "/pixel",
    "wicked-typography-project": "/typography",
    "wicked-texture-project": "/texture",
    "wicked-sound-project": "/sound",
    "wicked-collage-project": "/collage",
    "wicked-poster-project": "/poster",
    "wicked-palette-project": "/palette",
    "wicked-logo-project": "/logo",
    "wicked-qr-project": "/qr",
    "wicked-wallpaper-project": "/wallpaper",
    "wicked-convert-project": "/convert",
    "wicked-imgopt-project": "/image-optimizer",
    "wicked-ocr-project": "/ocr",
    "wicked-patterns-project": "/patterns",
    "wicked-effects-project": "/effects",
    "wicked-eye-project": "/eye-lab",
    "wicked-glyph-project": "/glyph-lab",
    "wicked-open-data-project": "/open-data",
    "wicked-ascii-3d-project": "/ascii-3d",
    "wicked-mermaid-ascii-project": "/mermaid-ascii",
    "wicked-video-ascii-project": "/video-ascii",
    "wicked-creature-project": "/creature-lab",
  };
  if (byFormat[format]) return byFormat[format];
  if (record.app === "Wicked ASCII") return "/ascii";
  return null;
}

export function clearPendingProject() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(PENDING_PROJECT_KEY);
  } catch {
    /* ignore */
  }
}

export function addRecentProject(
  project: Omit<RecentProject, "ts" | "restorable"> & { data?: unknown },
): RecentProject {
  let data: unknown;
  let restorable = false;
  if (!readSettings().autosave) {
    clearRecentProjects();
    return { ...project, data: undefined, restorable: false, ts: Date.now() };
  }
  if (project.data !== undefined) {
    try {
      const serialized = JSON.stringify(project.data);
      if (serialized && utf8Bytes(serialized) <= MAX_RECENT_BYTES) {
        data = project.data;
        restorable = true;
      }
    } catch {
      /* metadata-only fallback */
    }
  }

  const item: RecentProject = { ...project, data, restorable, ts: Date.now() };
  const prev = readRecentProjects();
  const next = [
    item,
    ...prev.filter((x) => !(x.id === item.id && x.href === item.href)),
  ].slice(0, 8);

  let saved = item;
  for (let count = next.length; count > 0; count -= 1) {
    const batch = next.slice(0, count);
    if (writeStorage(RECENT_KEY, batch)) {
      saved = batch[0];
      break;
    }
    // If quota is tight, keep the most recent payloads and demote older ones
    // to navigation-only entries instead of dropping the whole list.
    const slim = batch.map((entry, index) =>
      index === 0 ? entry : { ...entry, data: undefined, restorable: false },
    );
    if (writeStorage(RECENT_KEY, slim)) {
      saved = slim[0];
      break;
    }
  }
  announceRecentProject();
  return saved;
}

export function queuePendingProject(project: RecentProject) {
  if (
    typeof window === "undefined" ||
    !readSettings().autosave ||
    !project.restorable ||
    project.data === undefined
  ) {
    return;
  }
  try {
    window.sessionStorage.setItem(
      PENDING_PROJECT_KEY,
      JSON.stringify({ ...project, ts: Date.now() } satisfies RecentProject),
    );
  } catch {
    /* ignore */
  }
}

export function announceRecentProject() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(RECENT_PROJECT_EVENT));
}

export function consumePendingProject(expectedHref?: string): RecentProject | null {
  if (typeof window === "undefined") return null;
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(PENDING_PROJECT_KEY);
    window.sessionStorage.removeItem(PENDING_PROJECT_KEY);
    if (!raw) return null;
    const item = JSON.parse(raw) as RecentProject;
    if (!isRecentProject(item) || !item.restorable || item.data === undefined) return null;
    if (Date.now() - item.ts > MAX_PENDING_AGE_MS) return null;
    if (expectedHref && item.href !== expectedHref) return null;
    return item;
  } catch {
    // A malformed payload should never be retried on a later mount.
    if (raw) {
      try {
        window.sessionStorage.removeItem(PENDING_PROJECT_KEY);
      } catch {
        /* ignore */
      }
    }
    return null;
  }
}
