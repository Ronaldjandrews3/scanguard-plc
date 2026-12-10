"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  Code2,
  Copy,
  Cpu,
  FileCheck2,
  FileCode2,
  Files,
  Layers,
  Loader2,
  Play,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { AI_PROVIDER_CATALOG } from "@/lib/ai/models";
import { SAMPLE_PLC_PROJECTS, type SamplePlcProject } from "@/lib/plc/samples";
import {
  PLATFORM_CATALOG,
  type AiClientConfig,
  type AiProviderId,
  type AuditRequestPayload,
  type AuditStage,
  type PlcPlatform,
} from "@/lib/plc/types";

interface NewAuditViewProps {
  aiConfig: AiClientConfig;
  serverConfiguredProviders: AiProviderId[];
  isRunning: boolean;
  errorMessage: string | null;
  onRunAudit: (payload: AuditRequestPayload) => void;
  onOpenSettings: () => void;
}

interface LoadedPlcFile {
  id: string;
  name: string;
  sizeBytes: number;
  content: string;
}

const SUPPORTED_VENDORS: PlcPlatform[] = [
  "rockwell",
  "siemens",
  "beckhoff",
  "codesys",
  "schneider",
  "omron",
  "mitsubishi",
];

interface VendorVisualStyle {
  dot: string;
  badge: string;
  borderAccent: string;
  hoverBorder: string;
  pillActive: string;
  glow: string;
}

const VENDOR_STYLES: Record<PlcPlatform, VendorVisualStyle> = {
  rockwell: {
    dot: "bg-rose-400",
    badge: "border-rose-500/30 bg-rose-500/12 text-rose-300",
    borderAccent: "before:bg-gradient-to-b before:from-rose-400 before:to-orange-500",
    hoverBorder: "hover:border-rose-400/45",
    pillActive: "border-rose-400/60 bg-rose-500/15 text-rose-200 ring-1 ring-rose-400/30",
    glow: "group-hover:shadow-[0_10px_30px_-14px_rgba(244,63,94,0.35)]",
  },
  siemens: {
    dot: "bg-cyan-400",
    badge: "border-cyan-500/30 bg-cyan-500/12 text-cyan-300",
    borderAccent: "before:bg-gradient-to-b before:from-cyan-400 before:to-teal-500",
    hoverBorder: "hover:border-cyan-400/45",
    pillActive: "border-cyan-400/60 bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-400/30",
    glow: "group-hover:shadow-[0_10px_30px_-14px_rgba(6,182,212,0.35)]",
  },
  beckhoff: {
    dot: "bg-amber-400",
    badge: "border-amber-500/30 bg-amber-500/12 text-amber-300",
    borderAccent: "before:bg-gradient-to-b before:from-amber-400 before:to-red-500",
    hoverBorder: "hover:border-amber-400/45",
    pillActive: "border-amber-400/60 bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/30",
    glow: "group-hover:shadow-[0_10px_30px_-14px_rgba(245,158,11,0.35)]",
  },
  codesys: {
    dot: "bg-indigo-400",
    badge: "border-indigo-500/30 bg-indigo-500/12 text-indigo-300",
    borderAccent: "before:bg-gradient-to-b before:from-indigo-400 before:to-violet-500",
    hoverBorder: "hover:border-indigo-400/45",
    pillActive:
      "border-indigo-400/60 bg-indigo-500/15 text-indigo-200 ring-1 ring-indigo-400/30",
    glow: "group-hover:shadow-[0_10px_30px_-14px_rgba(99,102,241,0.35)]",
  },
  schneider: {
    dot: "bg-emerald-400",
    badge: "border-emerald-500/30 bg-emerald-500/12 text-emerald-300",
    borderAccent: "before:bg-gradient-to-b before:from-emerald-400 before:to-green-500",
    hoverBorder: "hover:border-emerald-400/45",
    pillActive:
      "border-emerald-400/60 bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-400/30",
    glow: "group-hover:shadow-[0_10px_30px_-14px_rgba(16,185,129,0.35)]",
  },
  omron: {
    dot: "bg-sky-400",
    badge: "border-sky-500/30 bg-sky-500/12 text-sky-300",
    borderAccent: "before:bg-gradient-to-b before:from-sky-400 before:to-blue-500",
    hoverBorder: "hover:border-sky-400/45",
    pillActive: "border-sky-400/60 bg-sky-500/15 text-sky-200 ring-1 ring-sky-400/30",
    glow: "group-hover:shadow-[0_10px_30px_-14px_rgba(14,165,233,0.35)]",
  },
  mitsubishi: {
    dot: "bg-fuchsia-400",
    badge: "border-fuchsia-500/30 bg-fuchsia-500/12 text-fuchsia-300",
    borderAccent: "before:bg-gradient-to-b before:from-fuchsia-400 before:to-pink-500",
    hoverBorder: "hover:border-fuchsia-400/45",
    pillActive:
      "border-fuchsia-400/60 bg-fuchsia-500/15 text-fuchsia-200 ring-1 ring-fuchsia-400/30",
    glow: "group-hover:shadow-[0_10px_30px_-14px_rgba(217,70,239,0.35)]",
  },
  "generic-iec": {
    dot: "bg-zinc-400",
    badge: "border-zinc-600/40 bg-zinc-700/20 text-zinc-300",
    borderAccent: "before:bg-zinc-500",
    hoverBorder: "hover:border-zinc-500/60",
    pillActive: "border-zinc-500/60 bg-zinc-700/30 text-zinc-100 ring-1 ring-zinc-500/30",
    glow: "group-hover:shadow-[0_10px_30px_-14px_rgba(161,161,170,0.2)]",
  },
};

