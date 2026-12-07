import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "AI Playground",
  description: "Local-first AI workspace: Ollama LLMs, Transformers.js in-browser models, embeddings, image classification, and project persistence. No API keys required.",
};

export default function AIPlaygroundLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}