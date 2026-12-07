import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Effects Lab",
  description: "Fourteen interactive visual effects and animations inspired by ReactDrops — liquid glass, topographic flow, shape physics, fractal shards and more.",
};

export default function EffectsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
