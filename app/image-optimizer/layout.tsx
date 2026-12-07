import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Image Optimizer",
  description:
    "Advanced image optimization workspace: multi-format compression, responsive image generation, batch processing, and project persistence — all running locally in your browser.",
};

export default function ImageOptimizerLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}