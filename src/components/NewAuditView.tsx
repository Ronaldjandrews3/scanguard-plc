"use client";

import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  Code2,
  Copy,
  Cpu,
  FileCheck2,
  FileCode2,
  Files,
  FolderOpen,
  Layers,
  Loader2,
  Play,
  Settings2,
  ShieldAlert,
  ShieldCheck,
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
  swatch: string;
  tag: string;
  bar: string;
}

const VENDOR_STYLES: Record<PlcPlatform, VendorVisualStyle> = {
  rockwell: {
    swatch: "bg-[#cc0000]",
    tag: "border-[#990000] bg-[#fff0f0] text-[#800000]",
    bar: "bg-[#cc0000]",
  },
  siemens: {
    swatch: "bg-[#008080]",
    tag: "border-[#006666] bg-[#eef9f9] text-[#005555]",
    bar: "bg-[#008080]",
  },
  beckhoff: {
    swatch: "bg-[#b85c00]",
    tag: "border-[#994d00] bg-[#fff5eb] text-[#7a3d00]",
    bar: "bg-[#b85c00]",
  },
  codesys: {
    swatch: "bg-[#000080]",
    tag: "border-[#000080] bg-[#eef2ff] text-[#000080]",
    bar: "bg-[#000080]",
  },
  schneider: {
    swatch: "bg-[#007a33]",
    tag: "border-[#006622] bg-[#edfaef] text-[#005522]",
    bar: "bg-[#007a33]",
  },
  omron: {
    swatch: "bg-[#0055aa]",
    tag: "border-[#004488] bg-[#edf5ff] text-[#003d7a]",
    bar: "bg-[#0055aa]",
  },
  mitsubishi: {
    swatch: "bg-[#800080]",
    tag: "border-[#660066] bg-[#faf0fa] text-[#660066]",
    bar: "bg-[#800080]",
  },
  "generic-iec": {
    swatch: "bg-[#404040]",
    tag: "border-[#606060] bg-[#efefef] text-[#222222]",
    bar: "bg-[#404040]",
  },
};

