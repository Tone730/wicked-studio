import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Video to ASCII",
  description: "Convert any video to live ASCII art in the browser with loop points, colour modes, frame capture and WebM export.",
};

export default function VideoAsciiLayout({ children }: { children: React.ReactNode }) {
  return children;
}
