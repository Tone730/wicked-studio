import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ASCII 3D Renderer",
  description: "Animated 3D shapes rendered entirely as ASCII characters, with rotation, lighting, character ramps and video export.",
};

export default function Ascii3DLayout({ children }: { children: React.ReactNode }) {
  return children;
}
