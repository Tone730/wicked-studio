import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Offline",
  description: "What still works offline in Wicked Studio, and how to retry the page you were opening.",
};

export default function OfflineLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
