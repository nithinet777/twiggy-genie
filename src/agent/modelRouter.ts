import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

export interface ModelCandidate {
  id: string;
  provider: string;
  modelName: string;
  model: LanguageModel;
}

/**
 * Rough USD cost estimate per 1M tokens for logging/evals.
 */
export function estimateCostUsd(
  modelId: string,
  inputTokens: number,
  outputTokens: number
): number {
  const rates: Record<string, { inPerM: number; outPerM: number }> = {
    "google:gemini-2.5-flash": { inPerM: 0.15, outPerM: 0.6 },
    "google:gemini-2.0-flash": { inPerM: 0.1, outPerM: 0.4 },
    "google:gemini-2.5-pro": { inPerM: 1.25, outPerM: 10.0 },
    "groq:llama-3.3-70b-versatile": { inPerM: 0.59, outPerM: 0.79 },
    "openai:gpt-4o-mini": { inPerM: 0.15, outPerM: 0.6 },
  };
  const r = rates[modelId] ?? { inPerM: 0.25, outPerM: 1.0 };
  return (inputTokens / 1_000_000) * r.inPerM + (outputTokens / 1_000_000) * r.outPerM;
}

function buildModel(spec: string): ModelCandidate | null {
  const trimmed = spec.trim();
  if (!trimmed) return null;
  const colonIdx = trimmed.indexOf(":");
  const provider = colonIdx === -1 ? "google" : trimmed.slice(0, colonIdx).toLowerCase();
  const modelName = colonIdx === -1 ? trimmed : trimmed.slice(colonIdx + 1);

  if (provider === "google") {
    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    if (!apiKey) return null;
    const google = createGoogleGenerativeAI({ apiKey });
    return { id: `google:${modelName}`, provider, modelName, model: google(modelName) };
  }

  if (provider === "groq") {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return null;
    const groq = createOpenAI({
      apiKey,
      baseURL: "https://api.groq.com/openai/v1",
    });
    return { id: `groq:${modelName}`, provider, modelName, model: groq(modelName) };
  }

  if (provider === "openai") {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) return null;
    const openai = createOpenAI({ apiKey });
    return { id: `openai:${modelName}`, provider, modelName, model: openai(modelName) };
  }

  return null;
}

export function getModelCandidates(): ModelCandidate[] {
  const primarySpec = process.env.AGENT_PRIMARY_MODEL ?? "google:gemini-2.5-flash";
  const fallbackSpecs = (process.env.AGENT_FALLBACK_MODELS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const specs = [primarySpec, ...fallbackSpecs];
  const seen = new Set<string>();
  const candidates: ModelCandidate[] = [];

  for (const spec of specs) {
    const built = buildModel(spec);
    if (built && !seen.has(built.id)) {
      seen.add(built.id);
      candidates.push(built);
    }
  }
  return candidates;
}

export function isRetryableModelError(err: unknown): boolean {
  if (!err) return false;
  const msg = err instanceof Error ? err.message : String(err);
  const status =
    typeof err === "object" && err !== null && "statusCode" in err
      ? Number((err as { statusCode?: unknown }).statusCode)
      : undefined;
  if (status === 429 || (status !== undefined && status >= 500)) return true;
  return /\b(429|500|502|503|504|rate limit|quota|resource exhausted|timeout|overloaded|unavailable)\b/i.test(
    msg
  );
}
