import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Eye Studio",
  description: "Procedural glyph-rendered animated eyes with iris shaders, blinking, gaze tracking, embers and bloom — generated locally on Canvas.",
};

export default function EyeLabLayout({ children }: { children: React.ReactNode }) {
  return children;
}
