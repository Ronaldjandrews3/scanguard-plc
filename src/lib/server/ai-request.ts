import { z } from "zod";
import { checkCustomBaseUrl } from "@/lib/ai/endpoint-guard";
import type { AiClientConfig } from "@/lib/plc/types";

export const AI_PROVIDER_IDS = [
  "gateway",
  "openai",
  "anthropic",
  "google",
  "openai-compatible",
] as const;

/** Per-request AI settings sent by the browser or an integration. */
export const AiConfigSchema = z.object({
  enabled: z.boolean().optional().default(true),
  provider: z.enum(AI_PROVIDER_IDS).optional().default("gateway"),
  model: z.string().trim().max(200).optional().default(""),
  apiKey: z.string().max(1000).optional(),
  baseUrl: z.string().trim().max(2048).optional(),
  allowPreviewFallback: z.boolean().optional().default(true),
});

const MAX_TEXT = 2_500_000;

const RoutineSchema = z
  .object({
    name: z.string().max(500),
    program: z.string().max(500),
    language: z.string().max(20),
    rawCode: z.string().max(MAX_TEXT),
  })
  .passthrough();

/** Loose shape check for a parsed project echoed back by the browser. */
export const ParsedProjectSchema = z
  .object({
    projectName: z.string().max(500),
    platformLabel: z.string().max(200),
    routines: z.array(RoutineSchema).max(5000),
    tags: z.array(z.object({}).passthrough()).max(100_000).optional().default([]),
    tasks: z.array(z.object({}).passthrough()).max(1000).optional().default([]),
  })
  .passthrough();

const FindingSchema = z
  .object({
    id: z.string().max(200),
    severity: z.enum(["critical", "high", "medium", "low", "info"]),
    category: z.string().max(60),
    title: z.string().max(2000),
  })
  .passthrough();

export const FindingsSchema = z.array(FindingSchema).max(5000);

/** Largest JSON body the AI routes accept. */
export const MAX_AI_BODY_BYTES = 8 * 1024 * 1024;

/**
 * Network check for a caller-supplied OpenAI-compatible base URL. Returns an
 * error message, or null when the config is safe to use.
 */
export async function vetAiConfig(ai: Partial<AiClientConfig> | undefined): Promise<string | null> {
  if (!ai) return null;
  if (ai.provider === "openai-compatible" && ai.baseUrl?.trim()) {
    return checkCustomBaseUrl(ai.baseUrl.trim());
  }
  return null;
}
