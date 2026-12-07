import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ASCII Studio",
  description: "Convert images and video into editable ASCII art locally in your browser.",
};

export default function AsciiLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
