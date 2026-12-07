import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sound Design Studio",
  description: "Trim audio, control fades and playback rate, and export WAV files in your browser.",
};

export default function SoundLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
