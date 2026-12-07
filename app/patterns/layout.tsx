import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Pattern Lab",
  description: "Generate 16 procedural patterns — ASCII, Bayer dither, halftone, hex, LEGO, weave, plaid, brick, cellular, mosaic and more — locally in your browser.",
};

export default function PatternLabLayout({ children }: { children: React.ReactNode }) {
  return children;
}
