import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Studio Dashboard",
  description: "Pick a creative workspace: GIF, ASCII, timeline, design, pixel, typography, texture or sound.",
};

export default function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
