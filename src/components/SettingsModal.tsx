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

const INPUT_CLASS = "sg-input w-full text-xs text-ink";
const MONO_INPUT_CLASS = "sg-input w-full font-mono text-xs text-ink";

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

  const handleApply = () => {
    onSaveAiConfig(draftAi);
    onSaveBranding(draftBranding);
  };

  const handleSave = () => {
    onSaveAiConfig(draftAi);
    onSaveBranding(draftBranding);
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="sg-window relative flex max-h-[92vh] w-full max-w-2xl flex-col"
      >
        {/* Dialog header */}
        <div className="sg-title flex items-center justify-between gap-2 px-2 py-1 text-xs">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center border border-[#ffffff]/40 bg-carbon">
              {tab === "ai" ? (
                <Cpu className="h-3 w-3 text-[#ff8955]" />
              ) : (
                <Building2 className="h-3 w-3 text-[#ff8955]" />
              )}
            </span>
            <h2 id="settings-modal-title" className="truncate text-xs font-bold text-white">
              ScanGuard PLC — System Properties
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="sg-btn flex h-[18px] w-[18px] shrink-0 items-center justify-center p-0 text-ink"
            aria-label="Close settings"
            title="Close"
          >
            <X className="h-3 w-3 stroke-[2.75]" />
          </button>
        </div>

        {/* Property Sheet Container */}
        <div className="flex min-h-0 flex-1 flex-col bg-paper p-3">
          {/* Overlapping Property Sheet Tabs */}
          <div role="tablist" className="flex items-end gap-0.5 pl-1">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "ai"}
              onClick={() => setTab("ai")}
              className={`inline-flex items-center gap-1.5 text-xs ${
                tab === "ai" ? "sg-tab-active" : "sg-tab"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-ink" />
              AI API Provider
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "branding"}
              onClick={() => setTab("branding")}
              className={`inline-flex items-center gap-1.5 text-xs ${
                tab === "branding" ? "sg-tab-active" : "sg-tab"
              }`}
            >
              <Building2 className="h-3.5 w-3.5 text-ink" />
              Audit Firm Branding
            </button>
          </div>

          {/* Raised Property Sheet Body */}
          <div className="sg-panel min-h-0 flex-1 overflow-y-auto p-3.5">
            {tab === "ai" ? (
              <div className="space-y-3.5">
                {/* Master AI Toggle GroupBox */}
                <fieldset className="sg-group p-3">
                  <legend className="text-[13px]">AI Semantic Deep-Review Engine</legend>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={draftAi.enabled}
                        aria-label="Enable AI Semantic Deep-Review"
                        onClick={() =>
                          setDraftAi((p) => ({ ...p, enabled: !p.enabled }))
                        }
                        className="sg-sheet mt-0.5 flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center bg-white p-0"
                      >
                        {draftAi.enabled ? (
                          <Check className="h-3 w-3 stroke-[3.5] text-ink" />
                        ) : null}
                      </button>
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-ink">
                          <span>Enable AI Semantic Deep-Review</span>
                          {!draftAi.enabled ? (
                            <span className="inline-flex items-center gap-1 border border-[#006600] bg-[#d4f4d4] px-1.5 py-0.5 font-mono text-[12px] font-bold text-[#004d00]">
                              <span className="h-1.5 w-1.5 bg-[#008000]" />
                              AIR-GAPPED STATIC ONLY
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-[13px] leading-snug text-muted">
                          Uncheck for 100% offline/air-gapped plant audits (deterministic IEC 61131-3 static rules only).
                        </p>
                      </div>
                    </div>
                  </div>
                </fieldset>

                {draftAi.enabled ? (
                  <>
                    {/* Provider Route GroupBox */}
                    <fieldset className="sg-group p-3">
                      <legend className="text-[13px]">AI Provider Route</legend>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {(Object.keys(AI_PROVIDER_CATALOG) as AiProviderId[]).map((pid) => {
                          const info = AI_PROVIDER_CATALOG[pid];
                          const selected = draftAi.provider === pid;
                          const envReady = serverConfiguredProviders.includes(pid);
                          return (
                            <button
                              key={pid}
                              type="button"
                              onClick={() => handleProviderChange(pid)}
                              className={`flex flex-col p-2.5 text-left ${
                                selected
                                  ? "sg-sheet bg-tint outline-2 outline-rust -outline-offset-2"
                                  : "sg-panel hover:bg-paper"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-2 text-xs font-bold text-ink">
                                  <span
                                    className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-line bg-white"
                                    aria-hidden="true"
                                  >
                                    {selected ? (
                                      <span className="h-1.5 w-1.5 rounded-full bg-[#000000]" />
                                    ) : null}
                                  </span>
                                  {info.shortLabel}
                                </span>
                                {envReady ? (
                                  <span className="inline-flex items-center gap-1 border border-[#006600] bg-[#d4f4d4] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#004d00]">
                                    <CheckCircle2 className="h-2.5 w-2.5" />
                                    ENV SET
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-1 pl-5 text-[13px] leading-snug text-muted">
                                {info.description}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>

                    {/* Model & Connection GroupBox */}
                    <fieldset className="sg-group space-y-3 p-3">
                      <legend className="text-[13px]">Model &amp; API Credentials</legend>

                      {/* Model Selection */}
                      <div>
                        <label className="mb-1.5 block text-[13px] font-bold text-ink">
                          Model ID:
                        </label>
                        <div className="mb-2 flex flex-wrap gap-1">
                          {activeProviderMeta.models.map((m) => {
                            const active = draftAi.model === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setDraftAi((p) => ({ ...p, model: m.id }))}
                                className={`px-2 py-1 text-[13px] ${
                                  active
                                    ? "sg-btn-pressed font-bold text-white"
                                    : "sg-btn"
                                }`}
                                title={m.notes}
                              >
                                {m.label}
                              </button>
                            );
                          })}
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
                          <label className="mb-1 block text-[13px] font-bold text-ink">
                            OpenAI-Compatible Base URL:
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
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                          <label className="flex items-center gap-1.5 text-[13px] font-bold text-ink">
                            <KeyRound className="h-3.5 w-3.5 text-ink" />
                            API Key ({activeProviderMeta.envVar}):
                          </label>
                          {providerHasServerEnv ? (
                            <span className="inline-flex items-center gap-1 border border-[#006600] bg-[#d4f4d4] px-1.5 py-0.5 text-[12px] font-bold text-[#004d00]">
                              <CheckCircle2 className="h-3 w-3" />
                              Server env ready — leave blank to use server key
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-stretch gap-1.5">
                          <input
                            type={showKey ? "text" : "password"}
                            value={draftAi.apiKey || ""}
                            onChange={(e) =>
                              setDraftAi((p) => ({ ...p, apiKey: e.target.value }))
                            }
                            className={MONO_INPUT_CLASS}
                            placeholder={
                              providerHasServerEnv
                                ? "Using server environment variable (optional override)"
                                : activeProviderMeta.keyPlaceholder
                            }
                          />
                          <button
                            type="button"
                            onClick={() => setShowKey((s) => !s)}
                            className="sg-btn inline-flex shrink-0 items-center gap-1 px-2.5 text-[13px]"
                            aria-label="Toggle API key visibility"
                          >
                            {showKey ? (
                              <>
                                <EyeOff className="h-3.5 w-3.5" />
                                Hide
                              </>
                            ) : (
                              <>
                                <Eye className="h-3.5 w-3.5" />
                                Show
                              </>
                            )}
                          </button>
                        </div>
                        <div className="sg-notice mt-2 flex items-start gap-2 px-2.5 py-1.5 text-[13px]">
                          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink" />
                          <span>
                            Stored locally in your browser and sent directly to your Next.js API route per request — never written to disk.
                          </span>
                        </div>
                      </div>

                      {/* Preview fallback toggle */}
                      <label className="flex cursor-pointer items-start gap-2 pt-1 text-[13px] leading-snug text-ink">
                        <input
                          type="checkbox"
                          checked={draftAi.allowPreviewFallback !== false}
                          onChange={(e) =>
                            setDraftAi((p) => ({
                              ...p,
                              allowPreviewFallback: e.target.checked,
                            }))
                          }
                          className="mt-0.5 h-3.5 w-3.5 accent-rust"
                        />
                        <span>
                          <strong>Allow AI Preview Fallback</strong> when no API key is configured yet (uncheck to strictly require a live LLM API key).
                        </span>
                      </label>
                    </fieldset>
                  </>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3.5">
                {/* Live Letterhead Preview */}
                <fieldset className="sg-group p-3">
                  <legend className="text-[13px]">White-Label Report Letterhead Preview</legend>
                  <div className="sg-sheet flex flex-col justify-between gap-2 px-3 py-2.5 sm:flex-row sm:items-center">
                    <div>
                      <div className="text-sm font-bold text-ink">
                        {draftBranding.companyName || "Your Audit Firm Name"}
                      </div>
                      <div className="text-[13px] text-muted">
                        {draftBranding.tagline ||
                          "Independent PLC Code Audit & Commissioning Reviews"}
                      </div>
                    </div>
                    <div className="text-left text-[13px] text-ink sm:text-right">
                      <div className="font-bold text-ink">
                        {draftBranding.auditorName || "Lead Controls Auditor"}
                      </div>
                      <div className="font-mono text-[12px] font-bold text-ink">
                        {draftBranding.auditorCredentials || "PE, CAP • IEC 61131-3"}
                      </div>
                    </div>
                  </div>
                </fieldset>

                {/* Firm & Auditor Details */}
                <fieldset className="sg-group p-3">
                  <legend className="text-[13px]">Firm &amp; Lead Auditor Identity</legend>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[13px] font-bold text-ink">
                        Your Audit Company Name:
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
                      <label className="mb-1 block text-[13px] font-bold text-ink">
                        Report Tagline / Subtitle:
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
                      <label className="mb-1 block text-[13px] font-bold text-ink">
                        Lead Auditor Name:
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
                      <label className="mb-1 block text-[13px] font-bold text-ink">
                        Credentials / Certifications:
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
                      <label className="mb-1 block text-[13px] font-bold text-ink">
                        Contact Email:
                      </label>
                      <input
                        type="email"
                        value={draftBranding.contactEmail}
                        onChange={(e) =>
                          setDraftBranding((b) => ({
                            ...b,
                            contactEmail: e.target.value,
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[13px] font-bold text-ink">
                        Company Website:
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
                </fieldset>
              </div>
            )}
          </div>

          {/* Studio Property Sheet Dialog Buttons */}
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="hidden font-mono text-[12px] text-muted sm:inline">
              Press ESC to cancel
            </span>
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={handleSave}
                className="sg-btn-primary min-w-[78px] px-4 py-1 text-xs"
              >
                OK
              </button>
              <button
                type="button"
                onClick={onClose}
                className="sg-btn min-w-[78px] px-4 py-1 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="sg-btn min-w-[78px] px-4 py-1 text-xs"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
