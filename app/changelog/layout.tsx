import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Changelog",
  description: "Human-readable release notes for Wicked Studio Creator Edition v0.2.x.",
};

export default function ChangelogLayout({ children }: { children: React.ReactNode }) {
  return children;
}
