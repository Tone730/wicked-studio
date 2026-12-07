import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Palette Studio",
  description: "Create color palettes and gradients locally with harmony tools, contrast checks, and exports.",
};

export default function PaletteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
