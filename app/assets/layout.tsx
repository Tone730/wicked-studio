import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Asset Browser",
  description: "Browse and import free images from Unsplash Source, Lorem Picsum, local files, and saved assets. No API keys required.",
};

export default function AssetsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}