function getExtensionBadgeStyle(ext: string): { label: string; className: string } {
  const lower = ext.toLowerCase();
  if (lower === ".l5x" || lower === ".l5k") {
    return {
      label: ext.toUpperCase(),
      className: "border-rose-500/30 bg-rose-500/12 text-rose-300",
    };
  }
  if (lower === ".scl" || lower === ".awl" || lower === ".db") {
    return {
      label: ext.toUpperCase(),
      className: "border-cyan-500/30 bg-cyan-500/12 text-cyan-300",
    };
  }
  if (lower === ".tcpou" || lower === ".tcgvl") {
    return {
      label: ext,
      className: "border-amber-500/30 bg-amber-500/12 text-amber-300",
    };
  }
  if (lower === ".xef" || lower === ".xbd") {
    return {
      label: ext.toUpperCase(),
      className: "border-emerald-500/30 bg-emerald-500/12 text-emerald-300",
    };
  }
  if (lower === ".xml" || lower === ".exp") {
    return {
      label: ext.toUpperCase(),
      className: "border-indigo-500/30 bg-indigo-500/12 text-indigo-300",
    };
  }
  if (lower === ".st" || lower === ".il") {
    return {
      label: ext.toUpperCase(),
      className: "border-sky-500/30 bg-sky-500/12 text-sky-300",
    };
  }
  return {
    label: ext ? ext.toUpperCase() : "TEXT",
    className: "border-zinc-700 bg-zinc-800/80 text-zinc-300",
  };
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.focus();
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function extractXmlTagInner(xml: string, tagName: string): string {
  const regex = new RegExp(
    `<${tagName}\\b[^>]*>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([\\s\\S]*?))\\s*<\\/${tagName}>`,
    "i"
  );
  const match = xml.match(regex);
  if (!match) return "";
  return (match[1] ?? match[2] ?? "").trim();
}

function normalizeBatchFileContent(content: string): string {
  // When merging multiple TwinCAT .TcPOU / .TcGVL XML exports into a single batch,
  // extract each POU's Declaration + ST/IL implementation so the IEC parser detects
  // every block and variable cleanly without XML wrapper noise.
  if (/<TcPlcObject\b/i.test(content)) {
    const parts = content.split(/<Method\b/i);
    const mainChunk = parts[0] || "";
    const mainDecl = extractXmlTagInner(mainChunk, "Declaration");
    const mainSt =
      extractXmlTagInner(mainChunk, "ST") || extractXmlTagInner(mainChunk, "IL");

    if (mainDecl || mainSt) {
      const blocks: string[] = [];
      let endKeyword = "";
      if (/^\s*FUNCTION_BLOCK\b/im.test(mainDecl)) {
        endKeyword = "END_FUNCTION_BLOCK";
      } else if (/^\s*PROGRAM\b/im.test(mainDecl)) {
        endKeyword = "END_PROGRAM";
      } else if (/^\s*FUNCTION\b/im.test(mainDecl)) {
        endKeyword = "END_FUNCTION";
      }

      const mainLines = [mainDecl];
      if (mainSt) {
        mainLines.push("BEGIN", mainSt);
      }
      if (endKeyword && !new RegExp(`\\b${endKeyword}\\b`, "i").test(mainDecl + mainSt)) {
        mainLines.push(endKeyword);
      }
      blocks.push(mainLines.filter(Boolean).join("\n"));

      for (const methodChunk of parts.slice(1)) {
        const nameMatch = methodChunk.match(/\bName="([^"]+)"/i);
        const methodName = nameMatch?.[1] || "Method";
        const mDecl = extractXmlTagInner(methodChunk, "Declaration");
        const mSt =
          extractXmlTagInner(methodChunk, "ST") || extractXmlTagInner(methodChunk, "IL");
        if (mDecl || mSt) {
          blocks.push(
            [
              `FUNCTION ${methodName}`,
              mDecl,
              mSt ? `BEGIN\n${mSt}` : "",
              "END_FUNCTION",
            ]
              .filter(Boolean)
              .join("\n")
          );
        }
      }

      return blocks.join("\n\n");
    }
  }

  return content.trim();
}

