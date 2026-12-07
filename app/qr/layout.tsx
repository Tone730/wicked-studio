import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "QR Studio",
  description: "Generate scannable QR codes locally with adjustable error correction, centered logos, and PNG/SVG export.",
};

export default function QrLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
