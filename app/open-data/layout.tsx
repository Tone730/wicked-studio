import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Open Data Studio",
  description: "Browse keyless public APIs — Wikimedia, NASA, Open Library, Hugging Face, GitHub, Wikipedia and Open-Meteo — and send results into the studio.",
};

export default function OpenDataLayout({ children }: { children: React.ReactNode }) {
  return children;
}
