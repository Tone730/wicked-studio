import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Image Converter",
  description:
    "Convert, resize and reframe PNG, JPEG, WebP and GIF images locally in your browser with canvas-based controls.",
};

export default function ConvertLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
