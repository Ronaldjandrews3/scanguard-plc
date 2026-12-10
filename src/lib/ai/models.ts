import type { AiProviderId } from "@/lib/plc/types";

export interface ModelPreset {
  id: string;
  label: string;
  notes: string;
}

export const AI_PROVIDER_CATALOG: Record<
  AiProviderId,
  {
    label: string;
    shortLabel: string;
    description: string;
    envVar: string;
    defaultModel: string;
    defaultBaseUrl?: string;
    keyPlaceholder: string;
    models: ModelPreset[];
  }
> = {
  gateway: {
    label: "Vercel AI Gateway (Recommended)",
    shortLabel: "Vercel AI Gateway",
    description:
      "Single API key routing to Claude, GPT, and Gemini with automatic provider failover and spend visibility.",
    envVar: "AI_GATEWAY_API_KEY",
    defaultModel: "anthropic/claude-sonnet-5.5",
    keyPlaceholder: "vck_...",
    models: [
      {
        id: "anthropic/claude-sonnet-5.5",
        label: "Claude Sonnet 5.5",
        notes: "Best balance for PLC logic & structured audit reports",
      },
      {
        id: "anthropic/claude-opus-5.5",
        label: "Claude Opus 5.5",
        notes: "Deepest reasoning for complex multi-routine state machines",
      },
      {
        id: "openai/gpt-6.2-sol",
        label: "GPT-6.2 Sol",
        notes: "Strong structured code refactoring & IEC 61131-3 output",
      },
      {
        id: "google/gemini-4-neon",
        label: "Gemini 4 Neon",
        notes: "Huge context window for full-controller .L5X exports",
      },
      {
        id: "google/gemini-3.8-flash",
        label: "Gemini 3.8 Flash",
        notes: "Fast, low-cost triage for high-volume integrator checks",
      },
    ],
  },
  openai: {
    label: "OpenAI Direct API (BYOK)",
    shortLabel: "OpenAI",
    description: "Connect directly to OpenAI using your own OpenAI API key.",
    envVar: "OPENAI_API_KEY",
    defaultModel: "gpt-5.4",
    keyPlaceholder: "sk-proj-...",
    models: [
      { id: "gpt-5.4", label: "GPT-5.4", notes: "High-accuracy reasoning & code review" },
      { id: "gpt-5.4-mini", label: "GPT-5.4 Mini", notes: "Fast, cost-effective audits" },
      { id: "o4-mini", label: "o4-mini", notes: "Step-by-step logic verification" },
    ],
  },
  anthropic: {
    label: "Anthropic Direct API (BYOK)",
    shortLabel: "Anthropic",
    description: "Connect directly to Claude models using your Anthropic API key.",
    envVar: "ANTHROPIC_API_KEY",
    defaultModel: "claude-sonnet-4-5",
    keyPlaceholder: "sk-ant-...",
    models: [
      { id: "claude-sonnet-4-5", label: "Claude Sonnet 4.5", notes: "Strong industrial code comprehension" },
      { id: "claude-opus-4-5", label: "Claude Opus 4.5", notes: "Maximum depth for safety/interlock analysis" },
    ],
  },
  google: {
    label: "Google Gemini Direct API (BYOK)",
    shortLabel: "Google Gemini",
    description: "Connect directly to Gemini via Google AI Studio API key.",
    envVar: "GOOGLE_GENERATIVE_AI_API_KEY",
    defaultModel: "gemini-2.5-pro",
    keyPlaceholder: "AIza...",
    models: [
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", notes: "Large context for full PLC exports" },
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", notes: "Fast structured PLC summaries" },
    ],
  },
  "openai-compatible": {
    label: "OpenAI-Compatible / Local Ollama (Air-Gapped)",
    shortLabel: "Custom / Local",
    description:
      "Point to OpenRouter, Azure OpenAI, vLLM, or local Ollama/LM Studio for strict NDA / on-prem integrator projects.",
    envVar: "CUSTOM_AI_BASE_URL",
    defaultModel: "qwen2.5-coder:32b",
    defaultBaseUrl: "http://localhost:11434/v1",
    keyPlaceholder: "ollama (or your provider key)",
    models: [
      { id: "qwen2.5-coder:32b", label: "Qwen 2.5 Coder 32B (Ollama)", notes: "Private on-premise code review" },
      { id: "deepseek-r1:32b", label: "DeepSeek R1 32B (Ollama)", notes: "Local reasoning model" },
      { id: "llama3.3:70b", label: "Llama 3.3 70B", notes: "General local auditing" },
    ],
  },
};
