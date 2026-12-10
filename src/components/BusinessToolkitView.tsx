"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Briefcase,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  DollarSign,
  Download,
  Eye,
  FileText,
  FolderOutput,
  Loader2,
  Mail,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingUp,
} from "lucide-react";
import {
  AUDIT_SERVICE_TIERS,
  MAJOR_PLC_PLATFORMS,
  PLC_EXPORT_GUIDES,
  URGENCY_OPTIONS,
  calculateAuditPricingAndRoi,
  formatCurrencyUsd,
  generateClientExportEmail,
  summarizeAuditForProposal,
  type AuditServiceTierId,
  type AuditUrgency,
  type MajorPlcPlatform,
} from "@/lib/business/templates";
import {
  PLATFORM_CATALOG,
  type AiClientConfig,
  type AuditRecord,
  type CompanyBranding,
  type PlcPlatform,
} from "@/lib/plc/types";

type ToolkitTab = "pricing" | "proposal" | "exports";

interface ProposalApiResponse {
  mode: "live" | "preview";
  markdown: string;
  provider: string;
  model: string;
  latencyMs?: number;
  notice?: string;
}

const VENDOR_DOT_COLORS: Record<MajorPlcPlatform, string> = {
  rockwell: "bg-rose-400",
  siemens: "bg-cyan-400",
  beckhoff: "bg-amber-400",
  codesys: "bg-indigo-400",
  schneider: "bg-emerald-400",
  omron: "bg-sky-400",
  mitsubishi: "bg-fuchsia-400",
};

const VENDOR_ACTIVE_STYLES: Record<MajorPlcPlatform, string> = {
  rockwell:
    "border-rose-400/60 bg-rose-500/12 text-rose-100 ring-1 ring-rose-400/30 shadow-[0_8px_24px_-12px_rgba(244,63,94,0.45)]",
  siemens:
    "border-cyan-400/60 bg-cyan-500/12 text-cyan-100 ring-1 ring-cyan-400/30 shadow-[0_8px_24px_-12px_rgba(6,182,212,0.45)]",
  beckhoff:
    "border-amber-400/60 bg-amber-500/12 text-amber-100 ring-1 ring-amber-400/30 shadow-[0_8px_24px_-12px_rgba(245,158,11,0.45)]",
  codesys:
    "border-indigo-400/60 bg-indigo-500/12 text-indigo-100 ring-1 ring-indigo-400/30 shadow-[0_8px_24px_-12px_rgba(99,102,241,0.45)]",
  schneider:
    "border-emerald-400/60 bg-emerald-500/12 text-emerald-100 ring-1 ring-emerald-400/30 shadow-[0_8px_24px_-12px_rgba(16,185,129,0.45)]",
  omron:
    "border-sky-400/60 bg-sky-500/12 text-sky-100 ring-1 ring-sky-400/30 shadow-[0_8px_24px_-12px_rgba(14,165,233,0.45)]",
  mitsubishi:
    "border-fuchsia-400/60 bg-fuchsia-500/12 text-fuchsia-100 ring-1 ring-fuchsia-400/30 shadow-[0_8px_24px_-12px_rgba(217,70,239,0.45)]",
};

function isMajorPlatform(p: PlcPlatform): p is MajorPlcPlatform {
  return p !== "generic-iec";
}

function deriveInitialIoCount(audit: AuditRecord | null): number {
  if (!audit) return 180;
  const fromIo = audit.project.metrics.ioPointsCount;
  if (fromIo >= 16) return Math.min(1500, fromIo);
  const fromTags = Math.round(audit.project.metrics.totalTags * 2.5);
  return Math.max(32, Math.min(1500, fromTags || 120));
}

