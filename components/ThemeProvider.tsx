"use client";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { THEME_KEY, type ThemeMode, readStorage, writeStorage } from "../lib/studioStorage";

type ThemeCtx = { theme: ThemeMode; setTheme: (t: ThemeMode) => void; cycleTheme: () => void };
const ThemeContext = createContext<ThemeCtx | null>(null);
const THEMES: ThemeMode[] = ["dark", "light", "neon"];

// Apply the stored theme as soon as this client module loads to minimise the
// light/dark flash before React hydrates (layout markup is outside this scope).
if (typeof window !== "undefined" && typeof document !== "undefined") {
  const stored = readStorage<ThemeMode>(THEME_KEY, "dark");
  document.documentElement.dataset.theme = THEMES.includes(stored) ? stored : "dark";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("dark");
  useEffect(() => {
    const stored = readStorage<ThemeMode>(THEME_KEY, "dark");
    const next = THEMES.includes(stored) ? stored : "dark";
    setThemeState(next);
    document.documentElement.dataset.theme = next;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_KEY) return;
      const incoming = e.newValue as ThemeMode | null;
      const value = incoming && THEMES.includes(incoming) ? incoming : "dark";
      setThemeState(value);
      document.documentElement.dataset.theme = value;
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const setTheme = (t: ThemeMode) => {
    setThemeState(t);
    document.documentElement.dataset.theme = t;
    writeStorage(THEME_KEY, t);
  };
  const cycleTheme = () => setTheme(THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]);
  const value = useMemo(() => ({ theme, setTheme, cycleTheme }), [theme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
