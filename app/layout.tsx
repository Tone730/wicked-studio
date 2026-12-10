import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider } from "../components/ThemeProvider";
import { ToastProvider } from "../components/ToastProvider";
import PwaRegister from "../components/PwaRegister";

export const metadata: Metadata = {
  title: {
    default: "Wicked Studio Creator Edition",
    template: "%s | Wicked Studio",
  },
  description: "A private, browser-based creative workspace for GIFs, ASCII art, timelines, compositing, pixel art, typography, textures, sound design, sprite sheets, color tools, batch processing, fonts, asset browser, AI playground, image optimization, OCR, procedural patterns, visual effects, glyph eyes, animated glyph images, keyless open data, ASCII 3D rendering, Mermaid diagrams, video-to-ASCII, procedural creatures and local project management.",
  applicationName: "Wicked Studio Creator Edition",
  keywords: ["GIF creator", "ASCII art", "image to ASCII", "video to ASCII", "video to GIF", "video timeline editor", "design studio", "pixel art", "sprite sheets", "motion graphics", "texture generator", "sound design", "sprite sheet studio", "color tools", "batch processor", "font viewer", "asset browser", "AI playground", "image optimizer", "OCR", "pattern generator", "visual effects", "image converter", "project library", "local creative studio"],
  icons: { icon: "/icon.svg" },
  openGraph: {
    type: "website",
    siteName: "Wicked Studio",
    title: "Wicked Studio Creator Edition",
    description: "Create, edit and export creative assets in one responsive workspace.",
  },
  twitter: {
    card: "summary",
    title: "Wicked Studio Creator Edition",
    description: "A browser-based creative workspace.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b0911",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <ToastProvider>
            <PwaRegister />
            {children}
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}