function getExtensionBadgeStyle(ext: string): { label: string; className: string } {
  const lower = ext.toLowerCase();
  if (lower === ".l5x" || lower === ".l5k") {
    return {
      label: ext.toUpperCase(),
      className: "border-[#990000] bg-[#fff0f0] text-[#800000]",
    };
  }
  if (lower === ".scl" || lower === ".awl" || lower === ".db") {
    return {
      label: ext.toUpperCase(),
      className: "border-[#006666] bg-[#eef9f9] text-[#005555]",
    };
  }
  if (lower === ".tcpou" || lower === ".tcgvl") {
    return {
      label: ext,
      className: "border-[#994d00] bg-[#fff5eb] text-[#7a3d00]",
    };
  }
  if (lower === ".xef" || lower === ".xbd") {
    return {
      label: ext.toUpperCase(),
      className: "border-[#006622] bg-[#edfaef] text-[#005522]",
    };
  }
  if (lower === ".xml" || lower === ".exp") {
    return {
      label: ext.toUpperCase(),
      className: "border-[#000080] bg-[#eef2ff] text-[#000080]",
    };
  }
  if (lower === ".st" || lower === ".il") {
    return {
      label: ext.toUpperCase(),
      className: "border-[#004488] bg-[#edf5ff] text-[#003d7a]",
    };
  }
  return {
    label: ext ? ext.toUpperCase() : "TEXT",
    className: "border-[#808080] bg-[#efefef] text-[#000000]",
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

  // Dismiss Export Guide panel on Escape key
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
      detail: "Rockwell, Siemens, TwinCAT, CODESYS, Schneider, Omron, Mitsubishi",
    },
    {
      icon: ShieldCheck,
      value: "25+ Static & AI Rules",
      detail: "Double coils, AFI bypasses, scan watchdogs & IEC 61131-3 checks",
    },
    {
      icon: FileCheck2,
      value: "White-Label PDF & REST API",
      detail: "Branded FAT reports, client share portals & CI/CD hooks",
    },
  ];

  return (
    <div className="mx-auto max-w-[1320px] space-y-4 p-3 text-[#000000] sm:p-4">
      {/* Top ScanGuard PLC 98 Banner Window */}
      <section className="win98-window rounded-none bg-[#c0c0c0]">
        <div className="win98-titlebar flex items-center justify-between gap-2 px-2 py-1 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <Cpu className="h-3.5 w-3.5 shrink-0 text-[#ffff00]" />
            <span className="truncate font-bold tracking-tight text-[#ffffff]">
              ScanGuard Audit Wizard — Multi-Platform PLC Analyzer
            </span>
          </div>
          <span className="shrink-0 border border-[#ffffff]/40 bg-[#000080] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#ffffff]">
            SCANGUARD PLC 98
          </span>
        </div>

        <div className="space-y-3 p-3 sm:p-4">
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-start">
            {/* Left: Software Title & Concise 1998 Summary */}
            <div className="max-w-2xl space-y-2">
              <div className="flex items-start gap-2.5">
                <div className="win98-raised flex h-10 w-10 shrink-0 items-center justify-center rounded-none bg-[#000080] text-[#ffffff]">
                  <ShieldCheck className="h-5 w-5 text-[#ffff00]" />
                </div>
                <div>
                  <h1 className="text-base font-bold leading-tight text-[#000000] sm:text-lg">
                    ScanGuard PLC 98 — Independent Pre-FAT Code Audit Workbench
                  </h1>
                  <p className="mt-0.5 text-xs leading-snug text-[#222222]">
                    Read-only static &amp; AI inspection for system integrators. Detect double
                    coils, leftover{" "}
                    <code className="border border-[#808080] bg-[#ffffff] px-1 py-0.5 font-mono text-[11px] font-bold text-[#800000]">
                      AFI()
                    </code>{" "}
                    bypasses, scan-time watchdog loops, unguarded math faults, and IEC 61131-3
                    gaps <strong className="font-bold text-[#000000]">before FAT/SAT</strong>.
                  </p>
                </div>
              </div>

              <a href="/compare" target="_blank" rel="noopener noreferrer"
                className="win98-btn-primary inline-flex items-center gap-2 px-3 py-2 text-sm">
                <Play className="h-4 w-4 text-[#000080]" />
                Compare two Siemens revisions (demo in new tab)
              </a>

              {/* Compact Recessed 3-Cell Capabilities Strip */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {capabilityMetrics.map((metric) => {
                  const Icon = metric.icon;
                  return (
                    <div
                      key={metric.value}
                      className="win98-sunken-gray flex items-start gap-2 rounded-none bg-[#c0c0c0] px-2.5 py-1.5"
                    >
                      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#000080]" />
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold leading-tight text-[#000000]">
                          {metric.value}
                        </div>
                        <div className="mt-0.5 text-[10px] leading-tight text-[#333333]">
                          {metric.detail}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right: Recessed AI Engine Telemetry Box */}
            <div className="win98-sunken-gray flex flex-col gap-2 rounded-none bg-[#c0c0c0] p-2.5 lg:min-w-[275px]">
              <div className="flex items-center justify-between gap-2 border-b border-[#808080] pb-1.5">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#000000]">
                  AI Engine Mode
                </span>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="win98-btn inline-flex items-center gap-1 rounded-none px-2 py-0.5 text-[11px] font-bold text-[#000000]"
                >
                  <Settings2 className="h-3 w-3 text-[#000080]" /> Configure...
                </button>
              </div>
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`inline-block h-2.5 w-2.5 shrink-0 rounded-none border border-[#000000] ${
                    !aiConfig.enabled
                      ? "bg-[#008000]"
                      : hasLiveAiCredentials
                        ? "bg-[#00a000]"
                        : "bg-[#cc8800]"
                  }`}
                />
                <span className="text-xs font-bold text-[#000000]">
                  {!aiConfig.enabled
                    ? "Air-Gapped Static Only"
                    : hasLiveAiCredentials
                      ? `Live API • ${AI_PROVIDER_CATALOG[aiConfig.provider].shortLabel}`
                      : "AI Preview Mode (No Key Yet)"}
                </span>
              </div>
              <div className="win98-sunken truncate rounded-none bg-[#ffffff] px-2 py-1 font-mono text-[11px] text-[#000000]">
                {aiConfig.enabled ? aiConfig.model : "Zero external network calls"}
              </div>
            </div>
          </div>

          {/* 7 Supported PLC Ecosystems Bar + Yellow Tooltip / Raised Export Guide Panel */}
          <div className="border-t border-[#808080] pt-2.5 shadow-[inset_0_1px_0_#ffffff]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#000000]">
                <BookOpen className="h-3.5 w-3.5 text-[#000080]" />
                Supported PLC Ecosystems (Export Guides):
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
                    className={`rounded-none px-2 py-1 text-[11px] inline-flex items-center gap-1.5 ${
                      isSelected
                        ? "win98-sunken !bg-[#000080] !text-[#ffffff] font-bold"
                        : "win98-btn font-medium text-[#000000]"
                    }`}
                  >
                    <span
                      className={`h-2 w-2 shrink-0 rounded-none border ${
                        isSelected ? "border-[#ffffff]" : "border-[#000000]"
                      } ${style.swatch}`}
                    />
                    <span>{PLATFORM_CATALOG[p].label}</span>
                    <span
                      className={`font-mono text-[10px] ${
                        isSelected ? "text-[#ffff99]" : "text-[#404040]"
                      }`}
                    >
                      {PLATFORM_CATALOG[p].extensions.slice(0, 2).join(" ")}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Classic Yellow Win98 Tooltip / Export Instructions Callout */}
            {selectedVendorGuide && activeVendorMeta && activeVendorStyle ? (
              <div
                role="region"
                aria-label={`${activeVendorMeta.label} IDE Export Instructions`}
                className="win98-tooltip mt-2.5 rounded-none bg-[#ffffe1] p-3 text-[#000000]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#c0b880] pb-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-none border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${activeVendorStyle.tag}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-none ${activeVendorStyle.swatch}`}
                        />
                        Export Instructions
                      </span>
                      <h3 className="text-xs font-bold text-[#000000]">
                        {activeVendorMeta.label}
                      </h3>
                      <span className="text-[11px] text-[#404040]">
                        — {activeVendorMeta.vendor} ({activeVendorMeta.ide})
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyVendorGuide(selectedVendorGuide)}
                      className="win98-btn inline-flex items-center gap-1 rounded-none px-2.5 py-1 text-[11px] font-bold text-[#000000]"
                    >
                      {copiedGuideVendor === selectedVendorGuide ? (
                        <>
                          <Check className="h-3 w-3 text-[#008000]" /> Copied!
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3 text-[#000080]" /> Copy Instructions
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlatform(selectedVendorGuide)}
                      className={
                        platform === selectedVendorGuide
                          ? "win98-btn-primary rounded-none px-2.5 py-1 text-[11px] font-bold text-[#006400]"
                          : "win98-btn rounded-none px-2.5 py-1 text-[11px] font-bold text-[#000000]"
                      }
                    >
                      {platform === selectedVendorGuide ? "Platform Selected ✓" : "Use Platform"}
                    </button>
                    <button
                      type="button"
                      aria-label="Close export instructions"
                      title="Close (Esc)"
                      onClick={() => setSelectedVendorGuide(null)}
                      className="win98-btn inline-flex items-center justify-center rounded-none px-1.5 py-1 text-[11px] font-bold text-[#000000]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div className="mt-2 bg-[#ffffff] border border-[#808080] px-2.5 py-2 text-xs leading-relaxed text-[#000000]">
                  <span className="mr-1.5 font-mono text-[10px] font-bold uppercase text-[#000080]">
                    Offline Export Steps:
                  </span>
                  {activeVendorMeta.exportHint}
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="font-bold text-[#333333]">Accepted Extensions:</span>
                    {activeVendorMeta.extensions.map((ext) => {
                      const extStyle = getExtensionBadgeStyle(ext);
                      return (
                        <span
                          key={ext}
                          className={`rounded-none border px-1.5 py-0.5 font-mono text-[10px] font-bold ${extStyle.className}`}
                        >
                          {ext}
                        </span>
                      );
                    })}
                  </div>
                  <span className="font-mono text-[10px] text-[#404040]">
                    100% Read-Only Offline Analysis • Press ESC to dismiss
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* Error Alert Dialog Box */}
      {errorMessage ? (
        <div
          role="alert"
          className="win98-window rounded-none bg-[#c0c0c0]"
        >
          <div className="flex items-center gap-2 bg-[#800000] px-2 py-1 text-xs font-bold text-[#ffffff]">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#ffff00]" />
            Audit Execution Error
          </div>
          <div className="flex items-start gap-3 p-3">
            <div className="win98-sunken flex h-8 w-8 shrink-0 items-center justify-center rounded-none bg-[#fff0f0] text-[#cc0000]">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <p className="text-xs leading-relaxed text-[#000000]">{errorMessage}</p>
          </div>
        </div>
      ) : null}

      {/* Main Split: Left Wizard Form + Right Sample Integrator Projects Explorer */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Pane: 2 Etched GroupBoxes + Default Submit Button */}
        <form
          onSubmit={handleSubmit}
          className="win98-raised space-y-4 rounded-none bg-[#c0c0c0] p-3.5 lg:col-span-7"
        >
          {/* GroupBox 1: Select PLC Project Export */}
          <fieldset className="win98-groupbox rounded-none p-3">
            <legend className="px-1.5 text-xs font-bold text-[#000000]">
              1. Select PLC Project Export
            </legend>

            {/* Classic Win98 Property Sheet Tabs (File Upload / Paste Code) */}
            <div className="mt-1">
              <div
                role="tablist"
                aria-label="PLC code input mode"
                className="flex items-end gap-0.5 pl-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "upload"}
                  onClick={() => setInputMode("upload")}
                  className={`inline-flex items-center gap-1.5 rounded-none text-xs text-[#000000] ${
                    inputMode === "upload" ? "win98-tab-active" : "win98-tab"
                  }`}
                >
                  <Upload className="h-3.5 w-3.5 text-[#000080]" />
                  File Upload
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "paste"}
                  onClick={() => setInputMode("paste")}
                  className={`inline-flex items-center gap-1.5 rounded-none text-xs text-[#000000] ${
                    inputMode === "paste" ? "win98-tab-active" : "win98-tab"
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5 text-[#000080]" />
                  Paste Code
                </button>
              </div>

              {/* Raised Tab Body */}
              <div className="win98-raised rounded-none bg-[#c0c0c0] p-3">
                {inputMode === "upload" ? (
                  <div className="space-y-3">
                    {/* Sunken White Multi-File Batch Dropzone */}
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragActive(true);
                      }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      className={`win98-sunken cursor-pointer rounded-none p-4 text-center transition-colors ${
                        dragActive
                          ? "!bg-[#eef4ff]"
                          : loadedFiles.length > 0
                            ? "!bg-[#f6fff6]"
                            : "bg-[#ffffff] hover:bg-[#f8faff]"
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
                          e.target.value = "";
                        }}
                      />

                      <div
                        className={`border border-dashed px-4 py-4 ${
                          dragActive
                            ? "border-[#000080] bg-[#e0ecff]"
                            : loadedFiles.length > 0
                              ? "border-[#008000]"
                              : "border-[#808080]"
                        }`}
                      >
                        <div className="mx-auto flex h-9 w-9 items-center justify-center border border-[#808080] bg-[#c0c0c0] text-[#000080]">
                          {loadedFiles.length > 1 ? (
                            <Files className="h-5 w-5" />
                          ) : (
                            <FileCode2 className="h-5 w-5" />
                          )}
                        </div>

                        {loadedFiles.length > 0 ? (
                          <>
                            <p className="mt-2 font-mono text-xs font-bold text-[#006400]">
                              {loadedFiles.length === 1
                                ? loadedFiles[0].name
                                : `${loadedFiles.length} PLC files staged for batch audit`}
                            </p>
                            <p className="mt-1 text-[11px] text-[#333333]">
                              <span className="font-mono font-bold text-[#000000]">
                                {formatFileSize(totalBatchBytes)}
                              </span>{" "}
                              total — click or drop additional{" "}
                              <span className="font-mono font-bold">.SCL / .TcPOU / .ST / .L5K</span>{" "}
                              files to append
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="mt-2 text-xs font-bold text-[#000000]">
                              {dragActive
                                ? "Release mouse button to stage PLC project files"
                                : "Drop PLC export files here, or click to browse disk"}
                            </p>
                            <p className="mt-1 text-[11px] text-[#404040]">
                              Multi-file batch supported — select an entire folder of blocks to
                              merge &amp; inspect in one pass.
                            </p>
                            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1">
                              {[".L5X", ".L5K", ".SCL", ".TcPOU", ".XML", ".ST", ".XEF"].map(
                                (ext) => (
                                  <span
                                    key={ext}
                                    className="border border-[#808080] bg-[#efefef] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#000000]"
                                  >
                                    {ext}
                                  </span>
                                )
                              )}
                            </div>
                          </>
                        )}

                        <div className="mt-3">
                          <span className="win98-btn inline-flex items-center gap-1.5 rounded-none px-3 py-1 text-[11px] font-bold text-[#000000]">
                            <FolderOpen className="h-3.5 w-3.5 text-[#996600]" />
                            Browse Files...
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Classic Explorer Listbox for Loaded Files */}
                    {loadedFiles.length > 0 ? (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="border border-[#006400] bg-[#edfaef] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#006400]">
                              {loadedFiles.length === 1
                                ? "Single File"
                                : `Batch (${loadedFiles.length} Files)`}
                            </span>
                            <span className="font-mono text-[11px] tabular-nums text-[#333333]">
                              Payload: {formatFileSize(sourceCode.length)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="win98-btn rounded-none px-2 py-0.5 text-[11px] font-bold text-[#000000]"
                            >
                              + Add Files...
                            </button>
                            <button
                              type="button"
                              onClick={handleClearFiles}
                              className="win98-btn inline-flex items-center gap-1 rounded-none px-2 py-0.5 text-[11px] text-[#800000]"
                            >
                              <Trash2 className="h-3 w-3" /> Clear
                            </button>
                          </div>
                        </div>

                        <div className="win98-sunken max-h-44 overflow-y-auto rounded-none bg-[#ffffff]">
                          <table className="w-full border-collapse text-left text-[11px]">
                            <thead>
                              <tr className="sticky top-0 bg-[#c0c0c0] text-[#000000]">
                                <th className="w-8 border-b border-r border-[#808080] px-2 py-1 font-bold shadow-[inset_1px_1px_0_#ffffff]">
                                  #
                                </th>
                                <th className="border-b border-r border-[#808080] px-2 py-1 font-bold shadow-[inset_1px_1px_0_#ffffff]">
                                  File Name
                                </th>
                                <th className="w-16 border-b border-r border-[#808080] px-2 py-1 font-bold shadow-[inset_1px_1px_0_#ffffff]">
                                  Type
                                </th>
                                <th className="w-16 border-b border-r border-[#808080] px-2 py-1 text-right font-bold shadow-[inset_1px_1px_0_#ffffff]">
                                  Size
                                </th>
                                <th className="w-20 border-b border-[#808080] px-2 py-1 text-right font-bold shadow-[inset_1px_1px_0_#ffffff]">
                                  Action
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {loadedFiles.map((file, idx) => {
                                const ext = getFileExtension(file.name);
                                const extBadge = getExtensionBadgeStyle(ext);
                                return (
                                  <tr
                                    key={file.id}
                                    className="border-b border-[#dfdfdf] bg-[#ffffff] hover:bg-[#eef4ff]"
                                  >
                                    <td className="px-2 py-1 font-mono text-[10px] tabular-nums text-[#404040]">
                                      {String(idx + 1).padStart(2, "0")}
                                    </td>
                                    <td className="max-w-[200px] truncate px-2 py-1 font-mono font-bold text-[#000000]">
                                      <span className="inline-flex items-center gap-1.5">
                                        <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#000080]" />
                                        <span className="truncate" title={file.name}>
                                          {file.name}
                                        </span>
                                      </span>
                                    </td>
                                    <td className="px-2 py-1">
                                      <span
                                        className={`inline-block rounded-none border px-1 py-0.5 font-mono text-[9px] font-bold ${extBadge.className}`}
                                      >
                                        {extBadge.label}
                                      </span>
                                    </td>
                                    <td className="px-2 py-1 text-right font-mono text-[10px] tabular-nums text-[#333333]">
                                      {formatFileSize(file.sizeBytes)}
                                    </td>
                                    <td className="px-2 py-1 text-right">
                                      <button
                                        type="button"
                                        aria-label={`Remove ${file.name}`}
                                        onClick={() => handleRemoveFile(file.id)}
                                        className="win98-btn rounded-none px-1.5 py-0.5 text-[10px] font-bold text-[#800000]"
                                      >
                                        Remove
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {loadedFiles.length > 1 ? (
                          <div className="win98-tooltip rounded-none px-2 py-1 font-mono text-[10px] text-[#000000]">
                            Batch output target:{" "}
                            <strong className="font-bold text-[#000080]">{fileName}</strong>{" "}
                            (merged with file-boundary headers).
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div>
                      <label
                        htmlFor="paste-filename"
                        className="mb-1 block text-[11px] font-bold text-[#000000]"
                      >
                        Source File Name:
                      </label>
                      <input
                        id="paste-filename"
                        type="text"
                        value={fileName}
                        onChange={(e) => setFileName(e.target.value)}
                        placeholder="e.g., MainConveyor.L5X or FB_Mixer.scl"
                        className="win98-input w-full rounded-none px-2 py-1.5 font-mono text-xs text-[#000000]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="paste-source"
                        className="mb-1 block text-[11px] font-bold text-[#000000]"
                      >
                        PLC Source Code (L5X / L5K / SCL / TcPOU / Structured Text):
                      </label>
                      <textarea
                        id="paste-source"
                        rows={7}
                        value={sourceCode}
                        onChange={(e) => setSourceCode(e.target.value)}
                        placeholder="Paste Studio 5000 L5X/L5K, Siemens SCL, TwinCAT TcPOU, or IEC 61131-3 Structured Text here..."
                        className="win98-input w-full rounded-none px-2 py-1.5 font-mono text-xs leading-relaxed text-[#000000]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </fieldset>

          {/* GroupBox 2: Integrator & Job Metadata */}
          <fieldset className="win98-groupbox rounded-none p-3">
            <legend className="px-1.5 text-xs font-bold text-[#000000]">
              2. Integrator &amp; Job Metadata
            </legend>

            <div className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="meta-integrator"
                  className="mb-1 block text-[11px] font-bold text-[#000000]"
                >
                  System Integrator (Client):
                </label>
                <input
                  id="meta-integrator"
                  type="text"
                  value={integratorName}
                  onChange={(e) => setIntegratorName(e.target.value)}
                  className="win98-input w-full rounded-none px-2 py-1.5 text-xs text-[#000000]"
                />
              </div>
              <div>
                <label
                  htmlFor="meta-plant"
                  className="mb-1 block text-[11px] font-bold text-[#000000]"
                >
                  End-User Plant / Facility:
                </label>
                <input
                  id="meta-plant"
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="win98-input w-full rounded-none px-2 py-1.5 text-xs text-[#000000]"
                />
              </div>
              <div>
                <label
                  htmlFor="meta-machine"
                  className="mb-1 block text-[11px] font-bold text-[#000000]"
                >
                  Machine / Process Cell:
                </label>
                <input
                  id="meta-machine"
                  type="text"
                  value={machineType}
                  onChange={(e) => setMachineType(e.target.value)}
                  className="win98-input w-full rounded-none px-2 py-1.5 text-xs text-[#000000]"
                />
              </div>
              <div>
                <label
                  htmlFor="meta-jobcode"
                  className="mb-1 block text-[11px] font-bold text-[#000000]"
                >
                  Project / Job Number:
                </label>
                <input
                  id="meta-jobcode"
                  type="text"
                  value={projectCode}
                  onChange={(e) => setProjectCode(e.target.value)}
                  className="win98-input w-full rounded-none px-2 py-1.5 font-mono text-xs text-[#000000]"
                />
              </div>
              <div>
                <label
                  htmlFor="meta-platform"
                  className="mb-1 block text-[11px] font-bold text-[#000000]"
                >
                  PLC Platform:
                </label>
                <select
                  id="meta-platform"
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value as PlcPlatform | "auto")}
                  className="win98-input w-full rounded-none px-2 py-1.5 text-xs text-[#000000]"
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
                <label
                  htmlFor="meta-stage"
                  className="mb-1 block text-[11px] font-bold text-[#000000]"
                >
                  Commissioning Stage:
                </label>
                <select
                  id="meta-stage"
                  value={auditStage}
                  onChange={(e) => setAuditStage(e.target.value as AuditStage)}
                  className="win98-input w-full rounded-none px-2 py-1.5 text-xs text-[#000000]"
                >
                  <option value="pre-fat">Pre-FAT (Shop Floor Gate)</option>
                  <option value="pre-sat">Pre-SAT (Site Commissioning)</option>
                  <option value="handover">Final Plant Handover Audit</option>
                  <option value="retrofit">Legacy Retrofit / Migration Assessment</option>
                  <option value="troubleshooting">Downtime / Chronic Fault Investigation</option>
                </select>
              </div>
            </div>
          </fieldset>

          {/* Wizard Footer & Bold Default Primary Action */}
          <div className="flex flex-col items-stretch justify-between gap-2.5 border-t border-[#808080] pt-3 shadow-[inset_0_1px_0_#ffffff] sm:flex-row sm:items-center">
            <div className="win98-sunken-gray rounded-none px-2.5 py-1.5 text-[11px] text-[#222222]">
              {sourceCode.trim() ? (
                <span>
                  Ready to analyze{" "}
                  <strong className="font-mono text-[#000080]">
                    {fileName || "Uploaded_PLC_Logic.st"}
                  </strong>
                </span>
              ) : (
                <span>Select or paste a PLC export to enable audit execution.</span>
              )}
            </div>
            <button
              type="submit"
              disabled={isRunning || !sourceCode.trim()}
              className="win98-btn-primary inline-flex items-center justify-center gap-2 rounded-none px-5 py-2 text-xs font-bold text-[#000000]"
            >
              {isRunning && !runningSampleId ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#000080]" />
                  Running Static + AI Audit...
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-[#000080] text-[#000080]" />
                  {loadedFiles.length > 1
                    ? `Run Batch PLC Audit (${loadedFiles.length} Files) >>`
                    : "Run Full PLC Audit >>"}
                </>
              )}
            </button>
          </div>
        </form>

        {/* Right Pane: Classic Win98 Explorer GroupBox — Sample Integrator Projects */}
        <div className="win98-raised flex flex-col justify-between gap-3 rounded-none bg-[#c0c0c0] p-3.5 lg:col-span-5">
          <fieldset className="win98-groupbox flex flex-1 flex-col rounded-none p-3">
            <legend className="px-1.5 text-xs font-bold text-[#000000]">
              Sample Integrator Projects ({SAMPLE_PLC_PROJECTS.length} Vendors)
            </legend>

            <p className="mb-2.5 text-[11px] leading-snug text-[#333333]">
              Launch realistic multi-vendor PLC exports in one click to inspect static rules,
              AI findings, and white-label PDF deliverables.
            </p>

            {/* Sunken White Explorer List of 6 Vendor Samples */}
            <div className="win98-sunken flex-1 divide-y divide-[#d4d4d4] rounded-none bg-[#ffffff]">
              {SAMPLE_PLC_PROJECTS.map((sample) => {
                const vStyle = VENDOR_STYLES[sample.platform];
                const sampleExt = getFileExtension(sample.fileName);
                const isThisRunning = isRunning && runningSampleId === sample.id;

                return (
                  <div
                    key={sample.id}
                    className="relative p-2.5 pl-3 transition-colors hover:bg-[#eef4ff]"
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute inset-y-0 left-0 w-1 ${vStyle.bar}`}
                    />

                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={`inline-flex items-center gap-1 rounded-none border px-1.5 py-0.5 font-mono text-[10px] font-bold ${vStyle.tag}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-none ${vStyle.swatch}`} />
                            {PLATFORM_CATALOG[sample.platform].label}
                          </span>
                          <span className="border border-[#808080] bg-[#efefef] px-1 py-0.5 font-mono text-[9px] font-bold uppercase text-[#222222]">
                            {sample.auditStage}
                          </span>
                          {sampleExt ? (
                            <span className="font-mono text-[10px] font-bold text-[#404040]">
                              {sampleExt}
                            </span>
                          ) : null}
                        </div>

                        <h3 className="mt-1 text-xs font-bold leading-snug text-[#000000]">
                          {sample.title}
                        </h3>
                      </div>

                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => handleRunSample(sample)}
                        className="win98-btn inline-flex shrink-0 items-center gap-1 rounded-none px-2.5 py-1 text-[11px] font-bold text-[#000000]"
                      >
                        {isThisRunning ? (
                          <Loader2 className="h-3 w-3 animate-spin text-[#000080]" />
                        ) : (
                          <Play className="h-3 w-3 fill-[#000080] text-[#000080]" />
                        )}
                        Audit
                      </button>
                    </div>

                    <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[#333333]">
                      {sample.summary}
                    </p>

                    <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-[#e8e8e8] pt-1 font-mono text-[10px] text-[#404040]">
                      <span className="truncate">{sample.integratorName}</span>
                      <span className="shrink-0 truncate text-[#000080]">
                        {sample.fileName}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </fieldset>

          {/* Yellow Win98 Tip Callout */}
          <div className="win98-tooltip flex items-start gap-2 rounded-none bg-[#ffffe1] px-2.5 py-2 text-[11px] leading-snug text-[#000000]">
            <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#000080]" />
            <div>
              <strong className="font-bold">Integrator Tip:</strong> Click any of the 7 PLC
              vendor buttons in the banner above to copy safe offline IDE export steps for your
              clients.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
