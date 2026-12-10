"use client";

import { useEffect, useState } from "react";
import {
  Building2,
  Check,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { AI_PROVIDER_CATALOG } from "@/lib/ai/models";
import type {
  AiClientConfig,
  AiProviderId,
  CompanyBranding,
} from "@/lib/plc/types";

interface SettingsModalProps {
  open: boolean;
  initialTab?: "ai" | "branding";
  aiConfig: AiClientConfig;
  branding: CompanyBranding;
  serverConfiguredProviders: AiProviderId[];
  onSaveAiConfig: (cfg: AiClientConfig) => void;
  onSaveBranding: (branding: CompanyBranding) => void;
  onClose: () => void;
}

const INPUT_CLASS =
  "w-full rounded-xl border border-white/[0.09] bg-zinc-950/80 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] transition hover:border-white/[0.16] focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/20 focus:outline-none";

const MONO_INPUT_CLASS =
  "w-full rounded-xl border border-white/[0.09] bg-zinc-950/80 px-3.5 py-2.5 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] transition hover:border-white/[0.16] focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/20 focus:outline-none";

export function SettingsModal({
  open,
  initialTab = "ai",
  aiConfig,
  branding,
  serverConfiguredProviders,
  onSaveAiConfig,
  onSaveBranding,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<"ai" | "branding">(initialTab);
  const [draftAi, setDraftAi] = useState<AiClientConfig>(aiConfig);
  const [draftBranding, setDraftBranding] = useState<CompanyBranding>(branding);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setDraftAi(aiConfig);
    setDraftBranding(branding);
  }, [open, initialTab, aiConfig, branding]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const activeProviderMeta = AI_PROVIDER_CATALOG[draftAi.provider];
  const providerHasServerEnv = serverConfiguredProviders.includes(draftAi.provider);

  const handleProviderChange = (provider: AiProviderId) => {
    const meta = AI_PROVIDER_CATALOG[provider];
    setDraftAi((prev) => ({
      ...prev,
      provider,
      model: meta.defaultModel,
      baseUrl: meta.defaultBaseUrl || prev.baseUrl || "",
    }));
  };

  const handleSave = () => {
    onSaveAiConfig(draftAi);
    onSaveBranding(draftBranding);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="glass-panel animate-scale-in relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl"
      >
        {/* Subtle studio top accent hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/50 to-transparent"
        />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.07] px-6 py-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/35 bg-gradient-to-br from-amber-500/20 to-amber-600/5 text-amber-300 shadow-[0_0_24px_-6px_rgba(245,158,11,0.55),inset_0_1px_0_rgba(255,255,255,0.12)]">
              {tab === "ai" ? (
                <Cpu className="h-5 w-5" />
              ) : (
                <Building2 className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2
                id="settings-modal-title"
                className="font-display text-base font-bold tracking-tight text-zinc-50"
              >
                Studio &amp; AI Provider Settings
              </h2>
              <p className="text-xs text-zinc-400">
                Configure LLM routing for deep PLC review or customize white-label PDF branding
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-transparent p-1.5 text-zinc-400 transition hover:border-white/[0.08] hover:bg-white/[0.05] hover:text-zinc-100"
            aria-label="Close settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="border-b border-white/[0.07] bg-zinc-950/40 px-6 py-3">
          <div
            role="tablist"
            className="inline-flex rounded-xl border border-white/[0.07] bg-zinc-950/80 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "ai"}
              onClick={() => setTab("ai")}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                tab === "ai"
                  ? "bg-amber-500/15 text-amber-200 ring-1 ring-amber-500/35 shadow-[0_0_16px_-6px_rgba(245,158,11,0.5)]"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI API Provider
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "branding"}
              onClick={() => setTab("branding")}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                tab === "branding"
                  ? "bg-amber-500/15 text-amber-200 ring-1 ring-amber-500/35 shadow-[0_0_16px_-6px_rgba(245,158,11,0.5)]"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              Audit Firm Branding
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {tab === "ai" ? (
            <div className="space-y-5">
              {/* Master AI Toggle */}
              <div className="flex items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-white/[0.025] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-zinc-100">
                    Enable AI Semantic Deep-Review
                    {!draftAi.enabled ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        AIR-GAPPED STATIC ONLY
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">
                    Disable for 100% offline/air-gapped plant audits (deterministic static rules only).
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draftAi.enabled}
                  aria-label="Enable AI Semantic Deep-Review"
                  onClick={() => setDraftAi((p) => ({ ...p, enabled: !p.enabled }))}
                  className={`relative h-6 w-11 shrink-0 rounded-full border transition ${
                    draftAi.enabled
                      ? "border-amber-400/50 bg-amber-500 shadow-[0_0_16px_-2px_rgba(245,158,11,0.65)]"
                      : "border-white/[0.1] bg-zinc-800"
                  }`}
                >
                  <span
                    className={`absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white shadow transition-all ${
                      draftAi.enabled ? "left-[22px]" : "left-[2px]"
                    }`}
                  />
                </button>
              </div>

              {draftAi.enabled ? (
                <>
                  {/* Provider Selector */}
                  <div>
                    <label className="mb-2.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      AI Provider Route
                    </label>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {(Object.keys(AI_PROVIDER_CATALOG) as AiProviderId[]).map((pid) => {
                        const info = AI_PROVIDER_CATALOG[pid];
                        const selected = draftAi.provider === pid;
                        const envReady = serverConfiguredProviders.includes(pid);
                        return (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => handleProviderChange(pid)}
                            className={`group relative flex flex-col rounded-xl border p-3.5 text-left transition-all duration-150 ${
                              selected
                                ? "border-amber-500/55 bg-gradient-to-b from-amber-500/[0.12] to-amber-500/[0.04] shadow-[0_0_24px_-8px_rgba(245,158,11,0.5),inset_0_1px_0_rgba(251,191,36,0.2)]"
                                : "border-white/[0.07] bg-white/[0.02] hover:border-white/[0.15] hover:bg-white/[0.04]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                                <span
                                  className={`flex h-4 w-4 items-center justify-center rounded-full border transition ${
                                    selected
                                      ? "border-amber-400 bg-amber-400 text-zinc-950"
                                      : "border-white/[0.18] bg-zinc-950/60 text-transparent group-hover:border-white/[0.3]"
                                  }`}
                                >
                                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                                </span>
                                {info.shortLabel}
                              </span>
                              {envReady ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                                  <CheckCircle2 className="h-3 w-3" /> ENV SET
                                </span>
                              ) : null}
                            </div>
                            <p className="mt-1.5 pl-6 text-[11px] leading-relaxed text-zinc-400">
                              {info.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Model Selection */}
                  <div>
                    <label className="mb-2 block font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Model ID
                    </label>
                    <div className="mb-2.5 flex flex-wrap gap-1.5">
                      {activeProviderMeta.models.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setDraftAi((p) => ({ ...p, model: m.id }))}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                            draftAi.model === m.id
                              ? "border-amber-500/50 bg-amber-500/15 text-amber-200 shadow-[inset_0_1px_0_rgba(251,191,36,0.18)]"
                              : "border-white/[0.08] bg-white/[0.025] text-zinc-300 hover:border-white/[0.16] hover:bg-white/[0.05]"
                          }`}
                          title={m.notes}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={draftAi.model}
                      onChange={(e) =>
                        setDraftAi((p) => ({ ...p, model: e.target.value }))
                      }
                      className={MONO_INPUT_CLASS}
                      placeholder={activeProviderMeta.defaultModel}
                    />
                  </div>

                  {/* Custom Base URL for OpenAI-Compatible */}
                  {draftAi.provider === "openai-compatible" ? (
                    <div>
                      <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        OpenAI-Compatible Base URL
                      </label>
                      <input
                        type="text"
                        value={draftAi.baseUrl || ""}
                        onChange={(e) =>
                          setDraftAi((p) => ({ ...p, baseUrl: e.target.value }))
                        }
                        className={MONO_INPUT_CLASS}
                        placeholder="http://localhost:11434/v1 or https://openrouter.ai/api/v1"
                      />
                    </div>
                  ) : null}

                  {/* API Key Input */}
                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                        API Key ({activeProviderMeta.envVar})
                      </label>
                      {providerHasServerEnv ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" />
                          Server env ready — leave blank to use server key
                        </span>
                      ) : null}
                    </div>
                    <div className="relative">
                      <input
                        type={showKey ? "text" : "password"}
                        value={draftAi.apiKey || ""}
                        onChange={(e) =>
                          setDraftAi((p) => ({ ...p, apiKey: e.target.value }))
                        }
                        className={`${MONO_INPUT_CLASS} pr-10`}
                        placeholder={
                          providerHasServerEnv
                            ? "Using server environment variable (optional override)"
                            : activeProviderMeta.keyPlaceholder
                        }
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((s) => !s)}
                        className="absolute right-2.5 top-2.5 rounded-md p-0.5 text-zinc-400 transition hover:text-zinc-100"
                        aria-label="Toggle API key visibility"
                      >
                        {showKey ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <p className="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-500">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                      Stored locally in your browser and sent directly to your Next.js API route per request — never written to disk.
                    </p>
                  </div>

                  {/* Preview fallback toggle */}
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5 transition hover:border-white/[0.12]">
                    <input
                      type="checkbox"
                      checked={draftAi.allowPreviewFallback !== false}
                      onChange={(e) =>
                        setDraftAi((p) => ({
                          ...p,
                          allowPreviewFallback: e.target.checked,
                        }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-zinc-700 bg-zinc-900 accent-amber-500"
                    />
                    <span className="text-xs leading-relaxed text-zinc-300">
                      <strong className="font-semibold text-zinc-100">
                        Allow AI Preview Fallback
                      </strong>{" "}
                      when no API key is configured yet (uncheck to strictly require a live LLM API key).
                    </span>
                  </label>
                </>
              ) : null}
            </div>
          ) : (
            <div className="space-y-5">
              {/* Live Letterhead Preview */}
              <div className="rounded-xl border border-white/[0.08] bg-gradient-to-br from-white/[0.04] to-transparent p-4">
                <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
                  White-Label Report Letterhead Preview
                </div>
                <div className="flex flex-col justify-between gap-2 rounded-lg border border-white/[0.07] bg-zinc-950/70 px-4 py-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="font-display text-sm font-bold text-zinc-100">
                      {draftBranding.companyName || "Your Audit Firm Name"}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {draftBranding.tagline || "Independent PLC Code Audit & Commissioning Reviews"}
                    </div>
                  </div>
                  <div className="text-left text-[11px] text-zinc-400 sm:text-right">
                    <div className="font-medium text-zinc-200">
                      {draftBranding.auditorName || "Lead Controls Auditor"}
                    </div>
                    <div className="font-mono text-[10px] text-amber-300/90">
                      {draftBranding.auditorCredentials || "PE, CAP • IEC 61131-3"}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Your Audit Company Name
                  </label>
                  <input
                    type="text"
                    value={draftBranding.companyName}
                    onChange={(e) =>
                      setDraftBranding((b) => ({ ...b, companyName: e.target.value }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Report Tagline / Subtitle
                  </label>
                  <input
                    type="text"
                    value={draftBranding.tagline}
                    onChange={(e) =>
                      setDraftBranding((b) => ({ ...b, tagline: e.target.value }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Lead Auditor Name
                  </label>
                  <input
                    type="text"
                    value={draftBranding.auditorName}
                    onChange={(e) =>
                      setDraftBranding((b) => ({ ...b, auditorName: e.target.value }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Credentials / Certifications
                  </label>
                  <input
                    type="text"
                    value={draftBranding.auditorCredentials}
                    onChange={(e) =>
                      setDraftBranding((b) => ({
                        ...b,
                        auditorCredentials: e.target.value,
                      }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Contact Email
                  </label>
                  <input
                    type="email"
                    value={draftBranding.contactEmail}
                    onChange={(e) =>
                      setDraftBranding((b) => ({ ...b, contactEmail: e.target.value }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Company Website
                  </label>
                  <input
                    type="text"
                    value={draftBranding.website}
                    onChange={(e) =>
                      setDraftBranding((b) => ({ ...b, website: e.target.value }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-white/[0.07] bg-zinc-950/60 px-6 py-3.5">
          <span className="hidden items-center gap-1.5 font-mono text-[11px] text-zinc-500 sm:inline-flex">
            <kbd className="rounded border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-zinc-400">
              ESC
            </kbd>
            to cancel
          </span>
          <div className="ml-auto flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/[0.1] bg-white/[0.03] px-4 py-2 text-xs font-medium text-zinc-300 transition hover:border-white/[0.18] hover:bg-white/[0.06] hover:text-zinc-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded-xl bg-gradient-to-b from-amber-400 to-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 shadow-[0_0_24px_-6px_rgba(245,158,11,0.7),inset_0_1px_0_rgba(255,255,255,0.4)] transition hover:from-amber-300 hover:to-amber-400"
            >
              Save Configuration
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