function deriveInitialRoutineCount(audit: AuditRecord | null): number {
  if (!audit) return 16;
  return Math.max(2, Math.min(120, audit.project.metrics.totalRoutines || 12));
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to textarea copy fallback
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

// ============================================================================
// SAFE, DEPENDENCY-FREE MARKDOWN RENDERER FOR SOW & PROPOSAL PREVIEW
// ============================================================================

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(
        <Fragment key={`t-${keyIdx++}`}>
          {text.slice(lastIndex, match.index)}
        </Fragment>
      );
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      tokens.push(
        <strong key={`b-${keyIdx++}`} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      tokens.push(
        <code
          key={`c-${keyIdx++}`}
          className="rounded-md border border-white/[0.1] bg-zinc-900/90 px-1.5 py-0.5 font-mono text-[11px] text-cyan-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      tokens.push(
        <em key={`i-${keyIdx++}`} className="italic text-zinc-300">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(<Fragment key={`t-${keyIdx++}`}>{text.slice(lastIndex)}</Fragment>);
  }
  return tokens;
}

function MarkdownPreview({ markdown }: { markdown: string }) {
  const blocks = useMemo(() => {
    const lines = markdown.replace(/\r\n/g, "\n").split("\n");
    const elements: ReactNode[] = [];
    let i = 0;
    let key = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      // Fenced code block
      if (trimmed.startsWith("```")) {
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i++;
        }
        i++; // skip closing fence
        elements.push(
          <pre
            key={`code-${key++}`}
            className="my-3.5 overflow-x-auto rounded-xl border border-white/[0.08] bg-zinc-950 p-3.5 font-mono text-xs text-cyan-200"
          >
            <code>{codeLines.join("\n")}</code>
          </pre>
        );
        continue;
      }

      // Horizontal rule
      if (/^---+$/.test(trimmed)) {
        elements.push(<hr key={`hr-${key++}`} className="my-6 border-white/[0.08]" />);
        i++;
        continue;
      }

      // Headings
      if (trimmed.startsWith("# ")) {
        elements.push(
          <h1
            key={`h1-${key++}`}
            className="mb-4 border-b border-amber-500/25 pb-3 text-xl font-bold tracking-tight text-white sm:text-2xl"
          >
            {renderInlineMarkdown(trimmed.slice(2))}
          </h1>
        );
        i++;
        continue;
      }
      if (trimmed.startsWith("## ")) {
        elements.push(
          <h2
            key={`h2-${key++}`}
            className="mb-2.5 mt-7 flex items-center gap-2 border-l-2 border-amber-400/70 pl-3 font-mono text-xs font-bold uppercase tracking-[0.12em] text-amber-300"
          >
            {renderInlineMarkdown(trimmed.slice(3))}
          </h2>
        );
        i++;
        continue;
      }
      if (trimmed.startsWith("### ")) {
        elements.push(
          <h3
            key={`h3-${key++}`}
            className="mb-1.5 mt-4 text-xs font-bold uppercase tracking-wider text-cyan-300"
          >
            {renderInlineMarkdown(trimmed.slice(4))}
          </h3>
        );
        i++;
        continue;
      }

      // Blockquote
      if (trimmed.startsWith(">")) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith(">")) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
          i++;
        }
        elements.push(
          <blockquote
            key={`bq-${key++}`}
            className="my-4 space-y-1.5 rounded-r-xl border border-l-2 border-amber-500/20 border-l-amber-400 bg-amber-500/[0.07] px-4 py-3 text-xs leading-relaxed text-amber-100/90"
          >
            {quoteLines.map((ql, idx) =>
              ql ? <p key={idx}>{renderInlineMarkdown(ql)}</p> : null
            )}
          </blockquote>
        );
        continue;
      }

      // Markdown table
      if (
        trimmed.startsWith("|") &&
        i + 1 < lines.length &&
        /^\|?[\s:-]+\|/.test(lines[i + 1].trim())
      ) {
        const parseRow = (row: string) =>
          row
            .trim()
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((cell) => cell.trim());

        const headers = parseRow(lines[i]);
        i += 2; // skip header & separator
        const rows: string[][] = [];
        while (i < lines.length && lines[i].trim().startsWith("|")) {
          rows.push(parseRow(lines[i]));
          i++;
        }

        elements.push(
          <div
            key={`tbl-${key++}`}
            className="my-4 overflow-x-auto rounded-xl border border-white/[0.08]"
          >
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] bg-zinc-950/90 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  {headers.map((h, hIdx) => (
                    <th key={hIdx} className="px-3.5 py-2.5 font-semibold">
                      {renderInlineMarkdown(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] bg-zinc-900/35">
                {rows.map((r, rIdx) => (
                  <tr key={rIdx} className="transition hover:bg-white/[0.03]">
                    {r.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3.5 py-2.5 text-zinc-300">
                        {renderInlineMarkdown(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }

      // Unordered list
      if (/^[-*]\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
          i++;
        }
        elements.push(
          <ul
            key={`ul-${key++}`}
            className="my-3 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-zinc-300 marker:text-amber-400"
          >
            {items.map((item, idx) => (
              <li key={idx}>{renderInlineMarkdown(item)}</li>
            ))}
          </ul>
        );
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
          i++;
        }
        elements.push(
          <ol
            key={`ol-${key++}`}
            className="my-3 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-zinc-300 marker:font-mono marker:text-cyan-400"
          >
            {items.map((item, idx) => (
              <li key={idx}>{renderInlineMarkdown(item)}</li>
            ))}
          </ol>
        );
        continue;
      }

      // Regular paragraph (group adjacent plain lines)
      const paraLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() !== "" &&
        !lines[i].trim().startsWith("#") &&
        !lines[i].trim().startsWith(">") &&
        !lines[i].trim().startsWith("|") &&
        !lines[i].trim().startsWith("```") &&
        !/^---+$/.test(lines[i].trim()) &&
        !/^[-*]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i].trim());
        i++;
      }

      elements.push(
        <p
          key={`p-${key++}`}
          className="my-2.5 text-xs leading-relaxed text-zinc-300"
        >
          {paraLines.map((pl, idx) => (
            <Fragment key={idx}>
              {idx > 0 ? <br /> : null}
              {renderInlineMarkdown(pl)}
            </Fragment>
          ))}
        </p>
      );
    }

    return elements;
  }, [markdown]);

  return <div className="space-y-1">{blocks}</div>;
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export function BusinessToolkitView({
  activeAudit,
  branding,
  aiConfig,
  onOpenSettings,
}: {
  activeAudit: AuditRecord | null;
  branding: CompanyBranding;
  aiConfig: AiClientConfig;
  onOpenSettings: () => void;
}) {
  const [activeTab, setActiveTab] = useState<ToolkitTab>("pricing");

  // --- Pricing & ROI Calculator state ---
  const [tier, setTier] = useState<AuditServiceTierId>("full-audit-remediation");
  const [platform, setPlatform] = useState<PlcPlatform>(
    activeAudit?.project.platform ?? "rockwell"
  );
  const [routineCount, setRoutineCount] = useState<number>(() =>
    deriveInitialRoutineCount(activeAudit)
  );
  const [ioCount, setIoCount] = useState<number>(() => deriveInitialIoCount(activeAudit));
  const [urgency, setUrgency] = useState<AuditUrgency>("standard");
  const [integratorHourlyRate, setIntegratorHourlyRate] = useState<number>(165);
  const [plantDowntimeCostPerHour, setPlantDowntimeCostPerHour] = useState<number>(4500);

  // --- SOW & Proposal Generator state ---
  const [clientName, setClientName] = useState<string>(
    activeAudit?.clientName || "Midwest Packaging & Bottling Plant"
  );
  const [integratorName, setIntegratorName] = useState<string>(
    activeAudit?.integratorName || "Apex Controls & Integration LLC"
  );
  const [projectCode, setProjectCode] = useState<string>(
    activeAudit?.projectCode || `SI-${new Date().getFullYear()}-410`
  );
  const [machineType, setMachineType] = useState<string>(
    activeAudit?.machineType || "High-Speed Case Packer & Palletizing Cell"
  );
  const [customFeeOverride, setCustomFeeOverride] = useState<string>("");
  const [findingsSummary, setFindingsSummary] = useState<string>(() =>
    activeAudit ? summarizeAuditForProposal(activeAudit) : ""
  );
  const [proposalResult, setProposalResult] = useState<ProposalApiResponse | null>(null);
  const [isGeneratingProposal, setIsGeneratingProposal] = useState<boolean>(false);
  const [proposalError, setProposalError] = useState<string | null>(null);
  const [proposalViewMode, setProposalViewMode] = useState<"preview" | "raw">("preview");
  const [copiedProposal, setCopiedProposal] = useState<boolean>(false);

  // --- Client Export Guides state ---
  const [selectedExportVendor, setSelectedExportVendor] = useState<MajorPlcPlatform>(() =>
    activeAudit && isMajorPlatform(activeAudit.project.platform)
      ? activeAudit.project.platform
      : "rockwell"
  );
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [copiedEmail, setCopiedEmail] = useState<boolean>(false);
  const [copiedStepsOnly, setCopiedStepsOnly] = useState<boolean>(false);

  // Keep linked form fields fresh when user switches activeAudit
  const lastSyncedAuditIdRef = useRef<string | null>(activeAudit?.id ?? null);
  useEffect(() => {
    if (!activeAudit || activeAudit.id === lastSyncedAuditIdRef.current) return;
    lastSyncedAuditIdRef.current = activeAudit.id;
    setClientName(activeAudit.clientName);
    setIntegratorName(activeAudit.integratorName);
    setProjectCode(activeAudit.projectCode);
    setMachineType(activeAudit.machineType);
    setPlatform(activeAudit.project.platform);
    setRoutineCount(deriveInitialRoutineCount(activeAudit));
    setIoCount(deriveInitialIoCount(activeAudit));
    setFindingsSummary(summarizeAuditForProposal(activeAudit));
    if (isMajorPlatform(activeAudit.project.platform)) {
      setSelectedExportVendor(activeAudit.project.platform);
    }
  }, [activeAudit]);

  const estimate = useMemo(
    () =>
      calculateAuditPricingAndRoi({
        platform,
        tier,
        routineCount,
        ioCount,
        urgency,
        integratorHourlyRate,
        plantDowntimeCostPerHour,
      }),
    [
      platform,
      tier,
      routineCount,
      ioCount,
      urgency,
      integratorHourlyRate,
      plantDowntimeCostPerHour,
    ]
  );

  const effectiveFlatFee = useMemo(() => {
    const parsed = Number(customFeeOverride);
    if (customFeeOverride.trim() !== "" && Number.isFinite(parsed) && parsed > 0) {
      return Math.round(parsed);
    }
    return estimate.suggestedFlatFee;
  }, [customFeeOverride, estimate.suggestedFlatFee]);

  const activeGuide = PLC_EXPORT_GUIDES[selectedExportVendor];

  const completedGuideSteps = activeGuide.steps.filter((s) =>
    Boolean(checkedSteps[`${selectedExportVendor}-${s.stepNumber}`])
  ).length;
  const guideProgressPct =
    activeGuide.steps.length > 0
      ? Math.round((completedGuideSteps / activeGuide.steps.length) * 100)
      : 0;

  const exportEmail = useMemo(
    () =>
      generateClientExportEmail(selectedExportVendor, {
        integratorName,
        clientName,
        projectCode,
        machineType,
        branding,
      }),
    [selectedExportVendor, integratorName, clientName, projectCode, machineType, branding]
  );

  const handleLoadFromActiveAudit = () => {
    if (!activeAudit) return;
    setPlatform(activeAudit.project.platform);
    setRoutineCount(deriveInitialRoutineCount(activeAudit));
    setIoCount(deriveInitialIoCount(activeAudit));
    setClientName(activeAudit.clientName);
    setIntegratorName(activeAudit.integratorName);
    setProjectCode(activeAudit.projectCode);
    setMachineType(activeAudit.machineType);
    setFindingsSummary(summarizeAuditForProposal(activeAudit));
    setCustomFeeOverride("");
  };

  const handleGenerateProposal = async (overrideFee?: number) => {
    setIsGeneratingProposal(true);
    setProposalError(null);
    try {
      const feeToUse = overrideFee ?? effectiveFlatFee;
      const res = await fetch("/api/v1/proposal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientName: clientName.trim() || "End-User Plant Facility",
          integratorName: integratorName.trim() || "Partner System Integrator",
          projectCode: projectCode.trim() || `SOW-${new Date().getFullYear()}-001`,
          machineType: machineType.trim() || "Automated Production Cell",
          platform,
          tier,
          routineCount,
          ioCount,
          urgency,
          priceEstimate: {
            ...estimate,
            suggestedFlatFee: feeToUse,
          },
          findingsSummary: findingsSummary.trim(),
          branding,
          ai: aiConfig,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status} proposal generation failed`);
      }
      setProposalResult(data as ProposalApiResponse);
    } catch (err) {
      setProposalError(
        err instanceof Error ? err.message : "Failed to generate SOW & proposal."
      );
    } finally {
      setIsGeneratingProposal(false);
    }
  };

  const handleGenerateFromQuote = () => {
    setCustomFeeOverride("");
    setActiveTab("proposal");
    void handleGenerateProposal(estimate.suggestedFlatFee);
  };

  const handleCopyProposal = async () => {
    if (!proposalResult?.markdown) return;
    const ok = await copyTextSafe(proposalResult.markdown);
    if (ok) {
      setCopiedProposal(true);
      setTimeout(() => setCopiedProposal(false), 2000);
    }
  };

  const handleDownloadProposal = () => {
    if (!proposalResult?.markdown) return;
    const safeCode = (projectCode.trim() || "ScanGuard")
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .slice(0, 48);
    const blob = new Blob([proposalResult.markdown], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeCode}_PLC_Audit_SOW_Proposal.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyExportEmail = async () => {
    const fullEmail = `Subject: ${exportEmail.subject}\n\n${exportEmail.body}`;
    const ok = await copyTextSafe(fullEmail);
    if (ok) {
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2200);
    }
  };

  const handleCopyStepsOnly = async () => {
    const stepsText = [
      `${activeGuide.name} — Safe Offline Export Steps (${activeGuide.preferredFormat})`,
      `Safety Note: ${activeGuide.safetyBoundary}`,
      "",
      ...activeGuide.steps.map(
        (s) =>
          `${s.stepNumber}. ${s.title}: ${s.instruction}${s.tip ? ` (Tip: ${s.tip})` : ""}`
      ),
    ].join("\n");
    const ok = await copyTextSafe(stepsText);
    if (ok) {
      setCopiedStepsOnly(true);
      setTimeout(() => setCopiedStepsOnly(false), 2000);
    }
  };

  const toggleExportStep = (stepNumber: number) => {
    const k = `${selectedExportVendor}-${stepNumber}`;
    setCheckedSteps((prev) => ({ ...prev, [k]: !prev[k] }));
  };

  const routineSliderPct = Math.round(((routineCount - 2) / (120 - 2)) * 100);
  const ioSliderPct = Math.round(((ioCount - 16) / (1500 - 16)) * 100);
  const totalProjectedSavingsUsd =
    estimate.integratorLaborSavingsUsd + estimate.typicalDowntimeRiskAvoidedUsd;

  const glassCard =
    "rounded-3xl border border-white/[0.08] bg-[#0b0f17]/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_16px_40px_-20px_rgba(0,0,0,0.75)] backdrop-blur-xl";
  const inputClass =
    "w-full rounded-xl border border-white/[0.09] bg-zinc-950/90 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 transition focus:border-amber-400/70 focus:outline-none focus:ring-2 focus:ring-amber-500/15";

  const tabs: Array<{
    id: ToolkitTab;
    label: string;
    subtitle: string;
    icon: typeof Calculator;
  }> = [
    {
      id: "pricing",
      label: "Pricing & ROI Calculator",
      subtitle: "Quote flat fees & downtime ROI",
      icon: Calculator,
    },
    {
      id: "proposal",
      label: "SOW & Proposal Generator",
      subtitle: "AI-tailored client SOW & terms",
      icon: FileText,
    },
    {
      id: "exports",
      label: "Client Export Guides",
      subtitle: "7 PLC vendors • safe offline emails",
      icon: FolderOutput,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-5 sm:p-7">
      {/* Top Header Banner — Refined Dark Obsidian Glass */}
      <header className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-br from-[#0e121b]/95 via-[#090c12]/95 to-[#0b1019]/95 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_20px_50px_-24px_rgba(0,0,0,0.8)] backdrop-blur-xl sm:p-6">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/40 to-transparent" />
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-amber-500/[0.1] blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 left-12 h-44 w-44 rounded-full bg-cyan-500/[0.08] blur-3xl" />

        <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/12 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-amber-300">
                <Briefcase className="h-3 w-3" />
                Integrator Business Kit
              </span>
              {activeAudit ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-300">
                  <ShieldCheck className="h-3 w-3" />
                  Linked Audit: {activeAudit.projectCode} ({activeAudit.healthScore}/100)
                </span>
              ) : null}
            </div>
            <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              Business &amp; Scoping Toolkit
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-zinc-400">
              Price fixed-fee PLC code audits with credible downtime ROI math, generate
              client-ready SOWs branded for{" "}
              <span className="font-semibold text-zinc-200">{branding.companyName}</span>, and
              send safe offline export instructions to small system integrators.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-2 rounded-xl border border-white/[0.1] bg-zinc-950/90 px-4 py-2.5 text-xs font-semibold text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition hover:border-amber-400/50 hover:text-amber-200"
            >
              <Settings className="h-3.5 w-3.5 text-amber-400" />
              {aiConfig.enabled ? `AI: ${aiConfig.provider}` : "AI: Offline"} • Branding
            </button>
          </div>
        </div>
      </header>

      {/* 3 Sub-Tabs Navigation */}
      <nav
        aria-label="Business Toolkit sections"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`group relative flex items-center gap-3.5 overflow-hidden rounded-2xl border px-4 py-3.5 text-left transition-all ${
                isActive
                  ? "border-amber-400/55 bg-gradient-to-b from-amber-500/[0.14] to-amber-500/[0.04] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_12px_30px_-14px_rgba(245,158,11,0.45)]"
                  : "border-white/[0.08] bg-[#0b0f17]/70 text-zinc-400 hover:border-white/[0.16] hover:bg-[#0e131e]/90 hover:text-zinc-200"
              }`}
            >
              {isActive ? (
                <span className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/80 to-transparent" />
              ) : null}
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                  isActive
                    ? "border-amber-400/45 bg-amber-500/20 text-amber-300"
                    : "border-white/[0.08] bg-zinc-950/90 text-zinc-400 group-hover:border-white/[0.15] group-hover:text-zinc-200"
                }`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold tracking-tight">
                  {tab.label}
                </div>
                <div
                  className={`mt-0.5 truncate text-[11px] ${
                    isActive ? "text-amber-200/75" : "text-zinc-500"
                  }`}
                >
                  {tab.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </nav>

      {/* ================================================================== */}
      {/* SUB-TAB 1: PRICING & ROI CALCULATOR                                */}
      {/* ================================================================== */}
      {activeTab === "pricing" ? (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Controls */}
          <div className="space-y-5 lg:col-span-7">
            {activeAudit ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-500/30 bg-cyan-500/[0.08] px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-md">
                <div className="text-xs text-cyan-100">
                  <span className="font-semibold">Active audit detected:</span>{" "}
                  <span className="font-mono text-cyan-300">
                    {activeAudit.project.projectName}
                  </span>{" "}
                  ({activeAudit.project.metrics.totalRoutines} routines,{" "}
                  {activeAudit.project.platformLabel})
                </div>
                <button
                  type="button"
                  onClick={handleLoadFromActiveAudit}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Load Scope from Active Audit
                </button>
              </div>
            ) : null}

            {/* Elevated Service Tier Cards */}
            <div className={`${glassCard} p-5`}>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-mono text-xs font-bold uppercase tracking-[0.12em] text-zinc-200">
                  1. Select Audit Service Tier
                </h2>
                <span className="rounded-full border border-white/[0.08] bg-zinc-950/80 px-2.5 py-0.5 font-mono text-[10px] text-zinc-400">
                  FIXED-FEE PACKAGING
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                {(Object.keys(AUDIT_SERVICE_TIERS) as AuditServiceTierId[]).map((id) => {
                  const t = AUDIT_SERVICE_TIERS[id];
                  const selected = tier === id;
                  const isMostPopular = id === "full-audit-remediation";

                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTier(id)}
                      className={`group relative flex flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-200 hover:-translate-y-0.5 ${
                        selected
                          ? "border-amber-400/70 bg-gradient-to-b from-amber-500/[0.15] to-amber-500/[0.04] shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_14px_30px_-14px_rgba(245,158,11,0.45)] ring-1 ring-amber-400/30"
                          : isMostPopular
                            ? "border-amber-500/30 bg-zinc-950/80 hover:border-amber-400/55 hover:bg-zinc-900/90"
                            : "border-white/[0.08] bg-zinc-950/75 hover:border-white/[0.18] hover:bg-zinc-900/80"
                      }`}
                    >
                      <div>
                        <div className="mb-2 flex min-h-[20px] items-center justify-between gap-2">
                          {isMostPopular ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-amber-300">
                              <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />
                              Most Popular
                            </span>
                          ) : (
                            <span className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
                              {t.billingCadence === "quarterly" ? "Retainer" : "Fixed Scope"}
                            </span>
                          )}
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition ${
                              selected
                                ? "border-amber-400 bg-amber-400 text-zinc-950"
                                : "border-white/15 bg-zinc-900 text-transparent"
                            }`}
                          >
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        </div>

                        <div
                          className={`text-xs font-bold leading-snug ${
                            selected ? "text-amber-200" : "text-zinc-100"
                          }`}
                        >
                          {t.name}
                        </div>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
                          {t.tagline}
                        </p>
                      </div>

                      <div className="mt-4 flex items-baseline justify-between border-t border-white/[0.07] pt-3">
                        <span className="font-mono text-base font-extrabold tabular-nums text-white">
                          {formatCurrencyUsd(t.baseFeeUsd)}+
                        </span>
                        <span className="font-mono text-[10px] uppercase text-zinc-500">
                          {t.billingCadence === "quarterly" ? "/ quarter" : "flat fee"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Controller Footprint, Sliders & Urgency */}
            <div className={`${glassCard} space-y-5 p-5`}>
              <h2 className="font-mono text-xs font-bold uppercase tracking-[0.12em] text-zinc-200">
                2. Controller Footprint &amp; Turnaround
              </h2>

              {/* Platform select */}
              <div>
                <label
                  htmlFor="calc-platform"
                  className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400"
                >
                  Target PLC Platform
                </label>
                <select
                  id="calc-platform"
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value as PlcPlatform)}
                  className={inputClass}
                >
                  {(Object.keys(PLATFORM_CATALOG) as PlcPlatform[]).map((p) => (
                    <option key={p} value={p}>
                      {PLATFORM_CATALOG[p].label} — {PLATFORM_CATALOG[p].ide}
                    </option>
                  ))}
                </select>
              </div>

              {/* Routines Slider with Crisp Track Readout */}
              <div className="rounded-2xl border border-white/[0.07] bg-zinc-950/65 p-4">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="calc-routines"
                    className="text-xs font-semibold text-zinc-200"
                  >
                    PLC Routines / Program Blocks (POUs, FBs, FCs)
                  </label>
                  <span className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-amber-300 shadow-[0_0_16px_-6px_rgba(245,158,11,0.55)]">
                    {routineCount} routines
                  </span>
                </div>
                <div className="relative mt-3 flex items-center">
                  <div className="pointer-events-none absolute inset-x-0 h-2 overflow-hidden rounded-full bg-zinc-800/90">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-300"
                      style={{ width: `${routineSliderPct}%` }}
                    />
                  </div>
                  <input
                    id="calc-routines"
                    type="range"
                    min={2}
                    max={120}
                    step={1}
                    value={routineCount}
                    onChange={(e) => setRoutineCount(Number(e.target.value))}
                    className="relative z-10 h-2 w-full cursor-pointer appearance-none rounded-full bg-transparent accent-amber-400"
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-between font-mono text-[10px] text-zinc-500">
                  <span>2 (Small Skid)</span>
                  <div className="flex gap-1.5">
                    {[8, 18, 35, 65].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setRoutineCount(preset)}
                        className={`rounded-md border px-2 py-0.5 tabular-nums transition ${
                          routineCount === preset
                            ? "border-amber-400/60 bg-amber-500/15 font-bold text-amber-300"
                            : "border-white/[0.08] bg-zinc-900/80 text-zinc-400 hover:border-amber-500/45 hover:text-amber-300"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <span>120 (Plant PLC)</span>
                </div>
              </div>

              {/* I/O Count Slider with Crisp Track Readout */}
              <div className="rounded-2xl border border-white/[0.07] bg-zinc-950/65 p-4">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="calc-io" className="text-xs font-semibold text-zinc-200">
                    Physical &amp; Networked I/O Points
                  </label>
                  <span className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-cyan-300 shadow-[0_0_16px_-6px_rgba(6,182,212,0.55)]">
                    {ioCount.toLocaleString()} I/O pts
                  </span>
                </div>
                <div className="relative mt-3 flex items-center">
                  <div className="pointer-events-none absolute inset-x-0 h-2 overflow-hidden rounded-full bg-zinc-800/90">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-sky-300"
                      style={{ width: `${ioSliderPct}%` }}
                    />
                  </div>
                  <input
                    id="calc-io"
                    type="range"
                    min={16}
                    max={1500}
                    step={8}
                    value={ioCount}
                    onChange={(e) => setIoCount(Number(e.target.value))}
                    className="relative z-10 h-2 w-full cursor-pointer appearance-none rounded-full bg-transparent accent-cyan-400"
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-between font-mono text-[10px] text-zinc-500">
                  <span>16 I/O</span>
                  <div className="flex gap-1.5">
                    {[64, 180, 400, 900].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setIoCount(preset)}
                        className={`rounded-md border px-2 py-0.5 tabular-nums transition ${
                          ioCount === preset
                            ? "border-cyan-400/60 bg-cyan-500/15 font-bold text-cyan-300"
                            : "border-white/[0.08] bg-zinc-900/80 text-zinc-400 hover:border-cyan-500/45 hover:text-cyan-300"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <span>1,500 I/O</span>
                </div>
              </div>

              {/* Urgency Selector */}
              <div className="space-y-2">
                <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Delivery Urgency / SLA Window
                </span>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {(Object.keys(URGENCY_OPTIONS) as AuditUrgency[]).map((uKey) => {
                    const u = URGENCY_OPTIONS[uKey];
                    const selected = urgency === uKey;
                    return (
                      <button
                        key={uKey}
                        type="button"
                        onClick={() => setUrgency(uKey)}
                        className={`rounded-2xl border p-3.5 text-left transition ${
                          selected
                            ? "border-cyan-400/60 bg-cyan-500/12 text-cyan-100 ring-1 ring-cyan-400/25"
                            : "border-white/[0.08] bg-zinc-950/75 text-zinc-400 hover:border-white/[0.18] hover:text-zinc-200"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold">
                            {uKey === "standard"
                              ? "Standard"
                              : uKey === "expedited"
                                ? "Expedited"
                                : "Pre-FAT Rush"}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                              selected
                                ? "bg-cyan-500/20 text-cyan-200"
                                : "bg-zinc-900 text-zinc-400"
                            }`}
                          >
                            {u.multiplier === 1
                              ? "1.0x"
                              : `+${Math.round((u.multiplier - 1) * 100)}%`}
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-[10px] text-zinc-500">
                          {u.turnaround}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ROI Assumptions */}
              <div className="grid grid-cols-1 gap-3.5 border-t border-white/[0.07] pt-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="calc-si-rate"
                    className="mb-1.5 block font-mono text-[10px] uppercase tracking-wider text-zinc-400"
                  >
                    Integrator Loaded Rate ($/hr)
                  </label>
                  <input
                    id="calc-si-rate"
                    type="number"
                    min={85}
                    max={350}
                    step={5}
                    value={integratorHourlyRate}
                    onChange={(e) =>
                      setIntegratorHourlyRate(Math.max(85, Number(e.target.value) || 165))
                    }
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="calc-downtime-rate"
                    className="mb-1.5 block font-mono text-[10px] uppercase tracking-wider text-zinc-400"
                  >
                    Plant Downtime Exposure ($/hr)
                  </label>
                  <input
                    id="calc-downtime-rate"
                    type="number"
                    min={500}
                    max={50000}
                    step={250}
                    value={plantDowntimeCostPerHour}
                    onChange={(e) =>
                      setPlantDowntimeCostPerHour(
                        Math.max(500, Number(e.target.value) || 4500)
                      )
                    }
                    className={`${inputClass} font-mono tabular-nums focus:border-cyan-400/70 focus:ring-cyan-500/15`}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Right Live Quote & ROI Callout Card */}
          <aside className="lg:col-span-5">
            <div className="sticky top-6 space-y-4 overflow-hidden rounded-3xl border border-amber-400/35 bg-gradient-to-b from-[#0f131d]/95 via-[#0a0d14]/95 to-[#080b10]/95 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_24px_60px_-24px_rgba(0,0,0,0.85)] backdrop-blur-xl">
              {/* Top Quote Header */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-lg border border-white/[0.1] bg-zinc-950/90 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                  {estimate.scopeComplexityLabel}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/25 bg-cyan-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold text-cyan-300">
                  <Clock className="h-3 w-3" />
                  {estimate.turnaroundBusinessDays}
                </span>
              </div>

              {/* Big Fee Readout */}
              <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-zinc-950/90 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
                <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-amber-500/15 blur-2xl" />
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                  Recommended Fixed Fee • {estimate.tierName}
                </div>
                <div className="mt-2 flex items-baseline gap-2.5">
                  <span className="font-mono text-4xl font-extrabold tracking-tight tabular-nums text-amber-400">
                    {formatCurrencyUsd(estimate.suggestedFlatFee)}
                  </span>
                  <span className="font-mono text-xs text-zinc-400">
                    {estimate.billingCadence === "quarterly" ? "USD / quarter" : "USD flat"}
                  </span>
                </div>
                <div className="mt-1.5 font-mono text-[11px] tabular-nums text-zinc-500">
                  Negotiation band: {formatCurrencyUsd(estimate.feeRangeLow)} –{" "}
                  {formatCurrencyUsd(estimate.feeRangeHigh)}
                </div>
              </div>

              {/* Highlighted ROI Savings Callout Card */}
              <div className="relative overflow-hidden rounded-2xl border border-emerald-400/35 bg-gradient-to-br from-emerald-500/[0.13] via-cyan-500/[0.08] to-zinc-950/90 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-300">
                      <TrendingUp className="h-3.5 w-3.5" />
                      Projected Client ROI Savings
                    </div>
                    <div className="mt-1 font-mono text-2xl font-extrabold tracking-tight tabular-nums text-white">
                      {formatCurrencyUsd(totalProjectedSavingsUsd)}
                    </div>
                    <p className="mt-0.5 text-[11px] text-emerald-100/75">
                      Combined commissioning labor + downtime risk avoided
                    </p>
                  </div>
                  <div className="shrink-0 rounded-xl border border-amber-400/45 bg-amber-500/15 px-2.5 py-1.5 text-right font-mono">
                    <div className="text-base font-extrabold leading-none tabular-nums text-amber-300">
                      {estimate.totalRiskAdjustedRoiMultiple}x
                    </div>
                    <div className="mt-0.5 text-[9px] uppercase tracking-wider text-amber-200/80">
                      Total ROI
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 grid grid-cols-2 gap-2.5 border-t border-white/[0.08] pt-3">
                  <div className="rounded-xl border border-cyan-500/25 bg-zinc-950/75 p-3">
                    <div className="flex items-center gap-1 font-mono text-[9px] font-semibold uppercase tracking-wider text-cyan-300">
                      <Clock className="h-3 w-3" />
                      SI Labor Saved
                    </div>
                    <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                      ~{estimate.estimatedIntegratorHoursSaved}h
                    </div>
                    <div className="text-[10px] text-cyan-200/80">
                      {formatCurrencyUsd(estimate.integratorLaborSavingsUsd)} ({estimate.directLaborRoiMultiple}x)
                    </div>
                  </div>

                  <div className="rounded-xl border border-emerald-500/25 bg-zinc-950/75 p-3">
                    <div className="flex items-center gap-1 font-mono text-[9px] font-semibold uppercase tracking-wider text-emerald-300">
                      <DollarSign className="h-3 w-3" />
                      Downtime Avoided
                    </div>
                    <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                      {formatCurrencyUsd(estimate.typicalDowntimeRiskAvoidedUsd)}
                    </div>
                    <div className="text-[10px] text-emerald-200/80">
                      ~{estimate.typicalDowntimeHoursAvoided}h stop risk
                    </div>
                  </div>
                </div>
              </div>

              {/* Line-Item Breakdown */}
              <div className="space-y-2">
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-400">
                  Transparent Fee Breakdown
                </div>
                <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-zinc-950/60">
                  {estimate.lineItemBreakdown.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <div className="font-medium text-zinc-200">{item.label}</div>
                        <div className="text-[11px] text-zinc-500">{item.detail}</div>
                      </div>
                      <span className="shrink-0 font-mono font-semibold tabular-nums text-zinc-100">
                        {item.amountUsd >= 0
                          ? formatCurrencyUsd(item.amountUsd)
                          : `-${formatCurrencyUsd(Math.abs(item.amountUsd))}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Included Deliverables */}
              <div className="space-y-1.5">
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-400">
                  Included Deliverables
                </div>
                <ul className="space-y-1.5">
                  {estimate.includedDeliverables.map((d, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 text-[11px] leading-snug text-zinc-300"
                    >
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span>{d}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* 1-Click Generate Proposal CTA */}
              <button
                type="button"
                onClick={handleGenerateFromQuote}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 px-4 py-3 text-xs font-bold text-zinc-950 shadow-[0_10px_28px_-8px_rgba(245,158,11,0.55)] transition hover:from-amber-400 hover:to-amber-300 active:scale-[0.99]"
              >
                <Sparkles className="h-4 w-4" />
                Generate Proposal from Quote
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </aside>
        </section>
      ) : null}

      {/* ================================================================== */}
      {/* SUB-TAB 2: SOW & PROPOSAL GENERATOR                                */}
      {/* ================================================================== */}
      {activeTab === "proposal" ? (
        <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left Scoping Form */}
          <div className={`${glassCard} space-y-4 p-5 xl:col-span-4`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-mono text-xs font-bold uppercase tracking-[0.12em] text-zinc-200">
                Proposal &amp; SOW Inputs
              </h2>
              {activeAudit ? (
                <button
                  type="button"
                  onClick={handleLoadFromActiveAudit}
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/35 bg-cyan-500/12 px-2.5 py-1 font-mono text-[10px] font-semibold text-cyan-300 transition hover:bg-cyan-500/20"
                >
                  <RefreshCw className="h-3 w-3" />
                  Sync Active Audit
                </button>
              ) : null}
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="prop-integrator"
                  className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-zinc-400"
                >
                  System Integrator (Buyer)
                </label>
                <input
                  id="prop-integrator"
                  type="text"
                  value={integratorName}
                  onChange={(e) => setIntegratorName(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="prop-client"
                  className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-zinc-400"
                >
                  End-User Plant / Client
                </label>
                <input
                  id="prop-client"
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="prop-code"
                    className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-zinc-400"
                  >
                    Project Code
                  </label>
                  <input
                    id="prop-code"
                    type="text"
                    value={projectCode}
                    onChange={(e) => setProjectCode(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="prop-fee"
                    className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-zinc-400"
                  >
                    Quoted Fee (USD)
                  </label>
                  <input
                    id="prop-fee"
                    type="number"
                    min={500}
                    step={50}
                    placeholder={String(estimate.suggestedFlatFee)}
                    value={customFeeOverride}
                    onChange={(e) => setCustomFeeOverride(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums text-amber-300 placeholder:text-amber-400/60`}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="prop-machine"
                  className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-zinc-400"
                >
                  Machine / Process Description
                </label>
                <input
                  id="prop-machine"
                  type="text"
                  value={machineType}
                  onChange={(e) => setMachineType(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="prop-platform"
                    className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-zinc-400"
                  >
                    PLC Platform
                  </label>
                  <select
                    id="prop-platform"
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value as PlcPlatform)}
                    className={inputClass}
                  >
                    {(Object.keys(PLATFORM_CATALOG) as PlcPlatform[]).map((p) => (
                      <option key={p} value={p}>
                        {PLATFORM_CATALOG[p].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="prop-tier"
                    className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-zinc-400"
                  >
                    Service Tier
                  </label>
                  <select
                    id="prop-tier"
                    value={tier}
                    onChange={(e) => setTier(e.target.value as AuditServiceTierId)}
                    className={inputClass}
                  >
                    {(Object.keys(AUDIT_SERVICE_TIERS) as AuditServiceTierId[]).map((t) => (
                      <option key={t} value={t}>
                        {AUDIT_SERVICE_TIERS[t].name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="prop-routines"
                    className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-zinc-400"
                  >
                    Routine Count
                  </label>
                  <input
                    id="prop-routines"
                    type="number"
                    min={1}
                    max={300}
                    value={routineCount}
                    onChange={(e) =>
                      setRoutineCount(Math.max(1, Number(e.target.value) || 1))
                    }
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="prop-io"
                    className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-zinc-400"
                  >
                    I/O Points
                  </label>
                  <input
                    id="prop-io"
                    type="number"
                    min={8}
                    max={5000}
                    value={ioCount}
                    onChange={(e) => setIoCount(Math.max(8, Number(e.target.value) || 16))}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label
                    htmlFor="prop-findings"
                    className="font-mono text-[10px] uppercase tracking-wider text-zinc-400"
                  >
                    Preliminary Findings Summary (Optional)
                  </label>
                  {findingsSummary ? (
                    <button
                      type="button"
                      onClick={() => setFindingsSummary("")}
                      className="font-mono text-[10px] text-zinc-500 hover:text-zinc-300"
                    >
                      Clear
                    </button>
                  ) : null}
                </div>
                <textarea
                  id="prop-findings"
                  rows={4}
                  value={findingsSummary}
                  onChange={(e) => setFindingsSummary(e.target.value)}
                  placeholder="Optional: paste preliminary audit findings or leave blank for proactive pre-FAT positioning..."
                  className={`${inputClass} leading-relaxed`}
                />
              </div>

              <div className="rounded-2xl border border-white/[0.07] bg-zinc-950/75 p-3 text-[11px] text-zinc-400">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-zinc-200">
                    {branding.companyName}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="shrink-0 font-mono text-[10px] font-semibold text-amber-400 hover:text-amber-300 hover:underline"
                  >
                    Edit AI / Branding
                  </button>
                </div>
                <div className="mt-0.5 truncate text-zinc-500">
                  {branding.auditorName} • {branding.contactEmail}
                </div>
              </div>

              <button
                type="button"
                disabled={isGeneratingProposal}
                onClick={() => void handleGenerateProposal()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 px-4 py-3 text-xs font-bold text-zinc-950 shadow-[0_10px_28px_-8px_rgba(245,158,11,0.5)] transition hover:from-amber-400 hover:to-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isGeneratingProposal ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating SOW via /api/v1/proposal...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    {proposalResult ? "Regenerate SOW & Proposal" : "Generate SOW & Proposal"}
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right Polished SOW Document Preview Surface */}
          <div className={`${glassCard} flex flex-col overflow-hidden xl:col-span-8`}>
            {/* Document Chrome Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.08] bg-zinc-950/75 px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                {proposalResult ? (
                  <>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        proposalResult.mode === "live"
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : "border-amber-500/40 bg-amber-500/15 text-amber-300"
                      }`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      {proposalResult.mode === "live" ? "Live AI Generated" : "Preview Fallback"}
                    </span>
                    <span className="rounded-md border border-white/[0.07] bg-zinc-900/80 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                      {proposalResult.provider} • {proposalResult.model}
                      {proposalResult.latencyMs ? ` • ${proposalResult.latencyMs}ms` : ""}
                    </span>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-zinc-400">
                    <span className="h-2 w-2 rounded-full bg-amber-400/80" />
                    POST /api/v1/proposal • Ready to Generate
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {proposalResult ? (
                  <div className="inline-flex rounded-xl border border-white/[0.08] bg-zinc-950 p-0.5">
                    <button
                      type="button"
                      onClick={() => setProposalViewMode("preview")}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        proposalViewMode === "preview"
                          ? "bg-zinc-800 text-white shadow-sm"
                          : "text-zinc-500 hover:text-zinc-300"
                      }`}
                    >
                      <Eye className="h-3 w-3" />
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => setProposalViewMode("raw")}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        proposalViewMode === "raw"
                          ? "bg-zinc-800 text-white shadow-sm"
                          : "text-zinc-500 hover:text-zinc-300"
                      }`}
                    >
                      <Code2 className="h-3 w-3" />
                      Markdown
                    </button>
                  </div>
                ) : null}

                <button
                  type="button"
                  disabled={!proposalResult?.markdown}
                  onClick={() => void handleCopyProposal()}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                    copiedProposal
                      ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                      : "border-white/[0.1] bg-zinc-900/90 text-zinc-200 hover:border-cyan-400/50 hover:text-cyan-300"
                  }`}
                >
                  {copiedProposal ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Markdown
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={!proposalResult?.markdown}
                  onClick={handleDownloadProposal}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-zinc-900/90 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-amber-400/50 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .md
                </button>
              </div>
            </div>

            {/* Notices / Errors */}
            {proposalError ? (
              <div className="mx-5 mt-4 flex items-start gap-2.5 rounded-2xl border border-red-500/35 bg-red-500/10 p-3.5 text-xs text-red-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <div>
                  <div className="font-semibold">Proposal Generation Error</div>
                  <div className="mt-0.5 text-red-300/90">{proposalError}</div>
                </div>
              </div>
            ) : null}

            {proposalResult?.notice ? (
              <div className="mx-5 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/[0.08] px-4 py-2.5 text-xs text-amber-200/90">
                <span>{proposalResult.notice}</span>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="shrink-0 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-amber-300 transition hover:bg-amber-500/25"
                >
                  Connect AI Key
                </button>
              </div>
            ) : null}

            {/* Document Preview Surface */}
            <div className="flex-1 p-5 sm:p-6">
              {isGeneratingProposal ? (
                <div className="flex min-h-[440px] flex-col items-center justify-center gap-3 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/10">
                    <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
                  </div>
                  <div className="text-sm font-bold text-white">
                    Drafting Statement of Work &amp; Executive Proposal...
                  </div>
                  <p className="max-w-md text-xs leading-relaxed text-zinc-400">
                    Compiling commercial scope ({formatCurrencyUsd(effectiveFlatFee)}),
                    read-only offline boundaries, delivery timeline, and PE/safety sign-off
                    disclaimers for {integratorName}.
                  </p>
                </div>
              ) : proposalResult?.markdown ? (
                proposalViewMode === "preview" ? (
                  <article className="overflow-hidden rounded-2xl border border-white/[0.09] bg-[#070a10]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_16px_44px_-18px_rgba(0,0,0,0.8)]">
                    {/* Polished SOW Masthead Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-gradient-to-r from-amber-500/[0.08] via-zinc-900/60 to-cyan-500/[0.06] px-5 py-3 sm:px-7">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-400/35 bg-amber-500/15 text-amber-300">
                          <FileText className="h-3.5 w-3.5" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-white">
                            {branding.companyName}
                          </div>
                          <div className="font-mono text-[10px] text-zinc-400">
                            Statement of Work • Ref {projectCode || "DRAFT"}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <span className="rounded-md border border-white/[0.08] bg-zinc-950/90 px-2 py-0.5 text-zinc-300">
                          {PLATFORM_CATALOG[platform].label}
                        </span>
                        <span className="rounded-md border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 font-bold tabular-nums text-amber-300">
                          {formatCurrencyUsd(effectiveFlatFee)}
                        </span>
                      </div>
                    </div>

                    <div className="p-5 sm:p-8">
                      <MarkdownPreview markdown={proposalResult.markdown} />
                    </div>
                  </article>
                ) : (
                  <pre className="max-h-[720px] overflow-auto rounded-2xl border border-white/[0.08] bg-[#070a10] p-5 font-mono text-xs leading-relaxed text-zinc-200 whitespace-pre-wrap">
                    {proposalResult.markdown}
                  </pre>
                )
              ) : (
                <div className="relative flex min-h-[440px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-white/[0.12] bg-zinc-950/50 p-8 text-center">
                  <div className="pointer-events-none absolute top-0 h-36 w-64 rounded-full bg-amber-500/10 blur-3xl" />
                  <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/12 text-amber-400 shadow-[0_0_28px_-8px_rgba(245,158,11,0.45)]">
                    <FileText className="h-6 w-6" />
                  </div>
                  <h3 className="relative mt-4 text-base font-bold text-white">
                    Generate a Client-Ready PLC Audit SOW &amp; Proposal
                  </h3>
                  <p className="relative mt-2 max-w-md text-xs leading-relaxed text-zinc-400">
                    Calls{" "}
                    <code className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-cyan-300">
                      POST /api/v1/proposal
                    </code>{" "}
                    using your configured AI provider (with automatic deterministic fallback in
                    preview/offline mode) to assemble scope, deliverables, read-only boundaries,
                    pricing ({formatCurrencyUsd(effectiveFlatFee)}), and PE/safety disclaimers.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleGenerateProposal()}
                    className="relative mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 px-5 py-2.5 text-xs font-bold text-zinc-950 shadow-[0_10px_28px_-8px_rgba(245,158,11,0.5)] transition hover:from-amber-400 hover:to-amber-300"
                  >
                    <Sparkles className="h-4 w-4" />
                    Generate SOW &amp; Proposal Now
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      ) : null}

      {/* ================================================================== */}
      {/* SUB-TAB 3: CLIENT EXPORT GUIDES (ALL 7 PLC PLATFORMS)              */}
      {/* ================================================================== */}
      {activeTab === "exports" ? (
        <section className="space-y-5">
          {/* 7-Vendor Selector Grid */}
          <div className={`${glassCard} p-4 sm:p-5`}>
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-mono text-xs font-bold uppercase tracking-[0.12em] text-zinc-200">
                Select Client PLC Platform (7 Major Vendors)
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-300">
                <ShieldCheck className="h-3 w-3" />
                100% READ-ONLY OFFLINE EXPORTS
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
              {MAJOR_PLC_PLATFORMS.map((vendorKey) => {
                const g = PLC_EXPORT_GUIDES[vendorKey];
                const selected = selectedExportVendor === vendorKey;
                return (
                  <button
                    key={vendorKey}
                    type="button"
                    onClick={() => setSelectedExportVendor(vendorKey)}
                    className={`flex flex-col items-start rounded-2xl border px-3 py-2.5 text-left transition-all ${
                      selected
                        ? VENDOR_ACTIVE_STYLES[vendorKey]
                        : "border-white/[0.08] bg-zinc-950/75 text-zinc-400 hover:border-white/[0.18] hover:bg-zinc-900/80 hover:text-zinc-200"
                    }`}
                  >
                    <div className="flex w-full items-center gap-1.5">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${VENDOR_DOT_COLORS[vendorKey]}`}
                      />
                      <span className="truncate text-xs font-bold leading-tight">
                        {g.shortName}
                      </span>
                    </div>
                    <span className="mt-1.5 font-mono text-[10px] text-zinc-500">
                      {g.acceptedExtensions.slice(0, 2).join(" ")}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: Safe Export Checklist */}
            <div className="space-y-4 lg:col-span-7">
              <div className={`${glassCard} p-5 sm:p-6`}>
                {/* Platform Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-amber-400">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${VENDOR_DOT_COLORS[selectedExportVendor]}`}
                      />
                      {activeGuide.vendor}
                    </div>
                    <h3 className="mt-1 text-lg font-bold tracking-tight text-white">
                      {activeGuide.name}
                    </h3>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      {activeGuide.ide} •{" "}
                      <span className="text-zinc-300">{activeGuide.controllerFamilies}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeGuide.acceptedExtensions.map((ext) => (
                      <span
                        key={ext}
                        className="rounded-lg border border-cyan-500/35 bg-cyan-500/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-300"
                      >
                        {ext}
                      </span>
                    ))}
                    <span className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-zinc-950/90 px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                      <Clock className="h-3 w-3 text-amber-400" />~
                      {activeGuide.estimatedMinutes}m
                    </span>
                  </div>
                </div>

                {/* Read-Only Safety Boundary Callout */}
                <div className="mt-4 flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/[0.09] p-3.5">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div className="text-xs leading-relaxed text-amber-100/95">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
                      Mandatory Offline Safety Boundary:{" "}
                    </span>
                    {activeGuide.safetyBoundary}
                  </div>
                </div>

                {/* Numbered Export Steps with Completion Progress Bar */}
                <div className="mt-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-300">
                      Step-by-Step Safe Export Procedure
                    </span>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-[10px] text-zinc-500">
                        Preferred: {activeGuide.preferredFormat}
                      </span>
                      <span className="rounded-md border border-white/[0.08] bg-zinc-950 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-emerald-300">
                        {completedGuideSteps}/{activeGuide.steps.length} checked
                      </span>
                    </div>
                  </div>

                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800/90">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-300"
                      style={{ width: `${guideProgressPct}%` }}
                    />
                  </div>

                  {activeGuide.steps.map((step) => {
                    const checked = Boolean(
                      checkedSteps[`${selectedExportVendor}-${step.stepNumber}`]
                    );
                    return (
                      <button
                        key={step.stepNumber}
                        type="button"
                        onClick={() => toggleExportStep(step.stepNumber)}
                        className={`flex w-full items-start gap-3.5 rounded-2xl border p-3.5 text-left transition-all ${
                          checked
                            ? "border-emerald-500/40 bg-emerald-500/[0.08]"
                            : "border-white/[0.08] bg-zinc-950/75 hover:border-white/[0.16] hover:bg-zinc-900/80"
                        }`}
                      >
                        <div
                          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold transition ${
                            checked
                              ? "border-emerald-400 bg-emerald-400 text-zinc-950"
                              : "border-white/[0.12] bg-zinc-900 text-amber-400"
                          }`}
                        >
                          {checked ? <Check className="h-3.5 w-3.5 stroke-[2.5]" /> : step.stepNumber}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-xs font-bold ${
                              checked ? "text-emerald-200 line-through" : "text-zinc-100"
                            }`}
                          >
                            {step.title}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                            {step.instruction}
                          </p>
                          {step.tip ? (
                            <p className="mt-2 rounded-xl border border-cyan-500/20 bg-cyan-500/[0.08] px-3 py-1.5 text-[11px] text-cyan-200/90">
                              <strong className="font-mono text-[10px] uppercase text-cyan-300">
                                Pro Tip:
                              </strong>{" "}
                              {step.tip}
                            </p>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Pre-send Verification + Exclusions */}
                <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-4">
                    <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verify Before Sending
                    </div>
                    <ul className="space-y-1.5 text-[11px] leading-relaxed text-zinc-300">
                      {activeGuide.verificationChecks.map((chk, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                          <span>{chk}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.06] p-4">
                    <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-rose-300">
                      <Ban className="h-3.5 w-3.5" />
                      Do Not Include (NDA / IP)
                    </div>
                    <ul className="space-y-1.5 text-[11px] leading-relaxed text-zinc-300">
                      {activeGuide.doNotInclude.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Copyable Client Email */}
            <div className="lg:col-span-5">
              <div className={`${glassCard} sticky top-6 space-y-4 p-5`}>
                <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/12 text-cyan-300">
                      <Mail className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-zinc-100">
                        Client Export Request Email
                      </h3>
                      <p className="text-[11px] text-zinc-500">
                        Ready-to-send offline request template
                      </p>
                    </div>
                  </div>
                  <span className="rounded-md border border-white/[0.08] bg-zinc-950 px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                    {activeGuide.shortName}
                  </span>
                </div>

                {/* Quick Personalization Fields */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="email-integrator"
                      className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-zinc-400"
                    >
                      Integrator Name
                    </label>
                    <input
                      id="email-integrator"
                      type="text"
                      value={integratorName}
                      onChange={(e) => setIntegratorName(e.target.value)}
                      className={`${inputClass} focus:border-cyan-400/70 focus:ring-cyan-500/15`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="email-project"
                      className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-zinc-400"
                    >
                      Project Ref
                    </label>
                    <input
                      id="email-project"
                      type="text"
                      value={projectCode}
                      onChange={(e) => setProjectCode(e.target.value)}
                      className={`${inputClass} font-mono focus:border-cyan-400/70 focus:ring-cyan-500/15`}
                    />
                  </div>
                </div>

                {/* Subject */}
                <div className="rounded-xl border border-white/[0.08] bg-zinc-950/90 px-3.5 py-2.5 text-xs">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Subject:{" "}
                  </span>
                  <span className="font-semibold text-zinc-100">{exportEmail.subject}</span>
                </div>

                {/* Email Body Preview */}
                <pre className="max-h-[380px] overflow-auto rounded-2xl border border-white/[0.08] bg-[#070a10] p-4 font-sans text-xs leading-relaxed text-zinc-300 whitespace-pre-wrap">
                  {exportEmail.body}
                </pre>

                {/* Copy Buttons */}
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => void handleCopyExportEmail()}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                      copiedEmail
                        ? "bg-emerald-500 text-zinc-950 shadow-[0_8px_24px_-8px_rgba(16,185,129,0.55)]"
                        : "bg-gradient-to-r from-amber-500 to-amber-400 text-zinc-950 shadow-[0_8px_24px_-8px_rgba(245,158,11,0.5)] hover:from-amber-400 hover:to-amber-300"
                    }`}
                  >
                    {copiedEmail ? (
                      <>
                        <Check className="h-4 w-4 stroke-[2.5]" />
                        Copied Email!
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        Copy Email to Send Integrator
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyStepsOnly()}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
                      copiedStepsOnly
                        ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                        : "border-white/[0.1] bg-zinc-950/90 text-zinc-200 hover:border-cyan-400/50 hover:text-cyan-300"
                    }`}
                  >
                    {copiedStepsOnly ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Steps Only
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
