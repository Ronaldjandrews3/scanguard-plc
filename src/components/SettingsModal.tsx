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

const INPUT_CLASS = "win98-input w-full text-xs text-[#000000]";
const MONO_INPUT_CLASS = "win98-input w-full font-mono text-xs text-[#000000]";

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
        className="win98-window relative flex max-h-[92vh] w-full max-w-2xl flex-col shadow-[4px_4px_0_rgba(0,0,0,0.45)]"
      >
        {/* Classic Win98 Blue Title Bar */}
        <div className="win98-titlebar flex items-center justify-between gap-2 px-2 py-1 text-xs">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center border border-[#ffffff]/40 bg-[#000080]">
              {tab === "ai" ? (
                <Cpu className="h-3 w-3 text-[#ffff00]" />
              ) : (
                <Building2 className="h-3 w-3 text-[#ffff00]" />
              )}
            </span>
            <h2 id="settings-modal-title" className="truncate text-xs font-bold text-[#ffffff]">
              ScanGuard 98 — System Properties
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="win98-btn flex h-[18px] w-[18px] shrink-0 items-center justify-center p-0 text-[#000000]"
            aria-label="Close settings"
            title="Close"
          >
            <X className="h-3 w-3 stroke-[2.75]" />
          </button>
        </div>

        {/* Property Sheet Container */}
        <div className="flex min-h-0 flex-1 flex-col bg-[#c0c0c0] p-3">
          {/* Overlapping Property Sheet Tabs */}
          <div role="tablist" className="flex items-end gap-0.5 pl-1">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "ai"}
              onClick={() => setTab("ai")}
              className={`inline-flex items-center gap-1.5 text-xs ${
                tab === "ai" ? "win98-tab-active" : "win98-tab"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-[#000080]" />
              AI API Provider
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "branding"}
              onClick={() => setTab("branding")}
              className={`inline-flex items-center gap-1.5 text-xs ${
                tab === "branding" ? "win98-tab-active" : "win98-tab"
              }`}
            >
              <Building2 className="h-3.5 w-3.5 text-[#000080]" />
              Audit Firm Branding
            </button>
          </div>

          {/* Raised Property Sheet Body */}
          <div className="win98-raised min-h-0 flex-1 overflow-y-auto p-3.5">
            {tab === "ai" ? (
              <div className="space-y-3.5">
                {/* Master AI Toggle GroupBox */}
                <fieldset className="win98-groupbox p-3">
                  <legend className="text-[11px]">AI Semantic Deep-Review Engine</legend>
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
                        className="win98-sunken mt-0.5 flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center bg-[#ffffff] p-0"
                      >
                        {draftAi.enabled ? (
                          <Check className="h-3 w-3 stroke-[3.5] text-[#000000]" />
                        ) : null}
                      </button>
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#000000]">
                          <span>Enable AI Semantic Deep-Review</span>
                          {!draftAi.enabled ? (
                            <span className="inline-flex items-center gap-1 border border-[#006600] bg-[#d4f4d4] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#004d00]">
                              <span className="h-1.5 w-1.5 bg-[#008000]" />
                              AIR-GAPPED STATIC ONLY
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-[#333333]">
                          Uncheck for 100% offline/air-gapped plant audits (deterministic IEC 61131-3 static rules only).
                        </p>
                      </div>
                    </div>
                  </div>
                </fieldset>

                {draftAi.enabled ? (
                  <>
                    {/* Provider Route GroupBox */}
                    <fieldset className="win98-groupbox p-3">
                      <legend className="text-[11px]">AI Provider Route</legend>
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
                                  ? "win98-sunken bg-[#eef3ff] outline-2 outline-[#000080] -outline-offset-2"
                                  : "win98-raised hover:bg-[#cccccc]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-2 text-xs font-bold text-[#000000]">
                                  <span
                                    className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-[#808080] bg-[#ffffff] shadow-[inset_1px_1px_0_#404040]"
                                    aria-hidden="true"
                                  >
                                    {selected ? (
                                      <span className="h-1.5 w-1.5 rounded-full bg-[#000000]" />
                                    ) : null}
                                  </span>
                                  {info.shortLabel}
                                </span>
                                {envReady ? (
                                  <span className="inline-flex items-center gap-1 border border-[#006600] bg-[#d4f4d4] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#004d00]">
                                    <CheckCircle2 className="h-2.5 w-2.5" />
                                    ENV SET
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-1 pl-5 text-[11px] leading-snug text-[#333333]">
                                {info.description}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>

                    {/* Model & Connection GroupBox */}
                    <fieldset className="win98-groupbox space-y-3 p-3">
                      <legend className="text-[11px]">Model &amp; API Credentials</legend>

                      {/* Model Selection */}
                      <div>
                        <label className="mb-1.5 block text-[11px] font-bold text-[#000000]">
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
                                className={`px-2 py-1 text-[11px] ${
                                  active
                                    ? "win98-btn-pressed font-bold text-[#000080]"
                                    : "win98-btn"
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
                          <label className="mb-1 block text-[11px] font-bold text-[#000000]">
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
                          <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#000000]">
                            <KeyRound className="h-3.5 w-3.5 text-[#000080]" />
                            API Key ({activeProviderMeta.envVar}):
                          </label>
                          {providerHasServerEnv ? (
                            <span className="inline-flex items-center gap-1 border border-[#006600] bg-[#d4f4d4] px-1.5 py-0.5 text-[10px] font-bold text-[#004d00]">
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
                            className="win98-btn inline-flex shrink-0 items-center gap-1 px-2.5 text-[11px]"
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
                        <div className="win98-tooltip mt-2 flex items-start gap-2 px-2.5 py-1.5 text-[11px]">
                          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#000080]" />
                          <span>
                            Kept only for this browser session (cleared when you close it) and sent to the ScanGuard API route with each request.
                          </span>
                        </div>
                      </div>

                      {/* Preview fallback toggle */}
                      <label className="flex cursor-pointer items-start gap-2 pt-1 text-[11px] leading-snug text-[#000000]">
                        <input
                          type="checkbox"
                          checked={draftAi.allowPreviewFallback !== false}
                          onChange={(e) =>
                            setDraftAi((p) => ({
                              ...p,
                              allowPreviewFallback: e.target.checked,
                            }))
                          }
                          className="mt-0.5 h-3.5 w-3.5 accent-[#000080]"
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
                <fieldset className="win98-groupbox p-3">
                  <legend className="text-[11px]">White-Label Report Letterhead Preview</legend>
                  <div className="win98-sunken flex flex-col justify-between gap-2 px-3 py-2.5 sm:flex-row sm:items-center">
                    <div>
                      <div className="text-sm font-bold text-[#000080]">
                        {draftBranding.companyName || "Your Audit Firm Name"}
                      </div>
                      <div className="text-[11px] text-[#333333]">
                        {draftBranding.tagline ||
                          "Independent PLC Code Audit & Commissioning Reviews"}
                      </div>
                    </div>
                    <div className="text-left text-[11px] text-[#222222] sm:text-right">
                      <div className="font-bold text-[#000000]">
                        {draftBranding.auditorName || "Lead Controls Auditor"}
                      </div>
                      <div className="font-mono text-[10px] font-bold text-[#000080]">
                        {draftBranding.auditorCredentials || "PE, CAP • IEC 61131-3"}
                      </div>
                    </div>
                  </div>
                </fieldset>

                {/* Firm & Auditor Details */}
                <fieldset className="win98-groupbox p-3">
                  <legend className="text-[11px]">Firm &amp; Lead Auditor Identity</legend>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-bold text-[#000000]">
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
                      <label className="mb-1 block text-[11px] font-bold text-[#000000]">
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
                      <label className="mb-1 block text-[11px] font-bold text-[#000000]">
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
                      <label className="mb-1 block text-[11px] font-bold text-[#000000]">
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
                      <label className="mb-1 block text-[11px] font-bold text-[#000000]">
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
                      <label className="mb-1 block text-[11px] font-bold text-[#000000]">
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

          {/* Classic Win98 Property Sheet Dialog Buttons */}
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="hidden font-mono text-[10px] text-[#404040] sm:inline">
              Press ESC to cancel
            </span>
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={handleSave}
                className="win98-btn-primary min-w-[78px] px-4 py-1 text-xs"
              >
                OK
              </button>
              <button
                type="button"
                onClick={onClose}
                className="win98-btn min-w-[78px] px-4 py-1 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="win98-btn min-w-[78px] px-4 py-1 text-xs"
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
