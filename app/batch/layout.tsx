import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Batch Processor",
  description: "Process multiple images through a customizable pipeline: resize, convert, rename, rotate, crop, watermark, and adjust. All local, no uploads.",
};

export default function BatchLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}