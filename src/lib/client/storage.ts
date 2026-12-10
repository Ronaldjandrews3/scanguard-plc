import {
  DEFAULT_BRANDING,
  type AiClientConfig,
  type AuditRecord,
  type CompanyBranding,
} from "@/lib/plc/types";

const STORAGE_VERSION = "v1";
const AUDITS_KEY = `scanguard:audits:${STORAGE_VERSION}`;
const AI_CONFIG_KEY = `scanguard:ai-config:${STORAGE_VERSION}`;
const BRANDING_KEY = `scanguard:branding:${STORAGE_VERSION}`;

export const DEFAULT_AI_CONFIG: AiClientConfig = {
  enabled: true,
  provider: "gateway",
  model: "anthropic/claude-sonnet-5.5",
  apiKey: "",
  baseUrl: "",
  allowPreviewFallback: true,
};

function safeGet<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeSet(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadSavedAudits(): AuditRecord[] {
  return safeGet<AuditRecord[]>(AUDITS_KEY, []);
}

export function saveAudits(audits: AuditRecord[]): void {
  // Keep latest 25 audits to stay well under localStorage quota
  safeSet(AUDITS_KEY, audits.slice(0, 25));
}

export function loadAiConfig(): AiClientConfig {
  return {
    ...DEFAULT_AI_CONFIG,
    ...safeGet<Partial<AiClientConfig>>(AI_CONFIG_KEY, {}),
  };
}

export function saveAiConfig(config: AiClientConfig): void {
  safeSet(AI_CONFIG_KEY, config);
}

export function loadBranding(): CompanyBranding {
  return {
    ...DEFAULT_BRANDING,
    ...safeGet<Partial<CompanyBranding>>(BRANDING_KEY, {}),
  };
}

export function saveBranding(branding: CompanyBranding): void {
  safeSet(BRANDING_KEY, branding);
}
