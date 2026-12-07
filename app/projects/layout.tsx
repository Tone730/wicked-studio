import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Wicked Studio Project Library",
  description: "Open, rename, restore, export and import saved Wicked Studio projects in this browser.",
};

export default function ProjectsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
