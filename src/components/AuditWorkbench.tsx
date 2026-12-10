"use client";

import {
  Fragment,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bot,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  Copy,
  Database,
  FileText,
  Filter,
  Loader2,
  MessageSquareCode,
  RefreshCw,
  Search,
  Send,
  Share2,
  ShieldAlert,
  Sparkles,
  Wrench,
  XCircle,
} from "lucide-react";
import {
  CATEGORY_META,
  ScoreRing,
  SeverityBadge,
  StatusBadge,
  VerdictBadge,
} from "./ui-helpers";
import { ClientPortalShareModal } from "./ClientPortalShareModal";
import type {
  AiClientConfig,
  AuditFinding,
  AuditRecord,
  FindingCategory,
  FindingSeverity,
  FindingStatus,
} from "@/lib/plc/types";

interface AuditWorkbenchProps {
  audit: AuditRecord;
  aiConfig: AiClientConfig;
  isRefreshingAi: boolean;
  isSignedIn?: boolean;
  supabaseConfigured?: boolean;
  onUpdateFinding: (
    findingId: string,
    patch: Partial<Pick<AuditFinding, "status" | "auditorNotes">>
  ) => void;
  onRerunAiReview: () => void;
  onOpenReport: () => void;
  onOpenSettings: () => void;
  onOpenAuth?: () => void;
  onEnsureCloudSync?: (audit: AuditRecord) => Promise<boolean>;
}

type WorkbenchTab = "overview" | "findings" | "code" | "copilot";

/**
 * Zero-dependency single-pass PLC Syntax Highlighter.
 * Supports Rockwell Ladder mnemonics, IEC 61131-3 / Siemens SCL / TwinCAT ST keywords,
 * hardware I/O addresses (Local:1:I.Data.0, %I0.4, %QW64:P), time/numeric literals,
 * strings, and single/block comments.
 */
const PLC_TOKEN_REGEX =
  /(\/\/.*$|\(\*(?:[\s\S]*?\*\)|[\s\S]*$)|\/\*[\s\S]*?(?:\*\/|$))|('[^']*'|"[^"]*")|(\b(?:Local|[A-Za-z_]\w*):\d+:[ICO](?:\.[A-Za-z0-9_\[\]]+)*|%[IQMiqm][XBWDLxbwdl]?\d+(?:\.\d+)?(?::[Pp])?(?!\w))|(\b(?:T|TIME|LTIME)#[\w.]+|\b(?:16|8|2)#[0-9A-Fa-f_]+\b)|(\b(?:XIC|XIO|OTE|OTL|OTU|TON|TOF|RTO|JSR|ONS|OSR|OSF|MAM|MSO|MAJ|MAS|MSF|JMP|LBL|SSV|GSV|AFI|NOP|MOV|COP|CPS|ADD|SUB|MUL|DIV|EQU|NEQ|LES|LEQ|GRT|GEQ|LIM|CTU|CTD|RES|BST|NXB|BND|SBR|RET|MSG|PID|PIDE)\b)|(\b(?:END_FUNCTION_BLOCK|FUNCTION_BLOCK|END_PROGRAM|PROGRAM|END_FUNCTION|FUNCTION|VAR_INPUT|VAR_OUTPUT|VAR_IN_OUT|VAR_TEMP|VAR_GLOBAL|VAR_STAT|VAR_EXTERNAL|END_VAR|VAR|END_IF|ELSIF|IF|THEN|ELSE|END_CASE|CASE|OF|END_WHILE|WHILE|DO|END_REPEAT|REPEAT|UNTIL|END_FOR|FOR|TO|BY|END_STRUCT|STRUCT|END_TYPE|TYPE|END_REGION|REGION|BEGIN|RETURN|EXIT|AND|OR|XOR|NOT|MOD|CONSTANT|RETAIN|PERSISTENT)\b)|(\b(?:TRUE|FALSE)\b)|(\b(?:BOOL|Bool|SINT|SInt|INT|Int|DINT|DInt|LINT|LInt|USINT|USInt|UINT|UInt|UDINT|UDInt|ULINT|ULInt|REAL|Real|LREAL|LReal|BYTE|Byte|WORD|Word|DWORD|DWord|LWORD|LWord|TIME|Time|TON_TIME|STRING|String|WSTRING|ARRAY)\b)|(\b\d+(?:\.\d+)?\b)/g;

function highlightPlcLine(text: string): ReactNode {
  if (!text) return " ";

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let tokenIdx = 0;

  for (const match of text.matchAll(PLC_TOKEN_REGEX)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      nodes.push(text.slice(lastIndex, start));
    }

    const token = match[0];
    let cls = "";

    if (match[1]) {
      // Comments (// ... , (* ... *), /* ... */)
      cls = "italic text-emerald-400/75";
    } else if (match[2]) {
      // String literals
      cls = "text-lime-300/90";
    } else if (match[3]) {
      // Hardware I/O addresses (Local:1:I.Data.0, %I0.4, %IW64:P)
      cls =
        "rounded bg-cyan-500/12 px-0.5 font-semibold text-cyan-300 ring-1 ring-cyan-500/20";
    } else if (match[4]) {
      // IEC Time / radix literals (T#45S, 16#FF)
      cls = "font-medium text-orange-300";
    } else if (match[5]) {
      // Ladder mnemonics (XIC, OTE, TON, MAM, AFI, SSV, ...)
      cls = "font-semibold text-amber-300";
    } else if (match[6]) {
      // IEC / SCL keywords (IF, THEN, FUNCTION_BLOCK, VAR_INPUT, ...)
      cls = "font-semibold text-violet-300";
    } else if (match[7]) {
      // Boolean literals (TRUE, FALSE)
      cls = "font-semibold text-fuchsia-300";
    } else if (match[8]) {
      // IEC Data Types (BOOL, DINT, Real, TON_TIME, ...)
      cls = "text-sky-300";
    } else if (match[9]) {
      // Numeric literals
      cls = "text-orange-300";
    }

    nodes.push(
      <span key={tokenIdx++} className={cls}>
        {token}
      </span>
    );

    lastIndex = start + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : " ";
}

function renderPlcBlock(code: string): ReactNode {
  const lines = code.split("\n");
  return lines.map((line, idx) => (
    <div key={idx} className="leading-5">
      {highlightPlcLine(line)}
    </div>
  ));
}

type CopilotSegment =
  | { type: "text"; content: string }
  | { type: "code"; lang: string; content: string };

function parseCopilotSegments(raw: string): CopilotSegment[] {
  const segments: CopilotSegment[] = [];
  const fenceRegex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)(?:```|$)/g;
  let lastIndex = 0;

  for (const match of raw.matchAll(fenceRegex)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      segments.push({ type: "text", content: raw.slice(lastIndex, start) });
    }
    segments.push({
      type: "code",
      lang: (match[1] || "PLC").trim().toUpperCase(),
      content: match[2].replace(/\n$/, ""),
    });
    lastIndex = start + match[0].length;
  }

  if (lastIndex < raw.length) {
    segments.push({ type: "text", content: raw.slice(lastIndex) });
  }

  return segments.length > 0 ? segments : [{ type: "text", content: raw }];
}

function renderInlineRichText(text: string): ReactNode {
  const inlineRegex = /(`[^`\n]+`|\*\*[^*\n]+\*\*)/g;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let idx = 0;

  for (const match of text.matchAll(inlineRegex)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      parts.push(text.slice(lastIndex, start));
    }
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={idx++}
          className="rounded border border-white/[0.08] bg-white/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-cyan-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={idx++} className="font-semibold text-zinc-50">
          {token.slice(2, -2)}
        </strong>
      );
    }
    lastIndex = start + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

