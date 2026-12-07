"use client";
import { useEffect, useState } from "react";
import { ONBOARDING_EVENT, ONBOARDING_KEY, readStorage, writeStorage } from "../lib/studioStorage";

type Item = { id: string; label: string; done: boolean };
const DEFAULT: Item[] = [
  { id: "open", label: "Open a workspace", done: false },
  { id: "export", label: "Export a creation", done: false },
  { id: "save", label: "Save a project", done: false },
  { id: "palette", label: "Try the command palette (Ctrl/Cmd+K)", done: false },
];

function readItems(): Item[] {
  const stored: unknown = readStorage<unknown>(ONBOARDING_KEY, DEFAULT);
  const rows: unknown[] = Array.isArray(stored) ? stored : [];
  return DEFAULT.map((item) => {
    const row = rows.find((entry): entry is Partial<Item> =>
      !!entry && typeof entry === "object" && (entry as Partial<Item>).id === item.id);
    return { ...item, done: row?.done === true };
  });
}

export function markOnboarding(id: string) {
  if (typeof window === "undefined") return;
  const items = readItems().map((i) => i.id === id ? { ...i, done: true } : i);
  writeStorage(ONBOARDING_KEY, items);
  window.dispatchEvent(new Event(ONBOARDING_EVENT));
}

export default function OnboardingChecklist() {
  const [items, setItems] = useState<Item[]>(DEFAULT);
  useEffect(() => {
    const refresh = () => setItems(readItems());
    refresh();
    window.addEventListener(ONBOARDING_EVENT, refresh);
    return () => window.removeEventListener(ONBOARDING_EVENT, refresh);
  }, []);
  const toggle = (id: string) => {
    const next = items.map((i) => i.id === id ? { ...i, done: !i.done } : i);
    setItems(next);
    writeStorage(ONBOARDING_KEY, next);
    window.dispatchEvent(new Event(ONBOARDING_EVENT));
  };
  const done = items.filter((i) => i.done).length;
  return (
    <section className="ws-onboarding" aria-label="Onboarding checklist">
      <div className="ws-onboarding-head"><strong>Getting started</strong><span className="ws-muted">{done}/{items.length} complete</span></div>
      <ul className="ws-onboarding-list">
        {items.map((i) => (
          <li key={i.id}>
            <label className="ws-check"><input type="checkbox" checked={i.done} onChange={() => toggle(i.id)} /><span>{i.label}</span></label>
          </li>
        ))}
      </ul>
    </section>
  );
}
