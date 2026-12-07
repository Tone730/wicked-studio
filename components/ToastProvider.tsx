"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

type ToastKind = "info" | "success" | "error";
type Toast = { id: string; message: string; kind: ToastKind; exiting?: boolean };
type ToastCtx = { notify: (message: string, kind?: ToastKind) => void };
const ToastContext = createContext<ToastCtx | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef(new Map<string, number>());
  const exitingTimers = useRef(new Map<string, number>());
  useEffect(() => () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current.clear();
    exitingTimers.current.forEach((timer) => window.clearTimeout(timer));
    exitingTimers.current.clear();
  }, []);
  const notify = useCallback((message: string, kind: ToastKind = "info") => {
    const id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `toast-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setToasts((v) => [...v.slice(-3), { id, message, kind }]);
    const timer = window.setTimeout(() => {
      setToasts((v) => v.map((t) => t.id === id ? { ...t, exiting: true } : t));
      timers.current.delete(id);
      // Wait for exit animation before removing from DOM
      const exitTimer = window.setTimeout(() => {
        setToasts((v) => v.filter((t) => t.id !== id));
        exitingTimers.current.delete(id);
      }, 200); // matches toastExit animation duration
      exitingTimers.current.set(id, exitTimer);
    }, 3200);
    timers.current.set(id, timer);
  }, []);
  const value = useMemo(() => ({ notify }), [notify]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="ws-toast-viewport" aria-live="polite" aria-atomic="true">
        {toasts.map((t) => (
          <div key={t.id} className={`ws-toast ws-toast-${t.kind} ${t.exiting ? "exiting" : ""}`} role={t.kind === "error" ? "alert" : "status"} aria-live={t.kind === "error" ? "assertive" : "polite"}>{t.message}</div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}
