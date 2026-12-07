import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const API = "https://api.replicate.com/v1";
const API_TIMEOUT_MS = 15_000;
const IMAGE_TIMEOUT_MS = 20_000;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_REQUEST_BODY_BYTES = 64 * 1024;
const MAX_QUERY_LENGTH = 8_192;
const MAX_OUTPUT_URL_LENGTH = 4_096;

// Best-effort, per-process limits. Multi-instance deployments need an external limiter.
const RATE_LIMIT_WINDOW_MS = 60_000;
const POST_RATE_LIMIT_MAX = 10;
// The client polls an in-flight prediction every two seconds, so GET needs its own bucket.
const GET_RATE_LIMIT_MAX = 60;
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

const MODEL_ALIASES: Readonly<Record<string, string>> = {
  "flux-schnell": "black-forest-labs/flux-schnell",
  "black-forest-labs/flux-schnell": "black-forest-labs/flux-schnell",
  "flux-dev": "black-forest-labs/flux-dev",
  "black-forest-labs/flux-dev": "black-forest-labs/flux-dev",
  "bytedance/seedance-1-pro": "bytedance/seedance-1-pro",
};
const DEFAULT_MODEL = "black-forest-labs/flux-schnell";

const ASPECT_RATIOS = new Set(["1:1", "16:9", "9:16", "4:3", "3:4"]);
const RASTER_CONTENT_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

// Only these hosts may be proxied. Add new Replicate hosts explicitly.
const ALLOWED_IMAGE_HOSTS = new Set([
  "replicate.delivery",
  "pipelines-runtime.replicate.delivery",
]);

const ERRORS = {
  notConfigured: "AI generation is not configured on this server.",
  invalidRequest: "Invalid request.",
  bodyTooLarge: "Request body is too large.",
  unsupportedModel: "Unsupported model.",
  unsupportedAspectRatio: "Unsupported aspect ratio.",
  tooMany: "Too many requests. Try again shortly.",
  providerUnavailable: "The AI provider is temporarily unavailable.",
  providerInvalid: "The AI provider returned an invalid response.",
  providerStartFailed: "The AI provider could not start generation.",
  providerLookupFailed: "Could not retrieve prediction.",
  providerIncomplete: "The AI provider could not complete this request.",
  invalidImageUrl: "Invalid image URL.",
  imageHost: "Only approved Replicate image URLs are allowed.",
  imageRedirect: "Image provider returned an unsupported redirect.",
  imageUnavailable: "Could not retrieve generated image.",
  imageType: "Provider response was not a supported image.",
  imageTooLarge: "Generated image exceeds the 20 MB import limit.",
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const PLATFORM_IP_HEADERS = ["x-vercel-forwarded-for", "cf-connecting-ip", "fly-client-ip"];

/**
 * This local-first app has no trusted reverse proxy, so an arbitrary
 * X-Forwarded-For chain is caller-controlled and trivially rotated. Never key
 * on it. In production, prefer an IP from a known platform header; otherwise
 * use a hash of stable browser headers plus x-real-ip as an IP-only fallback
 * when no forwarded header is present. Hashing keeps raw values out of memory.
 * This is a best-effort abuse throttle, not authentication.
 */
async function rateLimitKey(request: NextRequest): Promise<string> {
  const headers = request.headers;
  const platformIp =
    process.env.NODE_ENV === "production"
      ? PLATFORM_IP_HEADERS.map((name) => headers.get(name)?.split(",")[0]?.trim()).find(Boolean) || ""
      : "";
  const fallbackIp = headers.has("x-forwarded-for") ? "" : headers.get("x-real-ip")?.trim() || "";
  const fingerprint = [
    platformIp,
    fallbackIp,
    headers.get("user-agent") || "",
    headers.get("accept-language") || "",
    headers.get("sec-ch-ua-platform") || "",
  ].join("\u0000");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fingerprint));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function checkRateLimit(key: string, max: number): { allowed: boolean; retryAfter: number } {
  const now = Date.now();

  // Keep the best-effort map from growing forever.
  if (rateLimitBuckets.size > 1_000) {
    for (const [bucket, entry] of rateLimitBuckets) {
      if (entry.resetAt <= now) rateLimitBuckets.delete(bucket);
    }
  }

  const entry = rateLimitBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfter: 0 };
  }
  if (entry.count >= max) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  entry.count += 1;
  return { allowed: true, retryAfter: 0 };
}

function rateLimitResponse(retryAfter: number) {
  const response = NextResponse.json({ error: ERRORS.tooMany }, { status: 429 });
  response.headers.set("Retry-After", String(retryAfter));
  return response;
}

function withTimeout(ms: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return {
    signal: controller.signal,
    clear: () => clearTimeout(timer),
  };
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, Math.round(numeric)));
}

function publicPredictionError(value: unknown): string | null {
  return value ? ERRORS.providerIncomplete : null;
}

function isAllowedOutputUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > MAX_OUTPUT_URL_LENGTH) return false;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  return (
    parsed.protocol === "https:" &&
    (parsed.port === "" || parsed.port === "443") &&
    parsed.username === "" &&
    parsed.password === "" &&
    ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())
  );
}

// Only forward provider output URLs we would also proxy; reject unexpected hosts.
function allowedOutput(value: unknown): string[] | null {
  if (value === null || value === undefined) return [];
  const values = Array.isArray(value) ? value : [value];
  const urls: string[] = [];
  for (const item of values) {
    if (!isAllowedOutputUrl(item)) return null;
    urls.push(item);
  }
  return urls;
}

function predictionPayload(data: Record<string, unknown>) {
  const output = allowedOutput(data.output);
  if (!output) return null;
  return {
    id: typeof data.id === "string" && /^[a-z0-9-]{8,80}$/i.test(data.id) ? data.id : null,
    status: typeof data.status === "string" ? data.status : null,
    output,
    error: publicPredictionError(data.error),
    // Provider-internal urls are intentionally not forwarded to clients.
  };
}

type BoundedBody =
  | { ok: true; buffer: ArrayBuffer }
  | { ok: false; reason: "too_large" | "stream_error" };

async function readBoundedBody(body: Response["body"], maxBytes: number): Promise<BoundedBody> {
  const reader = body?.getReader();
  if (!reader) return { ok: false, reason: "stream_error" };

  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch { /* best effort */ }
        return { ok: false, reason: "too_large" };
      }
      chunks.push(value);
    }
  } catch {
    try { await reader.cancel(); } catch { /* best effort */ }
    return { ok: false, reason: "stream_error" };
  } finally {
    reader.releaseLock();
  }

  const buffer = new ArrayBuffer(total);
  const output = new Uint8Array(buffer);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, buffer };
}

