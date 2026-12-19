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

const VENDOR_SWATCH_COLORS: Record<MajorPlcPlatform, string> = {
  rockwell: "bg-[#cc0000]",
  siemens: "bg-[#008080]",
  beckhoff: "bg-[#b85c00]",
  codesys: "bg-carbon",
  schneider: "bg-[#007a33]",
  omron: "bg-[#0055aa]",
  mitsubishi: "bg-[#800080]",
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
// SAFE, DEPENDENCY-FREE WORDPAD MARKDOWN RENDERER FOR SOW & PROPOSAL PREVIEW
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
        <strong key={`b-${keyIdx++}`} className="font-bold text-ink">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      tokens.push(
        <code
          key={`c-${keyIdx++}`}
          className="border border-line bg-surface px-1 py-0.5 font-mono text-[13px] font-bold text-ink"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      tokens.push(
        <em key={`i-${keyIdx++}`} className="italic text-ink">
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
            className="my-3 overflow-x-auto border border-line bg-[#f4f4f4] p-3 font-mono text-xs text-ink"
          >
            <code>{codeLines.join("\n")}</code>
          </pre>
        );
        continue;
      }

      // Horizontal rule
      if (/^---+$/.test(trimmed)) {
        elements.push(<hr key={`hr-${key++}`} className="my-4 border-t border-line" />);
        i++;
        continue;
      }

      // Headings
      if (trimmed.startsWith("# ")) {
        elements.push(
          <h1
            key={`h1-${key++}`}
            className="mb-3 border-b-2 border-ink pb-2 text-lg font-bold tracking-tight text-ink sm:text-xl"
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
            className="mb-2 mt-5 border-l-4 border-ink bg-[#eef2ff] px-2.5 py-1 font-mono text-xs font-bold uppercase tracking-wider text-ink"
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
            className="mb-1.5 mt-3.5 text-xs font-bold uppercase tracking-wider text-[#800000]"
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
            className="my-3 space-y-1 border border-l-4 border-line border-l-rust bg-tint px-3.5 py-2.5 text-xs leading-relaxed text-ink"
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
          <div key={`tbl-${key++}`} className="my-3 overflow-x-auto border border-line">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-paper font-mono text-[12px] uppercase text-ink">
                  {headers.map((h, hIdx) => (
                    <th
                      key={hIdx}
                      className="border-r border-line px-3 py-1.5 font-bold last:border-r-0"
                    >
                      {renderInlineMarkdown(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-white">
                {rows.map((r, rIdx) => (
                  <tr key={rIdx} className="even:bg-[#f7f7f7]">
                    {r.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="border-r border-[#dfdfdf] px-3 py-1.5 text-ink last:border-r-0"
                      >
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
            className="my-2.5 list-disc space-y-1 pl-5 text-xs leading-relaxed text-ink marker:text-ink"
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
            className="my-2.5 list-decimal space-y-1 pl-5 text-xs leading-relaxed text-ink marker:font-mono marker:font-bold marker:text-ink"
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
        <p key={`p-${key++}`} className="my-2 text-xs leading-relaxed text-ink">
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

  const totalProjectedSavingsUsd =
    estimate.integratorLaborSavingsUsd + estimate.typicalDowntimeRiskAvoidedUsd;

  const tabs: Array<{
    id: ToolkitTab;
    label: string;
    icon: typeof Calculator;
  }> = [
    {
      id: "pricing",
      label: "Pricing & ROI Calculator",
      icon: Calculator,
    },
    {
      id: "proposal",
      label: "SOW & Proposal Generator",
      icon: FileText,
    },
    {
      id: "exports",
      label: "Client Export Guides",
      icon: FolderOutput,
    },
  ];

  return (
    <div className="mx-auto max-w-[1320px] space-y-3.5 p-3 text-ink sm:p-4">
      {/* Top Studio Window Header */}
      <header className="sg-window bg-paper">
        <div className="sg-title flex items-center justify-between gap-2 px-2 py-1 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <Briefcase className="h-3.5 w-3.5 shrink-0 text-[#ff8955]" />
            <span className="truncate font-bold text-white">
              ScanGuard PLC — Business &amp; Scoping Toolkit
            </span>
          </div>
          {activeAudit ? (
            <span className="hidden shrink-0 border border-[#ffffff]/40 bg-carbon px-1.5 py-0.5 font-mono text-[12px] font-bold text-[#ffac7d] sm:inline-flex sm:items-center sm:gap-1">
              <ShieldCheck className="h-3 w-3" />
              Linked: {activeAudit.projectCode} ({activeAudit.healthScore}/100)
            </span>
          ) : null}
        </div>

        <div className="flex flex-col justify-between gap-2.5 p-3 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-ink sm:text-base">
              Integrator Commercial Scoping, SOWs &amp; Offline Export Kit
            </h1>
            <p className="mt-0.5 text-[13px] leading-snug text-muted">
              Quote fixed-fee PLC audits with downtime ROI math, draft client SOWs branded for{" "}
              <strong className="font-bold text-ink">{branding.companyName}</strong>, and
              send read-only export instructions to system integrators.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className="sg-btn inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-ink"
          >
            <Settings className="h-3.5 w-3.5 text-ink" />
            {aiConfig.enabled ? `AI: ${aiConfig.provider}` : "AI: Offline"} • Branding...
          </button>
        </div>
      </header>

      {/* Studio Property Sheet Tabs + Raised #c0c0c0 Body */}
      <div>
        <nav
          role="tablist"
          aria-label="Business Toolkit property sheets"
          className="flex flex-wrap items-end gap-0.5 pl-1"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 text-xs text-ink ${
                  isActive ? "sg-tab-active" : "sg-tab"
                }`}
              >
                <Icon className="h-3.5 w-3.5 text-ink" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Unified Raised Property Sheet Body */}
        <div className="sg-panel bg-paper p-3.5 sm:p-4">
          {/* ================================================================ */}
          {/* SUB-TAB 1: PRICING & ROI CALCULATOR                              */}
          {/* ================================================================ */}
          {activeTab === "pricing" ? (
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Left Controls */}
              <div className="space-y-4 lg:col-span-7">
                {activeAudit ? (
                  <div className="sg-notice flex flex-wrap items-center justify-between gap-2 bg-tint px-3 py-2">
                    <div className="text-xs text-ink">
                      <strong className="font-bold">Active audit detected:</strong>{" "}
                      <span className="font-mono font-bold text-ink">
                        {activeAudit.project.projectName}
                      </span>{" "}
                      ({activeAudit.project.metrics.totalRoutines} routines,{" "}
                      {activeAudit.project.platformLabel})
                    </div>
                    <button
                      type="button"
                      onClick={handleLoadFromActiveAudit}
                      className="sg-btn inline-flex items-center gap-1.5 px-2.5 py-1 text-[13px] font-bold text-ink"
                    >
                      <RefreshCw className="h-3 w-3 text-ink" />
                      Load Scope from Active Audit
                    </button>
                  </div>
                ) : null}

                {/* Etched GroupBox 1: Service Tier Selection */}
                <fieldset className="sg-group p-3">
                  <legend className="px-1.5 text-xs font-bold text-ink">
                    1. Select Audit Service Tier (Fixed-Fee Packaging)
                  </legend>

                  <div className="mt-1.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {(Object.keys(AUDIT_SERVICE_TIERS) as AuditServiceTierId[]).map((id) => {
                      const t = AUDIT_SERVICE_TIERS[id];
                      const selected = tier === id;
                      const isRecommended = id === "full-audit-remediation";

                      return (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setTier(id)}
                          className={`flex flex-col justify-between p-0 text-left transition-none ${
                            selected
                              ? "sg-panel ring-2 ring-rust"
                              : "sg-panel hover:bg-paper"
                          }`}
                        >
                          <div className="w-full">
                            {/* Service tier and selection */}
                            {isRecommended ? (
                              <div className="flex items-center justify-between bg-[#ff915c] px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-ink">
                                <span>RECOMMENDED</span>
                                {selected ? <span>ACTIVE</span> : null}
                              </div>
                            ) : (
                              <div
                                className={`flex items-center justify-between px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider ${
                                  selected
                                    ? "bg-carbon text-white"
                                    : "bg-surface text-ink"
                                }`}
                              >
                                <span>
                                  {t.billingCadence === "quarterly"
                                    ? "RETAINER"
                                    : "FIXED SCOPE"}
                                </span>
                                {selected ? <span>ACTIVE</span> : null}
                              </div>
                            )}

                            <div className="p-2.5">
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-xs font-bold leading-snug text-ink">
                                  {t.name}
                                </span>
                                <span
                                  aria-hidden="true"
                                  className="sg-sheet mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center bg-white"
                                >
                                  {selected ? (
                                    <span className="h-2 w-2 bg-carbon" />
                                  ) : null}
                                </span>
                              </div>
                              <p className="mt-1.5 text-[13px] leading-snug text-muted">
                                {t.tagline}
                              </p>
                            </div>
                          </div>

                          <div className="w-full border-t border-line p-2">
                            <div className="sg-sheet flex items-baseline justify-between bg-white px-2 py-1">
                              <span className="font-mono text-sm font-bold tabular-nums text-ink">
                                {formatCurrencyUsd(t.baseFeeUsd)}+
                              </span>
                              <span className="font-mono text-[11px] font-bold uppercase text-muted">
                                {t.billingCadence === "quarterly" ? "/ quarter" : "flat fee"}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                {/* Etched GroupBox 2: Controller Footprint, Sliders & Turnaround */}
                <fieldset className="sg-group space-y-3.5 p-3">
                  <legend className="px-1.5 text-xs font-bold text-ink">
                    2. Controller Footprint &amp; Turnaround Parameters
                  </legend>

                  {/* Platform select */}
                  <div>
                    <label
                      htmlFor="calc-platform"
                      className="mb-1 block text-[13px] font-bold text-ink"
                    >
                      Target PLC Platform:
                    </label>
                    <select
                      id="calc-platform"
                      value={platform}
                      onChange={(e) => setPlatform(e.target.value as PlcPlatform)}
                      className="sg-input w-full px-2 py-1.5 text-xs text-ink"
                    >
                      {(Object.keys(PLATFORM_CATALOG) as PlcPlatform[]).map((p) => (
                        <option key={p} value={p}>
                          {PLATFORM_CATALOG[p].label} — {PLATFORM_CATALOG[p].ide}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Routines Slider with Sunken Numeric Readout */}
                  <div className="sg-inset bg-paper p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="calc-routines"
                        className="text-xs font-bold text-ink"
                      >
                        PLC Routines / Program Blocks (POUs, FBs, FCs):
                      </label>
                      <span className="sg-sheet bg-white px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums text-ink">
                        {routineCount} routines
                      </span>
                    </div>
                    <div className="mt-2.5 flex items-center gap-2">
                      <input
                        id="calc-routines"
                        type="range"
                        min={2}
                        max={120}
                        step={1}
                        value={routineCount}
                        onChange={(e) => setRoutineCount(Number(e.target.value))}
                        className="h-2 w-full cursor-pointer accent-rust"
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[12px] text-muted">
                      <span>2 (Small Skid)</span>
                      <div className="flex items-center gap-1">
                        <span className="mr-1 text-muted">Presets:</span>
                        {[8, 18, 35, 65].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setRoutineCount(preset)}
                            className={`px-2 py-0.5 tabular-nums ${
                              routineCount === preset
                                ? "sg-sheet !bg-carbon !text-white font-bold"
                                : "sg-btn text-ink"
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <span>120 (Plant PLC)</span>
                    </div>
                  </div>

                  {/* I/O Count Slider with Sunken Numeric Readout */}
                  <div className="sg-inset bg-paper p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="calc-io" className="text-xs font-bold text-ink">
                        Physical &amp; Networked I/O Points:
                      </label>
                      <span className="sg-sheet bg-white px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums text-ink">
                        {ioCount.toLocaleString()} I/O pts
                      </span>
                    </div>
                    <div className="mt-2.5 flex items-center gap-2">
                      <input
                        id="calc-io"
                        type="range"
                        min={16}
                        max={1500}
                        step={8}
                        value={ioCount}
                        onChange={(e) => setIoCount(Number(e.target.value))}
                        className="h-2 w-full cursor-pointer accent-rust"
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[12px] text-muted">
                      <span>16 I/O</span>
                      <div className="flex items-center gap-1">
                        <span className="mr-1 text-muted">Presets:</span>
                        {[64, 180, 400, 900].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setIoCount(preset)}
                            className={`px-2 py-0.5 tabular-nums ${
                              ioCount === preset
                                ? "sg-sheet !bg-carbon !text-white font-bold"
                                : "sg-btn text-ink"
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
                  <div className="space-y-1.5">
                    <span className="block text-[13px] font-bold text-ink">
                      Delivery Urgency / SLA Window:
                    </span>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {(Object.keys(URGENCY_OPTIONS) as AuditUrgency[]).map((uKey) => {
                        const u = URGENCY_OPTIONS[uKey];
                        const selected = urgency === uKey;
                        return (
                          <button
                            key={uKey}
                            type="button"
                            onClick={() => setUrgency(uKey)}
                            className={`p-2 text-left ${
                              selected
                                ? "sg-sheet !bg-carbon !text-white"
                                : "sg-btn text-ink"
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
                                className={`border px-1 py-0.5 font-mono text-[12px] font-bold ${
                                  selected
                                    ? "border-[#ffae80] bg-[#ffae80] text-ink"
                                    : "border-line bg-white text-ink"
                                }`}
                              >
                                {u.multiplier === 1
                                  ? "1.0x"
                                  : `+${Math.round((u.multiplier - 1) * 100)}%`}
                              </span>
                            </div>
                            <div
                              className={`mt-1 font-mono text-[12px] ${
                                selected ? "text-[#dfdfdf]" : "text-muted"
                              }`}
                            >
                              {u.turnaround}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* ROI Assumptions */}
                  <div className="grid grid-cols-1 gap-3 border-t border-line pt-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="calc-si-rate"
                        className="mb-1 block text-[13px] font-bold text-ink"
                      >
                        Integrator Loaded Rate ($/hr):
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
                        className="sg-input w-full px-2 py-1.5 font-mono text-xs tabular-nums text-ink"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="calc-downtime-rate"
                        className="mb-1 block text-[13px] font-bold text-ink"
                      >
                        Plant Downtime Exposure ($/hr):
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
                        className="sg-input w-full px-2 py-1.5 font-mono text-xs tabular-nums text-ink"
                      />
                    </div>
                  </div>
                </fieldset>
              </div>

              {/* Right Column: Sunken White Quote & ROI Summary Ledger */}
              <aside className="lg:col-span-5">
                <fieldset className="sg-group sticky top-3 space-y-3 p-3">
                  <legend className="px-1.5 text-xs font-bold text-ink">
                    Quote &amp; ROI Summary Ledger
                  </legend>

                  {/* Complexity & Turnaround Recessed Bar */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="sg-inset truncate px-2 py-1 font-mono text-[12px] font-bold text-ink">
                      {estimate.scopeComplexityLabel}
                    </div>
                    <div className="sg-inset flex items-center justify-end gap-1 px-2 py-1 font-mono text-[12px] font-bold text-ink">
                      <Clock className="h-3 w-3 shrink-0" />
                      <span className="truncate">{estimate.turnaroundBusinessDays}</span>
                    </div>
                  </div>

                  {/* Sunken White Financial Ledger Sheet */}
                  <div className="sg-sheet space-y-3 bg-white p-3.5 text-ink">
                    {/* Fixed Fee Header */}
                    <div className="border-b-2 border-ink pb-2.5">
                      <div className="font-mono text-[12px] font-bold uppercase tracking-wider text-muted">
                        Recommended Fixed Fee — {estimate.tierName}
                      </div>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className="font-mono text-3xl font-bold tracking-tight tabular-nums text-ink">
                          {formatCurrencyUsd(estimate.suggestedFlatFee)}
                        </span>
                        <span className="font-mono text-xs font-bold text-muted">
                          {estimate.billingCadence === "quarterly"
                            ? "USD / quarter"
                            : "USD flat"}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[12px] tabular-nums text-muted">
                        Negotiation band: {formatCurrencyUsd(estimate.feeRangeLow)} –{" "}
                        {formatCurrencyUsd(estimate.feeRangeHigh)}
                      </div>
                    </div>

                    {/* Projected Client ROI Highlight Ledger Box */}
                    <div className="border border-[#000000] bg-tint p-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="inline-flex items-center gap-1 font-mono text-[12px] font-bold uppercase tracking-wider text-[#006400]">
                            <TrendingUp className="h-3.5 w-3.5" />
                            Projected Client ROI
                          </div>
                          <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-ink">
                            {formatCurrencyUsd(totalProjectedSavingsUsd)}
                          </div>
                          <div className="text-[12px] text-muted">
                            Est. commissioning labor + downtime risk avoided
                          </div>
                        </div>
                        <div className="shrink-0 border border-[#000000] bg-carbon px-2 py-1 text-right font-mono text-white">
                          <div className="text-sm font-bold leading-none tabular-nums text-[#ff8955]">
                            {estimate.totalRiskAdjustedRoiMultiple}x
                          </div>
                          <div className="mt-0.5 text-[11px] uppercase">Total ROI</div>
                        </div>
                      </div>

                      <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-[#c0b880] pt-2">
                        <div className="border border-line bg-white p-2">
                          <div className="flex items-center gap-1 font-mono text-[11px] font-bold uppercase text-ink">
                            <Clock className="h-3 w-3" />
                            SI Labor Saved
                          </div>
                          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-ink">
                            ~{estimate.estimatedIntegratorHoursSaved}h
                          </div>
                          <div className="font-mono text-[12px] text-muted">
                            {formatCurrencyUsd(estimate.integratorLaborSavingsUsd)} (
                            {estimate.directLaborRoiMultiple}x)
                          </div>
                        </div>

                        <div className="border border-line bg-white p-2">
                          <div className="flex items-center gap-1 font-mono text-[11px] font-bold uppercase text-[#006400]">
                            <DollarSign className="h-3 w-3" />
                            Downtime Avoided
                          </div>
                          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-ink">
                            {formatCurrencyUsd(estimate.typicalDowntimeRiskAvoidedUsd)}
                          </div>
                          <div className="font-mono text-[12px] text-muted">
                            ~{estimate.typicalDowntimeHoursAvoided}h stop risk
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Transparent Line-Item Fee Breakdown */}
                    <div>
                      <div className="mb-1 font-mono text-[12px] font-bold uppercase tracking-wider text-ink">
                        Fee Breakdown Ledger
                      </div>
                      <div className="divide-y divide-line border border-line">
                        {estimate.lineItemBreakdown.map((item, idx) => (
                          <div
                            key={idx}
                            className="flex items-start justify-between gap-2 px-2.5 py-1.5 text-[13px] even:bg-[#f7f7f7]"
                          >
                            <div>
                              <div className="font-bold text-ink">{item.label}</div>
                              <div className="text-[12px] text-muted">{item.detail}</div>
                            </div>
                            <span className="shrink-0 font-mono font-bold tabular-nums text-ink">
                              {item.amountUsd >= 0
                                ? formatCurrencyUsd(item.amountUsd)
                                : `-${formatCurrencyUsd(Math.abs(item.amountUsd))}`}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Included Deliverables */}
                    <div>
                      <div className="mb-1 font-mono text-[12px] font-bold uppercase tracking-wider text-ink">
                        Included Deliverables
                      </div>
                      <ul className="space-y-1">
                        {estimate.includedDeliverables.map((d, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-1.5 text-[13px] leading-snug text-ink"
                          >
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#008000]" />
                            <span>{d}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Primary Default CTA */}
                  <button
                    type="button"
                    onClick={handleGenerateFromQuote}
                    className="sg-btn-primary flex w-full items-center justify-center gap-2 px-4 py-2 text-xs font-bold text-ink"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-ink" />
                    Generate Proposal from Quote
                    <ArrowRight className="h-3.5 w-3.5 text-ink" />
                  </button>
                </fieldset>
              </aside>
            </section>
          ) : null}

          {/* ================================================================ */}
          {/* SUB-TAB 2: SOW & PROPOSAL GENERATOR (WORDPAD STYLE)              */}
          {/* ================================================================ */}
          {activeTab === "proposal" ? (
            <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              {/* Left Scoping Inputs GroupBox */}
              <fieldset className="sg-group space-y-3 p-3 xl:col-span-4">
                <legend className="px-1.5 text-xs font-bold text-ink">
                  Proposal &amp; SOW Parameters
                </legend>

                {activeAudit ? (
                  <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
                    <span className="font-mono text-[12px] text-muted">
                      Active: <strong>{activeAudit.projectCode}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={handleLoadFromActiveAudit}
                      className="sg-btn inline-flex items-center gap-1 px-2 py-0.5 text-[13px] font-bold text-ink"
                    >
                      <RefreshCw className="h-3 w-3 text-ink" />
                      Sync Active Audit
                    </button>
                  </div>
                ) : null}

                <div className="space-y-2.5">
                  <div>
                    <label
                      htmlFor="prop-integrator"
                      className="mb-1 block text-[13px] font-bold text-ink"
                    >
                      System Integrator (Buyer):
                    </label>
                    <input
                      id="prop-integrator"
                      type="text"
                      value={integratorName}
                      onChange={(e) => setIntegratorName(e.target.value)}
                      className="sg-input w-full px-2 py-1 text-xs text-ink"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="prop-client"
                      className="mb-1 block text-[13px] font-bold text-ink"
                    >
                      End-User Plant / Client:
                    </label>
                    <input
                      id="prop-client"
                      type="text"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      className="sg-input w-full px-2 py-1 text-xs text-ink"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="prop-code"
                        className="mb-1 block text-[13px] font-bold text-ink"
                      >
                        Project Code:
                      </label>
                      <input
                        id="prop-code"
                        type="text"
                        value={projectCode}
                        onChange={(e) => setProjectCode(e.target.value)}
                        className="sg-input w-full px-2 py-1 font-mono text-xs text-ink"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="prop-fee"
                        className="mb-1 block text-[13px] font-bold text-ink"
                      >
                        Quoted Fee (USD):
                      </label>
                      <input
                        id="prop-fee"
                        type="number"
                        min={500}
                        step={50}
                        placeholder={String(estimate.suggestedFlatFee)}
                        value={customFeeOverride}
                        onChange={(e) => setCustomFeeOverride(e.target.value)}
                        className="sg-input w-full px-2 py-1 font-mono text-xs font-bold tabular-nums text-ink"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="prop-machine"
                      className="mb-1 block text-[13px] font-bold text-ink"
                    >
                      Machine / Process Description:
                    </label>
                    <input
                      id="prop-machine"
                      type="text"
                      value={machineType}
                      onChange={(e) => setMachineType(e.target.value)}
                      className="sg-input w-full px-2 py-1 text-xs text-ink"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="prop-platform"
                        className="mb-1 block text-[13px] font-bold text-ink"
                      >
                        PLC Platform:
                      </label>
                      <select
                        id="prop-platform"
                        value={platform}
                        onChange={(e) => setPlatform(e.target.value as PlcPlatform)}
                        className="sg-input w-full px-2 py-1 text-xs text-ink"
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
                        className="mb-1 block text-[13px] font-bold text-ink"
                      >
                        Service Tier:
                      </label>
                      <select
                        id="prop-tier"
                        value={tier}
                        onChange={(e) => setTier(e.target.value as AuditServiceTierId)}
                        className="sg-input w-full px-2 py-1 text-xs text-ink"
                      >
                        {(Object.keys(AUDIT_SERVICE_TIERS) as AuditServiceTierId[]).map((t) => (
                          <option key={t} value={t}>
                            {AUDIT_SERVICE_TIERS[t].name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="prop-routines"
                        className="mb-1 block text-[13px] font-bold text-ink"
                      >
                        Routine Count:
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
                        className="sg-input w-full px-2 py-1 font-mono text-xs tabular-nums text-ink"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="prop-io"
                        className="mb-1 block text-[13px] font-bold text-ink"
                      >
                        I/O Points:
                      </label>
                      <input
                        id="prop-io"
                        type="number"
                        min={8}
                        max={5000}
                        value={ioCount}
                        onChange={(e) => setIoCount(Math.max(8, Number(e.target.value) || 16))}
                        className="sg-input w-full px-2 py-1 font-mono text-xs tabular-nums text-ink"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label
                        htmlFor="prop-findings"
                        className="text-[13px] font-bold text-ink"
                      >
                        Preliminary Findings Summary (Optional):
                      </label>
                      {findingsSummary ? (
                        <button
                          type="button"
                          onClick={() => setFindingsSummary("")}
                          className="sg-btn px-1.5 py-0 text-[12px] text-ink"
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
                      className="sg-input w-full px-2 py-1.5 text-xs leading-relaxed text-ink"
                    />
                  </div>

                  <div className="sg-inset p-2 text-[13px] text-ink">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-bold">{branding.companyName}</span>
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="sg-btn shrink-0 px-2 py-0.5 text-[12px] font-bold text-ink"
                      >
                        Edit AI / Branding
                      </button>
                    </div>
                    <div className="mt-0.5 truncate text-[12px] text-muted">
                      {branding.auditorName} • {branding.contactEmail}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isGeneratingProposal}
                    onClick={() => void handleGenerateProposal()}
                    className="sg-btn-primary flex w-full items-center justify-center gap-2 px-3.5 py-2 text-xs font-bold text-ink"
                  >
                    {isGeneratingProposal ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-ink" />
                        Generating SOW via API...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5 text-ink" />
                        {proposalResult
                          ? "Regenerate SOW & Proposal"
                          : "AI Generate SOW & Proposal"}
                      </>
                    )}
                  </button>
                </div>
              </fieldset>

              {/* Right Studio WordPad / Notepad Document Window */}
              <div className="sg-window flex flex-col bg-paper xl:col-span-8">
                {/* WordPad Titlebar */}
                <div className="sg-title flex items-center justify-between gap-2 px-2 py-1 text-xs">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-[#ff8955]" />
                    <span className="truncate font-bold text-white">
                      {projectCode || "Draft"}_PLC_Audit_SOW.md — ScanGuard WordPad
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[12px] text-[#ffac7d]">
                    {formatCurrencyUsd(effectiveFlatFee)}
                  </span>
                </div>

                {/* WordPad Raised Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper px-2.5 py-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {proposalResult ? (
                      <>
                        <span
                          className={`inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[12px] font-bold uppercase ${
                            proposalResult.mode === "live"
                              ? "border-[#006400] bg-[#d8f5d8] text-[#004d00]"
                              : "border-[#996600] bg-[#ffffcc] text-[#664400]"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 ${
                              proposalResult.mode === "live" ? "bg-[#008000]" : "bg-[#cc8800]"
                            }`}
                          />
                          {proposalResult.mode === "live"
                            ? "Live AI Generated"
                            : "Preview Fallback"}
                        </span>
                        <span className="sg-inset px-1.5 py-0.5 font-mono text-[12px] text-ink">
                          {proposalResult.provider} • {proposalResult.model}
                          {proposalResult.latencyMs ? ` • ${proposalResult.latencyMs}ms` : ""}
                        </span>
                      </>
                    ) : (
                      <span className="sg-inset px-2 py-0.5 font-mono text-[12px] font-bold text-ink">
                        POST /api/v1/proposal • Ready
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {proposalResult ? (
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => setProposalViewMode("preview")}
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[13px] ${
                            proposalViewMode === "preview"
                              ? "sg-sheet !bg-carbon !text-white font-bold"
                              : "sg-btn text-ink"
                          }`}
                        >
                          <Eye className="h-3 w-3" />
                          WordPad
                        </button>
                        <button
                          type="button"
                          onClick={() => setProposalViewMode("raw")}
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[13px] ${
                            proposalViewMode === "raw"
                              ? "sg-sheet !bg-carbon !text-white font-bold"
                              : "sg-btn text-ink"
                          }`}
                        >
                          <Code2 className="h-3 w-3" />
                          Notepad
                        </button>
                      </div>
                    ) : null}

                    <button
                      type="button"
                      disabled={isGeneratingProposal}
                      onClick={() => void handleGenerateProposal()}
                      className="sg-btn inline-flex items-center gap-1 px-2.5 py-1 text-[13px] font-bold text-ink"
                    >
                      {isGeneratingProposal ? (
                        <Loader2 className="h-3 w-3 animate-spin text-ink" />
                      ) : (
                        <Sparkles className="h-3 w-3 text-ink" />
                      )}
                      AI Generate
                    </button>

                    <button
                      type="button"
                      disabled={!proposalResult?.markdown}
                      onClick={() => void handleCopyProposal()}
                      className="sg-btn inline-flex items-center gap-1 px-2.5 py-1 text-[13px] font-bold text-ink"
                    >
                      {copiedProposal ? (
                        <>
                          <Check className="h-3 w-3 text-[#008000]" />
                          Copied!
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3 text-ink" />
                          Copy Markdown
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={!proposalResult?.markdown}
                      onClick={handleDownloadProposal}
                      className="sg-btn inline-flex items-center gap-1 px-2.5 py-1 text-[13px] font-bold text-ink"
                    >
                      <Download className="h-3 w-3 text-ink" />
                      Download .md
                    </button>
                  </div>
                </div>

                {/* Notices / Errors */}
                {proposalError ? (
                  <div className="mx-3 mt-2.5 flex items-start gap-2 border border-[#800000] bg-[#fff0f0] p-2.5 text-xs text-[#800000]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#cc0000]" />
                    <div>
                      <div className="font-bold">Proposal Generation Error</div>
                      <div className="mt-0.5 text-ink">{proposalError}</div>
                    </div>
                  </div>
                ) : null}

                {proposalResult?.notice ? (
                  <div className="sg-notice mx-3 mt-2.5 flex flex-wrap items-center justify-between gap-2 bg-tint px-3 py-2 text-xs text-ink">
                    <span>{proposalResult.notice}</span>
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="sg-btn shrink-0 px-2.5 py-0.5 text-[13px] font-bold text-ink"
                    >
                      Connect AI Key...
                    </button>
                  </div>
                ) : null}

                {/* Sunken White WordPad / Notepad Document Well */}
                <div className="flex-1 p-3">
                  {isGeneratingProposal ? (
                    <div className="sg-sheet flex min-h-[440px] flex-col items-center justify-center gap-2.5 bg-white p-6 text-center">
                      <Loader2 className="h-7 w-7 animate-spin text-ink" />
                      <div className="text-sm font-bold text-ink">
                        Drafting Statement of Work &amp; Executive Proposal...
                      </div>
                      <p className="max-w-md text-xs leading-relaxed text-muted">
                        Compiling commercial scope ({formatCurrencyUsd(effectiveFlatFee)}),
                        read-only offline boundaries, delivery schedule, and PE/safety
                        disclaimers for {integratorName}.
                      </p>
                    </div>
                  ) : proposalResult?.markdown ? (
                    proposalViewMode === "preview" ? (
                      <article className="sg-sheet min-h-[460px] bg-white text-ink">
                        {/* Classic Document Letterhead Strip */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-ink bg-[#f4f6fb] px-5 py-3">
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-ink" />
                            <div>
                              <div className="text-xs font-bold text-ink">
                                {branding.companyName}
                              </div>
                              <div className="font-mono text-[12px] text-muted">
                                Statement of Work • Ref {projectCode || "DRAFT"}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 font-mono text-[13px]">
                            <span className="border border-line bg-white px-2 py-0.5 font-bold text-ink">
                              {PLATFORM_CATALOG[platform].label}
                            </span>
                            <span className="border border-ink bg-carbon px-2 py-0.5 font-bold tabular-nums text-white">
                              {formatCurrencyUsd(effectiveFlatFee)}
                            </span>
                          </div>
                        </div>

                        <div className="p-5 sm:p-6">
                          <MarkdownPreview markdown={proposalResult.markdown} />
                        </div>
                      </article>
                    ) : (
                      <pre className="sg-sheet max-h-[680px] min-h-[460px] overflow-auto bg-white p-4 font-mono text-xs leading-relaxed text-ink whitespace-pre-wrap">
                        {proposalResult.markdown}
                      </pre>
                    )
                  ) : (
                    <div className="sg-sheet flex min-h-[440px] flex-col items-center justify-center bg-white p-8 text-center">
                      <div className="sg-panel flex h-12 w-12 items-center justify-center bg-paper text-ink">
                        <FileText className="h-6 w-6" />
                      </div>
                      <h3 className="mt-3 text-sm font-bold text-ink">
                        Generate a Client-Ready PLC Audit SOW &amp; Proposal
                      </h3>
                      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-muted">
                        Calls{" "}
                        <code className="border border-line bg-surface px-1 py-0.5 font-mono text-[13px] font-bold text-ink">
                          POST /api/v1/proposal
                        </code>{" "}
                        using your configured AI provider (with automatic deterministic
                        fallback in preview/offline mode) to assemble scope, deliverables,
                        read-only boundaries, fee ({formatCurrencyUsd(effectiveFlatFee)}), and
                        PE/safety disclaimers.
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleGenerateProposal()}
                        className="sg-btn-primary mt-5 inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-ink"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-ink" />
                        AI Generate SOW &amp; Proposal Now
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </section>
          ) : null}

          {/* ================================================================ */}
          {/* SUB-TAB 3: CLIENT EXPORT GUIDES (ALL 7 PLC PLATFORMS)            */}
          {/* ================================================================ */}
          {activeTab === "exports" ? (
            <section className="space-y-4">
              {/* Raised 7-Vendor Selector Strip */}
              <fieldset className="sg-group p-3">
                <legend className="px-1.5 text-xs font-bold text-ink">
                  Select Client PLC Platform (7 Major Vendors — 100% Read-Only Offline)
                </legend>

                <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7">
                  {MAJOR_PLC_PLATFORMS.map((vendorKey) => {
                    const g = PLC_EXPORT_GUIDES[vendorKey];
                    const selected = selectedExportVendor === vendorKey;
                    return (
                      <button
                        key={vendorKey}
                        type="button"
                        onClick={() => setSelectedExportVendor(vendorKey)}
                        className={`flex flex-col items-start px-2.5 py-2 text-left ${
                          selected
                            ? "sg-sheet !bg-carbon !text-white"
                            : "sg-btn text-ink"
                        }`}
                      >
                        <div className="flex w-full items-center gap-1.5">
                          <span
                            className={`h-2 w-2 shrink-0 border ${
                              selected ? "border-[#ffffff]" : "border-[#000000]"
                            } ${VENDOR_SWATCH_COLORS[vendorKey]}`}
                          />
                          <span className="truncate text-xs font-bold leading-tight">
                            {g.shortName}
                          </span>
                        </div>
                        <span
                          className={`mt-1 font-mono text-[12px] ${
                            selected ? "text-[#ffac7d]" : "text-muted"
                          }`}
                        >
                          {g.acceptedExtensions.slice(0, 2).join(" ")}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Left: Safe Step-by-Step Export Instructions */}
                <div className="lg:col-span-7">
                  <fieldset className="sg-group space-y-3 p-3">
                    <legend className="px-1.5 text-xs font-bold text-ink">
                      Safe Offline Export Procedure — {activeGuide.name}
                    </legend>

                    {/* Vendor Metadata Bar */}
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-2.5">
                      <div>
                        <div className="inline-flex items-center gap-1.5 font-mono text-[12px] font-bold uppercase text-ink">
                          <span
                            className={`h-2 w-2 border border-[#000000] ${VENDOR_SWATCH_COLORS[selectedExportVendor]}`}
                          />
                          {activeGuide.vendor}
                        </div>
                        <h3 className="mt-0.5 text-sm font-bold text-ink">
                          {activeGuide.name}
                        </h3>
                        <p className="text-[13px] text-muted">
                          {activeGuide.ide} • {activeGuide.controllerFamilies}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {activeGuide.acceptedExtensions.map((ext) => (
                          <span
                            key={ext}
                            className="border border-ink bg-white px-1.5 py-0.5 font-mono text-[12px] font-bold text-ink"
                          >
                            {ext}
                          </span>
                        ))}
                        <span className="sg-inset inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[12px] font-bold text-ink">
                          <Clock className="h-3 w-3 text-ink" />~
                          {activeGuide.estimatedMinutes}m
                        </span>
                      </div>
                    </div>

                    {/* Mandatory Offline Safety Boundary Yellow Callout */}
                    <div className="sg-notice flex items-start gap-2 bg-tint p-2.5 text-xs leading-relaxed text-ink">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#cc0000]" />
                      <div>
                        <strong className="font-mono text-[12px] font-bold uppercase text-[#800000]">
                          Mandatory Offline Safety Boundary:{" "}
                        </strong>
                        {activeGuide.safetyBoundary}
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                        <span className="font-bold text-ink">
                          Preferred Format:{" "}
                          <span className="font-mono text-ink">
                            {activeGuide.preferredFormat}
                          </span>
                        </span>
                        <span className="font-mono text-[12px] font-bold tabular-nums text-[#006400]">
                          {completedGuideSteps}/{activeGuide.steps.length} steps checked
                        </span>
                      </div>
                      <div className="sg-progress h-3.5 w-full">
                        <div
                          className="sg-progress-fill"
                          style={{
                            width: `${guideProgressPct}%`,
                            ["--sg-progress-color" as string]: "var(--ra-orange)",
                          }}
                        />
                      </div>
                    </div>

                    {/* Sunken White Step-by-Step Instructions Well */}
                    <div className="sg-sheet divide-y divide-line bg-white">
                      {activeGuide.steps.map((step) => {
                        const checked = Boolean(
                          checkedSteps[`${selectedExportVendor}-${step.stepNumber}`]
                        );
                        return (
                          <button
                            key={step.stepNumber}
                            type="button"
                            onClick={() => toggleExportStep(step.stepNumber)}
                            className={`flex w-full items-start gap-3 p-3 text-left transition-colors ${
                              checked
                                ? "bg-[#f0fff0]"
                                : "bg-white hover:bg-paper"
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="sg-sheet mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center bg-white font-mono text-[13px] font-bold text-ink"
                            >
                              {checked ? (
                                <Check className="h-3.5 w-3.5 stroke-[3] text-[#008000]" />
                              ) : (
                                step.stepNumber
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-xs font-bold ${
                                  checked
                                    ? "text-[#006400] line-through"
                                    : "text-ink"
                                }`}
                              >
                                Step {step.stepNumber}: {step.title}
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-ink">
                                {step.instruction}
                              </p>
                              {step.tip ? (
                                <p className="mt-1.5 border border-[#c0b880] bg-tint px-2.5 py-1 text-[13px] text-ink">
                                  <strong className="font-mono text-[12px] uppercase text-ink">
                                    Tip:
                                  </strong>{" "}
                                  {step.tip}
                                </p>
                              ) : null}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Verification + Do Not Include Sub-Boxes */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="sg-sheet bg-[#f4fff4] p-3">
                        <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[12px] font-bold uppercase text-[#006400]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Verify Before Sending
                        </div>
                        <ul className="space-y-1 text-[13px] leading-snug text-ink">
                          {activeGuide.verificationChecks.map((chk, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-[#008000]" />
                              <span>{chk}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="sg-sheet bg-[#fff5f5] p-3">
                        <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[12px] font-bold uppercase text-[#800000]">
                          <Ban className="h-3.5 w-3.5" />
                          Do Not Include (NDA / IP)
                        </div>
                        <ul className="space-y-1 text-[13px] leading-snug text-ink">
                          {activeGuide.doNotInclude.map((item, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-[#cc0000]" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </fieldset>
                </div>

                {/* Right: Copyable Client Export Request Email */}
                <div className="lg:col-span-5">
                  <fieldset className="sg-group sticky top-3 space-y-3 p-3">
                    <legend className="flex items-center gap-1.5 px-1.5 text-xs font-bold text-ink">
                      <Mail className="h-3.5 w-3.5 text-ink" />
                      Client Export Request Email ({activeGuide.shortName})
                    </legend>

                    {/* Personalization Inputs */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label
                          htmlFor="email-integrator"
                          className="mb-1 block text-[13px] font-bold text-ink"
                        >
                          Integrator Name:
                        </label>
                        <input
                          id="email-integrator"
                          type="text"
                          value={integratorName}
                          onChange={(e) => setIntegratorName(e.target.value)}
                          className="sg-input w-full px-2 py-1 text-xs text-ink"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="email-project"
                          className="mb-1 block text-[13px] font-bold text-ink"
                        >
                          Project Ref:
                        </label>
                        <input
                          id="email-project"
                          type="text"
                          value={projectCode}
                          onChange={(e) => setProjectCode(e.target.value)}
                          className="sg-input w-full px-2 py-1 font-mono text-xs text-ink"
                        />
                      </div>
                    </div>

                    {/* Subject Bar */}
                    <div className="sg-sheet bg-white px-2.5 py-1.5 text-xs">
                      <span className="font-bold text-ink">Subject: </span>
                      <span className="font-medium text-ink">
                        {exportEmail.subject}
                      </span>
                    </div>

                    {/* Sunken White Notepad Email Body */}
                    <pre className="sg-sheet max-h-[380px] overflow-auto bg-white p-3 font-mono text-[13px] leading-relaxed text-ink whitespace-pre-wrap">
                      {exportEmail.body}
                    </pre>

                    {/* Action Buttons */}
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <button
                        type="button"
                        onClick={() => void handleCopyExportEmail()}
                        className="sg-btn-primary flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-ink"
                      >
                        {copiedEmail ? (
                          <>
                            <Check className="h-3.5 w-3.5 stroke-[2.5] text-[#008000]" />
                            Copied Email!
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 text-ink" />
                            Copy Email to Send Integrator
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyStepsOnly()}
                        className="sg-btn inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-ink"
                      >
                        {copiedStepsOnly ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#008000]" />
                            Copied!
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 text-ink" />
                            Steps Only
                          </>
                        )}
                      </button>
                    </div>
                  </fieldset>
                </div>
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
