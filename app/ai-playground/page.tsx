"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import AppShell from "../../components/AppShell";
import { addRecentProject, queuePendingProject, inferProjectHref, type RecentProject } from "../../lib/studioStorage";
import { usePendingProject } from "../../lib/usePendingProject";
import { markOnboarding } from "../../components/OnboardingChecklist";
import "./ai-playground.css";

// ============================================================================
// Types
// ============================================================================

type TabId = "ollama" | "transformers" | "vision" | "embeddings" | "project";

type OllamaModel = { name: string; size: number; modified_at: string; digest: string; details?: { format: string; family: string; parameter_size: string; quantization_level: string } };

type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

type OllamaChatParams = { temperature: number; top_p: number; top_k: number; num_predict: number; repeat_penalty: number; seed: number };

type TransformersModel = { id: string; label: string; task: "text-generation" | "image-classification" | "image-to-text" | "feature-extraction"; size: string };

type VisionTask = "classification" | "captioning";

type EmbeddingResult = { embedding: number[]; text: string; model: string };

type AIProject = {
  format: "wicked-ai-project";
  version: 1;
  ts: number;
  chats: Array<{ model: string; messages: ChatMessage[]; params: OllamaChatParams; provider: "ollama" | "transformers" }>;
  embeddings: Array<{ text: string; embedding: number[]; model: string }>;
  visionResults: Array<{ imageName: string; task: VisionTask; results: Array<{ label: string; score: number }>; model: string }>;
  transformersChats: Array<{ model: string; prompt: string; output: string; params: Record<string, unknown> }>;
};

const DEFAULT_OLLAMA_PARAMS: OllamaChatParams = {
  temperature: 0.7,
  top_p: 0.9,
  top_k: 40,
  num_predict: 2048,
  repeat_penalty: 1.1,
  seed: -1,
};

const TRANSFORMERS_MODELS: TransformersModel[] = [
  { id: "Xenova/distilgpt2", label: "DistilGPT-2 (82M)", task: "text-generation", size: "~82M params" },
  { id: "Xenova/gpt2", label: "GPT-2 (124M)", task: "text-generation", size: "~124M params" },
  { id: "Xenova/tinyllama", label: "TinyLlama (1.1B)", task: "text-generation", size: "~1.1B params" },
  { id: "Xenova/vit-base-patch16-224", label: "ViT Base Patch16-224", task: "image-classification", size: "~86M params" },
  { id: "Xenova/git-base-coco", label: "GIT Base COCO", task: "image-to-text", size: "~139M params" },
  { id: "Xenova/all-MiniLM-L6-v2", label: "All-MiniLM-L6-v2", task: "feature-extraction", size: "~22M params" },
];

const VISION_MODELS: Record<VisionTask, TransformersModel> = {
  classification: TRANSFORMERS_MODELS.find((m) => m.id === "Xenova/vit-base-patch16-224")!,
  captioning: TRANSFORMERS_MODELS.find((m) => m.id === "Xenova/git-base-coco")!,
};

const TEXT_GEN_MODELS = TRANSFORMERS_MODELS.filter((m) => m.task === "text-generation");

const EMBEDDING_MODEL = TRANSFORMERS_MODELS.find((m) => m.task === "feature-extraction")!;

// ============================================================================
// Utility functions
// ============================================================================

function safeFileName(name: string): string {
  return name.normalize("NFKD").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "project";
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function formatTime(ts: number): string {
  if (!Number.isFinite(ts)) return "Unknown";
  return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(ts));
}

