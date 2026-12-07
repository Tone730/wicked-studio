import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Starter Templates",
  description: "Curated starting points for posters, ASCII presets, pixel sprites, timelines, palettes and wallpapers in Wicked Studio.",
};

export default function TemplatesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
