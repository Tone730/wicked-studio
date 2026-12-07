import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Glyph Motion Studio",
  description: "Turn any image or camera feed into animated glyph art with motion effects, dithering, bloom, WebM recording and local project files.",
};

export default function GlyphLabLayout({ children }: { children: React.ReactNode }) {
  return children;
}
