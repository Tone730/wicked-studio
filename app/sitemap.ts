import type { MetadataRoute } from "next";

const base = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");

const paths = [
  "/",
  "/dashboard",
  "/ascii",
  "/timeline",
  "/design",
  "/pixel",
  "/typography",
  "/texture",
  "/sound",
  "/collage",
  "/poster",
  "/palette",
  "/logo",
  "/qr",
  "/wallpaper",
  "/convert",
  "/projects",
  "/sprites",
  "/colors",
  "/batch",
  "/fonts",
  "/assets",
  "/ai-playground",
  "/image-optimizer",
  "/ocr",
  "/patterns",
  "/effects",
  "/eye-lab",
  "/glyph-lab",
  "/cli",
  "/open-data",
  "/ascii-3d",
  "/mermaid-ascii",
  "/video-ascii",
  "/creature-lab",
  "/templates",
  "/help",
  "/changelog",
  "/offline",
] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  return paths.map((path) => ({
    url: `${base}${path}`,
    lastModified: new Date(),
    changeFrequency: "weekly",
    priority: path === "/" ? 1 : path === "/dashboard" ? 0.9 : 0.7,
  }));
}
