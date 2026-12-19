"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Code2,
  Copy,
  FileCode2,
  Files,
  FolderOpen,
  Loader2,
  Play,
  Settings2,
  ShieldAlert,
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
}

const VENDOR_STYLES: Record<PlcPlatform, VendorVisualStyle> = {
  rockwell: {
    swatch: "bg-[#cc0000]",
    tag: "border-[#990000] bg-[#fff0f0] text-[#800000]",
  },
  siemens: {
    swatch: "bg-[#008080]",
    tag: "border-[#006666] bg-[#eef9f9] text-[#005555]",
  },
  beckhoff: {
    swatch: "bg-[#b85c00]",
    tag: "border-[#994d00] bg-[#fff5eb] text-[#7a3d00]",
  },
  codesys: {
    swatch: "bg-carbon",
    tag: "border-ink bg-[#eef2ff] text-ink",
  },
  schneider: {
    swatch: "bg-[#007a33]",
    tag: "border-[#006622] bg-[#edfaef] text-[#005522]",
  },
  omron: {
    swatch: "bg-[#0055aa]",
    tag: "border-[#004488] bg-[#edf5ff] text-[#003d7a]",
  },
  mitsubishi: {
    swatch: "bg-[#800080]",
    tag: "border-[#660066] bg-[#faf0fa] text-[#660066]",
  },
  "generic-iec": {
    swatch: "bg-[#404040]",
    tag: "border-[#606060] bg-surface text-ink",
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
      className: "border-ink bg-[#eef2ff] text-ink",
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
    className: "border-line bg-surface text-ink",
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

  return (
    <div className="sg-start mx-auto max-w-[1320px] space-y-5">
      <section>
        <div className="sg-intro">
          <div>
            <div className="sg-label sg-kicker">Read-only analysis</div>
            <h1>New PLC audit<span>.</span></h1>
            <p>
              Check exported logic for duplicate coils, test bypasses and unguarded
              calculations before factory or site acceptance testing.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <a href="/compare" target="_blank" rel="noopener noreferrer"
                className="sg-btn-primary inline-flex items-center gap-2 px-3 py-2.5 text-sm">
                Compare two Siemens revisions
                <ArrowUpRight size={16} />
              </a>
              <a href="/portal/demo" target="_blank" rel="noopener noreferrer"
                className="sg-btn inline-flex items-center gap-2 px-3 py-2.5 text-sm">
                Preview client report
                <ArrowUpRight size={16} />
              </a>
            </div>
            <a href="#samples" className="mt-4 inline-block text-sm font-bold underline underline-offset-4 lg:hidden">
              Jump to sample projects
            </a>
          </div>
          <section className="sg-engine">
            <div className="flex items-center justify-between gap-2">
              <span className="sg-label">Analysis mode</span>
              <button type="button" onClick={onOpenSettings}>
                <Settings2 size={14} /> Configure
              </button>
            </div>
            <div className="mt-3 flex items-center gap-2 font-bold">
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 ${
                  !aiConfig.enabled || hasLiveAiCredentials ? "bg-[#7cdda4]" : "bg-[#ffb559]"
                }`}
              />
              {!aiConfig.enabled
                ? "Static only"
                : hasLiveAiCredentials
                  ? `Live API · ${AI_PROVIDER_CATALOG[aiConfig.provider].shortLabel}`
                  : "AI preview · No key"}
            </div>
            <div className="mt-1 truncate font-mono text-xs text-[#d4d6ce]">
              {aiConfig.enabled ? aiConfig.model : "No AI requests"}
            </div>
            <div className="mt-4 flex flex-wrap justify-between gap-2 border-t border-[#525650] pt-3 font-mono text-xs">
              <span>25 static rules</span>
              <span>7 PLC vendors</span>
            </div>
          </section>
        </div>
        <div className="sg-guides">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="sg-label mr-1 inline-flex items-center gap-1">
                <BookOpen size={14} /> Export guides
              </span>
              {SUPPORTED_VENDORS.map((p) => {
                const isSelected = selectedVendorGuide === p;
                return (
                  <button
                    key={p}
                    type="button"
                    aria-expanded={isSelected}
                    onClick={() => setSelectedVendorGuide((curr) => (curr === p ? null : p))}
                    className={`px-2 py-1 text-xs inline-flex items-center gap-1.5 ${
                      isSelected
                        ? "sg-sheet !bg-carbon !text-white font-bold"
                        : "sg-btn font-medium text-ink"
                    }`}
                  >
                    <span>{PLATFORM_CATALOG[p].label}</span>
                  </button>
                );
              })}
            </div>

            {/* Export Instructions Callout */}
            {selectedVendorGuide && activeVendorMeta && activeVendorStyle ? (
              <div
                role="region"
                aria-label={`${activeVendorMeta.label} IDE Export Instructions`}
                className="sg-notice mt-2.5 bg-tint p-3 text-ink"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#c0b880] pb-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[12px] font-bold uppercase ${activeVendorStyle.tag}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 ${activeVendorStyle.swatch}`}
                        />
                        Export Instructions
                      </span>
                      <h3 className="text-xs font-bold text-ink">
                        {activeVendorMeta.label}
                      </h3>
                      <span className="text-[13px] text-muted">
                        — {activeVendorMeta.vendor} ({activeVendorMeta.ide})
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyVendorGuide(selectedVendorGuide)}
                      className="sg-btn inline-flex items-center gap-1 px-2.5 py-1 text-[13px] font-bold text-ink"
                    >
                      {copiedGuideVendor === selectedVendorGuide ? (
                        <>
                          <Check className="h-3 w-3 text-[#008000]" /> Copied!
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3 text-ink" /> Copy Instructions
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlatform(selectedVendorGuide)}
                      className={
                        platform === selectedVendorGuide
                          ? "sg-btn-primary px-2.5 py-1 text-[13px] font-bold text-[#006400]"
                          : "sg-btn px-2.5 py-1 text-[13px] font-bold text-ink"
                      }
                    >
                      {platform === selectedVendorGuide ? "Platform Selected ✓" : "Use Platform"}
                    </button>
                    <button
                      type="button"
                      aria-label="Close export instructions"
                      title="Close (Esc)"
                      onClick={() => setSelectedVendorGuide(null)}
                      className="sg-btn inline-flex items-center justify-center px-1.5 py-1 text-[13px] font-bold text-ink"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div className="mt-2 bg-white border border-line px-2.5 py-2 text-xs leading-relaxed text-ink">
                  <span className="mr-1.5 font-mono text-[12px] font-bold uppercase text-ink">
                    Offline Export Steps:
                  </span>
                  {activeVendorMeta.exportHint}
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="font-bold text-muted">Accepted Extensions:</span>
                    {activeVendorMeta.extensions.map((ext) => {
                      const extStyle = getExtensionBadgeStyle(ext);
                      return (
                        <span
                          key={ext}
                          className={`border px-1.5 py-0.5 font-mono text-[12px] font-bold ${extStyle.className}`}
                        >
                          {ext}
                        </span>
                      );
                    })}
                  </div>
                  <span className="font-mono text-[12px] text-muted">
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
          className="sg-window bg-paper"
        >
          <div className="flex items-center gap-2 bg-[#800000] px-2 py-1 text-xs font-bold text-white">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#ff8955]" />
            Audit Execution Error
          </div>
          <div className="flex items-start gap-3 p-3">
            <div className="sg-sheet flex h-8 w-8 shrink-0 items-center justify-center bg-[#fff0f0] text-[#cc0000]">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <p className="text-xs leading-relaxed text-ink">{errorMessage}</p>
          </div>
        </div>
      ) : null}

      {/* Main Split: Left Wizard Form + Right Sample Integrator Projects Explorer */}
      <div className="sg-panels grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Pane: 2 Etched GroupBoxes + Default Submit Button */}
        <form
          onSubmit={handleSubmit}
          className="sg-panel space-y-4 bg-paper p-3.5 lg:col-span-7"
        >
          {/* GroupBox 1: Select PLC Project Export */}
          <fieldset className="sg-group p-3">
            <legend className="px-1.5 text-xs font-bold text-ink">
              1. Select PLC project export
            </legend>

            {/* Studio Property Sheet Tabs (File Upload / Paste Code) */}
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
                  className={`inline-flex items-center gap-1.5 text-xs text-ink ${
                    inputMode === "upload" ? "sg-tab-active" : "sg-tab"
                  }`}
                >
                  <Upload className="h-3.5 w-3.5 text-ink" />
                  File Upload
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "paste"}
                  onClick={() => setInputMode("paste")}
                  className={`inline-flex items-center gap-1.5 text-xs text-ink ${
                    inputMode === "paste" ? "sg-tab-active" : "sg-tab"
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5 text-ink" />
                  Paste Code
                </button>
              </div>

              {/* Raised Tab Body */}
              <div className="sg-panel bg-paper p-3">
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
                      role="button"
                      tabIndex={0}
                      aria-label="Browse PLC export files"
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }}
                      onClick={() => fileInputRef.current?.click()}
                      className={`sg-sheet cursor-pointer text-center transition-colors ${
                        dragActive
                          ? "!bg-paper"
                          : loadedFiles.length > 0
                            ? "!bg-[#f6fff6]"
                            : "bg-white hover:bg-[#f8faff]"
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
                        className={`p-5 ${
                          dragActive
                            ? "bg-tint"
                            : loadedFiles.length > 0
                              ? "bg-[#f6fff6]"
                              : ""
                        }`}
                      >
                        <div className="mx-auto flex h-9 w-9 items-center justify-center border border-line bg-paper text-ink">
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
                            <p className="mt-1 text-[13px] text-muted">
                              <span className="font-mono font-bold text-ink">
                                {formatFileSize(totalBatchBytes)}
                              </span>{" "}
                              total — click or drop additional{" "}
                              <span className="font-mono font-bold">.SCL / .TcPOU / .ST / .L5K</span>{" "}
                              files to append
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="mt-2 text-xs font-bold text-ink">
                              {dragActive
                                ? "Release mouse button to stage PLC project files"
                                : "Drop PLC export files here"}
                            </p>
                            <p className="mt-1 text-[13px] text-muted">
                              Choose one file or select several blocks to inspect together.
                            </p>
                            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1">
                              {[".L5X", ".L5K", ".SCL", ".TcPOU", ".XML", ".ST", ".XEF"].map(
                                (ext) => (
                                  <span
                                    key={ext}
                                    className="border border-line bg-surface px-1.5 py-0.5 font-mono text-[12px] font-bold text-ink"
                                  >
                                    {ext}
                                  </span>
                                )
                              )}
                            </div>
                          </>
                        )}

                        <div className="mt-3">
                          <span className="sg-btn inline-flex items-center gap-1.5 px-3 py-1 text-[13px] font-bold text-ink">
                            <FolderOpen className="h-3.5 w-3.5 text-[#996600]" />
                            Browse files
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Classic Explorer Listbox for Loaded Files */}
                    {loadedFiles.length > 0 ? (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-[13px]">
                            <span className="border border-[#006400] bg-[#edfaef] px-1.5 py-0.5 font-mono text-[12px] font-bold uppercase text-[#006400]">
                              {loadedFiles.length === 1
                                ? "Single File"
                                : `Batch (${loadedFiles.length} Files)`}
                            </span>
                            <span className="font-mono text-[13px] tabular-nums text-muted">
                              Payload: {formatFileSize(sourceCode.length)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="sg-btn px-2 py-0.5 text-[13px] font-bold text-ink"
                            >
                              + Add Files...
                            </button>
                            <button
                              type="button"
                              onClick={handleClearFiles}
                              className="sg-btn inline-flex items-center gap-1 px-2 py-0.5 text-[13px] text-[#800000]"
                            >
                              <Trash2 className="h-3 w-3" /> Clear
                            </button>
                          </div>
                        </div>

                        <div className="sg-sheet max-h-44 overflow-y-auto bg-white">
                          <table className="w-full border-collapse text-left text-[13px]">
                            <thead>
                              <tr className="sticky top-0 bg-paper text-ink">
                                <th className="w-8 border-b border-r border-line px-2 py-1 font-bold">
                                  #
                                </th>
                                <th className="border-b border-r border-line px-2 py-1 font-bold">
                                  File Name
                                </th>
                                <th className="w-16 border-b border-r border-line px-2 py-1 font-bold">
                                  Type
                                </th>
                                <th className="w-16 border-b border-r border-line px-2 py-1 text-right font-bold">
                                  Size
                                </th>
                                <th className="w-20 border-b border-line px-2 py-1 text-right font-bold">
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
                                    className="border-b border-[#dfdfdf] bg-white hover:bg-paper"
                                  >
                                    <td className="px-2 py-1 font-mono text-[12px] tabular-nums text-muted">
                                      {String(idx + 1).padStart(2, "0")}
                                    </td>
                                    <td className="max-w-[200px] truncate px-2 py-1 font-mono font-bold text-ink">
                                      <span className="inline-flex items-center gap-1.5">
                                        <FileCode2 className="h-3.5 w-3.5 shrink-0 text-ink" />
                                        <span className="truncate" title={file.name}>
                                          {file.name}
                                        </span>
                                      </span>
                                    </td>
                                    <td className="px-2 py-1">
                                      <span
                                        className={`inline-block border px-1 py-0.5 font-mono text-[11px] font-bold ${extBadge.className}`}
                                      >
                                        {extBadge.label}
                                      </span>
                                    </td>
                                    <td className="px-2 py-1 text-right font-mono text-[12px] tabular-nums text-muted">
                                      {formatFileSize(file.sizeBytes)}
                                    </td>
                                    <td className="px-2 py-1 text-right">
                                      <button
                                        type="button"
                                        aria-label={`Remove ${file.name}`}
                                        onClick={() => handleRemoveFile(file.id)}
                                        className="sg-btn px-1.5 py-0.5 text-[12px] font-bold text-[#800000]"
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
                          <div className="sg-notice px-2 py-1 font-mono text-[12px] text-ink">
                            Batch output target:{" "}
                            <strong className="font-bold text-ink">{fileName}</strong>{" "}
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
                        className="mb-1 block text-[13px] font-bold text-ink"
                      >
                        Source File Name:
                      </label>
                      <input
                        id="paste-filename"
                        type="text"
                        value={fileName}
                        onChange={(e) => setFileName(e.target.value)}
                        placeholder="e.g., MainConveyor.L5X or FB_Mixer.scl"
                        className="sg-input w-full px-2 py-1.5 font-mono text-xs text-ink"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="paste-source"
                        className="mb-1 block text-[13px] font-bold text-ink"
                      >
                        PLC Source Code (L5X / L5K / SCL / TcPOU / Structured Text):
                      </label>
                      <textarea
                        id="paste-source"
                        rows={7}
                        value={sourceCode}
                        onChange={(e) => setSourceCode(e.target.value)}
                        placeholder="Paste Studio 5000 L5X/L5K, Siemens SCL, TwinCAT TcPOU, or IEC 61131-3 Structured Text here..."
                        className="sg-input w-full px-2 py-1.5 font-mono text-xs leading-relaxed text-ink"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </fieldset>

          {/* GroupBox 2: Integrator & Job Metadata */}
          <fieldset className="sg-group p-3">
            <legend className="px-1.5 text-xs font-bold text-ink">
              2. Project details
            </legend>

            <div className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="meta-integrator"
                  className="mb-1 block text-[13px] font-bold text-ink"
                >
                  System Integrator (Client):
                </label>
                <input
                  id="meta-integrator"
                  type="text"
                  value={integratorName}
                  onChange={(e) => setIntegratorName(e.target.value)}
                  className="sg-input w-full px-2 py-1.5 text-xs text-ink"
                />
              </div>
              <div>
                <label
                  htmlFor="meta-plant"
                  className="mb-1 block text-[13px] font-bold text-ink"
                >
                  End-User Plant / Facility:
                </label>
                <input
                  id="meta-plant"
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="sg-input w-full px-2 py-1.5 text-xs text-ink"
                />
              </div>
              <div>
                <label
                  htmlFor="meta-machine"
                  className="mb-1 block text-[13px] font-bold text-ink"
                >
                  Machine / Process Cell:
                </label>
                <input
                  id="meta-machine"
                  type="text"
                  value={machineType}
                  onChange={(e) => setMachineType(e.target.value)}
                  className="sg-input w-full px-2 py-1.5 text-xs text-ink"
                />
              </div>
              <div>
                <label
                  htmlFor="meta-jobcode"
                  className="mb-1 block text-[13px] font-bold text-ink"
                >
                  Project / Job Number:
                </label>
                <input
                  id="meta-jobcode"
                  type="text"
                  value={projectCode}
                  onChange={(e) => setProjectCode(e.target.value)}
                  className="sg-input w-full px-2 py-1.5 font-mono text-xs text-ink"
                />
              </div>
              <div>
                <label
                  htmlFor="meta-platform"
                  className="mb-1 block text-[13px] font-bold text-ink"
                >
                  PLC Platform:
                </label>
                <select
                  id="meta-platform"
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value as PlcPlatform | "auto")}
                  className="sg-input w-full px-2 py-1.5 text-xs text-ink"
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
                  className="mb-1 block text-[13px] font-bold text-ink"
                >
                  Commissioning Stage:
                </label>
                <select
                  id="meta-stage"
                  value={auditStage}
                  onChange={(e) => setAuditStage(e.target.value as AuditStage)}
                  className="sg-input w-full px-2 py-1.5 text-xs text-ink"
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
          <div className="flex flex-col items-stretch justify-between gap-2.5 border-t border-line pt-3 sm:flex-row sm:items-center">
            <div className="sg-inset px-2.5 py-1.5 text-[13px] text-ink">
              {sourceCode.trim() ? (
                <span>
                  Ready to analyze{" "}
                  <strong className="font-mono text-ink">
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
              className="sg-btn-primary inline-flex items-center justify-center gap-2 px-5 py-2 text-xs font-bold text-ink"
            >
              {isRunning && !runningSampleId ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-ink" />
                  Running Static + AI Audit...
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-ink text-ink" />
                  {loadedFiles.length > 1
                    ? `Run Batch PLC Audit (${loadedFiles.length} Files)`
                    : "Run Full PLC Audit"}
                </>
              )}
            </button>
          </div>
        </form>

        {/* Right Pane: Studio Explorer GroupBox — Sample Integrator Projects */}
        <div id="samples" className="sg-panel flex flex-col justify-between gap-3 bg-paper p-3.5 lg:col-span-5">
          <fieldset className="sg-group flex flex-1 flex-col p-3">
            <legend className="px-1.5 text-xs font-bold text-ink">
              Sample projects ({SAMPLE_PLC_PROJECTS.length})
            </legend>

            <p className="mb-2.5 text-[13px] leading-snug text-muted">
              Run a sample to inspect findings and preview the client PDF.
            </p>

            {/* Vendor samples */}
            <div className="sg-sheet flex-1 divide-y divide-line bg-white">
              {SAMPLE_PLC_PROJECTS.map((sample) => {
                const vStyle = VENDOR_STYLES[sample.platform];
                const sampleExt = getFileExtension(sample.fileName);
                const isThisRunning = isRunning && runningSampleId === sample.id;

                return (
                  <div
                    key={sample.id}
                    className="sg-sample relative p-3 transition-colors hover:bg-paper"
                  >

                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-ink"
                          >
                            <span className={`h-1.5 w-1.5 ${vStyle.swatch}`} />
                            {PLATFORM_CATALOG[sample.platform].label}
                          </span>
                          <span className="border border-line bg-surface px-1 py-0.5 font-mono text-[11px] font-bold uppercase text-ink">
                            {sample.auditStage}
                          </span>
                          {sampleExt ? (
                            <span className="font-mono text-[12px] font-bold text-muted">
                              {sampleExt}
                            </span>
                          ) : null}
                        </div>

                        <h3 className="mt-1 text-xs font-bold leading-snug text-ink">
                          {sample.title}
                        </h3>
                      </div>

                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => handleRunSample(sample)}
                        className="sg-btn inline-flex shrink-0 items-center gap-1 px-2.5 py-1 text-[13px] font-bold text-ink"
                      >
                        {isThisRunning ? (
                          <Loader2 className="h-3 w-3 animate-spin text-ink" />
                        ) : (
                          <Play className="h-3 w-3 fill-ink text-ink" />
                        )}
                        Audit
                      </button>
                    </div>

                    <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-muted">
                      {sample.summary}
                    </p>

                    <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-[#e8e8e8] pt-1 font-mono text-[12px] text-muted">
                      <span className="truncate">{sample.integratorName}</span>
                      <span className="shrink-0 truncate text-ink">
                        {sample.fileName}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </fieldset>

          {/* Yellow Studio Tip Callout */}
          <div className="sg-notice flex items-start gap-2 bg-tint px-2.5 py-2 text-[13px] leading-snug text-ink">
            <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink" />
            <div>
              <strong className="font-bold">Integrator Tip:</strong> Select a vendor under Export guides to copy its offline export steps.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
