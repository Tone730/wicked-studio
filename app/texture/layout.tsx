import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Texture Studio",
  description: "Generate gradients, patterns, grain and noise textures and export PNG files locally.",
};

export default function TextureLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
