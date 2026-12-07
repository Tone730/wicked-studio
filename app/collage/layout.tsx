import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Collage Studio",
  description: "Build image collages locally with adjustable grids, crop controls, and PNG export.",
};

export default function CollageLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
