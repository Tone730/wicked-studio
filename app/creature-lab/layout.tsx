import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Creature Lab",
  description: "Procedural ASCII creatures — animated 3D spider rendered locally with a depth buffer, lighting and mouse tracking.",
};

export default function CreatureLabLayout({ children }: { children: React.ReactNode }) {
  return children;
}
