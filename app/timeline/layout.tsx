import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Multi-Track Timeline",
  description: "Arrange video, image, text and audio clips on a timeline and export WebM locally.",
};

export default function TimelineLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
