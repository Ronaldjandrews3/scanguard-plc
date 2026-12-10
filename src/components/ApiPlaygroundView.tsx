"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Code2,
  Copy,
  KeyRound,
  Loader2,
  MessageSquareCode,
  Play,
  Server,
  Square,
  Terminal,
  Zap,
} from "lucide-react";
import { ApiKeysPanel } from "./ApiKeysPanel";
import { runStaticPlcAudit } from "@/lib/plc/analyzer";
import { parsePlcSource } from "@/lib/plc/parser";
import { SAMPLE_PLC_PROJECTS } from "@/lib/plc/samples";
import type { AiClientConfig, AuditRecord } from "@/lib/plc/types";

interface ApiPlaygroundViewProps {
  aiConfig: AiClientConfig;
  isSignedIn?: boolean;
  supabaseConfigured?: boolean;
  userEmail?: string | null;
  onOpenAuth?: () => void;
  onImportApiResult: (record: AuditRecord) => void;
}

type SnippetTab = "curl" | "multipart" | "node" | "python";
type RunnerMode = "audit" | "ask";

const ASK_QUICK_PROMPTS = [
  {
    label: "Fix Top Hazard",
    prompt:
      "Identify the highest-severity safety or logic hazard in this PLC project and provide a safe refactored code fix.",
  },
  {
    label: "Pre-FAT Blockers",
    prompt:
      "List all duplicate coils, leftover commissioning bypasses, and scan-time hazards that should block Pre-FAT sign-off.",
  },
  {
    label: "First-Scan Init",
    prompt:
      "Write a safe First-Scan initialization routine for this machine to prevent unintended actuator motion on power-up.",
  },
];

