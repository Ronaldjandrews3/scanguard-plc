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
    <div className="mx-auto max-w-6xl space-y-8 p-6 lg:p-8">
      {/* SECTION 1: API & Orchestration Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_20px_50px_-24px_rgba(0,0,0,0.85)] backdrop-blur-md">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-10 h-52 w-96 rounded-full bg-cyan-500/[0.08] blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-12 h-44 w-80 rounded-full bg-amber-500/[0.06] blur-3xl"
        />

        <div className="relative flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/12 px-3 py-1 font-mono text-[11px] font-semibold tracking-wide text-cyan-300">
              <Terminal className="h-3.5 w-3.5" />
              REST API &amp; AI ORCHESTRATION HUB
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
              Use Static + AI PLC Auditing as an API Call
            </h1>
            <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-zinc-400">
              Every capability in ScanGuard is exposed as a clean JSON or streaming HTTP
              API. Small system integrators—or your own internal scripts and CI
              pipelines—can submit
              <code className="mx-1 rounded border border-white/[0.08] bg-zinc-950/90 px-1.5 py-0.5 font-mono text-amber-300">
                .L5X / .SCL / .TcPOU / .ST
              </code>
              exports and receive deterministic findings + structured AI remediation JSON
              in one call.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 font-mono text-[10px]">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-zinc-950/75 px-2.5 py-1.5 text-zinc-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Provider: {aiConfig.provider}
            </span>
            <span className="rounded-lg border border-white/[0.08] bg-zinc-950/75 px-2.5 py-1.5 text-zinc-400">
              {aiConfig.model}
            </span>
          </div>
        </div>

        {/* Endpoint Selector Cards */}
        <div className="relative mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              method: "POST",
              path: "/api/v1/audit",
              desc: "Parse + Static + AI JSON audit",
              targetMode: "audit" as RunnerMode,
              accent: "amber",
            },
            {
              method: "POST",
              path: "/api/v1/ai-review",
              desc: "Standalone AI semantic review",
              targetMode: null,
              accent: "zinc",
            },
            {
              method: "POST",
              path: "/api/v1/ask",
              desc: "Streaming AI PLC code copilot",
              targetMode: "ask" as RunnerMode,
              accent: "cyan",
            },
            {
              method: "GET",
              path: "/api/v1/health",
              desc: "Capabilities & AI status",
              targetMode: null,
              accent: "zinc",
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
                className={`group rounded-xl border p-3.5 transition ${
                  active
                    ? ep.accent === "cyan"
                      ? "border-cyan-500/50 bg-cyan-500/[0.08] shadow-[inset_0_1px_0_rgba(34,211,238,0.16)]"
                      : "border-amber-500/50 bg-amber-500/[0.08] shadow-[inset_0_1px_0_rgba(251,191,36,0.16)]"
                    : clickable
                      ? "cursor-pointer border-white/[0.07] bg-zinc-950/75 hover:border-white/[0.16] hover:bg-zinc-950"
                      : "border-white/[0.06] bg-zinc-950/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                        ep.method === "POST"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-emerald-500/20 text-emerald-300"
                      }`}
                    >
                      {ep.method}
                    </span>
                    <span className="truncate font-semibold text-zinc-100">
                      {ep.path}
                    </span>
                  </div>
                  {clickable ? (
                    <span
                      className={`shrink-0 font-mono text-[9px] uppercase tracking-wider ${
                        active
                          ? ep.accent === "cyan"
                            ? "text-cyan-300"
                            : "text-amber-300"
                          : "text-zinc-500 group-hover:text-zinc-300"
                      }`}
                    >
                      {active ? "ACTIVE" : "TRY"}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1.5 text-[11px] text-zinc-400">{ep.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 2: Code Snippets & Interactive Live Runner */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-amber-400/90">
              01 / Interactive Console
            </span>
            <span className="text-zinc-700">•</span>
            <span className="text-xs text-zinc-400">
              Generate client requests or execute live against your running Next.js API
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Code Snippets Card */}
          <div className="flex flex-col rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md lg:col-span-6">
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/12 text-amber-400">
                  <Code2 className="h-3.5 w-3.5" />
                </div>
                <h2 className="text-sm font-semibold text-zinc-100">
                  Client Integration Snippets
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-zinc-950/90 p-0.5">
                  {(["curl", "multipart", "node", "python"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setLangTab(tab)}
                      className={`rounded-lg px-2.5 py-1 font-mono text-[11px] uppercase transition-all duration-150 ${
                        langTab === tab
                          ? "bg-white/[0.1] font-semibold text-amber-300 shadow-sm"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleCopySnippet}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-zinc-950/90 px-2.5 py-1.5 font-mono text-[10px] font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy
                    </>
                  )}
                </button>
              </div>
            </div>

            <pre className="max-h-[420px] flex-1 overflow-auto rounded-xl border border-white/[0.07] bg-[#06080d] p-4 font-mono text-[11px] leading-relaxed text-cyan-100 shadow-inner">
              {codeSnippets[langTab]}
            </pre>

            <div className="mt-4 rounded-xl border border-white/[0.07] bg-zinc-950/65 p-3.5 text-xs text-zinc-400">
              <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
                <Server className="h-3.5 w-3.5 text-cyan-400" />
                Flexible AI Authentication &amp; Multipart Uploads
              </div>
              <p className="mt-1 text-[11px] leading-relaxed">
                Set <code className="font-mono text-zinc-200">AI_GATEWAY_API_KEY</code>{" "}
                (or OpenAI/Anthropic/Gemini keys) in{" "}
                <code className="font-mono text-zinc-200">.env.local</code> for managed
                server-side calls, OR pass a per-request{" "}
                <code className="font-mono text-amber-300">ai.apiKey</code> /{" "}
                <code className="font-mono text-amber-300">aiApiKey</code> form field.
                Set <code className="font-mono text-zinc-200">SCANGUARD_API_KEY</code>{" "}
                or issue a scoped key below to authenticate via the{" "}
                <code className="font-mono text-zinc-200">x-api-key</code> header.
              </p>
            </div>
          </div>

          {/* Live API Test Runner Card */}
          <div className="flex flex-col rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md lg:col-span-6">
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border ${
                    runnerMode === "audit"
                      ? "border-emerald-500/30 bg-emerald-500/12 text-emerald-400"
                      : "border-cyan-500/30 bg-cyan-500/12 text-cyan-400"
                  }`}
                >
                  {runnerMode === "audit" ? (
                    <Zap className="h-3.5 w-3.5" />
                  ) : (
                    <MessageSquareCode className="h-3.5 w-3.5" />
                  )}
                </div>
                <h2 className="text-sm font-semibold text-zinc-100">
                  Live API Request Runner
                </h2>
              </div>

              {/* Clean Structured Response Metadata Pills */}
              {runnerMode === "audit" && responseMeta ? (
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold ${
                      responseMeta.status >= 200 && responseMeta.status < 300
                        ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-300"
                        : "border-red-500/35 bg-red-500/12 text-red-300"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        responseMeta.status >= 200 && responseMeta.status < 300
                          ? "bg-emerald-400"
                          : "bg-red-400"
                      }`}
                    />
                    HTTP {responseMeta.status}
                  </span>
                  <span className="rounded-full border border-white/[0.08] bg-zinc-950/85 px-2.5 py-0.5 tabular-nums text-zinc-300">
                    {responseMeta.latencyMs}ms
                  </span>
                  {responseMeta.bytes ? (
                    <span className="rounded-full border border-white/[0.08] bg-zinc-950/85 px-2.5 py-0.5 tabular-nums text-zinc-400">
                      {(responseMeta.bytes / 1024).toFixed(1)} KB
                    </span>
                  ) : null}
                </div>
              ) : null}

              {runnerMode === "ask" && askStreamMeta ? (
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold ${
                      askStreamMeta.status >= 200 && askStreamMeta.status < 300
                        ? askStreamMeta.done
                          ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-300"
                          : "border-cyan-500/35 bg-cyan-500/12 text-cyan-300"
                        : "border-red-500/35 bg-red-500/12 text-red-300"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        askStreamMeta.done
                          ? askStreamMeta.status >= 200 && askStreamMeta.status < 300
                            ? "bg-emerald-400"
                            : "bg-red-400"
                          : "animate-pulse bg-cyan-400"
                      }`}
                    />
                    {askStreamMeta.done ? `HTTP ${askStreamMeta.status}` : "STREAMING"}
                  </span>
                  <span className="rounded-full border border-white/[0.08] bg-zinc-950/85 px-2 py-0.5 uppercase text-zinc-300">
                    {askStreamMeta.mode}
                  </span>
                  <span className="rounded-full border border-white/[0.08] bg-zinc-950/85 px-2 py-0.5 tabular-nums text-zinc-300">
                    {askStreamMeta.chunks} chunks
                  </span>
                  <span className="rounded-full border border-white/[0.08] bg-zinc-950/85 px-2 py-0.5 tabular-nums text-zinc-400">
                    {askStreamMeta.latencyMs}ms
                  </span>
                </div>
              ) : null}
            </div>

            {/* Live Tester Mode Toggle */}
            <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-zinc-950/90 p-1">
              <button
                type="button"
                onClick={() => setRunnerMode("audit")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-mono text-[11px] font-semibold transition-all duration-150 ${
                  runnerMode === "audit"
                    ? "bg-amber-500/15 text-amber-300 shadow-[inset_0_1px_0_rgba(251,191,36,0.2)] ring-1 ring-amber-500/45"
                    : "text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-200"
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                POST /api/v1/audit (JSON)
              </button>
              <button
                type="button"
                onClick={() => setRunnerMode("ask")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-mono text-[11px] font-semibold transition-all duration-150 ${
                  runnerMode === "ask"
                    ? "bg-cyan-500/15 text-cyan-300 shadow-[inset_0_1px_0_rgba(34,211,238,0.2)] ring-1 ring-cyan-500/45"
                    : "text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-200"
                }`}
              >
                <MessageSquareCode className="h-3.5 w-3.5" />
                POST /api/v1/ask (Streaming AI)
              </button>
            </div>

            {/* Shared Sample PLC Payload Selector */}
            <div className="space-y-3">
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  Sample PLC Payload ({SAMPLE_PLC_PROJECTS.length} vendors)
                </label>
                <select
                  value={selectedSampleIdx}
                  onChange={(e) => setSelectedSampleIdx(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/[0.08] bg-zinc-950/90 px-3 py-2 text-xs text-zinc-100 focus:border-amber-500/70 focus:outline-none"
                >
                  {SAMPLE_PLC_PROJECTS.map((s, idx) => (
                    <option key={s.id} value={idx}>
                      {s.title} ({s.fileName})
                    </option>
                  ))}
                </select>
              </div>

              {runnerMode === "audit" ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-zinc-950/55 px-3 py-2.5">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={includeAi}
                      onChange={(e) => setIncludeAi(e.target.checked)}
                      className="rounded border-zinc-700 accent-amber-500"
                    />
                    Include AI Deep-Review ({aiConfig.provider} / {aiConfig.model})
                  </label>

                  <button
                    type="button"
                    disabled={isSending}
                    onClick={() => void handleLiveApiTest()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-amber-400 to-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 shadow-[0_8px_20px_-8px_rgba(245,158,11,0.55)] transition hover:from-amber-300 hover:to-amber-400 disabled:opacity-50"
                  >
                    {isSending ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Calling API...
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" /> Execute POST /api/v1/audit
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
                      <label className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                        PLC Engineering Question (Streamed to /api/v1/ask)
                      </label>
                      <div className="flex flex-wrap items-center gap-1">
                        {ASK_QUICK_PROMPTS.map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setAskQuestion(preset.prompt)}
                            className="rounded-md border border-white/[0.08] bg-zinc-950 px-2 py-0.5 font-mono text-[10px] text-zinc-400 transition hover:border-cyan-500/45 hover:text-cyan-300"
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
                      className="w-full rounded-xl border border-white/[0.08] bg-zinc-950/90 p-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-500/70 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-zinc-500">
                      Provider: {aiConfig.provider} / {aiConfig.model}
                    </span>

                    <div className="flex items-center gap-2">
                      {isStreamingAsk ? (
                        <button
                          type="button"
                          onClick={handleStopAskStream}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-300 transition hover:bg-red-500/25"
                        >
                          <Square className="h-3 w-3 fill-current" /> Stop
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={isStreamingAsk || !askQuestion.trim()}
                        onClick={() => void handleLiveAskStream()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-cyan-400 to-cyan-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 shadow-[0_8px_20px_-8px_rgba(6,182,212,0.5)] transition hover:from-cyan-300 hover:to-cyan-400 disabled:opacity-50"
                      >
                        {isStreamingAsk ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Streaming
                            chunks...
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5" /> Stream POST /api/v1/ask
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Output Panel */}
            {runnerMode === "audit" ? (
              <div className="mt-4 flex flex-1 flex-col">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                    JSON Response Output
                  </span>
                  <div className="flex items-center gap-3">
                    {responseJson ? (
                      <button
                        type="button"
                        onClick={() => handleCopyOutput(responseJson)}
                        className="inline-flex items-center gap-1 font-mono text-[10px] text-zinc-400 transition hover:text-zinc-200"
                      >
                        {copiedOutput ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" /> Copied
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
                        className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300 transition hover:bg-amber-500/20"
                      >
                        Open in Workbench
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    ) : null}
                  </div>
                </div>
                <pre className="h-[310px] overflow-auto whitespace-pre-wrap rounded-xl border border-white/[0.07] bg-[#06080d] p-3.5 font-mono text-[11px] leading-relaxed text-emerald-200 shadow-inner">
                  {responseJson ||
                    '// Click "Execute POST /api/v1/audit" to send a live HTTP request and inspect the full JSON response.'}
                </pre>
              </div>
            ) : (
              <div className="mt-4 flex flex-1 flex-col">
                <div className="mb-1.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                      Live Streaming AI Output
                    </span>
                    {isStreamingAsk ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-500/12 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-400" />
                        receiving chunks
                      </span>
                    ) : null}
                  </div>
                  {askStreamText ? (
                    <button
                      type="button"
                      onClick={() => handleCopyOutput(askStreamText)}
                      className="inline-flex items-center gap-1 font-mono text-[10px] text-zinc-400 transition hover:text-zinc-200"
                    >
                      {copiedOutput ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Copy Output
                        </>
                      )}
                    </button>
                  ) : null}
                </div>
                <pre className="h-[235px] overflow-auto whitespace-pre-wrap rounded-xl border border-white/[0.07] bg-[#06080d] p-3.5 font-mono text-[11px] leading-relaxed text-cyan-100 shadow-inner">
                  {askStreamText ||
                    '// Click "Stream POST /api/v1/ask" to watch real-time text chunks stream from the PLC AI copilot endpoint.'}
                  {isStreamingAsk ? (
                    <span className="ml-0.5 inline-block animate-pulse text-amber-400">
                      ▋
                    </span>
                  ) : null}
                </pre>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 3: Scoped Integrator API Keys Management */}
      <section className="space-y-3 border-t border-white/[0.07] pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <KeyRound className="h-3.5 w-3.5 text-amber-400" />
            <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-amber-400/90">
              02 / Integrator Access &amp; CI Credentials
            </span>
            <span className="text-zinc-700">•</span>
            <span className="text-xs text-zinc-400">
              Mint revocable per-integrator API keys backed by SHA-256 hashing &amp; RLS
            </span>
          </div>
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
