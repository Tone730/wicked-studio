import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Typography Studio",
  description: "Compose poster, title card, caption, badge and quote typography, then export SVG or PNG locally.",
};

export default function TypographyLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