const SEVERITY_ACCENT: Record<FindingSeverity, string> = {
  critical: "bg-red-500",
  high: "bg-orange-500",
  medium: "bg-amber-400",
  low: "bg-sky-400",
  info: "bg-zinc-500",
};

export function AuditWorkbench({
  audit,
  aiConfig,
  isRefreshingAi,
  isSignedIn = false,
  supabaseConfigured = false,
  onUpdateFinding,
  onRerunAiReview,
  onOpenReport,
  onOpenSettings,
  onOpenAuth,
  onEnsureCloudSync,
}: AuditWorkbenchProps) {
  const [activeTab, setActiveTab] = useState<WorkbenchTab>("overview");
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [selectedFindingId, setSelectedFindingId] = useState<string>(
    audit.findings[0]?.id || ""
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [sevFilter, setSevFilter] = useState<FindingSeverity | "all">("all");
  const [sourceFilter, setSourceFilter] = useState<"all" | "static" | "ai">("all");
  const [catFilter, setCatFilter] = useState<FindingCategory | "all">("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Code Inspector state
  const [codeSubView, setCodeSubView] = useState<"code" | "tags">("code");
  const [selectedRoutineId, setSelectedRoutineId] = useState<string>(
    audit.project.routines[0]?.id || ""
  );
  const [highlightedLine, setHighlightedLine] = useState<number | null>(null);
  const [scrollTrigger, setScrollTrigger] = useState(0);
  const [tagSearch, setTagSearch] = useState("");

  // Interactive FAT checklist state
  const [checkedFat, setCheckedFat] = useState<Record<number, boolean>>({});

  // Copilot state
  const [copilotMessages, setCopilotMessages] = useState<
    Array<{ role: "user" | "assistant"; text: string; mode?: string }>
  >([]);
  const [copilotInput, setCopilotInput] = useState("");
  const [copilotStreaming, setCopilotStreaming] = useState(false);

  // Refs for smooth scroll-into-view & keyboard navigation
  const codeLineRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const findingItemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const copilotEndRef = useRef<HTMLDivElement | null>(null);

  const filteredFindings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return audit.findings.filter((f) => {
      if (sevFilter !== "all" && f.severity !== sevFilter) return false;
      if (sourceFilter !== "all" && f.source !== sourceFilter) return false;
      if (catFilter !== "all" && f.category !== catFilter) return false;
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.ruleId.toLowerCase().includes(q) ||
        f.routineName.toLowerCase().includes(q) ||
        (f.symbol || "").toLowerCase().includes(q)
      );
    });
  }, [audit.findings, searchQuery, sevFilter, sourceFilter, catFilter]);

  const selectedFinding = useMemo(
    () =>
      filteredFindings.find((f) => f.id === selectedFindingId) ||
      filteredFindings[0] ||
      audit.findings[0] ||
      null,
    [filteredFindings, selectedFindingId, audit.findings]
  );

  const selectedFindingIndex = useMemo(() => {
    if (!selectedFinding) return -1;
    return filteredFindings.findIndex((f) => f.id === selectedFinding.id);
  }, [filteredFindings, selectedFinding]);

  const activeRoutine = useMemo(
    () =>
      audit.project.routines.find((r) => r.id === selectedRoutineId) ||
      audit.project.routines[0] ||
      null,
    [audit.project.routines, selectedRoutineId]
  );

  const findingsByRoutineLine = useMemo(() => {
    const map = new Map<string, AuditFinding[]>();
    for (const f of audit.findings) {
      if (f.status === "dismissed") continue;
      if (!f.lineNumber) continue;
      const key = `${f.routineName}:${f.lineNumber}`;
      const list = map.get(key) || [];
      list.push(f);
      map.set(key, list);
    }
    return map;
  }, [audit.findings]);

  const routineDefectCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of audit.findings) {
      if (f.status === "dismissed" || f.status === "fixed") continue;
      map.set(f.routineName, (map.get(f.routineName) || 0) + 1);
    }
    return map;
  }, [audit.findings]);

  const filteredTags = useMemo(() => {
    const q = tagSearch.trim().toLowerCase();
    if (!q) return audit.project.tags;
    return audit.project.tags.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.dataType.toLowerCase().includes(q) ||
        t.scope.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
    );
  }, [audit.project.tags, tagSearch]);

  const severityCounts = useMemo(() => {
    const counts = { critical: 0, high: 0, medium: 0, low: 0, fixed: 0 };
    for (const f of audit.findings) {
      if (f.status === "dismissed") continue;
      if (f.status === "fixed") {
        counts.fixed++;
        continue;
      }
      if (f.severity in counts) {
        counts[f.severity as keyof typeof counts]++;
      }
    }
    return counts;
  }, [audit.findings]);

  const distributionTotal =
    severityCounts.critical +
    severityCounts.high +
    severityCounts.medium +
    severityCounts.low +
    severityCounts.fixed;

  const activeDefectTotal =
    severityCounts.critical +
    severityCounts.high +
    severityCounts.medium +
    severityCounts.low;

  const fixedPct =
    distributionTotal > 0
      ? Math.round((severityCounts.fixed / distributionTotal) * 100)
      : 100;

  const totalFixHours = useMemo(() => {
    const mins = audit.findings
      .filter((f) => f.status !== "dismissed" && f.status !== "fixed")
      .reduce((acc, f) => acc + f.estimatedFixMinutes, 0);
    return Math.round((mins / 60) * 10) / 10;
  }, [audit.findings]);

  // Smooth scroll-into-view when jumping from a Finding to the Code Inspector
  useEffect(() => {
    if (
      activeTab !== "code" ||
      codeSubView !== "code" ||
      highlightedLine === null ||
      !activeRoutine
    ) {
      return;
    }

    const key = `${activeRoutine.id}:${highlightedLine}`;
    const rafId = window.requestAnimationFrame(() => {
      const targetEl = codeLineRefs.current.get(key);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [activeTab, codeSubView, activeRoutine, highlightedLine, scrollTrigger]);

  // ArrowUp / ArrowDown keyboard navigation on the Findings list
  useEffect(() => {
    if (activeTab !== "findings" || filteredFindings.length === 0) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      e.preventDefault();
      const currentIdx = filteredFindings.findIndex(
        (f) => f.id === selectedFinding?.id
      );
      const nextIdx =
        e.key === "ArrowDown"
          ? currentIdx < 0
            ? 0
            : Math.min(filteredFindings.length - 1, currentIdx + 1)
          : currentIdx <= 0
            ? 0
            : currentIdx - 1;

      const nextFinding = filteredFindings[nextIdx];
      if (!nextFinding) return;

      setSelectedFindingId(nextFinding.id);
      const node = findingItemRefs.current.get(nextFinding.id);
      if (node) {
        node.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTab, filteredFindings, selectedFinding]);

  // Auto-scroll copilot stream smoothly
  useEffect(() => {
    if (activeTab === "copilot" && copilotMessages.length > 0) {
      copilotEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [activeTab, copilotMessages]);

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
  };

  const handleJumpToCode = (finding: AuditFinding) => {
    const match = audit.project.routines.find(
      (r) =>
        r.name.toLowerCase() === finding.routineName.toLowerCase() ||
        r.id === finding.routineName
    );
    if (match) {
      setSelectedRoutineId(match.id);
    }
    setHighlightedLine(finding.lineNumber || 1);
    setCodeSubView("code");
    setActiveTab("code");
    setScrollTrigger((c) => c + 1);
  };

  const handleQuickFilterSeverity = (sev: FindingSeverity) => {
    setSevFilter(sev);
    setSourceFilter("all");
    setCatFilter("all");
    setActiveTab("findings");
  };

  const handleAskCopilot = async (questionText?: string) => {
    const q = (questionText ?? copilotInput).trim();
    if (!q || copilotStreaming) return;
    setCopilotInput("");
    setCopilotStreaming(true);
    setCopilotMessages((prev) => [
      ...prev,
      { role: "user", text: q },
      { role: "assistant", text: "" },
    ]);

    try {
      const res = await fetch("/api/v1/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          project: audit.project,
          findings: audit.findings,
          ai: aiConfig,
        }),
      });

      const mode = res.headers.get("X-ScanGuard-Mode") || "live";
      if (!res.ok || !res.body) {
        const errJson = await res
          .json()
          .catch(() => ({ error: "Copilot request failed" }));
        setCopilotMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = {
            role: "assistant",
            text: `Error: ${errJson.error || res.statusText}`,
          };
          return next;
        });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        setCopilotMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = { role: "assistant", text: acc, mode };
          return next;
        });
      }
    } catch (err) {
      setCopilotMessages((prev) => {
        const next = [...prev];
        next[next.length - 1] = {
          role: "assistant",
          text: `Network error: ${
            err instanceof Error ? err.message : "Failed to reach /api/v1/ask"
          }`,
        };
        return next;
      });
    } finally {
      setCopilotStreaming(false);
    }
  };

  const quickPrompts = [
    `Rewrite the highest-severity defect in ${audit.project.routines[0]?.name || "this project"} using safe ${audit.project.platformLabel} best practices.`,
    `Generate a First-Scan initialization routine for ${audit.project.projectName} to prevent unintended motion on power-up.`,
    `Draft a concise, diplomatic summary email to ${audit.integratorName} explaining the pre-FAT blockers we found.`,
    `Which tags in ${audit.project.projectName} should be isolated into an I/O mapping routine for dry-run FAT simulation?`,
  ];

  const fatTotal = audit.aiReview?.fatChecklist?.length || 0;
  const fatCheckedCount = Object.values(checkedFat).filter(Boolean).length;

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-6">
      {/* Top Telemetry Header — Dark-Glass Elevated Surface */}
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_20px_50px_-24px_rgba(0,0,0,0.85)] backdrop-blur-md">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-8 h-48 w-96 rounded-full bg-amber-500/[0.07] blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-12 h-44 w-80 rounded-full bg-cyan-500/[0.06] blur-3xl"
        />

        <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4">
            <ScoreRing score={audit.healthScore} grade={audit.grade} size={86} />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-md border border-cyan-500/30 bg-cyan-500/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-300">
                  {audit.project.platformLabel}
                </span>
                {audit.project.controllerType ? (
                  <span className="inline-flex items-center rounded-md border border-white/[0.07] bg-zinc-950/70 px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                    {audit.project.controllerType} {audit.project.firmwareVersion || ""}
                  </span>
                ) : null}
                <span className="inline-flex items-center rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  {audit.auditStage}
                </span>
                {audit.aiReview ? (
                  <VerdictBadge verdict={audit.aiReview.integratorReadinessVerdict} />
                ) : null}
              </div>
              <h1 className="mt-2 text-xl font-bold tracking-tight text-zinc-50 sm:text-2xl">
                {audit.project.projectName}
              </h1>
              <p className="mt-0.5 text-xs text-zinc-400">
                <span className="font-medium text-zinc-200">{audit.integratorName}</span>{" "}
                for <span className="font-medium text-zinc-200">{audit.clientName}</span>{" "}
                <span className="mx-1 text-zinc-600">•</span>
                {audit.machineType}
                <span className="mx-1 text-zinc-600">•</span>
                <span className="font-mono text-zinc-500">{audit.projectCode}</span>
              </p>
            </div>
          </div>

          {/* Primary Action Cluster */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRerunAiReview}
              disabled={isRefreshingAi}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-zinc-950/70 px-3.5 py-2 text-xs font-medium text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition hover:border-amber-500/45 hover:bg-amber-500/10 hover:text-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 disabled:opacity-50"
            >
              {isRefreshingAi ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 text-amber-400" />
              )}
              Re-run AI Review
            </button>
            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3.5 py-2 text-xs font-semibold text-cyan-200 shadow-[inset_0_1px_0_rgba(34,211,238,0.12)] transition hover:border-cyan-400/60 hover:bg-cyan-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
            >
              <Share2 className="h-3.5 w-3.5 text-cyan-300" />
              Share Client Portal
            </button>
            <button
              type="button"
              onClick={onOpenReport}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-amber-400 to-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 shadow-[0_8px_20px_-6px_rgba(245,158,11,0.55)] transition hover:from-amber-300 hover:to-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <FileText className="h-3.5 w-3.5" />
              Client PDF Report
            </button>
          </div>
        </div>

        {/* Visual Severity Distribution Stacked Bar */}
        <div className="relative mt-5 border-t border-white/[0.07] pt-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 font-mono uppercase tracking-wider text-zinc-400">
              <span>Severity Distribution</span>
              <span className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-zinc-300">
                {activeDefectTotal} Active
              </span>
              {severityCounts.fixed > 0 ? (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                  {severityCounts.fixed} Fixed ({fixedPct}%)
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-red-500" />
                Crit {severityCounts.critical}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-orange-500" />
                High {severityCounts.high}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                Med {severityCounts.medium}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-sky-400" />
                Low {severityCounts.low}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Fixed {severityCounts.fixed}
              </span>
            </div>
          </div>

          <div
            className="flex h-2.5 w-full overflow-hidden rounded-full bg-zinc-950/90 p-[1px] ring-1 ring-white/[0.07]"
            role="img"
            aria-label={`Severity distribution: ${severityCounts.critical} critical, ${severityCounts.high} high, ${severityCounts.medium} medium, ${severityCounts.low} low, ${severityCounts.fixed} fixed`}
          >
            {distributionTotal === 0 ? (
              <div className="h-full w-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400" />
            ) : (
              <div className="flex h-full w-full gap-[2px] overflow-hidden rounded-full">
                {severityCounts.critical > 0 ? (
                  <div
                    title={`Critical: ${severityCounts.critical}`}
                    className="h-full bg-gradient-to-r from-red-600 to-rose-500 transition-all duration-500"
                    style={{
                      width: `${(severityCounts.critical / distributionTotal) * 100}%`,
                    }}
                  />
                ) : null}
                {severityCounts.high > 0 ? (
                  <div
                    title={`High: ${severityCounts.high}`}
                    className="h-full bg-gradient-to-r from-orange-500 to-orange-400 transition-all duration-500"
                    style={{
                      width: `${(severityCounts.high / distributionTotal) * 100}%`,
                    }}
                  />
                ) : null}
                {severityCounts.medium > 0 ? (
                  <div
                    title={`Medium: ${severityCounts.medium}`}
                    className="h-full bg-gradient-to-r from-amber-500 to-amber-400 transition-all duration-500"
                    style={{
                      width: `${(severityCounts.medium / distributionTotal) * 100}%`,
                    }}
                  />
                ) : null}
                {severityCounts.low > 0 ? (
                  <div
                    title={`Low: ${severityCounts.low}`}
                    className="h-full bg-gradient-to-r from-sky-500 to-sky-400 transition-all duration-500"
                    style={{
                      width: `${(severityCounts.low / distributionTotal) * 100}%`,
                    }}
                  />
                ) : null}
                {severityCounts.fixed > 0 ? (
                  <div
                    title={`Fixed: ${severityCounts.fixed}`}
                    className="h-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all duration-500"
                    style={{
                      width: `${(severityCounts.fixed / distributionTotal) * 100}%`,
                    }}
                  />
                ) : null}
              </div>
            )}
          </div>

          {/* Summary Counters Strip */}
          <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-6">
            <button
              type="button"
              onClick={() => handleQuickFilterSeverity("critical")}
              className="group rounded-xl border border-red-500/20 bg-red-500/[0.06] px-3 py-2.5 text-left transition hover:border-red-500/45 hover:bg-red-500/[0.11]"
            >
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-red-400">
                <span>Critical</span>
                <span className="h-1.5 w-1.5 rounded-full bg-red-500 transition group-hover:scale-125" />
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-red-200">
                {severityCounts.critical}
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleQuickFilterSeverity("high")}
              className="group rounded-xl border border-orange-500/20 bg-orange-500/[0.06] px-3 py-2.5 text-left transition hover:border-orange-500/45 hover:bg-orange-500/[0.11]"
            >
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-orange-400">
                <span>High</span>
                <span className="h-1.5 w-1.5 rounded-full bg-orange-500 transition group-hover:scale-125" />
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-orange-200">
                {severityCounts.high}
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleQuickFilterSeverity("medium")}
              className="group rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2.5 text-left transition hover:border-amber-500/45 hover:bg-amber-500/[0.11]"
            >
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-amber-400">
                <span>Medium</span>
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400 transition group-hover:scale-125" />
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-amber-200">
                {severityCounts.medium}
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleQuickFilterSeverity("low")}
              className="group rounded-xl border border-sky-500/20 bg-sky-500/[0.06] px-3 py-2.5 text-left transition hover:border-sky-500/45 hover:bg-sky-500/[0.11]"
            >
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-sky-400">
                <span>Low</span>
                <span className="h-1.5 w-1.5 rounded-full bg-sky-400 transition group-hover:scale-125" />
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-sky-200">
                {severityCounts.low}
              </div>
            </button>

            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-3 py-2.5">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-emerald-400">
                <span>Marked Fixed</span>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-emerald-200">
                {severityCounts.fixed}
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-zinc-950/75 px-3 py-2.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                Est. Fix Effort
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-zinc-100">
                {totalFixHours}h
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* AI Preview Notice Banner */}
      {audit.aiReview?.mode === "preview" ? (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-amber-500/30 bg-gradient-to-r from-amber-500/[0.11] via-amber-500/[0.06] to-transparent px-4 py-3 text-xs text-amber-100 shadow-[inset_0_1px_0_rgba(251,191,36,0.12)] sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              <strong className="text-amber-200">AI Preview Mode:</strong> Static PLC
              checks ran deterministically on your real code, and AI insights are
              showing a simulated preview. Connect a Vercel AI Gateway, OpenAI,
              Anthropic, Gemini, or Ollama key to run live LLM semantic audits.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="shrink-0 rounded-lg border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 font-semibold text-amber-100 transition hover:bg-amber-500 hover:text-zinc-950"
          >
            Connect AI API Key
          </button>
        </div>
      ) : null}

      {/* Workbench Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-2.5">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              {
                id: "overview",
                label: "Executive Brief & FAT",
                badge: null,
                icon: ClipboardCheck,
              },
              {
                id: "findings",
                label: "Findings & Triage",
                badge: audit.findings.length,
                icon: ShieldAlert,
              },
              {
                id: "code",
                label: "Code & Tag Inspector",
                badge: audit.project.metrics.totalRoutines,
                icon: Code2,
              },
              {
                id: "copilot",
                label: "AI Controls Copilot",
                badge: copilotMessages.length > 0 ? copilotMessages.length : null,
                icon: MessageSquareCode,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-amber-500/15 text-amber-200 shadow-[inset_0_1px_0_rgba(251,191,36,0.18)] ring-1 ring-amber-500/40"
                    : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? "text-amber-400" : ""}`} />
                <span>{t.label}</span>
                {t.badge !== null ? (
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                      active
                        ? "bg-amber-500/20 text-amber-200"
                        : "bg-white/[0.06] text-zinc-400"
                    }`}
                  >
                    {t.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: EXECUTIVE OVERVIEW */}
      {activeTab === "overview" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left 8 cols */}
          <div className="space-y-6 lg:col-span-8">
            {/* AI Executive Brief */}
            {audit.aiReview ? (
              <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/12 text-amber-400">
                      <Sparkles className="h-3.5 w-3.5" />
                    </div>
                    <h2 className="text-sm font-semibold text-zinc-100">
                      AI Lead Auditor Executive Summary
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-zinc-400">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${
                        audit.aiReview.mode === "live"
                          ? "border-emerald-500/30 bg-emerald-500/12 text-emerald-300"
                          : "border-amber-500/30 bg-amber-500/12 text-amber-300"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          audit.aiReview.mode === "live"
                            ? "bg-emerald-400"
                            : "bg-amber-400"
                        }`}
                      />
                      {audit.aiReview.mode === "live" ? "LIVE API" : "PREVIEW"}
                    </span>
                    <span className="rounded-md border border-white/[0.07] bg-zinc-950/70 px-2 py-0.5 text-zinc-300">
                      {audit.aiReview.provider} / {audit.aiReview.model}
                    </span>
                    <span className="rounded-md border border-white/[0.07] bg-zinc-950/70 px-2 py-0.5 tabular-nums">
                      {audit.aiReview.latencyMs}ms
                    </span>
                    {audit.aiReview.tokensUsed?.totalTokens ? (
                      <span className="rounded-md border border-white/[0.07] bg-zinc-950/70 px-2 py-0.5 tabular-nums">
                        {audit.aiReview.tokensUsed.totalTokens} tok
                      </span>
                    ) : null}
                  </div>
                </div>
                <p className="mt-3.5 text-sm leading-relaxed text-zinc-200/95">
                  {audit.aiReview.executiveSummary}
                </p>

                {audit.aiReview.architectureObservations.length > 0 ? (
                  <div className="mt-4 border-t border-white/[0.07] pt-4">
                    <h3 className="mb-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      Architectural Observations
                    </h3>
                    <ul className="space-y-2 text-xs text-zinc-300">
                      {audit.aiReview.architectureObservations.map((obs, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 rounded-lg border border-white/[0.04] bg-zinc-950/45 px-3 py-2"
                        >
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
                          <span className="leading-relaxed">{obs}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Interactive FAT Checklist */}
            {audit.aiReview?.fatChecklist?.length ? (
              <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/12 text-emerald-400">
                      <ClipboardCheck className="h-3.5 w-3.5" />
                    </div>
                    <h2 className="text-sm font-semibold text-zinc-100">
                      Targeted FAT / Commissioning Test Checklist
                    </h2>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
                        style={{
                          width: `${fatTotal > 0 ? Math.round((fatCheckedCount / fatTotal) * 100) : 0}%`,
                        }}
                      />
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-zinc-300">
                      {fatCheckedCount} / {fatTotal} Verified
                    </span>
                  </div>
                </div>
                <div className="space-y-2.5">
                  {audit.aiReview.fatChecklist.map((item, idx) => {
                    const checked = Boolean(checkedFat[idx]);
                    return (
                      <label
                        key={idx}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                          checked
                            ? "border-emerald-500/30 bg-emerald-500/[0.07]"
                            : "border-white/[0.07] bg-zinc-950/60 hover:border-white/[0.14]"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setCheckedFat((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                          className="mt-0.5 h-4 w-4 rounded border-zinc-700 accent-emerald-500"
                        />
                        <div className="flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-xs font-medium ${
                                checked ? "text-zinc-500 line-through" : "text-zinc-100"
                              }`}
                            >
                              {item.item}
                            </span>
                            <span
                              className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                                item.priority === "must-test"
                                  ? "border border-red-500/30 bg-red-500/15 text-red-300"
                                  : "border border-sky-500/30 bg-sky-500/15 text-sky-300"
                              }`}
                            >
                              {item.priority}
                            </span>
                            <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                              {item.routine}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                            {item.rationale}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          {/* Right 4 cols: Domain Scorecard + Telemetry */}
          <div className="space-y-6 lg:col-span-4">
            <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md">
              <h2 className="mb-4 text-sm font-semibold text-zinc-100">
                Audit Domain Scores
              </h2>
              <div className="space-y-3.5">
                {(Object.keys(CATEGORY_META) as FindingCategory[]).map((cat) => {
                  const score = audit.categoryScores[cat];
                  const barColor =
                    score >= 85
                      ? "from-emerald-500 to-teal-400"
                      : score >= 65
                        ? "from-cyan-500 to-sky-400"
                        : score >= 45
                          ? "from-amber-500 to-amber-400"
                          : "from-red-600 to-rose-500";
                  return (
                    <div key={cat}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="text-zinc-300">
                          {CATEGORY_META[cat].label}
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-zinc-100">
                          {score}%
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-zinc-950/90 ring-1 ring-white/[0.06]">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${barColor}`}
                          style={{ width: `${score}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md">
              <h2 className="mb-3 text-sm font-semibold text-zinc-100">
                Parsed PLC Telemetry
              </h2>
              <dl className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-white/[0.06] bg-zinc-950/70 p-2.5">
                  <dt className="text-[11px] text-zinc-500">Routines / POUs</dt>
                  <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-zinc-100">
                    {audit.project.metrics.totalRoutines}
                  </dd>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-zinc-950/70 p-2.5">
                  <dt className="text-[11px] text-zinc-500">Lines / Rungs</dt>
                  <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-zinc-100">
                    {audit.project.metrics.totalLines}
                    {audit.project.metrics.totalRungs > 0
                      ? ` (${audit.project.metrics.totalRungs}R)`
                      : ""}
                  </dd>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-zinc-950/70 p-2.5">
                  <dt className="text-[11px] text-zinc-500">Declared Tags</dt>
                  <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-zinc-100">
                    {audit.project.metrics.totalTags}
                  </dd>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-zinc-950/70 p-2.5">
                  <dt className="text-[11px] text-zinc-500">Comment Coverage</dt>
                  <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-zinc-100">
                    {audit.project.metrics.commentCoveragePct}%
                  </dd>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-zinc-950/70 p-2.5">
                  <dt className="text-[11px] text-zinc-500">Undocumented Tags</dt>
                  <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-amber-300">
                    {audit.project.metrics.undocumentedTagsCount}
                  </dd>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-zinc-950/70 p-2.5">
                  <dt className="text-[11px] text-zinc-500">Direct I/O Refs</dt>
                  <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-cyan-300">
                    {audit.project.metrics.ioPointsCount}
                  </dd>
                </div>
              </dl>

              {audit.project.ioModules.length > 0 ? (
                <div className="mt-4 border-t border-white/[0.07] pt-3">
                  <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                    Detected Hardware Modules
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {audit.project.ioModules.map((mod) => (
                      <span
                        key={mod}
                        className="rounded-md border border-white/[0.07] bg-zinc-950/80 px-2 py-0.5 font-mono text-[10px] text-zinc-300"
                      >
                        {mod}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 2: FINDINGS & TRIAGE */}
      {activeTab === "findings" ? (
        <div className="space-y-4">
          {/* Filter bar */}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search rules, tags, routines, findings..."
                className="w-full rounded-xl border border-white/[0.08] bg-zinc-950/90 py-1.5 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/70 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.07] bg-zinc-950/80 p-1">
              <Filter className="mx-1.5 h-3.5 w-3.5 text-zinc-500" />
              {(["all", "critical", "high", "medium", "low"] as const).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSevFilter(sev)}
                  className={`rounded-lg px-2.5 py-1 font-mono text-[11px] uppercase transition ${
                    sevFilter === sev
                      ? "bg-amber-500 font-semibold text-zinc-950 shadow-sm"
                      : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
                  }`}
                >
                  {sev}
                </button>
              ))}
            </div>

            <select
              value={sourceFilter}
              onChange={(e) =>
                setSourceFilter(e.target.value as "all" | "static" | "ai")
              }
              className="rounded-xl border border-white/[0.08] bg-zinc-950/90 px-2.5 py-1.5 text-xs text-zinc-200 focus:border-amber-500/70 focus:outline-none"
            >
              <option value="all">All Engines</option>
              <option value="static">Static Engine Only</option>
              <option value="ai">AI Semantic Only</option>
            </select>

            <select
              value={catFilter}
              onChange={(e) =>
                setCatFilter(e.target.value as FindingCategory | "all")
              }
              className="rounded-xl border border-white/[0.08] bg-zinc-950/90 px-2.5 py-1.5 text-xs text-zinc-200 focus:border-amber-500/70 focus:outline-none"
            >
              <option value="all">All Categories</option>
              {(Object.keys(CATEGORY_META) as FindingCategory[]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_META[c].label}
                </option>
              ))}
            </select>
          </div>

          {/* Master-Detail Split */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Finding List */}
            <div className="flex flex-col lg:col-span-5">
              <div className="mb-2 flex items-center justify-between px-1 font-mono text-[10px] text-zinc-400">
                <span>
                  {filteredFindings.length > 0 && selectedFindingIndex >= 0
                    ? `Finding ${selectedFindingIndex + 1} of ${filteredFindings.length}`
                    : `${filteredFindings.length} Findings`}
                </span>
                <span className="inline-flex items-center gap-1 text-zinc-500">
                  <kbd className="inline-flex items-center rounded border border-white/[0.1] bg-zinc-900 px-1 py-0.5 text-[9px] text-zinc-300">
                    <ArrowUp className="h-2.5 w-2.5" />
                  </kbd>
                  <kbd className="inline-flex items-center rounded border border-white/[0.1] bg-zinc-900 px-1 py-0.5 text-[9px] text-zinc-300">
                    <ArrowDown className="h-2.5 w-2.5" />
                  </kbd>
                  <span>Navigate</span>
                </span>
              </div>

              <div className="max-h-[680px] space-y-2 overflow-y-auto pr-1">
                {filteredFindings.length === 0 ? (
                  <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/50 p-8 text-center text-xs text-zinc-400">
                    No findings match your active filter criteria.
                  </div>
                ) : (
                  filteredFindings.map((f) => {
                    const isSelected = selectedFinding?.id === f.id;
                    return (
                      <button
                        key={f.id}
                        ref={(el) => {
                          if (el) {
                            findingItemRefs.current.set(f.id, el);
                          } else {
                            findingItemRefs.current.delete(f.id);
                          }
                        }}
                        type="button"
                        onClick={() => setSelectedFindingId(f.id)}
                        className={`relative w-full overflow-hidden rounded-xl border p-3.5 pl-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                          isSelected
                            ? "border-amber-500/55 bg-amber-500/[0.1] shadow-[inset_0_1px_0_rgba(251,191,36,0.16)]"
                            : "border-white/[0.07] bg-zinc-900/55 hover:border-white/[0.16] hover:bg-zinc-900/80"
                        } ${f.status === "dismissed" ? "opacity-55" : ""}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`absolute inset-y-0 left-0 w-1 ${
                            f.status === "fixed"
                              ? "bg-emerald-500"
                              : SEVERITY_ACCENT[f.severity]
                          }`}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <SeverityBadge severity={f.severity} />
                            <span className="font-mono text-[11px] text-zinc-300">
                              {f.ruleId}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                                f.source === "ai"
                                  ? "bg-fuchsia-500/15 text-fuchsia-300"
                                  : "bg-cyan-500/15 text-cyan-300"
                              }`}
                            >
                              {f.source === "ai" ? "AI" : "STATIC"}
                            </span>
                          </div>
                          <StatusBadge status={f.status} />
                        </div>
                        <h3 className="mt-2 text-xs font-semibold text-zinc-100">
                          {f.title}
                        </h3>
                        <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-zinc-500">
                          <span className="truncate text-zinc-400">
                            {f.routineName}
                            {f.lineNumber ? `:${f.lineNumber}` : ""}
                          </span>
                          <span className="shrink-0 tabular-nums">
                            ~{f.estimatedFixMinutes}m fix
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Detail Inspector */}
            <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md lg:col-span-7">
              {selectedFinding ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.07] pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <SeverityBadge severity={selectedFinding.severity} />
                        <span className="font-mono text-xs font-semibold text-zinc-300">
                          {selectedFinding.ruleId}
                        </span>
                        <span className="rounded-md border border-white/[0.07] bg-zinc-950/70 px-2 py-0.5 text-[11px] text-zinc-300">
                          {CATEGORY_META[selectedFinding.category].label}
                        </span>
                        <StatusBadge status={selectedFinding.status} />
                      </div>
                      <h2 className="mt-2 text-base font-bold tracking-tight text-zinc-50">
                        {selectedFinding.title}
                      </h2>
                      <p className="mt-1 font-mono text-[11px] text-zinc-400">
                        Routine:{" "}
                        <span className="text-cyan-300">
                          {selectedFinding.routineName}
                        </span>
                        {selectedFinding.lineNumber
                          ? ` • Line ${selectedFinding.lineNumber}`
                          : ""}
                        {selectedFinding.rungNumber !== undefined
                          ? ` • Rung ${selectedFinding.rungNumber}`
                          : ""}
                        {selectedFinding.symbol
                          ? ` • Symbol: ${selectedFinding.symbol}`
                          : ""}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleJumpToCode(selectedFinding)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/12 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition hover:border-cyan-400 hover:bg-cyan-500 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      Inspect in Code
                    </button>
                  </div>

                  {/* Triage Controls */}
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.07] bg-zinc-950/65 p-2.5">
                    <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                      Triage Status:
                    </span>
                    {(
                      [
                        {
                          status: "confirmed",
                          label: "Confirm Issue",
                          icon: AlertTriangle,
                          cls: "hover:border-amber-500/50 hover:text-amber-300",
                        },
                        {
                          status: "fixed",
                          label: "Mark Fixed",
                          icon: CheckCircle2,
                          cls: "hover:border-emerald-500/50 hover:text-emerald-300",
                        },
                        {
                          status: "dismissed",
                          label: "Dismiss (False Positive)",
                          icon: XCircle,
                          cls: "hover:border-zinc-500 hover:text-zinc-200",
                        },
                      ] as Array<{
                        status: FindingStatus;
                        label: string;
                        icon: typeof CheckCircle2;
                        cls: string;
                      }>
                    ).map((btn) => {
                      const Icon = btn.icon;
                      const active = selectedFinding.status === btn.status;
                      return (
                        <button
                          key={btn.status}
                          type="button"
                          onClick={() =>
                            onUpdateFinding(selectedFinding.id, {
                              status: active ? "open" : btn.status,
                            })
                          }
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                            active
                              ? btn.status === "fixed"
                                ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                                : "border-amber-500/60 bg-amber-500/15 text-amber-200"
                              : `border-white/[0.08] bg-zinc-900/80 text-zinc-400 ${btn.cls}`
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {btn.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Details */}
                  <div className="space-y-3 text-xs leading-relaxed">
                    <div>
                      <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        Technical Finding
                      </div>
                      <p className="mt-1 text-zinc-200">{selectedFinding.description}</p>
                    </div>
                    <div className="rounded-xl border border-rose-500/20 bg-rose-500/[0.06] p-3">
                      <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                        Plant / Integrator Risk Impact
                      </div>
                      <p className="mt-1 text-zinc-200">{selectedFinding.impact}</p>
                    </div>
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-3">
                      <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                        <Wrench className="h-3.5 w-3.5" />
                        Recommended Remediation (~{selectedFinding.estimatedFixMinutes}{" "}
                        min)
                      </div>
                      <p className="mt-1 text-zinc-200">
                        {selectedFinding.recommendation}
                      </p>
                      {selectedFinding.standardRef ? (
                        <p className="mt-1.5 font-mono text-[10px] text-emerald-400/85">
                          Reference: {selectedFinding.standardRef}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {/* Offending Code Snippet */}
                  {selectedFinding.codeSnippet ? (
                    <div>
                      <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                        Detected Logic Snippet
                      </div>
                      <pre className="overflow-x-auto rounded-xl border border-red-500/25 bg-[#07090e] p-3 font-mono text-xs text-zinc-200">
                        {renderPlcBlock(selectedFinding.codeSnippet)}
                      </pre>
                    </div>
                  ) : null}

                  {/* Suggested Remediation Code */}
                  {selectedFinding.suggestedFixCode ? (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
                          Suggested PLC Refactor
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              selectedFinding.id,
                              selectedFinding.suggestedFixCode!
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-zinc-950/70 px-2 py-0.5 font-mono text-[10px] text-zinc-300 transition hover:border-emerald-500/40 hover:text-emerald-200"
                        >
                          {copiedId === selectedFinding.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" /> Copy Fix
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="overflow-x-auto rounded-xl border border-emerald-500/25 bg-[#07090e] p-3 font-mono text-xs text-zinc-200">
                        {renderPlcBlock(selectedFinding.suggestedFixCode)}
                      </pre>
                    </div>
                  ) : null}

                  {/* Auditor Notes */}
                  <div>
                    <label className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      Lead Auditor Notes (Included in Client PDF Report)
                    </label>
                    <textarea
                      rows={2}
                      value={selectedFinding.auditorNotes || ""}
                      onChange={(e) =>
                        onUpdateFinding(selectedFinding.id, {
                          auditorNotes: e.target.value,
                        })
                      }
                      placeholder="Add specific guidance, schematic page refs, or FAT sign-off comments for the system integrator..."
                      className="w-full rounded-xl border border-white/[0.08] bg-zinc-950/90 p-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/70 focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-zinc-400">
                  Select a finding to inspect remediation details.
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 3: SOURCE CODE & TAG INSPECTOR */}
      {activeTab === "code" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl border border-white/[0.08] bg-zinc-900/70 p-1">
              <button
                type="button"
                onClick={() => setCodeSubView("code")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  codeSubView === "code"
                    ? "bg-white/[0.09] text-zinc-50 shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Code2 className="h-3.5 w-3.5 text-amber-400" /> Routines / POUs (
                {audit.project.routines.length})
              </button>
              <button
                type="button"
                onClick={() => setCodeSubView("tags")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  codeSubView === "tags"
                    ? "bg-white/[0.09] text-zinc-50 shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Database className="h-3.5 w-3.5 text-cyan-400" /> Tag Cross-Reference (
                {audit.project.tags.length})
              </button>
            </div>
            <span className="rounded-lg border border-white/[0.06] bg-zinc-900/50 px-2.5 py-1 font-mono text-xs text-zinc-400">
              {audit.project.fileName}
            </span>
          </div>

          {codeSubView === "code" ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Routine Explorer */}
              <div className="space-y-1.5 rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md lg:col-span-3">
                <div className="mb-2 px-1 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  Program Tree
                </div>
                {audit.project.routines.map((r) => {
                  const defectCount = routineDefectCounts.get(r.name) || 0;
                  const active = activeRoutine?.id === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setSelectedRoutineId(r.id);
                        setHighlightedLine(null);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition ${
                        active
                          ? "bg-amber-500/15 text-amber-200 ring-1 ring-amber-500/40"
                          : "text-zinc-300 hover:bg-white/[0.05]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-mono font-semibold">{r.name}</div>
                        <div className="font-mono text-[10px] text-zinc-500">
                          {r.blockType} • {r.language} • {r.lines.length}L
                        </div>
                      </div>
                      {defectCount > 0 ? (
                        <span className="ml-2 shrink-0 rounded-full border border-red-500/30 bg-red-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-300">
                          {defectCount}
                        </span>
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500/70" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Annotated Syntax-Highlighted Code Canvas */}
              <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#06080d] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] lg:col-span-9">
                {activeRoutine ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-zinc-900/80 px-4 py-2.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2 font-mono">
                        <span className="font-semibold text-zinc-100">
                          {activeRoutine.program} / {activeRoutine.name}
                        </span>
                        <span className="rounded-md border border-cyan-500/25 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                          {activeRoutine.language}
                        </span>
                        {highlightedLine !== null ? (
                          <span className="rounded-md border border-amber-500/35 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                            Line {highlightedLine}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        {/* Subtle PLC Syntax Legend */}
                        <div className="hidden items-center gap-2.5 font-mono text-[10px] text-zinc-500 xl:flex">
                          <span className="text-amber-300">Mnemonic</span>
                          <span className="text-violet-300">IEC/SCL</span>
                          <span className="text-cyan-300">Hw I/O</span>
                          <span className="text-orange-300">Literal</span>
                          <span className="italic text-emerald-400/80">Comment</span>
                        </div>

                        <span className="font-mono text-[11px] text-zinc-400">
                          Complexity: {activeRoutine.complexity} • Comments:{" "}
                          {activeRoutine.commentLineCount}/{activeRoutine.codeLineCount}
                        </span>

                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              `routine-${activeRoutine.id}`,
                              activeRoutine.lines.map((l) => l.text).join("\n")
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-zinc-950/70 px-2 py-1 font-mono text-[10px] text-zinc-300 transition hover:border-amber-500/40 hover:text-amber-200"
                        >
                          {copiedId === `routine-${activeRoutine.id}` ? (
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

                    <div className="max-h-[600px] overflow-auto p-3 font-mono text-xs leading-6">
                      <div className="min-w-max">
                        {activeRoutine.lines.map((line) => {
                          const lineKey = `${activeRoutine.id}:${line.lineNumber}`;
                          const lineFindings =
                            findingsByRoutineLine.get(
                              `${activeRoutine.name}:${line.lineNumber}`
                            ) || [];
                          const isHighlighted = highlightedLine === line.lineNumber;
                          const hasCritical = lineFindings.some(
                            (f) => f.severity === "critical"
                          );
                          const hasIssue = lineFindings.length > 0;

                          return (
                            <div
                              key={line.lineNumber}
                              ref={(el) => {
                                if (el) {
                                  codeLineRefs.current.set(lineKey, el);
                                } else {
                                  codeLineRefs.current.delete(lineKey);
                                }
                              }}
                            >
                              <div
                                onClick={() => setHighlightedLine(line.lineNumber)}
                                className={`flex cursor-pointer rounded-md border-l-2 px-2 transition-colors ${
                                  isHighlighted
                                    ? "border-l-amber-400 bg-amber-500/20 ring-1 ring-amber-500/45"
                                    : hasCritical
                                      ? "border-l-red-500 bg-red-500/[0.11]"
                                      : hasIssue
                                        ? "border-l-orange-400 bg-orange-500/[0.08]"
                                        : "border-l-transparent hover:bg-white/[0.03]"
                                }`}
                              >
                                <span
                                  className={`w-10 shrink-0 select-none pr-3 text-right tabular-nums ${
                                    isHighlighted
                                      ? "font-bold text-amber-300"
                                      : "text-zinc-600"
                                  }`}
                                >
                                  {line.lineNumber}
                                </span>
                                <span className="whitespace-pre text-zinc-200">
                                  {highlightPlcLine(line.text)}
                                </span>
                              </div>
                              {lineFindings.map((lf) => (
                                <div
                                  key={lf.id}
                                  className="my-1.5 ml-10 flex items-center justify-between gap-2 rounded-xl border border-red-500/30 bg-red-950/45 px-3 py-1.5 text-[11px] shadow-sm"
                                >
                                  <div className="flex items-center gap-2">
                                    <SeverityBadge severity={lf.severity} />
                                    <span className="font-sans font-medium text-zinc-100">
                                      {lf.ruleId}: {lf.title}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedFindingId(lf.id);
                                      setActiveTab("findings");
                                    }}
                                    className="shrink-0 font-sans text-[11px] font-semibold text-amber-300 hover:underline"
                                  >
                                    Open Fix →
                                  </button>
                                </div>
                              ))}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          ) : (
            /* Tag Cross-Reference Database */
            <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="relative w-full max-w-sm">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-500" />
                  <input
                    type="text"
                    value={tagSearch}
                    onChange={(e) => setTagSearch(e.target.value)}
                    placeholder="Filter tags by name, data type, scope..."
                    className="w-full rounded-xl border border-white/[0.08] bg-zinc-950/90 py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/70 focus:outline-none"
                  />
                </div>
                <div className="font-mono text-[11px] tabular-nums text-zinc-400">
                  Showing {filteredTags.length} of {audit.project.tags.length} tags
                </div>
              </div>
              <div className="max-h-[540px] overflow-auto rounded-xl border border-white/[0.06]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-zinc-950 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                    <tr>
                      <th className="px-3.5 py-2.5">Tag Name</th>
                      <th className="px-3.5 py-2.5">Data Type</th>
                      <th className="px-3.5 py-2.5">Scope / Dir</th>
                      <th className="px-3.5 py-2.5">R / W</th>
                      <th className="px-3.5 py-2.5">Description &amp; Hygiene</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {filteredTags.map((t, idx) => (
                      <tr
                        key={`${t.scope}-${t.name}-${idx}`}
                        className="transition hover:bg-white/[0.03]"
                      >
                        <td className="px-3.5 py-2.5 font-mono font-semibold text-zinc-100">
                          {t.name}
                          {t.isSafety ? (
                            <span className="ml-1.5 rounded border border-red-500/30 bg-red-500/15 px-1.5 py-0.5 text-[9px] text-red-300">
                              SAFETY
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-cyan-300">
                          {t.dataType}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-zinc-400">
                          {t.scope}{" "}
                          {t.direction ? (
                            <span className="text-zinc-500">({t.direction})</span>
                          ) : null}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono tabular-nums">
                          <span className="text-zinc-300">{t.readCount}R</span>{" "}
                          <span className="text-zinc-600">/</span>{" "}
                          <span
                            className={
                              t.writeCount > 1
                                ? "font-bold text-amber-300"
                                : "text-zinc-300"
                            }
                          >
                            {t.writeCount}W
                          </span>
                          {t.usageCount === 0 ? (
                            <span className="ml-1.5 rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] text-zinc-400">
                              UNUSED
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3.5 py-2.5 text-zinc-300">
                          {t.description || (
                            <span className="italic text-amber-400/75">
                              Missing engineering description
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 4: AI CONTROLS COPILOT */}
      {activeTab === "copilot" ? (
        <div className="flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-zinc-900/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] bg-zinc-950/45 px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-400">
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-zinc-100">
                  AI Controls Engineer Copilot
                </h2>
                <p className="text-[11px] text-zinc-400">
                  Streaming API call (
                  <code className="font-mono text-cyan-300">POST /api/v1/ask</code>)
                  grounded in {audit.project.projectName}&apos;s routines, tags &amp;
                  audit findings
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-lg border border-white/[0.1] bg-zinc-950/70 px-2.5 py-1 font-mono text-[11px] text-zinc-300 transition hover:border-amber-500/50 hover:text-amber-200"
            >
              {aiConfig.provider} • {aiConfig.model}
            </button>
          </div>

          <div className="min-h-[360px] max-h-[540px] space-y-4 overflow-y-auto p-5">
            {copilotMessages.length === 0 ? (
              <div className="space-y-4">
                <p className="text-xs text-zinc-400">
                  Ask for refactored Ladder mnemonics, Siemens SCL fixes, PackML state
                  diagrams, or client-ready remediation explanations:
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {quickPrompts.map((p, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => void handleAskCopilot(p)}
                      className="group rounded-xl border border-white/[0.08] bg-zinc-950/70 p-3.5 text-left text-xs leading-relaxed text-zinc-300 transition hover:border-amber-500/45 hover:bg-amber-500/[0.06] hover:text-zinc-100"
                    >
                      <span className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-amber-400/80">
                        Quick Prompt 0{idx + 1}
                      </span>
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              copilotMessages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  {m.role === "user" ? (
                    <div className="max-w-[82%] rounded-2xl rounded-br-md bg-gradient-to-b from-amber-400 to-amber-500 px-4 py-3 text-xs font-medium leading-relaxed text-zinc-950 shadow-[0_8px_20px_-8px_rgba(245,158,11,0.5)]">
                      <p className="whitespace-pre-wrap">{m.text}</p>
                    </div>
                  ) : (
                    <div className="max-w-[88%] rounded-2xl rounded-bl-md border border-white/[0.08] bg-zinc-950/85 px-4 py-3.5 text-xs leading-relaxed text-zinc-200 shadow-sm">
                      <div className="mb-2 flex items-center justify-between gap-3 border-b border-white/[0.06] pb-1.5">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                          <Sparkles className="h-3 w-3" />
                          ScanGuard Controls Copilot
                        </span>
                        {m.mode ? (
                          <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9px] uppercase text-zinc-400">
                            {m.mode}
                          </span>
                        ) : null}
                      </div>

                      {!m.text ? (
                        <div className="flex items-center gap-2 py-1 font-mono text-[11px] text-zinc-400">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
                          Analyzing PLC logic &amp; drafting guidance...
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {parseCopilotSegments(m.text).map((seg, segIdx) => {
                            if (seg.type === "code") {
                              const copyKey = `copilot-${idx}-${segIdx}`;
                              const isCopied = copiedId === copyKey;
                              return (
                                <div
                                  key={segIdx}
                                  className="my-2 overflow-hidden rounded-xl border border-white/[0.1] bg-[#05070c]"
                                >
                                  <div className="flex items-center justify-between border-b border-white/[0.07] bg-zinc-900/80 px-3 py-1.5">
                                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                                      {seg.lang || "PLC"}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleCopy(copyKey, seg.content)}
                                      className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-zinc-950 px-2 py-0.5 font-mono text-[10px] text-zinc-300 transition hover:border-amber-500/45 hover:text-amber-200"
                                    >
                                      {isCopied ? (
                                        <>
                                          <Check className="h-3 w-3 text-emerald-400" />
                                          Copied
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="h-3 w-3" />
                                          Copy
                                        </>
                                      )}
                                    </button>
                                  </div>
                                  <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-5 text-zinc-200">
                                    {renderPlcBlock(seg.content)}
                                  </pre>
                                </div>
                              );
                            }

                            const trimmed = seg.content.trim();
                            if (!trimmed) return null;
                            return (
                              <Fragment key={segIdx}>
                                <div className="whitespace-pre-wrap leading-relaxed text-zinc-200">
                                  {renderInlineRichText(trimmed)}
                                </div>
                              </Fragment>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={copilotEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAskCopilot();
            }}
            className="flex items-center gap-2 border-t border-white/[0.07] bg-zinc-950/85 p-3"
          >
            <input
              type="text"
              value={copilotInput}
              onChange={(e) => setCopilotInput(e.target.value)}
              placeholder={`Ask about ${audit.project.projectName} routines, tags, or findings...`}
              className="flex-1 rounded-xl border border-white/[0.08] bg-zinc-900/90 px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/70 focus:outline-none"
            />
            <button
              type="submit"
              disabled={copilotStreaming || !copilotInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-amber-400 to-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:from-amber-300 hover:to-amber-400 disabled:opacity-45"
            >
              {copilotStreaming ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Send
            </button>
          </form>
        </div>
      ) : null}

      {shareModalOpen ? (
        <ClientPortalShareModal
          open={shareModalOpen}
          audit={audit}
          isSignedIn={isSignedIn}
          supabaseConfigured={supabaseConfigured}
          onClose={() => setShareModalOpen(false)}
          onOpenAuth={onOpenAuth}
          onEnsureCloudSync={onEnsureCloudSync}
        />
      ) : null}
    </div>
  );
}
