import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Design & Compositing",
  description: "Build layered SVG compositions, import images and export PNG artwork locally.",
};

export default function DesignLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
