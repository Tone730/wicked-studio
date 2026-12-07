import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Help & Shortcuts",
  description: "Keyboard shortcuts, command palette tips, local-first privacy notes and troubleshooting for Wicked Studio.",
};

export default function HelpLayout({ children }: { children: React.ReactNode }) {
  return children;
}
