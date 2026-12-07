import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Wallpaper Studio",
  description: "Compose wallpapers locally with gradients, shapes, image tint, text overlay, and PNG export.",
};

export default function WallpaperLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