export async function POST(request: NextRequest) {
  const limit = checkRateLimit(`post:${await rateLimitKey(request)}`, POST_RATE_LIMIT_MAX);
  if (!limit.allowed) return rateLimitResponse(limit.retryAfter);

  const apiToken = process.env.REPLICATE_API_TOKEN;
  if (!apiToken) {
    return NextResponse.json({ error: ERRORS.notConfigured }, { status: 503 });
  }

  const declaredLength = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BODY_BYTES) {
    return NextResponse.json({ error: ERRORS.bodyTooLarge }, { status: 413 });
  }
  const bounded = await readBoundedBody(request.body, MAX_REQUEST_BODY_BYTES);
  if (bounded.ok === false) {
    return NextResponse.json(
      { error: bounded.reason === "too_large" ? ERRORS.bodyTooLarge : ERRORS.invalidRequest },
      { status: bounded.reason === "too_large" ? 413 : 400 },
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(bounded.buffer));
  } catch {
    return NextResponse.json({ error: ERRORS.invalidRequest }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: ERRORS.invalidRequest }, { status: 400 });
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt || prompt.length > 4_000) {
    return NextResponse.json({ error: ERRORS.invalidRequest }, { status: 400 });
  }

  let model = DEFAULT_MODEL;
  if (body.model !== undefined) {
    if (typeof body.model !== "string") {
      return NextResponse.json({ error: ERRORS.unsupportedModel }, { status: 400 });
    }
    const modelName = body.model.trim();
    // Own-property check prevents inherited keys (toString, constructor, __proto__).
    if (!modelName || !Object.prototype.hasOwnProperty.call(MODEL_ALIASES, modelName)) {
      return NextResponse.json({ error: ERRORS.unsupportedModel }, { status: 400 });
    }
    model = MODEL_ALIASES[modelName];
  }

  const defaultAspectRatio = model === "bytedance/seedance-1-pro" ? "16:9" : "1:1";
  let aspectRatio = defaultAspectRatio;
  if (body.aspect_ratio !== undefined) {
    if (typeof body.aspect_ratio !== "string" || !ASPECT_RATIOS.has(body.aspect_ratio)) {
      return NextResponse.json({ error: ERRORS.unsupportedAspectRatio }, { status: 400 });
    }
    aspectRatio = body.aspect_ratio;
  }

  const input: Record<string, unknown> = { prompt, aspect_ratio: aspectRatio };
  if (model.startsWith("black-forest-labs/")) {
    input.num_outputs = clampNumber(body.num_outputs, 1, 4, 1);
    input.output_format = "png";
  } else {
    input.duration = clampNumber(body.duration, 2, 10, 5);
  }

  const timeout = withTimeout(API_TIMEOUT_MS);
  try {
    const response = await fetch(`${API}/models/${model}/predictions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
        Prefer: "wait=10",
      },
      body: JSON.stringify({ input }),
      cache: "no-store",
      signal: timeout.signal,
    });

    if (!response.ok) {
      console.error("[ai/generate] provider start failed", { status: response.status });
      return NextResponse.json({ error: ERRORS.providerStartFailed }, { status: 502 });
    }

    const data: unknown = await response.json();
    if (!isRecord(data)) {
      return NextResponse.json({ error: ERRORS.providerInvalid }, { status: 502 });
    }
    const payload = predictionPayload(data);
    if (!payload) {
      return NextResponse.json({ error: ERRORS.providerInvalid }, { status: 502 });
    }
    return NextResponse.json({ ...payload, model });
  } catch {
    return NextResponse.json({ error: ERRORS.providerUnavailable }, { status: 502 });
  } finally {
    timeout.clear();
  }
}

export async function GET(request: NextRequest) {
  const limit = checkRateLimit(`get:${await rateLimitKey(request)}`, GET_RATE_LIMIT_MAX);
  if (!limit.allowed) return rateLimitResponse(limit.retryAfter);

  if (request.nextUrl.search.length > MAX_QUERY_LENGTH) {
    return NextResponse.json({ error: ERRORS.invalidRequest }, { status: 400 });
  }

  const imageUrl = request.nextUrl.searchParams.get("imageUrl");

  if (imageUrl) {
    if (!imageUrl || imageUrl.length > MAX_OUTPUT_URL_LENGTH) {
      return NextResponse.json({ error: ERRORS.invalidImageUrl }, { status: 400 });
    }

    let parsed: URL;
    try {
      parsed = new URL(imageUrl);
    } catch {
      return NextResponse.json({ error: ERRORS.invalidImageUrl }, { status: 400 });
    }

    const hostname = parsed.hostname.toLowerCase();
    if (
      parsed.protocol !== "https:" ||
      (parsed.port !== "" && parsed.port !== "443") ||
      parsed.username !== "" ||
      parsed.password !== "" ||
      !ALLOWED_IMAGE_HOSTS.has(hostname)
    ) {
      return NextResponse.json({ error: ERRORS.imageHost }, { status: 400 });
    }

    const timeout = withTimeout(IMAGE_TIMEOUT_MS);
    try {
      // Replicate delivery URLs are signed/public: never send the API token here.
      const imageResponse = await fetch(parsed.toString(), {
        cache: "no-store",
        redirect: "manual",
        signal: timeout.signal,
      });

      if (imageResponse.status >= 300 && imageResponse.status < 400) {
        return NextResponse.json({ error: ERRORS.imageRedirect }, { status: 502 });
      }
      if (!imageResponse.ok) {
        return NextResponse.json({ error: ERRORS.imageUnavailable }, { status: 502 });
      }

      const contentType = (imageResponse.headers.get("content-type") || "")
        .split(";", 1)[0]
        .trim()
        .toLowerCase();
      if (!RASTER_CONTENT_TYPES.has(contentType)) {
        return NextResponse.json({ error: ERRORS.imageType }, { status: 502 });
      }

      const declaredLength = Number(imageResponse.headers.get("content-length") || "0");
      if (Number.isFinite(declaredLength) && declaredLength > MAX_IMAGE_BYTES) {
        return NextResponse.json({ error: ERRORS.imageTooLarge }, { status: 413 });
      }

      const body = await readBoundedBody(imageResponse.body, MAX_IMAGE_BYTES);
      if (body.ok === false) {
        return NextResponse.json(
          { error: body.reason === "too_large" ? ERRORS.imageTooLarge : ERRORS.imageUnavailable },
          { status: body.reason === "too_large" ? 413 : 502 },
        );
      }

      return new NextResponse(body.buffer, {
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "private, max-age=300",
        },
      });
    } catch {
      return NextResponse.json({ error: ERRORS.imageUnavailable }, { status: 502 });
    } finally {
      timeout.clear();
    }
  }

  const apiToken = process.env.REPLICATE_API_TOKEN;
  if (!apiToken) {
    return NextResponse.json({ error: ERRORS.notConfigured }, { status: 503 });
  }

  const id = request.nextUrl.searchParams.get("id");
  if (!id || !/^[a-z0-9-]{8,80}$/i.test(id)) {
    return NextResponse.json({ error: ERRORS.invalidRequest }, { status: 400 });
  }

  const timeout = withTimeout(API_TIMEOUT_MS);
  try {
    const response = await fetch(`${API}/predictions/${id}`, {
      headers: { Authorization: `Bearer ${apiToken}` },
      cache: "no-store",
      signal: timeout.signal,
    });

    if (!response.ok) {
      console.error("[ai/generate] provider lookup failed", { status: response.status });
      return NextResponse.json({ error: ERRORS.providerLookupFailed }, { status: 502 });
    }

    const data: unknown = await response.json();
    if (!isRecord(data)) {
      return NextResponse.json({ error: ERRORS.providerInvalid }, { status: 502 });
    }
    const payload = predictionPayload(data);
    if (!payload) {
      return NextResponse.json({ error: ERRORS.providerInvalid }, { status: 502 });
    }
    return NextResponse.json(payload);
  } catch {
    return NextResponse.json({ error: ERRORS.providerUnavailable }, { status: 502 });
  } finally {
    timeout.clear();
  }
}
