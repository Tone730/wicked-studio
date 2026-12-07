import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Pixel Art Studio",
  description: "Draw pixel art and sprite sheets on a crisp grid and export clean PNG assets.",
};

export default function PixelLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