function getFileExtension(name: string): string {
  const dotIdx = name.lastIndexOf(".");
  return dotIdx > 0 ? name.slice(dotIdx) : "";
}

function mergeLoadedFiles(files: LoadedPlcFile[]): {
  mergedFileName: string;
  mergedContent: string;
} {
  if (files.length === 0) {
    return { mergedFileName: "", mergedContent: "" };
  }
  if (files.length === 1) {
    // Preserve single-file content byte-for-byte so XML formats (.L5X, .TcPOU, .XEF, PLCopen) parse natively.
    return {
      mergedFileName: files[0].name,
      mergedContent: files[0].content,
    };
  }

  const firstExt = getFileExtension(files[0].name);
  const allSameExt =
    Boolean(firstExt) &&
    files.every((f) => getFileExtension(f.name).toLowerCase() === firstExt.toLowerCase());
  const firstBase = files[0].name.replace(/\.[^.]+$/, "").slice(0, 60) || "PLC_Batch";
  const mergedFileName = allSameExt
    ? `${firstBase}_+${files.length - 1}_files${firstExt}`
    : `Batch_${files.length}_PLC_Files.st`;

  const mergedContent = files
    .map((file, idx) => {
      const kb = (file.sizeBytes / 1024).toFixed(1);
      const body = normalizeBatchFileContent(file.content);
      return [
        `// ============================================================================`,
        `// [FILE ${idx + 1}/${files.length}] ${file.name} (${kb} KB)`,
        `// ============================================================================`,
        body,
      ].join("\n");
    })
    .join("\n\n");

  return { mergedFileName, mergedContent };
}