export function ApiPlaygroundView({
  aiConfig,
  isSignedIn = false,
  supabaseConfigured = false,
  userEmail = null,
  onOpenAuth,
  onImportApiResult,
}: ApiPlaygroundViewProps) {
  const [langTab, setLangTab] = useState<SnippetTab>("curl");
  const [copied, setCopied] = useState(false);
  const [copiedOutput, setCopiedOutput] = useState(false);
  const [selectedSampleIdx, setSelectedSampleIdx] = useState(0);
  const [includeAi, setIncludeAi] = useState(true);

  // Live API Runner mode: JSON audit vs Streaming AI ask
  const [runnerMode, setRunnerMode] = useState<RunnerMode>("audit");

  // POST /api/v1/audit state
  const [isSending, setIsSending] = useState(false);
  const [responseMeta, setResponseMeta] = useState<{
    status: number;
    latencyMs: number;
    bytes?: number;
  } | null>(null);
  const [responseJson, setResponseJson] = useState<string>("");
  const [lastRecord, setLastRecord] = useState<AuditRecord | null>(null);

  // POST /api/v1/ask streaming state
  const [askQuestion, setAskQuestion] = useState(ASK_QUICK_PROMPTS[0].prompt);
  const [isStreamingAsk, setIsStreamingAsk] = useState(false);
  const [askStreamText, setAskStreamText] = useState("");
  const [askStreamMeta, setAskStreamMeta] = useState<{
    status: number;
    mode: string;
    chunks: number;
    latencyMs: number;
    done: boolean;
  } | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const sample = SAMPLE_PLC_PROJECTS[selectedSampleIdx] ?? SAMPLE_PLC_PROJECTS[0];
  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";

  const maskedKey = aiConfig.apiKey?.trim()
    ? `${aiConfig.apiKey.slice(0, 6)}...`
    : "YOUR_AI_PROVIDER_API_KEY";

  const codeSnippets: Record<SnippetTab, string> = {
    curl: `curl -X POST "${origin}/api/v1/audit" \\
  -H "Content-Type: application/json" \\
  -d '{
    "fileName": "${sample.fileName}",
    "platform": "${sample.platform}",
    "clientName": "${sample.clientName}",
    "integratorName": "${sample.integratorName}",
    "auditStage": "${sample.auditStage}",
    "content": "<RSLogix5000Content ...> ... </RSLogix5000Content>",
    "ai": {
      "enabled": ${includeAi},
      "provider": "${aiConfig.provider}",
      "model": "${aiConfig.model}",
      "apiKey": "${maskedKey}"
    }
  }'`,
    multipart: `# Upload a real .L5X / .scl / .TcPOU / .st PLC export directly via multipart/form-data
# Minimal 1-liner: curl -F "file=@CasePacker.L5X" "${origin}/api/v1/audit"
curl -X POST "${origin}/api/v1/audit" \\
  -F "file=@${sample.fileName}" \\
  -F "platform=${sample.platform}" \\
  -F "clientName=${sample.clientName}" \\
  -F "integratorName=${sample.integratorName}" \\
  -F "auditStage=${sample.auditStage}" \\
  -F "aiEnabled=${includeAi}" \\
  -F "aiProvider=${aiConfig.provider}" \\
  -F "aiModel=${aiConfig.model}" \\
  -F "aiApiKey=${maskedKey}"`,
    node: `// Node.js / TypeScript — Programmatic PLC + AI Audit API Call
const res = await fetch("${origin}/api/v1/audit", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    fileName: "${sample.fileName}",
    platform: "${sample.platform}", // or "auto"
    clientName: "${sample.clientName}",
    integratorName: "${sample.integratorName}",
    auditStage: "${sample.auditStage}",
    content: plcFileContents,
    ai: {
      enabled: ${includeAi},
      provider: "${aiConfig.provider}", // gateway | openai | anthropic | google | openai-compatible
      model: "${aiConfig.model}",
      // Omit apiKey if configured in server .env.local
      apiKey: process.env.AI_GATEWAY_API_KEY,
    },
  }),
});

const audit = await res.json();
console.log("Health Score:", audit.healthScore, "Grade:", audit.grade);
console.log("AI Verdict:", audit.aiReview?.integratorReadinessVerdict);`,
    python: `# Python — Automate Pre-FAT PLC Audits from CI or Engineering Scripts
import os, requests

with open("${sample.fileName}", "r", encoding="utf-8") as f:
    plc_code = f.read()

response = requests.post(
    "${origin}/api/v1/audit",
    json={
        "fileName": "${sample.fileName}",
        "platform": "${sample.platform}",
        "clientName": "${sample.clientName}",
        "integratorName": "${sample.integratorName}",
        "auditStage": "${sample.auditStage}",
        "content": plc_code,
        "ai": {
            "enabled": ${includeAi ? "True" : "False"},
            "provider": "${aiConfig.provider}",
            "model": "${aiConfig.model}",
            "apiKey": os.environ.get("AI_GATEWAY_API_KEY"),
        },
    },
    timeout=90,
)
audit = response.json()
print(f"Health: {audit['healthScore']}/100 ({audit['grade']})")
print(f"Findings: {len(audit['findings'])}")`,
  };

  const handleCopySnippet = () => {
    void navigator.clipboard.writeText(codeSnippets[langTab]);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleCopyOutput = (text: string) => {
    if (!text) return;
    void navigator.clipboard.writeText(text);
    setCopiedOutput(true);
    setTimeout(() => setCopiedOutput(false), 1500);
  };

  const handleLiveApiTest = async () => {
    setIsSending(true);
    setResponseJson("");
    setLastRecord(null);
    const t0 = performance.now();
    try {
      const res = await fetch("/api/v1/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: sample.fileName,
          content: sample.content,
          platform: sample.platform,
          clientName: sample.clientName,
          integratorName: sample.integratorName,
          projectCode: sample.projectCode,
          machineType: sample.machineType,
          auditStage: sample.auditStage,
          ai: {
            ...aiConfig,
            enabled: includeAi,
          },
        }),
      });
      const latencyMs = Math.round(performance.now() - t0);
      const data = await res.json();
      const pretty = JSON.stringify(data, null, 2);
      setResponseMeta({
        status: res.status,
        latencyMs,
        bytes: new TextEncoder().encode(pretty).length,
      });
      setResponseJson(pretty);
      if (res.ok && data?.id) {
        setLastRecord(data as AuditRecord);
      }
    } catch (err) {
      const errPretty = JSON.stringify(
        { error: err instanceof Error ? err.message : "Request failed" },
        null,
        2
      );
      setResponseMeta({
        status: 0,
        latencyMs: Math.round(performance.now() - t0),
        bytes: errPretty.length,
      });
      setResponseJson(errPretty);
    } finally {
      setIsSending(false);
    }
  };

  const handleStopAskStream = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsStreamingAsk(false);
    setAskStreamMeta((prev) => (prev ? { ...prev, done: true } : prev));
  };

  const handleLiveAskStream = async () => {
    const trimmedQuestion = askQuestion.trim();
    if (!trimmedQuestion || isStreamingAsk) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsStreamingAsk(true);
    setAskStreamText("");
    setAskStreamMeta(null);

    const t0 = performance.now();
    try {
      // Parse the selected sample PLC project & run deterministic static rules so /api/v1/ask
      // gets rich project tags, routines, and findings context immediately.
      const parsedProject = parsePlcSource(
        sample.fileName,
        sample.content,
        sample.platform
      );
      const staticAudit = runStaticPlcAudit(parsedProject);

      const res = await fetch("/api/v1/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          question: trimmedQuestion,
          project: parsedProject,
          findings: staticAudit.findings,
          ai: aiConfig,
        }),
      });

      const mode = res.headers.get("X-ScanGuard-Mode") || "live";

      if (!res.ok || !res.body) {
        const errPayload = await res.json().catch(() => ({ error: res.statusText }));
        setAskStreamMeta({
          status: res.status,
          mode,
          chunks: 0,
          latencyMs: Math.round(performance.now() - t0),
          done: true,
        });
        setAskStreamText(
          `Error (HTTP ${res.status}): ${errPayload?.error || "Streaming failed"}`
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";
      let chunkCount = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunkCount += 1;
        accumulated += decoder.decode(value, { stream: true });
        setAskStreamText(accumulated);
        setAskStreamMeta({
          status: res.status,
          mode,
          chunks: chunkCount,
          latencyMs: Math.round(performance.now() - t0),
          done: false,
        });
      }

      // Flush any trailing multi-byte UTF-8 sequence
      const trailing = decoder.decode();
      if (trailing) {
        accumulated += trailing;
        setAskStreamText(accumulated);
      }

      setAskStreamMeta({
        status: res.status,
        mode,
        chunks: chunkCount,
        latencyMs: Math.round(performance.now() - t0),
        done: true,
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setAskStreamText((prev) =>
          prev ? `${prev}\n\n[Stream aborted by user]` : "[Stream aborted by user]"
        );
      } else {
        setAskStreamMeta({
          status: 0,
          mode: "error",
          chunks: 0,
          latencyMs: Math.round(performance.now() - t0),
          done: true,
        });
        setAskStreamText(
          `Network error: ${
            err instanceof Error ? err.message : "Failed to reach /api/v1/ask"
          }`
        );
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsStreamingAsk(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-3 text-black sm:p-4">
      {/* SECTION 1: Win98 Developer Utility Hero Window */}
      <section className="win98-raised rounded-none">
        <div className="win98-titlebar flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-[11px]">
          <div className="flex items-center gap-1.5 font-bold">
            <Terminal className="h-3.5 w-3.5 text-[#00ff00]" />
            <span>ScanGuard 98 — REST API &amp; AI Orchestration Utility</span>
          </div>
          <span className="font-mono text-[10px] text-[#dce6ff]">
            HTTP JSON &amp; Streaming Endpoints
          </span>
        </div>

        <div className="p-3.5">
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-end">
            <div>
              <h1 className="text-lg font-bold tracking-tight text-black sm:text-xl">
                Use Static + AI PLC Auditing as an API Call
              </h1>
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-[#202020]">
                Every capability in ScanGuard is exposed as a clean JSON or streaming
                HTTP API. Small system integrators—or your own internal scripts and CI
                pipelines—can submit{" "}
                <code className="border border-[#808080] bg-white px-1 py-0.5 font-mono text-[11px] font-bold text-[#000080]">
                  .L5X / .SCL / .TcPOU / .ST
                </code>{" "}
                exports and receive deterministic findings + structured AI remediation
                JSON in one call.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5 font-mono text-[10px]">
              <span className="win98-sunken-gray inline-flex items-center gap-1.5 px-2 py-1 font-bold text-black">
                <span className="h-2 w-2 border border-black bg-[#008000]" />
                Provider: {aiConfig.provider}
              </span>
              <span className="win98-sunken-gray px-2 py-1 text-black">
                {aiConfig.model}
              </span>
            </div>
          </div>

          {/* Raised Endpoint Summary Boxes */}
          <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                method: "POST",
                path: "/api/v1/audit",
                desc: "Parse + Static + AI JSON audit",
                targetMode: "audit" as RunnerMode,
              },
              {
                method: "POST",
                path: "/api/v1/ai-review",
                desc: "Standalone AI semantic review",
                targetMode: null,
              },
              {
                method: "POST",
                path: "/api/v1/ask",
                desc: "Streaming AI PLC code copilot",
                targetMode: "ask" as RunnerMode,
              },
              {
                method: "GET",
                path: "/api/v1/health",
                desc: "Capabilities & AI status",
                targetMode: null,
              },
            ].map((ep) => {
              const clickable = ep.targetMode !== null;
              const active = ep.targetMode === runnerMode;
              return (
                <div
                  key={ep.path}
                  onClick={clickable ? () => setRunnerMode(ep.targetMode!) : undefined}
                  role={clickable ? "button" : undefined}
                  tabIndex={clickable ? 0 : undefined}
                  onKeyDown={
                    clickable
                      ? (e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setRunnerMode(ep.targetMode!);
                          }
                        }
                      : undefined
                  }
                  className={`rounded-none p-2.5 text-left ${
                    active
                      ? "border-2 border-t-[#404040] border-l-[#404040] border-r-white border-b-white bg-[#000080] text-white"
                      : clickable
                        ? "win98-btn cursor-pointer text-black"
                        : "win98-sunken-gray text-black"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 font-mono text-xs">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={`shrink-0 border px-1 py-0 text-[9px] font-bold ${
                          active
                            ? "border-white bg-[#ffff00] text-black"
                            : ep.method === "POST"
                              ? "border-black bg-[#000080] text-white"
                              : "border-black bg-[#008000] text-white"
                        }`}
                      >
                        {ep.method}
                      </span>
                      <span className="truncate font-bold">{ep.path}</span>
                    </div>
                    {clickable ? (
                      <span
                        className={`shrink-0 font-mono text-[9px] font-bold uppercase ${
                          active ? "text-[#ffff99]" : "text-[#000080]"
                        }`}
                      >
                        {active ? "ACTIVE" : "TRY"}
                      </span>
                    ) : null}
                  </div>
                  <p
                    className={`mt-1 text-[11px] ${
                      active ? "text-[#dce6ff]" : "text-[#404040]"
                    }`}
                  >
                    {ep.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 2: Code Snippets & Interactive Live Runner */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left 6 cols: Client Integration Snippets */}
        <div className="win98-raised flex flex-col rounded-none lg:col-span-6">
          <div className="win98-titlebar flex items-center justify-between px-2 py-1 text-[11px]">
            <div className="flex items-center gap-1.5 font-bold">
              <Code2 className="h-3.5 w-3.5 text-[#ffff80]" />
              <span>Client Integration Snippets</span>
            </div>
            <span className="font-mono text-[10px] text-[#dce6ff]">
              {sample.fileName}
            </span>
          </div>

          <div className="flex flex-1 flex-col p-3">
            {/* Property Sheet Tab Header Bar + Cleanly Positioned Raised Copy Button */}
            <div className="relative z-10 flex flex-wrap items-end justify-between gap-2 pl-1">
              <div
                role="tablist"
                aria-label="Snippet language"
                className="flex flex-wrap items-end gap-0.5"
              >
                {(
                  [
                    { id: "curl", label: "cURL" },
                    { id: "multipart", label: "Multipart" },
                    { id: "node", label: "Node" },
                    { id: "python", label: "Python" },
                  ] as const
                ).map((tab) => {
                  const active = langTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      aria-selected={active}
                      type="button"
                      onClick={() => setLangTab(tab.id)}
                      className={`${
                        active
                          ? "win98-tab-active text-black"
                          : "win98-tab text-[#202020]"
                      } font-mono text-[11px]`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleCopySnippet}
                className="win98-btn mb-1 inline-flex items-center gap-1 rounded-none px-2.5 py-1 font-mono text-[10px] font-bold text-black"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-[#008000]" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copy
                  </>
                )}
              </button>
            </div>

            {/* Tab Page Containing Classic DOS / Terminal Black + Bright Green Code Well */}
            <div className="win98-raised relative z-0 flex flex-1 flex-col rounded-none p-2.5">
              <pre className="max-h-[420px] flex-1 overflow-auto border-2 border-t-[#808080] border-l-[#808080] border-r-white border-b-white bg-black p-3 font-mono text-[11px] leading-relaxed text-[#00ff00]">
                {codeSnippets[langTab]}
              </pre>

              <fieldset className="win98-groupbox mt-3 rounded-none p-2.5 text-xs text-black">
                <legend className="flex items-center gap-1 px-1 font-bold text-[#000080]">
                  <Server className="h-3 w-3" />
                  Flexible AI Authentication &amp; Multipart Uploads
                </legend>
                <p className="text-[11px] leading-relaxed text-[#202020]">
                  Set{" "}
                  <code className="border border-[#808080] bg-white px-1 font-mono text-[10px] font-bold text-black">
                    AI_GATEWAY_API_KEY
                  </code>{" "}
                  (or OpenAI/Anthropic/Gemini keys) in{" "}
                  <code className="border border-[#808080] bg-white px-1 font-mono text-[10px] font-bold text-black">
                    .env.local
                  </code>{" "}
                  for managed server-side calls, OR pass a per-request{" "}
                  <code className="font-mono font-bold text-[#000080]">ai.apiKey</code> /{" "}
                  <code className="font-mono font-bold text-[#000080]">aiApiKey</code>{" "}
                  form field. Set{" "}
                  <code className="font-mono font-bold text-black">
                    SCANGUARD_API_KEY
                  </code>{" "}
                  or issue a scoped key below to authenticate via the{" "}
                  <code className="font-mono font-bold text-black">x-api-key</code>{" "}
                  header.
                </p>
              </fieldset>
            </div>
          </div>
        </div>

        {/* Right 6 cols: Live API Request Runner */}
        <div className="win98-raised flex flex-col rounded-none lg:col-span-6">
          <div className="win98-titlebar flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-[11px]">
            <div className="flex items-center gap-1.5 font-bold">
              {runnerMode === "audit" ? (
                <Zap className="h-3.5 w-3.5 text-[#ffff80]" />
              ) : (
                <MessageSquareCode className="h-3.5 w-3.5 text-[#ffff80]" />
              )}
              <span>Live API Request Runner</span>
            </div>
            <span className="font-mono text-[10px] text-[#dce6ff]">
              {runnerMode === "audit" ? "POST /api/v1/audit" : "POST /api/v1/ask"}
            </span>
          </div>

          <div className="flex flex-1 flex-col p-3">
            {/* Mode Toggle: Audit JSON vs Ask Streaming */}
            <div className="mb-3 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setRunnerMode("audit")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-none px-2.5 py-1.5 font-mono text-[11px] font-bold ${
                  runnerMode === "audit"
                    ? "border-2 border-t-[#404040] border-l-[#404040] border-r-white border-b-white bg-[#000080] text-white"
                    : "win98-btn text-black"
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                POST /api/v1/audit
              </button>
              <button
                type="button"
                onClick={() => setRunnerMode("ask")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-none px-2.5 py-1.5 font-mono text-[11px] font-bold ${
                  runnerMode === "ask"
                    ? "border-2 border-t-[#404040] border-l-[#404040] border-r-white border-b-white bg-[#000080] text-white"
                    : "win98-btn text-black"
                }`}
              >
                <MessageSquareCode className="h-3.5 w-3.5" />
                POST /api/v1/ask (Streaming)
              </button>
            </div>

            {/* Shared Sample PLC Payload Selector */}
            <fieldset className="win98-groupbox space-y-2.5 rounded-none p-2.5">
              <legend className="px-1 font-mono text-[10px] font-bold uppercase text-black">
                Request Configuration ({SAMPLE_PLC_PROJECTS.length} Sample Vendors)
              </legend>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-black">
                  Sample PLC Payload:
                </label>
                <select
                  value={selectedSampleIdx}
                  onChange={(e) => setSelectedSampleIdx(Number(e.target.value))}
                  className="win98-input w-full rounded-none px-2 py-1 text-xs text-black"
                >
                  {SAMPLE_PLC_PROJECTS.map((s, idx) => (
                    <option key={s.id} value={idx}>
                      {s.title} ({s.fileName})
                    </option>
                  ))}
                </select>
              </div>

              {runnerMode === "audit" ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-black">
                    <input
                      type="checkbox"
                      checked={includeAi}
                      onChange={(e) => setIncludeAi(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#000080]"
                    />
                    Include AI Deep-Review ({aiConfig.provider} / {aiConfig.model})
                  </label>

                  <button
                    type="button"
                    disabled={isSending}
                    onClick={() => void handleLiveApiTest()}
                    className="win98-btn-primary inline-flex items-center gap-1.5 rounded-none px-3.5 py-1.5 text-xs text-black"
                  >
                    {isSending ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#000080]" />{" "}
                        Calling API...
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 text-[#008000]" /> Execute POST
                        /api/v1/audit
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <label className="text-[11px] font-bold text-black">
                      PLC Engineering Question:
                    </label>
                    <div className="flex flex-wrap items-center gap-1">
                      {ASK_QUICK_PROMPTS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setAskQuestion(preset.prompt)}
                          className="win98-btn rounded-none px-2 py-0.5 font-mono text-[10px] font-bold text-black"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    value={askQuestion}
                    onChange={(e) => setAskQuestion(e.target.value)}
                    placeholder="Ask about safety interlocks, duplicate coils, scan-time risks, or request refactored PLC code..."
                    className="win98-input w-full rounded-none p-2 text-xs text-black"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-[#404040]">
                      Provider: {aiConfig.provider} / {aiConfig.model}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {isStreamingAsk ? (
                        <button
                          type="button"
                          onClick={handleStopAskStream}
                          className="win98-btn inline-flex items-center gap-1 rounded-none px-2.5 py-1 text-xs font-bold text-[#990000]"
                        >
                          <Square className="h-3 w-3 fill-current" /> Stop
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={isStreamingAsk || !askQuestion.trim()}
                        onClick={() => void handleLiveAskStream()}
                        className="win98-btn-primary inline-flex items-center gap-1.5 rounded-none px-3.5 py-1.5 text-xs text-black"
                      >
                        {isStreamingAsk ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#000080]" />{" "}
                            Streaming chunks...
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5 text-[#008000]" /> Stream POST
                            /api/v1/ask
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </fieldset>

            {/* Response Metadata Status Strip + DOS Terminal Output Panel */}
            {runnerMode === "audit" ? (
              <div className="mt-3 flex flex-1 flex-col">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                    <span className="font-bold uppercase text-black">
                      JSON Output Terminal
                    </span>
                    {responseMeta ? (
                      <>
                        <span
                          className={`border px-1.5 py-0.5 font-bold ${
                            responseMeta.status >= 200 && responseMeta.status < 300
                              ? "border-[#006600] bg-[#e6ffe6] text-[#006600]"
                              : "border-[#990000] bg-[#fff0f0] text-[#990000]"
                          }`}
                        >
                          HTTP {responseMeta.status}
                        </span>
                        <span className="win98-sunken-gray px-1.5 py-0.5 tabular-nums text-black">
                          {responseMeta.latencyMs}ms
                        </span>
                        {responseMeta.bytes ? (
                          <span className="win98-sunken-gray px-1.5 py-0.5 tabular-nums text-black">
                            {(responseMeta.bytes / 1024).toFixed(1)} KB
                          </span>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {responseJson ? (
                      <button
                        type="button"
                        onClick={() => handleCopyOutput(responseJson)}
                        className="win98-btn inline-flex items-center gap-1 rounded-none px-2 py-0.5 font-mono text-[10px] font-bold text-black"
                      >
                        {copiedOutput ? (
                          <>
                            <Check className="h-3 w-3 text-[#008000]" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Copy JSON
                          </>
                        )}
                      </button>
                    ) : null}
                    {lastRecord ? (
                      <button
                        type="button"
                        onClick={() => onImportApiResult(lastRecord)}
                        className="win98-btn-primary inline-flex items-center gap-1 rounded-none px-2.5 py-0.5 font-mono text-[10px] text-black"
                      >
                        Open in Workbench
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    ) : null}
                  </div>
                </div>
                <pre className="h-[310px] overflow-auto whitespace-pre-wrap border-2 border-t-[#808080] border-l-[#808080] border-r-white border-b-white bg-black p-3 font-mono text-[11px] leading-relaxed text-[#00ff00]">
                  {responseJson ||
                    'C:\\SCANGUARD> Click "Execute POST /api/v1/audit" to inspect live JSON output.'}
                </pre>
              </div>
            ) : (
              <div className="mt-3 flex flex-1 flex-col">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                    <span className="font-bold uppercase text-black">
                      Streaming AI Terminal
                    </span>
                    {askStreamMeta ? (
                      <>
                        <span
                          className={`border px-1.5 py-0.5 font-bold ${
                            askStreamMeta.status >= 200 && askStreamMeta.status < 300
                              ? askStreamMeta.done
                                ? "border-[#006600] bg-[#e6ffe6] text-[#006600]"
                                : "border-[#000080] bg-[#eef2ff] text-[#000080]"
                              : "border-[#990000] bg-[#fff0f0] text-[#990000]"
                          }`}
                        >
                          {askStreamMeta.done
                            ? `HTTP ${askStreamMeta.status}`
                            : "STREAMING"}
                        </span>
                        <span className="win98-sunken-gray px-1.5 py-0.5 uppercase text-black">
                          {askStreamMeta.mode}
                        </span>
                        <span className="win98-sunken-gray px-1.5 py-0.5 tabular-nums text-black">
                          {askStreamMeta.chunks} chunks
                        </span>
                        <span className="win98-sunken-gray px-1.5 py-0.5 tabular-nums text-black">
                          {askStreamMeta.latencyMs}ms
                        </span>
                      </>
                    ) : null}
                  </div>
                  {askStreamText ? (
                    <button
                      type="button"
                      onClick={() => handleCopyOutput(askStreamText)}
                      className="win98-btn inline-flex items-center gap-1 rounded-none px-2 py-0.5 font-mono text-[10px] font-bold text-black"
                    >
                      {copiedOutput ? (
                        <>
                          <Check className="h-3 w-3 text-[#008000]" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Copy Output
                        </>
                      )}
                    </button>
                  ) : null}
                </div>
                <pre className="h-[245px] overflow-auto whitespace-pre-wrap border-2 border-t-[#808080] border-l-[#808080] border-r-white border-b-white bg-black p-3 font-mono text-[11px] leading-relaxed text-[#00ff00]">
                  {askStreamText ||
                    'C:\\SCANGUARD> Click "Stream POST /api/v1/ask" to watch real-time PLC AI output.'}
                  {isStreamingAsk ? (
                    <span className="ml-0.5 inline-block animate-pulse text-[#ffff00]">
                      _
                    </span>
                  ) : null}
                </pre>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 3: Scoped Integrator API Keys Management */}
      <section className="space-y-2">
        <div className="flex items-center gap-1.5 px-1 font-mono text-[10px] font-bold uppercase text-[#202020]">
          <KeyRound className="h-3.5 w-3.5 text-[#000080]" />
          <span>Integrator Access &amp; CI Credentials (SHA-256 &amp; RLS)</span>
        </div>

        <ApiKeysPanel
          isSignedIn={isSignedIn}
          supabaseConfigured={supabaseConfigured}
          userEmail={userEmail}
          onOpenAuth={onOpenAuth}
        />
      </section>
    </div>
  );
}
