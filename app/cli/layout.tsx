import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Wicked Studio CLI",
  description: "Local Python companion for batch ASCII rendering, animated GIF/WebP export and folder watching.",
};

export default function CliLayout({ children }: { children: React.ReactNode }) {
  return children;
}
