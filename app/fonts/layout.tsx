import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Font Viewer",
  description: "Load, preview, pair, and export local font files entirely in your browser. No server required.",
  openGraph: {
    type: "website",
    siteName: "Wicked Studio",
    title: "Font Viewer",
    description: "Load, preview, pair, and export local font files entirely in your browser.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b0911",
};

export default function FontsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <>{children}</>;
}