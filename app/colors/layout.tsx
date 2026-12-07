import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Color Tools",
  description: "Contrast checker, color blindness simulator, palette extractor, and gradient builder — all local, no API keys.",
};

export default function ColorsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}