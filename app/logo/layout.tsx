import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Logo Studio",
  description: "Create simple logo marks locally with shapes, guides, and SVG/PNG export.",
};

export default function LogoLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
