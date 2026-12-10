import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Mermaid to ASCII",
  description: "Convert Mermaid flowchart and sequence diagram source into ASCII / Unicode box-drawing art entirely in the browser.",
};

export default function MermaidAsciiLayout({ children }: { children: React.ReactNode }) {
  return children;
}