export function NewAuditView({
  aiConfig,
  serverConfiguredProviders,
  isRunning,
  errorMessage,
  onRunAudit,
  onOpenSettings,
}: NewAuditViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [inputMode, setInputMode] = useState<"upload" | "paste">("upload");
  const [dragActive, setDragActive] = useState(false);
  const [loadedFiles, setLoadedFiles] = useState<LoadedPlcFile[]>([]);
  const [fileName, setFileName] = useState("");
  const [sourceCode, setSourceCode] = useState("");
  const [platform, setPlatform] = useState<PlcPlatform | "auto">("auto");
  const [clientName, setClientName] = useState("Midwest Manufacturing Plant");
  const [integratorName, setIntegratorName] = useState("Summit Automation Integrators");
  const [projectCode, setProjectCode] = useState("SI-2026-0510");
  const [machineType, setMachineType] = useState("Automated Packaging & Palletizing Line");
  const [auditStage, setAuditStage] = useState<AuditStage>("pre-fat");
  const [selectedVendorGuide, setSelectedVendorGuide] = useState<PlcPlatform | null>(null);
  const [copiedGuideVendor, setCopiedGuideVendor] = useState<PlcPlatform | null>(null);
  const [runningSampleId, setRunningSampleId] = useState<string | null>(null);

  // Dismiss Export Guide popover on Escape key
  useEffect(() => {
    if (!selectedVendorGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedVendorGuide(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedVendorGuide]);

  // Reset running sample indicator once audit run completes
  useEffect(() => {
    if (!isRunning) {
      setRunningSampleId(null);
    }
  }, [isRunning]);

  const hasLiveAiCredentials =
    aiConfig.enabled &&
    (Boolean(aiConfig.apiKey?.trim()) ||
      serverConfiguredProviders.includes(aiConfig.provider) ||
      (aiConfig.provider === "openai-compatible" && Boolean(aiConfig.baseUrl?.trim())));

  const applyLoadedFiles = (nextFiles: LoadedPlcFile[]) => {
    setLoadedFiles(nextFiles);
    const { mergedFileName, mergedContent } = mergeLoadedFiles(nextFiles);
    setFileName(mergedFileName);
    setSourceCode(mergedContent);
  };

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const readItems: LoadedPlcFile[] = await Promise.all(
      incoming.map(async (file, idx) => ({
        id: `${file.name}-${file.size}-${file.lastModified}-${Date.now()}-${idx}`,
        name: file.name,
        sizeBytes: file.size,
        content: await file.text(),
      }))
    );

    const byName = new Map<string, LoadedPlcFile>(loadedFiles.map((f) => [f.name, f]));
    for (const item of readItems) {
      byName.set(item.name, item);
    }
    applyLoadedFiles(Array.from(byName.values()));
  };

  const handleRemoveFile = (id: string) => {
    applyLoadedFiles(loadedFiles.filter((f) => f.id !== id));
  };

  const handleClearFiles = () => {
    applyLoadedFiles([]);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await handleFilesSelected(e.dataTransfer.files);
    }
  };

  const handleCopyVendorGuide = async (vendor: PlcPlatform) => {
    const meta = PLATFORM_CATALOG[vendor];
    const instructions = [
      `PLC Export Instructions — ${meta.label} (${meta.vendor})`,
      `IDE: ${meta.ide}`,
      `Supported File Extensions: ${meta.extensions.join(", ")}`,
      `Export Steps: ${meta.exportHint}`,
    ].join("\n");
    const ok = await copyTextSafe(instructions);
    if (ok) {
      setCopiedGuideVendor(vendor);
      setTimeout(() => {
        setCopiedGuideVendor((curr) => (curr === vendor ? null : curr));
      }, 2000);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceCode.trim()) return;
    setRunningSampleId(null);
    onRunAudit({
      fileName: fileName.trim() || "Uploaded_PLC_Logic.st",
      content: sourceCode,
      platform,
      clientName: clientName.trim() || "End-User Facility",
      integratorName: integratorName.trim() || "Partner System Integrator",
      projectCode: projectCode.trim() || undefined,
      machineType: machineType.trim() || "Industrial Control System",
      auditStage,
      ai: aiConfig,
    });
  };

  const handleRunSample = (sample: SamplePlcProject) => {
    setRunningSampleId(sample.id);
    onRunAudit({
      fileName: sample.fileName,
      content: sample.content,
      platform: sample.platform,
      clientName: sample.clientName,
      integratorName: sample.integratorName,
      projectCode: sample.projectCode,
      machineType: sample.machineType,
      auditStage: sample.auditStage,
      ai: aiConfig,
    });
  };

  const totalBatchBytes = loadedFiles.reduce((acc, f) => acc + f.sizeBytes, 0);
  const activeVendorMeta = selectedVendorGuide ? PLATFORM_CATALOG[selectedVendorGuide] : null;
  const activeVendorStyle = selectedVendorGuide ? VENDOR_STYLES[selectedVendorGuide] : null;

  const capabilityMetrics = [
    {
      icon: Layers,
      value: "7 PLC Ecosystems",
      detail: "Rockwell, Siemens, TwinCAT, CODESYS, Schneider, Omron & Mitsubishi",
      accent: "text-amber-400 border-amber-500/25 bg-amber-500/10",
    },
    {
      icon: ShieldCheck,
      value: "23+ Static + AI Rules",
      detail: "Double coils, AFI bypasses, scan watchdogs & IEC 61131-3 checks",
      accent: "text-cyan-400 border-cyan-500/25 bg-cyan-500/10",
    },
    {
      icon: FileCheck2,
      value: "White-Label PDF & REST API",
      detail: "Branded FAT reports, client share portals & CI/CD automation",
      accent: "text-emerald-400 border-emerald-500/25 bg-emerald-500/10",
    },
  ];

  const inputClass =
    "w-full rounded-xl border border-white/[0.08] bg-zinc-950/90 px-3.5 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] transition focus:border-amber-400/70 focus:outline-none focus:ring-2 focus:ring-amber-500/15";

  return (
    <div className="mx-auto max-w-6xl space-y-7 p-5 sm:p-6 lg:p-8">
      {/* Hero Banner — Obsidian Glass Framing + Ambient Amber/Cyan Glow */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-br from-[#0e121b]/95 via-[#090c12]/95 to-[#0b1019]/95 p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_24px_60px_-24px_rgba(0,0,0,0.8)] backdrop-blur-xl lg:p-8">
        {/* Ambient Studio Glows & Top Specular Hairline */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/45 to-transparent" />
        <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-amber-500/[0.12] blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-12 h-64 w-64 rounded-full bg-cyan-500/[0.09] blur-3xl" />

        <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
          <div className="max-w-2xl">
            <div className="mb-3.5 inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
              <Cpu className="h-3.5 w-3.5 text-amber-400" />
              Multi-Platform PLC Static + AI Audit Engine
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-[2.1rem] lg:leading-[1.15]">
              Independent PLC Code Audits{" "}
              <span className="bg-gradient-to-r from-amber-300 via-amber-200 to-cyan-300 bg-clip-text text-transparent">
                for System Integrators
              </span>
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-zinc-400">
              Catch double coils, leftover{" "}
              <code className="rounded-md border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 font-mono text-xs text-amber-300">
                AFI()
              </code>{" "}
              safety bypasses, scan-time watchdog loops, unguarded math faults, and IEC
              61131-3 gaps <strong className="font-semibold text-zinc-100">before FAT/SAT</strong>
              —combining deterministic static rules with live AI analysis and client-ready PDF
              deliverables.
            </p>
          </div>

          {/* Live AI Engine Status Pill */}
          <div className="flex flex-col items-start gap-2.5 rounded-2xl border border-white/[0.08] bg-zinc-950/85 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md lg:min-w-[285px]">
            <div className="flex w-full items-center justify-between gap-3">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                AI Engine Mode
              </span>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300 transition hover:border-amber-400/60 hover:bg-amber-500/20"
              >
                <Settings2 className="h-3 w-3" /> Configure
              </button>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                {aiConfig.enabled && hasLiveAiCredentials ? (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                ) : null}
                <span
                  className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                    !aiConfig.enabled
                      ? "bg-emerald-400"
                      : hasLiveAiCredentials
                        ? "bg-emerald-400 shadow-[0_0_10px_#34d399]"
                        : "bg-amber-400 shadow-[0_0_8px_#fbbf24]"
                  }`}
                />
              </span>
              <span className="text-xs font-semibold text-zinc-100">
                {!aiConfig.enabled
                  ? "Air-Gapped Static Only"
                  : hasLiveAiCredentials
                    ? `Live API • ${AI_PROVIDER_CATALOG[aiConfig.provider].shortLabel}`
                    : "AI Preview Mode (No Key Yet)"}
              </span>
            </div>
            <div className="w-full truncate rounded-lg border border-white/[0.05] bg-zinc-900/70 px-2.5 py-1.5 font-mono text-[11px] text-zinc-400">
              {aiConfig.enabled ? aiConfig.model : "Zero external network calls"}
            </div>
          </div>
        </div>

        {/* High-Signal 3-Metric Capability Strip */}
        <div className="relative mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {capabilityMetrics.map((metric) => {
            const Icon = metric.icon;
            return (
              <div
                key={metric.value}
                className="flex items-start gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] backdrop-blur-sm transition hover:border-white/[0.12] hover:bg-white/[0.04]"
              >
                <div
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${metric.accent}`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold tracking-tight text-zinc-100">
                    {metric.value}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">
                    {metric.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Interactive Supported Vendors Strip + 7-Vendor Export Guide Popover */}
        <div className="relative mt-6 border-t border-white/[0.07] pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
              <BookOpen className="h-3.5 w-3.5 text-amber-400" />
              Export Guides:
            </span>
            {SUPPORTED_VENDORS.map((p) => {
              const isSelected = selectedVendorGuide === p;
              const style = VENDOR_STYLES[p];
              return (
                <button
                  key={p}
                  type="button"
                  aria-expanded={isSelected}
                  onClick={() => setSelectedVendorGuide((curr) => (curr === p ? null : p))}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-all ${
                    isSelected
                      ? style.pillActive
                      : "border-white/[0.08] bg-zinc-900/75 text-zinc-300 hover:border-white/20 hover:bg-zinc-900 hover:text-white"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                  <span>{PLATFORM_CATALOG[p].label}</span>
                  <span
                    className={`font-mono text-[10px] ${
                      isSelected ? "opacity-90" : "text-zinc-500"
                    }`}
                  >
                    {PLATFORM_CATALOG[p].extensions.slice(0, 2).join(" ")}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Polished Interactive Export Guide Popover Card */}
          {selectedVendorGuide && activeVendorMeta && activeVendorStyle ? (
            <div
              role="region"
              aria-label={`${activeVendorMeta.label} IDE Export Guide`}
              className="mt-3.5 rounded-2xl border border-white/[0.12] bg-[#070a10]/95 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_20px_50px_-15px_rgba(0,0,0,0.85)] backdrop-blur-xl sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${activeVendorStyle.badge}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${activeVendorStyle.dot}`} />
                      IDE Export Guide
                    </span>
                    <h3 className="text-sm font-bold text-white">
                      {activeVendorMeta.label}
                    </h3>
                    <span className="text-xs text-zinc-500">
                      • {activeVendorMeta.vendor}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-400">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                      IDE:
                    </span>{" "}
                    <span className="font-medium text-zinc-200">{activeVendorMeta.ide}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyVendorGuide(selectedVendorGuide)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-[11px] font-semibold transition ${
                      copiedGuideVendor === selectedVendorGuide
                        ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                        : "border-amber-500/40 bg-amber-500/12 text-amber-300 hover:bg-amber-500 hover:text-zinc-950"
                    }`}
                  >
                    {copiedGuideVendor === selectedVendorGuide ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy Steps
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlatform(selectedVendorGuide)}
                    className={`rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition ${
                      platform === selectedVendorGuide
                        ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-300"
                        : "border-white/[0.1] bg-zinc-900/90 text-zinc-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    {platform === selectedVendorGuide ? "Selected in Form ✓" : "Select in Form"}
                  </button>
                  <button
                    type="button"
                    aria-label="Close export guide"
                    title="Close (Esc)"
                    onClick={() => setSelectedVendorGuide(null)}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/[0.08] bg-zinc-900/80 px-2 py-1.5 text-zinc-400 transition hover:border-white/20 hover:text-white"
                  >
                    <kbd className="hidden font-mono text-[9px] text-zinc-500 sm:inline">
                      ESC
                    </kbd>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="mt-3.5 rounded-xl border border-white/[0.07] bg-zinc-900/65 px-3.5 py-3 text-xs leading-relaxed text-zinc-200">
                <span className="mr-2 font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-400">
                  Offline Export Path:
                </span>
                {activeVendorMeta.exportHint}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                    Accepted Formats:
                  </span>
                  {activeVendorMeta.extensions.map((ext) => {
                    const extStyle = getExtensionBadgeStyle(ext);
                    return (
                      <span
                        key={ext}
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${extStyle.className}`}
                      >
                        {ext}
                      </span>
                    );
                  })}
                </div>
                <span className="font-mono text-[10px] text-zinc-500">
                  100% offline • Read-only static inspection
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Error alert */}
      {errorMessage ? (
        <div className="flex items-start gap-3 rounded-2xl border border-red-500/35 bg-red-500/10 p-4 text-sm text-red-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] backdrop-blur-md">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
          <div>
            <div className="font-semibold text-red-100">Audit Execution Error</div>
            <p className="mt-0.5 text-xs leading-relaxed text-red-300/90">{errorMessage}</p>
          </div>
        </div>
      ) : null}

      {/* Main Split: Upload / Paste Form + 6-Vendor Sample Showcase */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Upload & Intake Form */}
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-3xl border border-white/[0.08] bg-[#0b0f17]/80 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_16px_40px_-20px_rgba(0,0,0,0.75)] backdrop-blur-xl sm:p-6 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold tracking-tight text-white">
                Start New Client Audit
              </h2>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                Drop single exports or multi-block folders for immediate inspection.
              </p>
            </div>

            {/* Modern Segmented Control */}
            <div
              role="tablist"
              aria-label="PLC code input mode"
              className="inline-flex rounded-xl border border-white/[0.08] bg-zinc-950/90 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === "upload"}
                onClick={() => setInputMode("upload")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                  inputMode === "upload"
                    ? "bg-zinc-800/95 text-white shadow-sm ring-1 ring-white/10"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Upload className="h-3.5 w-3.5 text-amber-400" /> File Upload
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === "paste"}
                onClick={() => setInputMode("paste")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                  inputMode === "paste"
                    ? "bg-zinc-800/95 text-white shadow-sm ring-1 ring-white/10"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Code2 className="h-3.5 w-3.5 text-cyan-400" /> Paste Code
              </button>
            </div>
          </div>

          {inputMode === "upload" ? (
            <div className="space-y-3.5">
              {/* Tactile Multi-File Batch Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`group relative flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed px-6 py-7 text-center transition-all duration-200 ${
                  dragActive
                    ? "scale-[1.005] border-amber-400 bg-amber-500/12 shadow-[0_0_40px_-10px_rgba(245,158,11,0.45)] ring-2 ring-amber-400/25"
                    : loadedFiles.length > 0
                      ? "border-emerald-500/45 bg-emerald-500/[0.04] hover:border-emerald-400/70 hover:bg-emerald-500/[0.07]"
                      : "border-white/[0.14] bg-zinc-950/60 hover:border-amber-400/50 hover:bg-amber-500/[0.03] hover:shadow-[0_0_32px_-12px_rgba(245,158,11,0.28)]"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".l5x,.l5k,.scl,.awl,.db,.tcpou,.tcgvl,.xml,.exp,.st,.xef,.xbd,.il,.txt,.csv"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      void handleFilesSelected(e.target.files);
                    }
                    // Reset value so re-selecting a previously removed file fires onChange
                    e.target.value = "";
                  }}
                />

                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl border transition-transform duration-200 group-hover:-translate-y-0.5 ${
                    dragActive
                      ? "border-amber-400/50 bg-amber-500/20 text-amber-300"
                      : loadedFiles.length > 0
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/[0.1] bg-zinc-900/90 text-zinc-300 group-hover:border-amber-400/40 group-hover:text-amber-300"
                  }`}
                >
                  {loadedFiles.length > 1 ? (
                    <Files className="h-6 w-6" />
                  ) : (
                    <FileCode2 className="h-6 w-6" />
                  )}
                </div>

                {loadedFiles.length > 0 ? (
                  <>
                    <p className="mt-3 font-mono text-sm font-bold text-emerald-300">
                      {loadedFiles.length === 1
                        ? loadedFiles[0].name
                        : `${loadedFiles.length} PLC files ready for batch audit`}
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">
                      <span className="font-mono font-semibold text-zinc-200">
                        {formatFileSize(totalBatchBytes)}
                      </span>{" "}
                      total • Click or drop more{" "}
                      <span className="font-mono text-zinc-300">.SCL / .TcPOU / .ST / .L5K</span>{" "}
                      files to append
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-3 text-sm font-semibold text-zinc-100">
                      {dragActive
                        ? "Release to stage PLC exports for audit"
                        : "Drop PLC export files here, or click to browse"}
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">
                      Multi-file batch supported — drop an entire folder of blocks to merge &amp;
                      audit in one pass
                    </p>
                    <div className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5">
                      {[".L5X", ".L5K", ".SCL", ".TcPOU", ".XML", ".ST", ".XEF"].map((ext) => (
                        <span
                          key={ext}
                          className="rounded-md border border-white/[0.08] bg-zinc-900/80 px-2 py-0.5 font-mono text-[10px] font-medium text-zinc-400"
                        >
                          {ext}
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Loaded Files Batch List — Crisp File Cards with Size & Extension Badges */}
              {loadedFiles.length > 0 ? (
                <div className="rounded-2xl border border-white/[0.08] bg-zinc-950/85 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                        {loadedFiles.length === 1
                          ? "Single File"
                          : `Batch • ${loadedFiles.length} Files`}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                        {formatFileSize(sourceCode.length)} payload
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1 font-mono text-[10px] font-semibold text-amber-300 transition hover:bg-amber-500/20"
                      >
                        + Add files
                      </button>
                      <button
                        type="button"
                        onClick={handleClearFiles}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-[10px] font-medium text-zinc-400 transition hover:bg-red-500/10 hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" /> Clear
                      </button>
                    </div>
                  </div>

                  <ul className="max-h-44 space-y-2 overflow-y-auto pr-1">
                    {loadedFiles.map((file, idx) => {
                      const ext = getFileExtension(file.name);
                      const extBadge = getExtensionBadgeStyle(ext);
                      return (
                        <li
                          key={file.id}
                          className="flex items-center justify-between gap-2.5 rounded-xl border border-white/[0.07] bg-zinc-900/75 px-3 py-2 text-xs transition hover:border-white/[0.14] hover:bg-zinc-900"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="font-mono text-[10px] tabular-nums text-zinc-500">
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                            <FileCode2 className="h-4 w-4 shrink-0 text-cyan-400" />
                            <span className="truncate font-mono text-xs font-medium text-zinc-100">
                              {file.name}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span
                              className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${extBadge.className}`}
                            >
                              {extBadge.label}
                            </span>
                            <span className="rounded-md border border-white/[0.06] bg-zinc-950/90 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-zinc-400">
                              {formatFileSize(file.sizeBytes)}
                            </span>
                            <button
                              type="button"
                              aria-label={`Remove ${file.name}`}
                              onClick={() => handleRemoveFile(file.id)}
                              className="rounded-lg p-1 text-zinc-500 transition hover:bg-red-500/10 hover:text-red-400"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {loadedFiles.length > 1 ? (
                    <p className="mt-2.5 border-t border-white/[0.06] pt-2 font-mono text-[10px] text-zinc-400">
                      Merged with file-boundary headers into{" "}
                      <span className="font-semibold text-amber-300">{fileName}</span> before
                      static + AI audit.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-2.5">
              <input
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                placeholder="Filename (e.g., MainConveyor.L5X or FB_Mixer.scl)"
                className={`${inputClass} font-mono`}
              />
              <textarea
                rows={7}
                value={sourceCode}
                onChange={(e) => setSourceCode(e.target.value)}
                placeholder="Paste Studio 5000 L5X/L5K, Siemens SCL, TwinCAT TcPOU, or IEC 61131-3 Structured Text here..."
                className={`${inputClass} font-mono leading-relaxed`}
              />
            </div>
          )}

          {/* Integrator Intake Metadata */}
          <div className="grid grid-cols-1 gap-3.5 pt-1 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                System Integrator (Your Client)
              </label>
              <input
                type="text"
                value={integratorName}
                onChange={(e) => setIntegratorName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                End-User Plant / Facility
              </label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Machine / Process Cell
              </label>
              <input
                type="text"
                value={machineType}
                onChange={(e) => setMachineType(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Project / Job Number
              </label>
              <input
                type="text"
                value={projectCode}
                onChange={(e) => setProjectCode(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                PLC Platform
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as PlcPlatform | "auto")}
                className={inputClass}
              >
                <option value="auto">Auto-Detect Platform (Recommended)</option>
                {(Object.keys(PLATFORM_CATALOG) as PlcPlatform[]).map((p) => (
                  <option key={p} value={p}>
                    {PLATFORM_CATALOG[p].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Commissioning Stage
              </label>
              <select
                value={auditStage}
                onChange={(e) => setAuditStage(e.target.value as AuditStage)}
                className={inputClass}
              >
                <option value="pre-fat">Pre-FAT (Shop Floor Gate)</option>
                <option value="pre-sat">Pre-SAT (Site Commissioning)</option>
                <option value="handover">Final Plant Handover Audit</option>
                <option value="retrofit">Legacy Retrofit / Migration Assessment</option>
                <option value="troubleshooting">Downtime / Chronic Fault Investigation</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={isRunning || !sourceCode.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 px-5 py-3.5 text-sm font-bold text-zinc-950 shadow-[0_10px_30px_-10px_rgba(245,158,11,0.5)] transition-all hover:from-amber-400 hover:to-amber-300 hover:shadow-[0_14px_34px_-10px_rgba(245,158,11,0.65)] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
          >
            {isRunning && !runningSampleId ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Running Static + AI Audit Pipeline...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                {loadedFiles.length > 1
                  ? `Run Batch PLC Audit (${loadedFiles.length} Files)`
                  : "Run Full PLC Audit"}
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        {/* Right: 6-Vendor Sample Integrator Audits Showcase */}
        <div className="flex flex-col justify-between rounded-3xl border border-white/[0.08] bg-[#0b0f17]/80 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_16px_40px_-20px_rgba(0,0,0,0.75)] backdrop-blur-xl sm:p-6 lg:col-span-5">
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold tracking-tight text-white">
                Sample Integrator Audits
              </h2>
              <span className="rounded-full border border-white/[0.1] bg-zinc-900/90 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                {SAMPLE_PLC_PROJECTS.length} Vendors
              </span>
            </div>
            <p className="mb-4 text-xs leading-relaxed text-zinc-400">
              Launch realistic multi-vendor PLC exports in one click to test static rules, AI
              analysis, and white-label PDF deliverables.
            </p>

            <div className="space-y-2.5">
              {SAMPLE_PLC_PROJECTS.map((sample) => {
                const vStyle = VENDOR_STYLES[sample.platform];
                const sampleExt = getFileExtension(sample.fileName);
                const isThisRunning = isRunning && runningSampleId === sample.id;

                return (
                  <div
                    key={sample.id}
                    className={`group relative overflow-hidden rounded-2xl border border-white/[0.08] bg-zinc-950/80 p-3.5 pl-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-all duration-200 before:absolute before:inset-y-2.5 before:left-0 before:w-[3px] before:rounded-r-full ${vStyle.borderAccent} ${vStyle.hoverBorder} ${vStyle.glow} hover:-translate-y-0.5 hover:bg-zinc-900/90`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${vStyle.badge}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${vStyle.dot}`} />
                            {PLATFORM_CATALOG[sample.platform].label}
                          </span>
                          <span className="rounded-md border border-white/[0.08] bg-zinc-900/90 px-1.5 py-0.5 font-mono text-[10px] uppercase text-zinc-400">
                            {sample.auditStage}
                          </span>
                          {sampleExt ? (
                            <span className="font-mono text-[10px] text-zinc-500">
                              {sampleExt}
                            </span>
                          ) : null}
                        </div>
                        <h3 className="mt-2 text-sm font-semibold leading-snug text-zinc-100 transition-colors group-hover:text-white">
                          {sample.title}
                        </h3>
                      </div>

                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => handleRunSample(sample)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/12 px-3 py-1.5 text-xs font-semibold text-amber-300 shadow-sm transition-all hover:border-amber-400 hover:bg-amber-400 hover:text-zinc-950 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isThisRunning ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-current" />
                        )}
                        Run Audit
                      </button>
                    </div>

                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-zinc-400">
                      {sample.summary}
                    </p>

                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2 font-mono text-[10px] text-zinc-500">
                      <span className="truncate text-zinc-400">{sample.integratorName}</span>
                      <span className="shrink-0 truncate text-zinc-500">{sample.fileName}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-white/[0.07] bg-zinc-950/70 p-3.5 text-[11px] leading-relaxed text-zinc-400">
            <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <strong className="font-semibold text-zinc-200">Client Export Tip:</strong> Click
              any of the 7 vendor pills in the hero banner above to open copyable offline IDE
              export instructions for your integrator clients.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
