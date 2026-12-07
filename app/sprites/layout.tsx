import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sprite Sheet Studio",
  description: "Build sprite sheets from frames or extract frames from sprite sheets locally with Canvas.",
};

export default function SpritesLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}