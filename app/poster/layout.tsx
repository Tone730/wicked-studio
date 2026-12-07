import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Poster Studio",
  description: "Design social cards and posters locally with layers, presets, and PNG export.",
};

export default function PosterLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
