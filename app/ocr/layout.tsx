import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "OCR Workspace",
  description: "Extract text from images and PDFs using Tesseract.js WASM. Multi-language, preprocessing, batch processing, searchable PDF output, project save/open. All local, no uploads.",
};

export default function OCRLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}