function downloadJson(fileName: string, value: unknown): boolean {
  try {
    const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return normA === 0 || normB === 0 ? 0 : dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// ============================================================================
// Main Component
// ============================================================================

export default function AIPlaygroundPage() {
  const [activeTab, setActiveTab] = useState<TabId>("ollama");
  const [statusText, setStatusText] = useState("AI Playground ready. Select a tab to begin.");
  const [statusLevel, setStatusLevel] = useState<"info" | "success" | "error" | "warning">("info");

  // --- Ollama state ---
  const [ollamaConnected, setOllamaConnected] = useState(false);
  const [ollamaModels, setOllamaModels] = useState<OllamaModel[]>([]);
  const [selectedOllamaModel, setSelectedOllamaModel] = useState<string>("");
  const [ollamaMessages, setOllamaMessages] = useState<ChatMessage[]>([
    { role: "system", content: "You are a helpful, concise AI assistant." },
  ]);
  const [ollamaInput, setOllamaInput] = useState("");
  const [ollamaStreaming, setOllamaStreaming] = useState(false);
  const [ollamaParams, setOllamaParams] = useState<OllamaChatParams>(DEFAULT_OLLAMA_PARAMS);
  const [ollamaSystemPrompt, setOllamaSystemPrompt] = useState("You are a helpful, concise AI assistant.");
  const ollamaAbortRef = useRef<AbortController | null>(null);
  const ollamaMessagesEndRef = useRef<HTMLDivElement>(null);

  // --- Transformers.js state ---
  const [transformersLoaded, setTransformersLoaded] = useState(false);
  const [transformersModels, setTransformersModels] = useState<Map<string, unknown>>(new Map());
  const [selectedTransformersModel, setSelectedTransformersModel] = useState<string>(TEXT_GEN_MODELS[0].id);
  const [transformersPrompt, setTransformersPrompt] = useState("");
  const [transformersOutput, setTransformersOutput] = useState("");
  const [transformersGenerating, setTransformersGenerating] = useState(false);
  const [transformersParams, setTransformersParams] = useState({
    max_new_tokens: 256,
    temperature: 0.7,
    top_p: 0.9,
    repetition_penalty: 1.1,
  });
  const transformersPipelineRef = useRef<unknown>(null);
  const transformersAbortControllerRef = useRef<AbortController | null>(null);

  // --- Vision state ---
  const [visionTask, setVisionTask] = useState<VisionTask>("classification");
  const [visionImage, setVisionImage] = useState<File | null>(null);
  const [visionPreview, setVisionPreview] = useState<string | null>(null);
  const [visionResults, setVisionResults] = useState<Array<{ label: string; score: number }>>([]);
  const [visionProcessing, setVisionProcessing] = useState(false);
  const visionPipelineRef = useRef<unknown>(null);

  // --- Embeddings state ---
  const [embeddingText, setEmbeddingText] = useState("");
  const [embeddingCompareText, setEmbeddingCompareText] = useState("");
  const [embeddingResult, setEmbeddingResult] = useState<number[] | null>(null);
  const [embeddingCompareResult, setEmbeddingCompareResult] = useState<number[] | null>(null);
  const [embeddingSimilarity, setEmbeddingSimilarity] = useState<number | null>(null);
  const [embeddingComputing, setEmbeddingComputing] = useState(false);
  const embeddingPipelineRef = useRef<unknown>(null);

  // --- Project state ---
  const [projectStatus, setProjectStatus] = useState<{ text: string; level: "info" | "success" | "error" }>({ text: "Ready to save or load projects.", level: "info" });
  const [projectSaving, setProjectSaving] = useState(false);
  const [projectLoading, setProjectLoading] = useState(false);

  // --- Refs for dynamic imports ---
  const transformersModuleRef = useRef<Promise<{ pipeline: (task: string, modelId: string, options?: any) => Promise<any>; env: any }> | null>(null);

  // ============================================================================
  // Status helper
  // ============================================================================
  const setStatus = useCallback((text: string, level: "info" | "success" | "error" | "warning" = "info") => {
    setStatusText(text);
    setStatusLevel(level);
  }, []);

  // ============================================================================
  // Ollama functions
  // ============================================================================

  const checkOllama = useCallback(async () => {
    try {
      const res = await fetch("http://localhost:11434/api/tags", { signal: AbortSignal.timeout(3000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const models = (data.models ?? []) as OllamaModel[];
      setOllamaModels(models);
      setOllamaConnected(true);
      if (models.length > 0 && !selectedOllamaModel) {
        setSelectedOllamaModel(models[0].name);
      }
      setStatus(`Ollama connected. ${models.length} model${models.length === 1 ? "" : "s"} available.`, "success");
    } catch (e) {
      setOllamaConnected(false);
      setOllamaModels([]);
      setStatus("Ollama not running at http://localhost:11434. Start Ollama to use local LLMs.", "warning");
    }
  }, [selectedOllamaModel, setStatus]);

  useEffect(() => {
    checkOllama();
    const interval = setInterval(checkOllama, 10000);
    return () => clearInterval(interval);
  }, [checkOllama]);

  const sendOllamaChat = useCallback(async () => {
    if (!ollamaInput.trim() || !selectedOllamaModel || ollamaStreaming) return;

    const userMessage: ChatMessage = { role: "user", content: ollamaInput.trim() };
    const messagesWithUser = [...ollamaMessages, userMessage];
    setOllamaMessages(messagesWithUser);
    setOllamaInput("");
    setOllamaStreaming(true);

    ollamaAbortRef.current = new AbortController();
    let assistantContent = "";
    let assistantMessageIndex = messagesWithUser.length;

    try {
      const res = await fetch("http://localhost:11434/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: selectedOllamaModel,
          messages: messagesWithUser.map((m) => ({ role: m.role, content: m.content })),
          stream: true,
          options: {
            temperature: ollamaParams.temperature,
            top_p: ollamaParams.top_p,
            top_k: ollamaParams.top_k,
            num_predict: ollamaParams.num_predict,
            repeat_penalty: ollamaParams.repeat_penalty,
            seed: ollamaParams.seed === -1 ? undefined : ollamaParams.seed,
          },
        }),
        signal: ollamaAbortRef.current.signal,
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (!res.body) throw new Error("No response body");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n").filter((l) => l.trim());
        for (const line of lines) {
          try {
            const parsed = JSON.parse(line);
            if (parsed.message?.content) {
              assistantContent += parsed.message.content;
              setOllamaMessages((prev) => {
                const next = [...prev];
                if (next.length > assistantMessageIndex) {
                  next[assistantMessageIndex] = { role: "assistant", content: assistantContent };
                } else {
                  next.push({ role: "assistant", content: assistantContent });
                }
                return next;
              });
            }
            if (parsed.done) break;
          } catch {
            // Ignore parse errors for partial chunks
          }
        }
      }
      setStatus("Response complete.", "success");
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") {
        setStatus("Generation stopped.", "info");
      } else {
        setStatus(`Error: ${e instanceof Error ? e.message : String(e)}`, "error");
        // Remove partial assistant message on error
        setOllamaMessages((prev) => prev.slice(0, assistantMessageIndex));
      }
    } finally {
      setOllamaStreaming(false);
      ollamaAbortRef.current = null;
    }
  }, [ollamaInput, ollamaMessages, selectedOllamaModel, ollamaStreaming, ollamaParams, setStatus]);

  const stopOllamaChat = useCallback(() => {
    ollamaAbortRef.current?.abort();
  }, []);

  const regenerateOllamaMessage = useCallback((index: number) => {
    setOllamaMessages((prev) => {
      const next = [...prev];
      // Find the user message before this assistant message
      let userIndex = -1;
      for (let i = index - 1; i >= 0; i--) {
        if (next[i].role === "user") {
          userIndex = i;
          break;
        }
      }
      if (userIndex >= 0) {
        // Remove assistant message and everything after
        next.splice(index);
        // Re-send from the user message
        setTimeout(() => {
          const userMsg = next[userIndex];
          setOllamaMessages((curr) => [...curr, { role: "user", content: userMsg.content }]);
          // We'll need to trigger send again - for simplicity, just set input
          setOllamaInput(userMsg.content);
        }, 0);
      }
      return next;
    });
  }, []);

  const deleteOllamaMessage = useCallback((index: number) => {
    setOllamaMessages((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const copyOllamaMessage = useCallback((content: string) => {
    navigator.clipboard.writeText(content).then(() => setStatus("Copied to clipboard.", "success"));
  }, [setStatus]);

  const exportOllamaChat = useCallback((format: "json" | "markdown") => {
    const chatData = {
      model: selectedOllamaModel,
      messages: ollamaMessages.filter((m) => m.role !== "system"),
      systemPrompt: ollamaSystemPrompt,
      params: ollamaParams,
      exportedAt: new Date().toISOString(),
    };
    if (format === "json") {
      downloadJson(`ollama-chat-${Date.now()}.json`, chatData);
      setStatus("Chat exported as JSON.", "success");
    } else {
      let md = `# Ollama Chat Export\n\n**Model:** ${selectedOllamaModel}\n**System Prompt:** ${ollamaSystemPrompt}\n**Parameters:** ${JSON.stringify(ollamaParams, null, 2)}\n**Exported:** ${chatData.exportedAt}\n\n---\n\n`;
      for (const msg of ollamaMessages.filter((m) => m.role !== "system")) {
        md += `## ${msg.role === "user" ? "User" : "Assistant"}\n\n${msg.content}\n\n---\n\n`;
      }
      downloadJson(`ollama-chat-${Date.now()}.md`, md);
      setStatus("Chat exported as Markdown.", "success");
    }
  }, [selectedOllamaModel, ollamaMessages, ollamaSystemPrompt, ollamaParams, setStatus]);

  const clearOllamaChat = useCallback(() => {
    setOllamaMessages([{ role: "system", content: ollamaSystemPrompt }]);
    setStatus("Chat cleared.", "info");
  }, [ollamaSystemPrompt, setStatus]);

  // ============================================================================
  // Transformers.js functions
  // ============================================================================

  const loadTransformersModule = useCallback(async (): Promise<{ pipeline: (task: string, modelId: string, options?: any) => Promise<any>; env: any } | null> => {
    if (transformersModuleRef.current) return transformersModuleRef.current;
    try {
      // Runtime-only import so webpack does not require the optional package at build time.
    const load = new Function("return import('@huggingface/transformers')") as () => Promise<any>;
    transformersModuleRef.current = load().then((mod: any) => {
        // Configure to use IndexedDB cache and allow local models
        mod.env.allowLocalModels = true;
        mod.env.useBrowserCache = true;
        return mod as { pipeline: (task: string, modelId: string, options?: any) => Promise<any>; env: any };
      });
      return transformersModuleRef.current;
    } catch {
      setStatus("Transformers.js not installed. Run 'npm install @huggingface/transformers' to enable in-browser AI.", "warning");
      return null;
    }
  }, []);

  const loadTransformersModel = useCallback(async (modelId: string) => {
    if (transformersModels.has(modelId)) return transformersModels.get(modelId)!;

    setStatus(`Loading ${modelId}...`, "info");
    try {
      const mod = await loadTransformersModule();
      if (!mod) return null;
      const { pipeline } = mod;
      const modelInfo = TRANSFORMERS_MODELS.find((m) => m.id === modelId);
      const task = modelInfo?.task ?? "text-generation";
      const pipe = await pipeline(task, modelId, { progress_callback: (progress: { status: string; progress: number }) => {
        setStatus(`Loading ${modelId}: ${progress.status} ${Math.round(progress.progress * 100)}%`, "info");
      } });
      setTransformersModels((prev) => new Map(prev).set(modelId, pipe));
      setStatus(`${modelId} loaded and cached.`, "success");
      return pipe;
    } catch (e) {
      setStatus(`Failed to load ${modelId}: ${e instanceof Error ? e.message : String(e)}`, "error");
      throw e;
    }
  }, [transformersModels, loadTransformersModule, setStatus]);

  const generateTransformersText = useCallback(async () => {
    if (!transformersPrompt.trim() || transformersGenerating) return;

    setTransformersGenerating(true);
    setTransformersOutput("");
    // AbortSignal.timeout not available in all browsers; use manual timeout
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 120000);
    transformersAbortControllerRef.current = controller;

    try {
      const pipe = await loadTransformersModel(selectedTransformersModel);
      const output = await pipe(transformersPrompt, {
        max_new_tokens: transformersParams.max_new_tokens,
        temperature: transformersParams.temperature,
        top_p: transformersParams.top_p,
        repetition_penalty: transformersParams.repetition_penalty,
        do_sample: true,
      }, { signal: controller.signal });

      const generated = output[0]?.generated_text ?? "";
      setTransformersOutput(generated);
      setStatus("Generation complete.", "success");
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") {
        setStatus("Generation timed out.", "warning");
      } else {
        setStatus(`Error: ${e instanceof Error ? e.message : String(e)}`, "error");
      }
    } finally {
      if (timeoutId) window.clearTimeout(timeoutId);
      setTransformersGenerating(false);
      transformersAbortControllerRef.current = null;
    }
  }, [transformersPrompt, selectedTransformersModel, transformersGenerating, transformersParams, loadTransformersModel, setStatus]);

  const stopTransformersGeneration = useCallback(() => {
    const controller = transformersAbortControllerRef.current;
    if (controller) {
      controller.abort();
      transformersAbortControllerRef.current = null;
    }
    setTransformersGenerating(false);
  }, []);

  const copyTransformersOutput = useCallback(() => {
    navigator.clipboard.writeText(transformersOutput).then(() => setStatus("Copied to clipboard.", "success"));
  }, [transformersOutput, setStatus]);

  // ============================================================================
  // Vision functions
  // ============================================================================

  const handleVisionImageChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setStatus("Please select an image file.", "error");
      return;
    }
    setVisionImage(file);
    setVisionPreview(URL.createObjectURL(file));
    setVisionResults([]);
    setStatus("Image loaded. Click Analyze to process.", "info");
  }, [setStatus]);

  const handleVisionDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.currentTarget.classList.add("dragOver");
  }, []);

  const handleVisionDragLeave = useCallback((e: React.DragEvent) => {
    e.currentTarget.classList.remove("dragOver");
  }, []);

  const handleVisionDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.currentTarget.classList.remove("dragOver");
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith("image/")) {
      setVisionImage(file);
      setVisionPreview(URL.createObjectURL(file));
      setVisionResults([]);
      setStatus("Image loaded. Click Analyze to process.", "info");
    }
  }, [setStatus]);

  const loadVisionPipeline = useCallback(async () => {
    const model = VISION_MODELS[visionTask];
    if (visionPipelineRef.current) return visionPipelineRef.current;

    setStatus(`Loading ${model.label}...`, "info");
    try {
      const mod = await loadTransformersModule();
      if (!mod) return null;
      const { pipeline } = mod;
      const pipe = await pipeline(model.task, model.id, {
        progress_callback: (progress: { status: string; progress: number }) => {
          setStatus(`Loading ${model.label}: ${progress.status} ${Math.round(progress.progress * 100)}%`, "info");
        },
      });
      visionPipelineRef.current = pipe;
      setStatus(`${model.label} loaded.`, "success");
      return pipe;
    } catch (e) {
      setStatus(`Failed to load vision model: ${e instanceof Error ? e.message : String(e)}`, "error");
      throw e;
    }
  }, [visionTask, loadTransformersModule, setStatus]);

  const runVisionAnalysis = useCallback(async () => {
    if (!visionImage || visionProcessing) return;

    setVisionProcessing(true);
    setVisionResults([]);

    try {
      const pipe = await loadVisionPipeline();
      const imageUrl = visionPreview || URL.createObjectURL(visionImage);
      const results = await pipe(imageUrl);

      if (visionTask === "classification") {
        const top5 = (results as Array<{ label: string; score: number }>).slice(0, 5);
        setVisionResults(top5);
      } else {
        const caption = (results as Array<{ generated_text: string }>)[0]?.generated_text ?? "";
        setVisionResults([{ label: caption, score: 1 }]);
      }
      setStatus("Analysis complete.", "success");
    } catch (e) {
      setStatus(`Error: ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setVisionProcessing(false);
    }
  }, [visionImage, visionPreview, visionProcessing, visionTask, loadVisionPipeline, setStatus]);

  // ============================================================================
  // Embeddings functions
  // ============================================================================

  const loadEmbeddingPipeline = useCallback(async () => {
    if (embeddingPipelineRef.current) return embeddingPipelineRef.current;

    setStatus(`Loading ${EMBEDDING_MODEL.label}...`, "info");
    try {
      const mod = await loadTransformersModule();
      if (!mod) return null;
      const { pipeline } = mod;
      const pipe = await pipeline("feature-extraction", EMBEDDING_MODEL.id, {
        progress_callback: (progress: { status: string; progress: number }) => {
          setStatus(`Loading ${EMBEDDING_MODEL.label}: ${progress.status} ${Math.round(progress.progress * 100)}%`, "info");
        },
      });
      embeddingPipelineRef.current = pipe;
      setStatus(`${EMBEDDING_MODEL.label} loaded.`, "success");
      return pipe;
    } catch (e) {
      setStatus(`Failed to load embedding model: ${e instanceof Error ? e.message : String(e)}`, "error");
      throw e;
    }
  }, [loadTransformersModule, setStatus]);

  const computeEmbedding = useCallback(async (text: string): Promise<number[]> => {
    const pipe = await loadEmbeddingPipeline();
    const output = await pipe(text, { pooling: "mean", normalize: true });
    // output is a tensor, extract data
    return Array.from(output.data) as number[];
  }, [loadEmbeddingPipeline]);

  const runEmbedding = useCallback(async () => {
    if (!embeddingText.trim() || embeddingComputing) return;

    setEmbeddingComputing(true);
    setEmbeddingResult(null);
    setEmbeddingSimilarity(null);

    try {
      const emb = await computeEmbedding(embeddingText.trim());
      setEmbeddingResult(emb);

      if (embeddingCompareText.trim()) {
        const emb2 = await computeEmbedding(embeddingCompareText.trim());
        setEmbeddingCompareResult(emb2);
        const sim = cosineSimilarity(emb, emb2);
        setEmbeddingSimilarity(sim);
      }
      setStatus("Embedding computed.", "success");
    } catch (e) {
      setStatus(`Error: ${e instanceof Error ? e.message : String(e)}`, "error");
    } finally {
      setEmbeddingComputing(false);
    }
  }, [embeddingText, embeddingCompareText, embeddingComputing, computeEmbedding, setStatus]);

  const copyEmbedding = useCallback(() => {
    if (embeddingResult) {
      navigator.clipboard.writeText(JSON.stringify(embeddingResult)).then(() => setStatus("Embedding copied as JSON.", "success"));
    }
  }, [embeddingResult, setStatus]);

  // ============================================================================
  // Project Save/Load functions
  // ============================================================================

  const buildProjectData = useCallback((): AIProject => {
    return {
      format: "wicked-ai-project",
      version: 1,
      ts: Date.now(),
      chats: ollamaMessages.length > 1
        ? [{ model: selectedOllamaModel, messages: ollamaMessages.filter((m) => m.role !== "system"), params: ollamaParams, provider: "ollama" }]
        : [],
      embeddings: embeddingResult ? [{ text: embeddingText, embedding: embeddingResult, model: EMBEDDING_MODEL.id }] : [],
      visionResults: visionResults.length > 0
        ? [{ imageName: visionImage?.name ?? "image", task: visionTask, results: visionResults, model: VISION_MODELS[visionTask].id }]
        : [],
      transformersChats: transformersOutput
        ? [{ model: selectedTransformersModel, prompt: transformersPrompt, output: transformersOutput, params: transformersParams }]
        : [],
    };
  }, [
    ollamaMessages, selectedOllamaModel, ollamaParams,
    embeddingResult, embeddingText,
    visionResults, visionImage, visionTask,
    transformersOutput, selectedTransformersModel, transformersPrompt, transformersParams
  ]);

  const saveProject = useCallback(async () => {
    setProjectSaving(true);
    setProjectStatus({ text: "Preparing project...", level: "info" });

    try {
      const projectData = buildProjectData();
      const fileName = `ai-playground-${Date.now()}.json`;
      const ok = downloadJson(fileName, projectData);

      if (ok) {
        // Also add to recent projects
        const recentProject = addRecentProject({
          id: `ai-project-${Date.now()}`,
          name: `AI Playground Project ${new Date().toLocaleDateString()}`,
          href: "/ai-playground",
          kind: "AI Playground project",
          data: projectData,
        });
        queuePendingProject(recentProject);
        setProjectStatus({ text: `Project saved as ${fileName} and added to recent projects.`, level: "success" });
      } else {
        setProjectStatus({ text: "Failed to create download.", level: "error" });
      }
    } catch (e) {
      setProjectStatus({ text: `Error: ${e instanceof Error ? e.message : String(e)}`, level: "error" });
    } finally {
      setProjectSaving(false);
    }
  }, [buildProjectData, setProjectStatus]);

  const loadProjectFile = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";

    setProjectLoading(true);
    setProjectStatus({ text: "Loading project...", level: "info" });

    try {
      const text = await file.text();
      const data = JSON.parse(text) as AIProject;

      if (data.format !== "wicked-ai-project" || data.version !== 1) {
        throw new Error("Not a valid Wicked AI Playground project file.");
      }

      // Restore Ollama chat
      if (data.chats.length > 0) {
        const chat = data.chats[0];
        setSelectedOllamaModel(chat.model);
        setOllamaParams(chat.params);
        setOllamaMessages([
          { role: "system", content: ollamaSystemPrompt },
          ...chat.messages,
        ]);
      }

      // Restore embeddings
      if (data.embeddings.length > 0) {
        const emb = data.embeddings[0];
        setEmbeddingText(emb.text);
        setEmbeddingResult(emb.embedding);
      }

      // Restore vision results
      if (data.visionResults.length > 0) {
        const vr = data.visionResults[0];
        setVisionTask(vr.task);
        setVisionResults(vr.results);
        // Note: image file cannot be restored from JSON
      }

      // Restore transformers chat
      if (data.transformersChats.length > 0) {
        const tc = data.transformersChats[0];
        setSelectedTransformersModel(tc.model);
        setTransformersPrompt(tc.prompt);
        setTransformersOutput(tc.output);
        setTransformersParams(tc.params as typeof transformersParams);
      }

      setProjectStatus({ text: `Project loaded from ${file.name}.`, level: "success" });
    } catch (e) {
      setProjectStatus({ text: `Error: ${e instanceof Error ? e.message : String(e)}`, level: "error" });
    } finally {
      setProjectLoading(false);
    }
  }, [ollamaSystemPrompt, setProjectStatus]);

  // ============================================================================
  // Pending project restore
  // ============================================================================
  usePendingProject("/ai-playground", useCallback((data: unknown) => {
    const project = data as AIProject;
    if (project.format !== "wicked-ai-project") return;

    // Restore Ollama chat
    if (project.chats.length > 0) {
      const chat = project.chats[0];
      setSelectedOllamaModel(chat.model);
      setOllamaParams(chat.params);
      setOllamaMessages([
        { role: "system", content: ollamaSystemPrompt },
        ...chat.messages,
      ]);
    }

    // Restore embeddings
    if (project.embeddings.length > 0) {
      const emb = project.embeddings[0];
      setEmbeddingText(emb.text);
      setEmbeddingResult(emb.embedding);
    }

    // Restore vision
    if (project.visionResults.length > 0) {
      const vr = project.visionResults[0];
      setVisionTask(vr.task);
      setVisionResults(vr.results);
    }

    // Restore transformers
    if (project.transformersChats.length > 0) {
      const tc = project.transformersChats[0];
      setSelectedTransformersModel(tc.model);
      setTransformersPrompt(tc.prompt);
      setTransformersOutput(tc.output);
      setTransformersParams(tc.params as typeof transformersParams);
    }

    setStatus("Project restored from recent projects.", "success");
  }, [ollamaSystemPrompt, setStatus]));

  // ============================================================================
  // Auto-scroll for chat
  // ============================================================================
  useEffect(() => {
    ollamaMessagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [ollamaMessages]);

  // ============================================================================
  // Cleanup on unmount
  // ============================================================================
  useEffect(() => {
    return () => {
      if (visionPreview) URL.revokeObjectURL(visionPreview);
    };
  }, [visionPreview]);

  // ============================================================================
  // Render
  // ============================================================================
  return (
    <AppShell
      title="AI PLAYGROUND"
      className="aiPlayground"
      badge={
        <>
          <span className="projects-badge">
            {ollamaConnected ? "Ollama: Connected" : "Ollama: Offline"}
          </span>
        </>
      }
      footer={
        <span>
          Local-first AI: Ollama LLMs • Transformers.js in-browser models • No API keys required
        </span>
      }
    >
      <header className="aiPlaygroundHeader">
        <div>
          <a href="/dashboard" onClick={() => markOnboarding("open")}>
            ← Back to Dashboard
          </a>
          <div>
            <strong>AI Playground</strong>
            <small>Local-first AI workspace</small>
          </div>
        </div>
        <span>
          {ollamaConnected ? "● Ollama Online" : "● Ollama Offline"}
        </span>
      </header>

      <div className="aiPlaygroundToolbar" role="group" aria-label="AI Playground tabs">
        <button
          className={`aiTab ${activeTab === "ollama" ? "active" : ""}`}
          onClick={() => setActiveTab("ollama")}
          aria-selected={activeTab === "ollama"}
          aria-controls="panel-ollama"
          id="tab-ollama"
        >
          💬 Local LLM (Ollama)
        </button>
        <button
          className={`aiTab ${activeTab === "transformers" ? "active" : ""}`}
          onClick={() => setActiveTab("transformers")}
          aria-selected={activeTab === "transformers"}
          aria-controls="panel-transformers"
          id="tab-transformers"
        >
          🧠 In-Browser Text Gen
        </button>
        <button
          className={`aiTab ${activeTab === "vision" ? "active" : ""}`}
          onClick={() => setActiveTab("vision")}
          aria-selected={activeTab === "vision"}
          aria-controls="panel-vision"
          id="tab-vision"
        >
          🖼️ Image Classification
        </button>
        <button
          className={`aiTab ${activeTab === "embeddings" ? "active" : ""}`}
          onClick={() => setActiveTab("embeddings")}
          aria-selected={activeTab === "embeddings"}
          aria-controls="panel-embeddings"
          id="tab-embeddings"
        >
          🔢 Text Embeddings
        </button>
        <button
          className={`aiTab ${activeTab === "project" ? "active" : ""}`}
          onClick={() => setActiveTab("project")}
          aria-selected={activeTab === "project"}
          aria-controls="panel-project"
          id="tab-project"
        >
          💾 Project Save/Open
        </button>
      </div>

      <div className="aiStatusLine" aria-live="polite" aria-atomic="true" role="status">
        <span className="aiStatusIndicator">
          <span className={`aiStatusDot ${statusLevel === "success" ? "connected" : statusLevel === "warning" ? "connecting" : statusLevel === "error" ? "error" : ""}`} aria-hidden="true" />
          <span className={`aiStatusText ${statusLevel === "success" ? "connected" : statusLevel === "warning" ? "connecting" : statusLevel === "error" ? "error" : ""}`}>
            {statusText}
          </span>
        </span>
      </div>

      <div className="aiPlaygroundWork">
        {/* Sidebar */}
        <aside className="aiPlaygroundSidebar" aria-label="Controls">
          {activeTab === "ollama" && (
            <>
              <h3>Ollama Settings</h3>
              <div className="aiModelSelect">
                <label className="aiModelSelectLabel" htmlFor="ollama-model-select">Model</label>
                <div className="aiModelSelectWrapper">
                  <select
                    id="ollama-model-select"
                    value={selectedOllamaModel}
                    onChange={(e) => setSelectedOllamaModel(e.target.value)}
                    disabled={!ollamaConnected || ollamaModels.length === 0}
                    aria-label="Select Ollama model"
                  >
                    {ollamaModels.map((m) => (
                      <option key={m.name} value={m.name}>
                        {m.name} ({formatBytes(m.size)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="aiModelStatus">
                  <span className={`aiModelStatusText ${ollamaConnected ? "connected" : "error"}`}>
                    {ollamaConnected ? `${ollamaModels.length} model${ollamaModels.length === 1 ? "" : "s"} available` : "Not connected"}
                  </span>
                  <button
                    className="aiRefreshModelsBtn"
                    onClick={checkOllama}
                    disabled={ollamaStreaming}
                    aria-label="Refresh Ollama models"
                  >
                    Refresh
                  </button>
                </div>
              </div>

              <hr />

              <label>
                <span>System Prompt</span>
                <textarea
                  value={ollamaSystemPrompt}
                  onChange={(e) => setOllamaSystemPrompt(e.target.value)}
                  rows={3}
                  aria-label="System prompt"
                  placeholder="You are a helpful, concise AI assistant."
                />
              </label>

              <hr />

              <label>
                <span>Temperature</span>
                <input
                  type="range"
                  min="0"
                  max="2"
                  step="0.1"
                  value={ollamaParams.temperature}
                  onChange={(e) => setOllamaParams({ ...ollamaParams, temperature: parseFloat(e.target.value) })}
                  aria-label="Temperature"
                />
                <span className="aiGenerationParamValue">{ollamaParams.temperature.toFixed(1)}</span>
              </label>

              <label>
                <span>Top-p</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={ollamaParams.top_p}
                  onChange={(e) => setOllamaParams({ ...ollamaParams, top_p: parseFloat(e.target.value) })}
                  aria-label="Top-p"
                />
                <span className="aiGenerationParamValue">{ollamaParams.top_p.toFixed(2)}</span>
              </label>

              <label>
                <span>Top-k</span>
                <input
                  type="range"
                  min="1"
                  max="100"
                  step="1"
                  value={ollamaParams.top_k}
                  onChange={(e) => setOllamaParams({ ...ollamaParams, top_k: parseInt(e.target.value, 10) })}
                  aria-label="Top-k"
                />
                <span className="aiGenerationParamValue">{ollamaParams.top_k}</span>
              </label>

              <label>
                <span>Max Tokens</span>
                <input
                  type="range"
                  min="64"
                  max="8192"
                  step="64"
                  value={ollamaParams.num_predict}
                  onChange={(e) => setOllamaParams({ ...ollamaParams, num_predict: parseInt(e.target.value, 10) })}
                  aria-label="Max tokens"
                />
                <span className="aiGenerationParamValue">{ollamaParams.num_predict}</span>
              </label>

              <label>
                <span>Repeat Penalty</span>
                <input
                  type="range"
                  min="1"
                  max="2"
                  step="0.05"
                  value={ollamaParams.repeat_penalty}
                  onChange={(e) => setOllamaParams({ ...ollamaParams, repeat_penalty: parseFloat(e.target.value) })}
                  aria-label="Repeat penalty"
                />
                <span className="aiGenerationParamValue">{ollamaParams.repeat_penalty.toFixed(2)}</span>
              </label>

              <label>
                <span>Seed (-1 = random)</span>
                <input
                  type="number"
                  value={ollamaParams.seed}
                  onChange={(e) => setOllamaParams({ ...ollamaParams, seed: parseInt(e.target.value, 10) })}
                  aria-label="Seed"
                  min="-1"
                  max="2147483647"
                />
              </label>

              <hr />

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  className="aiGenerationBtn"
                  onClick={() => exportOllamaChat("json")}
                  disabled={ollamaMessages.length <= 1}
                  aria-label="Export chat as JSON"
                >
                  Export JSON
                </button>
                <button
                  className="aiGenerationBtn"
                  style={{ background: "var(--surface-raised)", borderColor: "var(--border-strong)", color: "var(--text-soft)" }}
                  onClick={() => exportOllamaChat("markdown")}
                  disabled={ollamaMessages.length <= 1}
                  aria-label="Export chat as Markdown"
                >
                  Export MD
                </button>
                <button
                  className="aiGenerationBtn"
                  style={{ background: "var(--surface-raised)", borderColor: "var(--border-strong)", color: "var(--text-soft)" }}
                  onClick={clearOllamaChat}
                  disabled={ollamaMessages.length <= 1}
                  aria-label="Clear chat"
                >
                  Clear Chat
                </button>
              </div>
            </>
          )}

          {activeTab === "transformers" && (
            <>
              <h3>Transformers.js Model</h3>
              <label>
                <span>Model</span>
                <select
                  value={selectedTransformersModel}
                  onChange={(e) => setSelectedTransformersModel(e.target.value)}
                  aria-label="Select Transformers model"
                >
                  {TEXT_GEN_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.size})
                    </option>
                  ))}
                </select>
              </label>

              <hr />

              <label>
                <span>Max New Tokens</span>
                <input
                  type="range"
                  min="16"
                  max="2048"
                  step="16"
                  value={transformersParams.max_new_tokens}
                  onChange={(e) => setTransformersParams({ ...transformersParams, max_new_tokens: parseInt(e.target.value, 10) })}
                  aria-label="Max new tokens"
                />
                <span className="aiGenerationParamValue">{transformersParams.max_new_tokens}</span>
              </label>

              <label>
                <span>Temperature</span>
                <input
                  type="range"
                  min="0"
                  max="2"
                  step="0.1"
                  value={transformersParams.temperature}
                  onChange={(e) => setTransformersParams({ ...transformersParams, temperature: parseFloat(e.target.value) })}
                  aria-label="Temperature"
                />
                <span className="aiGenerationParamValue">{transformersParams.temperature.toFixed(1)}</span>
              </label>

              <label>
                <span>Top-p</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={transformersParams.top_p}
                  onChange={(e) => setTransformersParams({ ...transformersParams, top_p: parseFloat(e.target.value) })}
                  aria-label="Top-p"
                />
                <span className="aiGenerationParamValue">{transformersParams.top_p.toFixed(2)}</span>
              </label>

              <label>
                <span>Repetition Penalty</span>
                <input
                  type="range"
                  min="1"
                  max="2"
                  step="0.05"
                  value={transformersParams.repetition_penalty}
                  onChange={(e) => setTransformersParams({ ...transformersParams, repetition_penalty: parseFloat(e.target.value) })}
                  aria-label="Repetition penalty"
                />
                <span className="aiGenerationParamValue">{transformersParams.repetition_penalty.toFixed(2)}</span>
              </label>

              <hr />

              <p style={{ fontSize: 10, color: "var(--muted-dim)" }}>
                Models are downloaded on first use and cached in IndexedDB. Works offline after initial load.
              </p>
            </>
          )}

          {activeTab === "vision" && (
            <>
              <h3>Vision Task</h3>
              <label>
                <span>Task</span>
                <select
                  value={visionTask}
                  onChange={(e) => setVisionTask(e.target.value as VisionTask)}
                  aria-label="Select vision task"
                >
                  <option value="classification">Image Classification</option>
                  <option value="captioning">Image Captioning</option>
                </select>
              </label>

              <hr />

              <p style={{ fontSize: 10, color: "var(--muted-dim)" }}>
                <strong>Classification:</strong> ViT Base Patch16-224 (top-5 labels)<br />
                <strong>Captioning:</strong> GIT Base COCO (descriptive caption)<br />
                Models load on first use (~86MB / ~139MB).
              </p>
            </>
          )}

          {activeTab === "embeddings" && (
            <>
              <h3>Embeddings</h3>
              <label>
                <span>Model</span>
                <select
                  value={EMBEDDING_MODEL.id}
                  disabled
                  aria-label="Embedding model (fixed)"
                >
                  <option value={EMBEDDING_MODEL.id}>
                    {EMBEDDING_MODEL.label} (384-dim)
                  </option>
                </select>
              </label>

              <hr />

              <p style={{ fontSize: 10, color: "var(--muted-dim)" }}>
                all-MiniLM-L6-v2 produces 384-dimensional normalized embeddings.<br />
                Use for semantic search, clustering, similarity, RAG.<br />
                Model loads on first use (~22MB), then cached offline.
              </p>
            </>
          )}

          {activeTab === "project" && (
            <>
              <h3>Project Data</h3>
              <div className="aiProjectActions">
                <button
                  className="aiProjectBtn primary"
                  onClick={saveProject}
                  disabled={projectSaving}
                  aria-label="Save project to JSON file"
                >
                  {projectSaving ? "Saving..." : "Save Project"}
                </button>
                <label className="aiProjectBtn secondary" style={{ cursor: "pointer" }}>
                  Load Project
                  <input
                    type="file"
                    className="aiProjectFileInput"
                    accept=".json"
                    onChange={loadProjectFile}
                    disabled={projectLoading}
                    aria-label="Load project from JSON file"
                  />
                </label>
              </div>
              <p className={`aiProjectStatus ${projectStatus.level}`}>{projectStatus.text}</p>

              <hr />

              <p style={{ fontSize: 10, color: "var(--muted-dim)" }}>
                Saves: Ollama chat, Transformers output, embeddings, vision results.<br />
                Format: <code>{`{ format: "wicked-ai-project", version: 1 }`}</code><br />
                Also adds to Recent Projects for quick restore.
              </p>
            </>
          )}
        </aside>

        {/* Main panel */}
        <main className="aiPlaygroundMain" role="main">
          {/* Ollama Chat Tab */}
          <div className={`aiTabPanel ${activeTab === "ollama" ? "active" : ""}`} id="panel-ollama" role="tabpanel" aria-labelledby="tab-ollama">
            <div className="aiChatContainer">
              <div className="aiChatMessages" role="log" aria-live="polite" aria-label="Chat messages">
                {ollamaMessages.map((msg, index) => (
                  index > 0 && ( // Skip system message in display
                    <div
                      key={index}
                      className={`aiMessage ${msg.role === "user" ? "user" : "assistant"} ${msg.role === "assistant" && ollamaStreaming && index === ollamaMessages.length - 1 ? "aiMessageStreaming" : ""}`}
                      role="article"
                      aria-label={`${msg.role} message`}
                    >
                      <div className="aiMessageAvatar" aria-hidden="true">
                        {msg.role === "user" ? "👤" : "🤖"}
                      </div>
                      <div className="aiMessageContent">
                        <div className="aiMessageHeader">
                          <span className="aiMessageRole">{msg.role === "user" ? "User" : "Assistant"}</span>
                          <span className="aiMessageTime">{formatTime(Date.now())}</span>
                        </div>
                        <div className="aiMessageText">{msg.content}</div>
                        <div className="aiMessageActions">
                          <button
                            className="aiMessageActionBtn"
                            onClick={() => copyOllamaMessage(msg.content)}
                            aria-label={`Copy ${msg.role} message`}
                          >
                            Copy
                          </button>
                          {msg.role === "assistant" && (
                            <>
                              <button
                                className="aiMessageActionBtn"
                                onClick={() => regenerateOllamaMessage(index)}
                                aria-label="Regenerate response"
                              >
                                Regenerate
                              </button>
                              <button
                                className="aiMessageActionBtn"
                                onClick={() => deleteOllamaMessage(index)}
                                aria-label="Delete message"
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                ))}
                <div ref={ollamaMessagesEndRef} />
              </div>

              <div className="aiChatInputArea">
                <div className="aiChatInputWrapper">
                  <textarea
                    className="aiChatInput"
                    value={ollamaInput}
                    onChange={(e) => setOllamaInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        sendOllamaChat();
                      }
                    }}
                    placeholder={ollamaConnected ? "Type a message... (Enter to send, Shift+Enter for newline)" : "Ollama not connected. Start Ollama at localhost:11434"}
                    disabled={!ollamaConnected || ollamaStreaming}
                    aria-label="Chat input"
                    rows={1}
                  />
                  <button
                    className="aiChatSendBtn"
                    onClick={sendOllamaChat}
                    disabled={!ollamaInput.trim() || !ollamaConnected || ollamaStreaming}
                    aria-label={ollamaStreaming ? "Stop generation" : "Send message"}
                  >
                    {ollamaStreaming ? "⏹" : "➤"}
                  </button>
                </div>
                <div className="aiChatInputMeta">
                  <span>Model: {selectedOllamaModel || "—"}</span>
                  <select
                    value={ollamaParams.num_predict}
                    onChange={(e) => setOllamaParams({ ...ollamaParams, num_predict: parseInt(e.target.value, 10) })}
                    aria-label="Quick max tokens"
                  >
                    <option value={256}>256</option>
                    <option value={512}>512</option>
                    <option value={1024}>1024</option>
                    <option value={2048}>2048</option>
                    <option value={4096}>4096</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Transformers.js Text Generation Tab */}
          <div className={`aiTabPanel ${activeTab === "transformers" ? "active" : ""}`} id="panel-transformers" role="tabpanel" aria-labelledby="tab-transformers">
            <div className="aiGenerationArea">
              <div className="aiGenerationPrompt">
                <label className="aiGenerationPromptLabel" htmlFor="transformers-prompt">Prompt</label>
                <textarea
                  id="transformers-prompt"
                  className="aiGenerationPromptTextarea"
                  value={transformersPrompt}
                  onChange={(e) => setTransformersPrompt(e.target.value)}
                  placeholder="Enter your prompt here..."
                  aria-label="Text generation prompt"
                />
              </div>

              <div className="aiGenerationParams">
                <div className="aiGenerationParam">
                  <label className="aiGenerationParamLabel">
                    Max New Tokens
                    <span className="aiGenerationParamValue">{transformersParams.max_new_tokens}</span>
                  </label>
                  <input
                    type="range"
                    min="16"
                    max="2048"
                    step="16"
                    value={transformersParams.max_new_tokens}
                    onChange={(e) => setTransformersParams({ ...transformersParams, max_new_tokens: parseInt(e.target.value, 10) })}
                    aria-label="Max new tokens"
                  />
                </div>
                <div className="aiGenerationParam">
                  <label className="aiGenerationParamLabel">
                    Temperature
                    <span className="aiGenerationParamValue">{transformersParams.temperature.toFixed(1)}</span>
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="2"
                    step="0.1"
                    value={transformersParams.temperature}
                    onChange={(e) => setTransformersParams({ ...transformersParams, temperature: parseFloat(e.target.value) })}
                    aria-label="Temperature"
                  />
                </div>
                <div className="aiGenerationParam">
                  <label className="aiGenerationParamLabel">
                    Top-p
                    <span className="aiGenerationParamValue">{transformersParams.top_p.toFixed(2)}</span>
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={transformersParams.top_p}
                    onChange={(e) => setTransformersParams({ ...transformersParams, top_p: parseFloat(e.target.value) })}
                    aria-label="Top-p"
                  />
                </div>
                <div className="aiGenerationParam">
                  <label className="aiGenerationParamLabel">
                    Repetition Penalty
                    <span className="aiGenerationParamValue">{transformersParams.repetition_penalty.toFixed(2)}</span>
                  </label>
                  <input
                    type="range"
                    min="1"
                    max="2"
                    step="0.05"
                    value={transformersParams.repetition_penalty}
                    onChange={(e) => setTransformersParams({ ...transformersParams, repetition_penalty: parseFloat(e.target.value) })}
                    aria-label="Repetition penalty"
                  />
                </div>
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  className="aiGenerationBtn"
                  onClick={generateTransformersText}
                  disabled={!transformersPrompt.trim() || transformersGenerating}
                  aria-label={transformersGenerating ? "Stop generation" : "Generate text"}
                >
                  {transformersGenerating ? "⏹ Stop" : "Generate"}
                </button>
                <button
                  className="aiGenerationOutputBtn"
                  onClick={copyTransformersOutput}
                  disabled={!transformersOutput}
                  aria-label="Copy output"
                >
                  Copy Output
                </button>
              </div>

              <div className="aiGenerationOutput">
                <label className="aiGenerationOutputLabel" htmlFor="transformers-output">Output</label>
                <div
                  id="transformers-output"
                  className={`aiGenerationOutputContent ${!transformersOutput ? "empty" : ""}`}
                  aria-live="polite"
                  role="region"
                  aria-label="Generated text"
                >
                  {transformersOutput || "Generated text will appear here..."}
                </div>
              </div>
            </div>
          </div>

          {/* Vision Tab */}
          <div className={`aiTabPanel ${activeTab === "vision" ? "active" : ""}`} id="panel-vision" role="tabpanel" aria-labelledby="tab-vision">
            <div className="aiImageUpload">
              <div
                className={`aiImageDropZone ${visionPreview ? "" : ""}`}
                onDragOver={handleVisionDragOver}
                onDragLeave={handleVisionDragLeave}
                onDrop={handleVisionDrop}
                onClick={() => document.getElementById("vision-file-input")?.click()}
                role="button"
                tabIndex={0}
                aria-label="Drop zone for image upload"
              >
                <input
                  id="vision-file-input"
                  type="file"
                  accept="image/*"
                  onChange={handleVisionImageChange}
                  style={{ display: "none" }}
                  aria-label="Choose image file"
                />
                <div className="aiImageDropZoneIcon">🖼️</div>
                <div className="aiImageDropZoneText">
                  {visionPreview ? "Click or drag another image to replace" : "Drop an image here or click to browse"}
                  <br />
                  <strong>Supported:</strong> PNG, JPEG, WebP, GIF
                </div>
              </div>

              {visionPreview && (
                <div className="aiImagePreview">
                  <img
                    src={visionPreview}
                    alt="Uploaded image preview"
                    className="aiImagePreviewImg"
                  />
                  <div className="aiImagePreviewInfo">
                    <span>📁 {visionImage?.name}</span>
                    <span>📏 {visionImage ? formatBytes(visionImage.size) : ""}</span>
                    <span>🔍 Task: {visionTask === "classification" ? "Classification (top-5)" : "Captioning"}</span>
                  </div>
                  <button
                    className="aiGenerationBtn"
                    onClick={runVisionAnalysis}
                    disabled={visionProcessing}
                    style={{ alignSelf: "flex-start" }}
                    aria-label={visionProcessing ? "Processing..." : `Run ${visionTask}`}
                  >
                    {visionProcessing ? "⏳ Processing..." : visionTask === "classification" ? "🔍 Classify Image" : "📝 Generate Caption"}
                  </button>
                </div>
              )}

              {visionResults.length > 0 && (
                <div className="aiImageResults" role="region" aria-label="Analysis results">
                  <h3 style={{ fontSize: 11, color: "var(--accent-text)", letterSpacing: "1px", textTransform: "uppercase" }}>
                    Results
                  </h3>
                  {visionResults.map((result, i) => (
                    <div key={i} className="aiImageResultItem">
                      <div className="aiImageResultHeader">
                        <span className="aiImageResultLabel">
                          {visionTask === "classification" ? `#${i + 1} ${result.label}` : "Caption"}
                        </span>
                        <span className="aiImageResultConfidence">
                          {(result.score * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="aiImageResultBar">
                        <div
                          className="aiImageResultBarFill"
                          style={{ width: `${result.score * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Embeddings Tab */}
          <div className={`aiTabPanel ${activeTab === "embeddings" ? "active" : ""}`} id="panel-embeddings" role="tabpanel" aria-labelledby="tab-embeddings">
            <div className="aiEmbeddingArea">
              <div className="aiEmbeddingInput">
                <label className="aiEmbeddingInputLabel" htmlFor="embedding-text">Text to Embed</label>
                <textarea
                  id="embedding-text"
                  className="aiEmbeddingTextarea"
                  value={embeddingText}
                  onChange={(e) => setEmbeddingText(e.target.value)}
                  placeholder="Enter text to compute embedding..."
                  aria-label="Text for embedding"
                />
              </div>

              <div className="aiEmbeddingCompare">
                <div>
                  <label className="aiEmbeddingInputLabel" htmlFor="embedding-compare">Compare With (optional)</label>
                  <textarea
                    id="embedding-compare"
                    className="aiEmbeddingTextarea aiEmbeddingCompareTextarea"
                    value={embeddingCompareText}
                    onChange={(e) => setEmbeddingCompareText(e.target.value)}
                    placeholder="Enter second text for similarity comparison..."
                    aria-label="Second text for comparison"
                  />
                </div>
              </div>

              <div className="aiEmbeddingActions">
                <button
                  className="aiEmbeddingBtn primary"
                  onClick={runEmbedding}
                  disabled={!embeddingText.trim() || embeddingComputing}
                  aria-label={embeddingComputing ? "Computing..." : "Compute embedding"}
                >
                  {embeddingComputing ? "⏳ Computing..." : "Compute Embedding"}
                </button>
                <button
                  className="aiEmbeddingBtn secondary"
                  onClick={copyEmbedding}
                  disabled={!embeddingResult}
                  aria-label="Copy embedding as JSON"
                >
                  Copy Embedding
                </button>
              </div>

              {embeddingResult && (
                <div className="aiEmbeddingOutput">
                  <label className="aiEmbeddingOutputLabel" htmlFor="embedding-output">Embedding (384-dim)</label>
                  <div
                    id="embedding-output"
                    className="aiEmbeddingOutputContent"
                    aria-label="Embedding vector"
                  >
                    [{embeddingResult.map((v, i) => i < 10 ? v.toFixed(6) : "").filter(Boolean).join(", ")}... ({embeddingResult.length} dimensions total)]
                  </div>
                </div>
              )}

              {embeddingSimilarity !== null && embeddingCompareResult && (
                <div className="aiEmbeddingSimilarity" role="region" aria-label="Similarity score">
                  <span className="aiEmbeddingSimilarityLabel">Cosine Similarity:</span>
                  <div className="aiEmbeddingSimilarityBar">
                    <div
                      className="aiEmbeddingSimilarityBarFill"
                      style={{ width: `${Math.max(0, embeddingSimilarity) * 100}%` }}
                    />
                  </div>
                  <span className="aiEmbeddingSimilarityValue">
                    {(embeddingSimilarity * 100).toFixed(2)}%
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Project Tab */}
          <div className={`aiTabPanel ${activeTab === "project" ? "active" : ""}`} id="panel-project" role="tabpanel" aria-labelledby="tab-project">
            <div className="aiProjectArea">
              <section className="aiProjectSection">
                <h3 className="aiProjectSectionTitle">Save Project</h3>
                <p style={{ fontSize: 11, color: "var(--muted)", margin: 0 }}>
                  Exports current session as a portable JSON file. Includes all tabs' data.
                </p>
                <div className="aiProjectActions">
                  <button
                    className="aiProjectBtn primary"
                    onClick={saveProject}
                    disabled={projectSaving}
                    aria-label="Save project to JSON file"
                  >
                    {projectSaving ? "Saving..." : "Save Project"}
                  </button>
                </div>
              </section>

              <section className="aiProjectSection">
                <h3 className="aiProjectSectionTitle">Load Project</h3>
                <p style={{ fontSize: 11, color: "var(--muted)", margin: 0 }}>
                  Load a previously saved AI Playground project (.json).
                </p>
                <div className="aiProjectActions">
                  <label className="aiProjectBtn secondary" style={{ cursor: "pointer" }}>
                    Choose File
                    <input
                      type="file"
                      className="aiProjectFileInput"
                      accept=".json"
                      onChange={loadProjectFile}
                      disabled={projectLoading}
                      aria-label="Load project from JSON file"
                    />
                  </label>
                </div>
              </section>

              <section className="aiProjectSection">
                <h3 className="aiProjectSectionTitle">Project Format</h3>
                <pre style={{
                  fontSize: 10,
                  color: "var(--muted-dim)",
                  background: "var(--bg-deep)",
                  padding: 12,
                  borderRadius: 8,
                  overflow: "auto",
                  margin: 0,
                  fontFamily: "var(--font-mono)",
                }}>
{`{
  "format": "wicked-ai-project",
  "version": 1,
  "ts": 1700000000000,
  "chats": [
    { "model": "llama3.2", "messages": [...], "params": {...}, "provider": "ollama" }
  ],
  "embeddings": [
    { "text": "...", "embedding": [0.1, ...], "model": "Xenova/all-MiniLM-L6-v2" }
  ],
  "visionResults": [
    { "imageName": "photo.jpg", "task": "classification", "results": [{ "label": "cat", "score": 0.95 }], "model": "Xenova/vit-base-patch16-224" }
  ],
  "transformersChats": [
    { "model": "Xenova/distilgpt2", "prompt": "...", "output": "...", "params": {...} }
  ]
}`}
                </pre>
              </section>

              <p className={`aiProjectStatus ${projectStatus.level}`}>{projectStatus.text}</p>
            </div>
          </div>
        </main>
      </div>
    </AppShell>
  );
}