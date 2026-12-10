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
 * Zero-dependency single-pass PLC Syntax Highlighter (RSLogix 500 / STEP 7 Classic Light Mode).
 * Supports Rockwell Ladder mnemonics, IEC 61131-3 / Siemens SCL / TwinCAT ST keywords,
 * hardware I/O addresses (Local:1:I.Data.0, %I0.4, %QW64:P), time/numeric literals,
 * strings, and single/block comments on crisp white paper.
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
      cls = "italic text-[#008000]";
    } else if (match[2]) {
      // String literals
      cls = "text-[#800080]";
    } else if (match[3]) {
      // Hardware I/O addresses (Local:1:I.Data.0, %I0.4, %IW64:P)
      cls =
        "border border-[#e0b894] bg-[#fff4e6] px-0.5 font-bold text-[#993300]";
    } else if (match[4]) {
      // IEC Time / radix literals (T#45S, 16#FF)
      cls = "font-semibold text-[#800080]";
    } else if (match[5]) {
      // Ladder mnemonics (XIC, OTE, TON, MAM, ONS, AFI, SSV, ...)
      cls = "font-bold text-[#000080]";
    } else if (match[6]) {
      // IEC / SCL keywords (IF, THEN, FUNCTION_BLOCK, VAR_INPUT, ...)
      cls = "font-bold text-[#0000cc]";
    } else if (match[7]) {
      // Boolean literals (TRUE, FALSE)
      cls = "font-bold text-[#800080]";
    } else if (match[8]) {
      // IEC Data Types (BOOL, DINT, Real, TON_TIME, ...)
      cls = "font-semibold text-[#006699]";
    } else if (match[9]) {
      // Numeric literals
      cls = "text-[#800080]";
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
          className="border border-[#808080] bg-[#f0f0f0] px-1 py-0.5 font-mono text-[11px] font-semibold text-[#000080]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={idx++} className="font-bold text-black">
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
  critical: "bg-[#cc0000]",
  high: "bg-[#cc5500]",
  medium: "bg-[#cc9900]",
  low: "bg-[#000080]",
  info: "bg-[#808080]",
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
    <div className="mx-auto max-w-7xl space-y-3 p-3 text-black sm:p-4">
      {/* Top Telemetry Window — Authentic Win98 Industrial Panel */}
      <section className="win98-raised rounded-none">
        <div className="win98-titlebar flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-[11px]">
          <div className="flex min-w-0 items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#ffff80]" />
            <span className="truncate font-bold tracking-tight">
              Audit Telemetry — {audit.project.projectName} [{audit.projectCode}]
            </span>
          </div>
          <span className="shrink-0 font-mono text-[10px] font-normal text-[#dce6ff]">
            {audit.project.fileName}
          </span>
        </div>

        <div className="p-3">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="flex items-start gap-3.5">
              <ScoreRing score={audit.healthScore} grade={audit.grade} size={86} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center rounded-none border border-black bg-[#000080] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                    {audit.project.platformLabel}
                  </span>
                  {audit.project.controllerType ? (
                    <span className="win98-sunken-gray inline-flex items-center rounded-none px-2 py-0.5 font-mono text-[10px] font-semibold text-black">
                      CPU: {audit.project.controllerType}{" "}
                      {audit.project.firmwareVersion || ""}
                    </span>
                  ) : null}
                  <span className="inline-flex items-center rounded-none border border-[#808080] bg-[#dfdfdf] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#202020]">
                    {audit.auditStage}
                  </span>
                  {audit.aiReview ? (
                    <VerdictBadge verdict={audit.aiReview.integratorReadinessVerdict} />
                  ) : null}
                </div>
                <h1 className="mt-1.5 text-lg font-bold tracking-tight text-black sm:text-xl">
                  {audit.project.projectName}
                </h1>
                <p className="mt-0.5 text-xs text-[#202020]">
                  <strong className="font-bold text-black">
                    {audit.integratorName}
                  </strong>{" "}
                  for{" "}
                  <strong className="font-bold text-black">{audit.clientName}</strong>{" "}
                  <span className="mx-1 text-[#808080]">|</span>
                  {audit.machineType}
                  <span className="mx-1 text-[#808080]">|</span>
                  <span className="font-mono text-[#404040]">{audit.projectCode}</span>
                </p>
              </div>
            </div>

            {/* Primary Action Cluster — Classic Raised 3D Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRerunAiReview}
                disabled={isRefreshingAi}
                className="win98-btn inline-flex items-center gap-1.5 rounded-none px-3 py-1.5 text-xs font-semibold text-black"
              >
                {isRefreshingAi ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#000080]" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5 text-[#000080]" />
                )}
                Re-run AI Review
              </button>
              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="win98-btn inline-flex items-center gap-1.5 rounded-none px-3 py-1.5 text-xs font-semibold text-black"
              >
                <Share2 className="h-3.5 w-3.5 text-[#006666]" />
                Share Client Portal
              </button>
              <button
                type="button"
                onClick={onOpenReport}
                className="win98-btn-primary inline-flex items-center gap-1.5 rounded-none px-3.5 py-1.5 text-xs text-black"
              >
                <FileText className="h-3.5 w-3.5 text-[#000080]" />
                Client PDF Report
              </button>
            </div>
          </div>

          {/* Severity Distribution Segmented Bar & Classic Sunken Tally Bar */}
          <div className="mt-3.5 border-t border-[#808080] pt-3 shadow-[inset_0_1px_0_#ffffff]">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] font-bold uppercase text-black">
                <span>Severity Distribution</span>
                <span className="win98-sunken-gray px-1.5 py-0.5 text-[10px] text-black">
                  {activeDefectTotal} Active
                </span>
                {severityCounts.fixed > 0 ? (
                  <span className="border border-[#006600] bg-[#e6ffe6] px-1.5 py-0.5 text-[10px] font-bold text-[#006600]">
                    {severityCounts.fixed} Fixed ({fixedPct}%)
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-[#202020]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 border border-black bg-[#cc0000]" />
                  Crit {severityCounts.critical}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 border border-black bg-[#cc5500]" />
                  High {severityCounts.high}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 border border-black bg-[#cc9900]" />
                  Med {severityCounts.medium}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 border border-black bg-[#000080]" />
                  Low {severityCounts.low}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 border border-black bg-[#008000]" />
                  Fixed {severityCounts.fixed}
                </span>
              </div>
            </div>

            {/* Segmented Distribution Meter */}
            <div
              className="win98-sunken relative flex h-4 w-full overflow-hidden rounded-none bg-white p-[2px]"
              role="img"
              aria-label={`Severity distribution: ${severityCounts.critical} critical, ${severityCounts.high} high, ${severityCounts.medium} medium, ${severityCounts.low} low, ${severityCounts.fixed} fixed`}
            >
              {distributionTotal === 0 ? (
                <div
                  className="h-full w-full"
                  style={{
                    backgroundImage:
                      "repeating-linear-gradient(90deg, #008000 0 10px, #ffffff 10px 12px)",
                  }}
                />
              ) : (
                <div className="flex h-full w-full gap-[2px]">
                  {severityCounts.critical > 0 ? (
                    <div
                      title={`Critical: ${severityCounts.critical}`}
                      className="h-full"
                      style={{
                        width: `${(severityCounts.critical / distributionTotal) * 100}%`,
                        backgroundImage:
                          "repeating-linear-gradient(90deg, #cc0000 0 8px, #ffcccc 8px 10px)",
                      }}
                    />
                  ) : null}
                  {severityCounts.high > 0 ? (
                    <div
                      title={`High: ${severityCounts.high}`}
                      className="h-full"
                      style={{
                        width: `${(severityCounts.high / distributionTotal) * 100}%`,
                        backgroundImage:
                          "repeating-linear-gradient(90deg, #cc5500 0 8px, #ffe0cc 8px 10px)",
                      }}
                    />
                  ) : null}
                  {severityCounts.medium > 0 ? (
                    <div
                      title={`Medium: ${severityCounts.medium}`}
                      className="h-full"
                      style={{
                        width: `${(severityCounts.medium / distributionTotal) * 100}%`,
                        backgroundImage:
                          "repeating-linear-gradient(90deg, #cc9900 0 8px, #fff3cc 8px 10px)",
                      }}
                    />
                  ) : null}
                  {severityCounts.low > 0 ? (
                    <div
                      title={`Low: ${severityCounts.low}`}
                      className="h-full"
                      style={{
                        width: `${(severityCounts.low / distributionTotal) * 100}%`,
                        backgroundImage:
                          "repeating-linear-gradient(90deg, #000080 0 8px, #ccd6ff 8px 10px)",
                      }}
                    />
                  ) : null}
                  {severityCounts.fixed > 0 ? (
                    <div
                      title={`Fixed: ${severityCounts.fixed}`}
                      className="h-full"
                      style={{
                        width: `${(severityCounts.fixed / distributionTotal) * 100}%`,
                        backgroundImage:
                          "repeating-linear-gradient(90deg, #008000 0 8px, #ccf2cc 8px 10px)",
                      }}
                    />
                  ) : null}
                </div>
              )}
            </div>

            {/* Classic Sunken Severity Tally Bar */}
            <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-6">
              <button
                type="button"
                onClick={() => handleQuickFilterSeverity("critical")}
                className="win98-sunken group flex flex-col rounded-none border-l-4 border-l-[#cc0000] bg-white px-2.5 py-1.5 text-left hover:bg-[#ffffe1]"
              >
                <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-[#990000]">
                  <span>Critical</span>
                  <span className="h-2 w-2 border border-black bg-[#cc0000]" />
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#cc0000]">
                  {severityCounts.critical}
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleQuickFilterSeverity("high")}
                className="win98-sunken group flex flex-col rounded-none border-l-4 border-l-[#cc5500] bg-white px-2.5 py-1.5 text-left hover:bg-[#ffffe1]"
              >
                <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-[#993d00]">
                  <span>High</span>
                  <span className="h-2 w-2 border border-black bg-[#cc5500]" />
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#cc5500]">
                  {severityCounts.high}
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleQuickFilterSeverity("medium")}
                className="win98-sunken group flex flex-col rounded-none border-l-4 border-l-[#cc9900] bg-white px-2.5 py-1.5 text-left hover:bg-[#ffffe1]"
              >
                <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-[#7a5c00]">
                  <span>Medium</span>
                  <span className="h-2 w-2 border border-black bg-[#cc9900]" />
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#8a6500]">
                  {severityCounts.medium}
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleQuickFilterSeverity("low")}
                className="win98-sunken group flex flex-col rounded-none border-l-4 border-l-[#000080] bg-white px-2.5 py-1.5 text-left hover:bg-[#ffffe1]"
              >
                <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-[#000080]">
                  <span>Low</span>
                  <span className="h-2 w-2 border border-black bg-[#000080]" />
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#000080]">
                  {severityCounts.low}
                </div>
              </button>

              <div className="win98-sunken-gray flex flex-col rounded-none border-l-4 border-l-[#008000] px-2.5 py-1.5">
                <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-[#006600]">
                  <span>Fixed</span>
                  <span className="h-2 w-2 border border-black bg-[#008000]" />
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#006600]">
                  {severityCounts.fixed}
                </div>
              </div>

              <div className="win98-sunken-gray flex flex-col rounded-none px-2.5 py-1.5">
                <div className="font-mono text-[10px] font-bold uppercase text-[#404040]">
                  Est. Effort
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-black">
                  {totalFixHours}h
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* AI Preview Notice Banner — Classic Win98 Yellow Tooltip Bar */}
      {audit.aiReview?.mode === "preview" ? (
        <div className="win98-tooltip flex flex-col items-start justify-between gap-2.5 rounded-none px-3 py-2 text-xs text-black sm:flex-row sm:items-center">
          <div className="flex items-start gap-2 sm:items-center">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#000080] sm:mt-0" />
            <span>
              <strong className="font-bold text-black">AI Preview Mode:</strong> Static
              PLC checks ran deterministically on your real code, and AI insights are
              showing a simulated preview. Connect a Vercel AI Gateway, OpenAI,
              Anthropic, Gemini, or Ollama key to run live LLM semantic audits.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="win98-btn shrink-0 rounded-none px-3 py-1 text-xs font-bold text-black"
          >
            Connect AI API Key
          </button>
        </div>
      ) : null}

      {/* Classic Overlapping Win98 Property Sheet Tabs + Active Page */}
      <div>
        <div
          role="tablist"
          aria-label="Audit Workbench Views"
          className="relative z-10 flex flex-wrap items-end gap-0.5 pl-1"
        >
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
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`${
                  active ? "win98-tab-active text-black" : "win98-tab text-[#202020]"
                } inline-flex items-center gap-1.5 text-xs`}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${
                    active ? "text-[#000080]" : "text-[#404040]"
                  }`}
                />
                <span>{t.label}</span>
                {t.badge !== null ? (
                  <span
                    className={`rounded-none border px-1 font-mono text-[10px] font-bold ${
                      active
                        ? "border-black bg-[#000080] text-white"
                        : "border-[#808080] bg-[#dfdfdf] text-black"
                    }`}
                  >
                    {t.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Property Sheet Body Frame */}
        <div className="win98-raised relative z-0 rounded-none p-3 sm:p-4">
          {/* TAB 1: EXECUTIVE OVERVIEW */}
          {activeTab === "overview" ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Left 8 cols */}
              <div className="space-y-4 lg:col-span-8">
                {/* AI Executive Brief */}
                {audit.aiReview ? (
                  <fieldset className="win98-groupbox rounded-none p-3">
                    <legend className="flex items-center gap-1.5 px-1.5 text-xs font-bold text-black">
                      <Sparkles className="h-3.5 w-3.5 text-[#000080]" />
                      AI Lead Auditor Executive Summary
                    </legend>

                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                        <span
                          className={`inline-flex items-center gap-1 border px-1.5 py-0.5 font-bold uppercase ${
                            audit.aiReview.mode === "live"
                              ? "border-[#006600] bg-[#e6ffe6] text-[#006600]"
                              : "border-[#806000] bg-[#ffffe1] text-[#664400]"
                          }`}
                        >
                          <span
                            className={`h-2 w-2 border border-black ${
                              audit.aiReview.mode === "live"
                                ? "bg-[#008000]"
                                : "bg-[#cc9900]"
                            }`}
                          />
                          {audit.aiReview.mode === "live" ? "LIVE API" : "PREVIEW"}
                        </span>
                        <span className="win98-sunken-gray px-2 py-0.5 text-black">
                          {audit.aiReview.provider} / {audit.aiReview.model}
                        </span>
                        <span className="win98-sunken-gray px-2 py-0.5 tabular-nums text-black">
                          {audit.aiReview.latencyMs}ms
                        </span>
                        {audit.aiReview.tokensUsed?.totalTokens ? (
                          <span className="win98-sunken-gray px-2 py-0.5 tabular-nums text-black">
                            {audit.aiReview.tokensUsed.totalTokens} tok
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="win98-sunken bg-white p-3 text-xs leading-relaxed text-black">
                      {audit.aiReview.executiveSummary}
                    </div>

                    {audit.aiReview.architectureObservations.length > 0 ? (
                      <div className="mt-3">
                        <h3 className="mb-1.5 font-mono text-[10px] font-bold uppercase text-[#404040]">
                          Architectural Observations
                        </h3>
                        <ul className="win98-sunken divide-y divide-[#d4d4d4] bg-white text-xs text-black">
                          {audit.aiReview.architectureObservations.map((obs, idx) => (
                            <li key={idx} className="flex items-start gap-2 px-2.5 py-2">
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-[#000080]" />
                              <span className="leading-relaxed">{obs}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </fieldset>
                ) : null}

                {/* Interactive FAT Checklist */}
                {audit.aiReview?.fatChecklist?.length ? (
                  <fieldset className="win98-groupbox rounded-none p-3">
                    <legend className="flex items-center gap-1.5 px-1.5 text-xs font-bold text-black">
                      <ClipboardCheck className="h-3.5 w-3.5 text-[#008000]" />
                      Targeted FAT / Commissioning Test Checklist
                    </legend>

                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-[#404040]">
                        Verify each test step on bench/simulator prior to machine sign-off.
                      </span>
                      <div className="flex items-center gap-2">
                        <div className="win98-sunken h-3.5 w-28 bg-white p-[1px]">
                          <div
                            className="h-full transition-all duration-300"
                            style={{
                              width: `${
                                fatTotal > 0
                                  ? Math.round((fatCheckedCount / fatTotal) * 100)
                                  : 0
                              }%`,
                              backgroundImage:
                                "repeating-linear-gradient(90deg, #000080 0 8px, transparent 8px 10px)",
                            }}
                          />
                        </div>
                        <span className="win98-sunken-gray px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-black">
                          {fatCheckedCount} / {fatTotal} Verified
                        </span>
                      </div>
                    </div>

                    <div className="win98-sunken divide-y divide-[#d4d4d4] bg-white">
                      {audit.aiReview.fatChecklist.map((item, idx) => {
                        const checked = Boolean(checkedFat[idx]);
                        return (
                          <label
                            key={idx}
                            className={`flex cursor-pointer items-start gap-2.5 p-2.5 ${
                              checked ? "bg-[#f0fff0]" : "bg-white hover:bg-[#ffffe1]"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setCheckedFat((prev) => ({
                                  ...prev,
                                  [idx]: !prev[idx],
                                }))
                              }
                              className="mt-0.5 h-3.5 w-3.5 accent-[#000080]"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`text-xs font-bold ${
                                    checked
                                      ? "text-[#404040] line-through"
                                      : "text-black"
                                  }`}
                                >
                                  {item.item}
                                </span>
                                <span
                                  className={`border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                    item.priority === "must-test"
                                      ? "border-[#800000] bg-[#fff0f0] text-[#990000]"
                                      : "border-[#000080] bg-[#eef2ff] text-[#000080]"
                                  }`}
                                >
                                  {item.priority}
                                </span>
                                <span className="border border-[#808080] bg-[#efefef] px-1.5 py-0.5 font-mono text-[10px] text-[#202020]">
                                  {item.routine}
                                </span>
                              </div>
                              <p className="mt-1 text-[11px] leading-relaxed text-[#404040]">
                                {item.rationale}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                ) : null}
              </div>

              {/* Right 4 cols: Domain Scorecard + Telemetry */}
              <div className="space-y-4 lg:col-span-4">
                <fieldset className="win98-groupbox rounded-none p-3">
                  <legend className="px-1.5 text-xs font-bold text-black">
                    Audit Domain Scores
                  </legend>
                  <div className="space-y-3">
                    {(Object.keys(CATEGORY_META) as FindingCategory[]).map((cat) => {
                      const score = audit.categoryScores[cat];
                      const barHex =
                        score >= 85
                          ? "#008000"
                          : score >= 65
                            ? "#000080"
                            : score >= 45
                              ? "#cc6600"
                              : "#cc0000";
                      return (
                        <div key={cat}>
                          <div className="mb-1 flex items-center justify-between text-xs">
                            <span className="font-medium text-black">
                              {CATEGORY_META[cat].label}
                            </span>
                            <span className="font-mono font-bold tabular-nums text-black">
                              {score}%
                            </span>
                          </div>
                          <div className="win98-sunken h-3.5 overflow-hidden bg-white p-[2px]">
                            <div
                              className="h-full transition-all duration-300"
                              style={{
                                width: `${score}%`,
                                backgroundImage: `repeating-linear-gradient(90deg, ${barHex} 0 8px, transparent 8px 10px)`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </fieldset>

                <fieldset className="win98-groupbox rounded-none p-3">
                  <legend className="px-1.5 text-xs font-bold text-black">
                    Parsed PLC Telemetry
                  </legend>
                  <dl className="grid grid-cols-2 gap-2 text-xs">
                    <div className="win98-sunken bg-white p-2">
                      <dt className="text-[10px] font-bold uppercase text-[#404040]">
                        Routines / POUs
                      </dt>
                      <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-black">
                        {audit.project.metrics.totalRoutines}
                      </dd>
                    </div>
                    <div className="win98-sunken bg-white p-2">
                      <dt className="text-[10px] font-bold uppercase text-[#404040]">
                        Lines / Rungs
                      </dt>
                      <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-black">
                        {audit.project.metrics.totalLines}
                        {audit.project.metrics.totalRungs > 0
                          ? ` (${audit.project.metrics.totalRungs}R)`
                          : ""}
                      </dd>
                    </div>
                    <div className="win98-sunken bg-white p-2">
                      <dt className="text-[10px] font-bold uppercase text-[#404040]">
                        Declared Tags
                      </dt>
                      <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-black">
                        {audit.project.metrics.totalTags}
                      </dd>
                    </div>
                    <div className="win98-sunken bg-white p-2">
                      <dt className="text-[10px] font-bold uppercase text-[#404040]">
                        Comment Coverage
                      </dt>
                      <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-black">
                        {audit.project.metrics.commentCoveragePct}%
                      </dd>
                    </div>
                    <div className="win98-sunken bg-white p-2">
                      <dt className="text-[10px] font-bold uppercase text-[#404040]">
                        Undocumented Tags
                      </dt>
                      <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#993300]">
                        {audit.project.metrics.undocumentedTagsCount}
                      </dd>
                    </div>
                    <div className="win98-sunken bg-white p-2">
                      <dt className="text-[10px] font-bold uppercase text-[#404040]">
                        Direct I/O Refs
                      </dt>
                      <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#000080]">
                        {audit.project.metrics.ioPointsCount}
                      </dd>
                    </div>
                  </dl>

                  {audit.project.ioModules.length > 0 ? (
                    <div className="mt-3 border-t border-[#808080] pt-2.5 shadow-[inset_0_1px_0_#ffffff]">
                      <div className="mb-1.5 font-mono text-[10px] font-bold uppercase text-[#404040]">
                        Detected Hardware Modules
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {audit.project.ioModules.map((mod) => (
                          <span
                            key={mod}
                            className="win98-sunken bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-black"
                          >
                            {mod}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </fieldset>
              </div>
            </div>
          ) : null}

          {/* TAB 2: FINDINGS & TRIAGE */}
          {activeTab === "findings" ? (
            <div className="space-y-3">
              {/* Filter Bar in Classic #c0c0c0 */}
              <div className="win98-groupbox flex flex-wrap items-center gap-2 rounded-none p-2.5">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-[#404040]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search rules, tags, routines, findings..."
                    className="win98-input w-full rounded-none py-1 pl-7 pr-2 text-xs text-black"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <Filter className="mr-0.5 h-3.5 w-3.5 text-[#404040]" />
                  {(["all", "critical", "high", "medium", "low"] as const).map(
                    (sev) => {
                      const active = sevFilter === sev;
                      return (
                        <button
                          key={sev}
                          type="button"
                          onClick={() => setSevFilter(sev)}
                          className={`rounded-none px-2.5 py-1 font-mono text-[11px] font-bold uppercase ${
                            active
                              ? "border-2 border-t-[#404040] border-l-[#404040] border-r-white border-b-white bg-[#000080] text-white"
                              : "win98-btn text-black"
                          }`}
                        >
                          {sev}
                        </button>
                      );
                    }
                  )}
                </div>

                <select
                  value={sourceFilter}
                  onChange={(e) =>
                    setSourceFilter(e.target.value as "all" | "static" | "ai")
                  }
                  className="win98-input rounded-none px-2 py-1 text-xs text-black"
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
                  className="win98-input rounded-none px-2 py-1 text-xs text-black"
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
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                {/* Left: Sunken White Listbox */}
                <div className="flex flex-col lg:col-span-5">
                  <div className="mb-1.5 flex items-center justify-between px-0.5 font-mono text-[10px] font-bold text-[#202020]">
                    <span>
                      {filteredFindings.length > 0 && selectedFindingIndex >= 0
                        ? `Finding ${selectedFindingIndex + 1} of ${filteredFindings.length}`
                        : `${filteredFindings.length} Findings`}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#404040]">
                      <kbd className="win98-raised inline-flex items-center px-1 py-0.5 text-[9px] text-black">
                        <ArrowUp className="h-2.5 w-2.5" />
                      </kbd>
                      <kbd className="win98-raised inline-flex items-center px-1 py-0.5 text-[9px] text-black">
                        <ArrowDown className="h-2.5 w-2.5" />
                      </kbd>
                      <span>Navigate</span>
                    </span>
                  </div>

                  <div className="win98-sunken max-h-[680px] overflow-y-auto divide-y divide-[#d4d4d4] bg-white">
                    {filteredFindings.length === 0 ? (
                      <div className="p-8 text-center text-xs text-[#404040]">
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
                            className={`relative block w-full rounded-none py-2.5 pl-3.5 pr-2.5 text-left ${
                              isSelected
                                ? "bg-[#000080] text-white outline-1 outline-dotted outline-[#ffff00] -outline-offset-2"
                                : "bg-white text-black hover:bg-[#e8eef8]"
                            } ${f.status === "dismissed" ? "opacity-60" : ""}`}
                          >
                            <span
                              aria-hidden="true"
                              className={`absolute inset-y-0 left-0 w-1.5 ${
                                f.status === "fixed"
                                  ? "bg-[#008000]"
                                  : SEVERITY_ACCENT[f.severity]
                              }`}
                            />
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <SeverityBadge severity={f.severity} />
                                <span
                                  className={`font-mono text-[11px] font-bold ${
                                    isSelected ? "text-[#ffff99]" : "text-black"
                                  }`}
                                >
                                  {f.ruleId}
                                </span>
                                <span
                                  className={`border px-1 font-mono text-[9px] font-bold uppercase ${
                                    isSelected
                                      ? "border-white/70 bg-white/15 text-white"
                                      : f.source === "ai"
                                        ? "border-[#800080] bg-[#f8ecff] text-[#660066]"
                                        : "border-[#006666] bg-[#e6f7f7] text-[#004d4d]"
                                  }`}
                                >
                                  {f.source === "ai" ? "AI" : "STATIC"}
                                </span>
                              </div>
                              <StatusBadge status={f.status} />
                            </div>
                            <h3
                              className={`mt-1.5 text-xs font-bold leading-snug ${
                                isSelected ? "text-white" : "text-black"
                              }`}
                            >
                              {f.title}
                            </h3>
                            <div
                              className={`mt-1 flex items-center justify-between font-mono text-[10px] ${
                                isSelected ? "text-[#d0e0ff]" : "text-[#404040]"
                              }`}
                            >
                              <span className="truncate">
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

                {/* Right: Detail Inspector */}
                <div className="win98-raised rounded-none p-3 lg:col-span-7">
                  {selectedFinding ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-[#808080] pb-3 shadow-[0_1px_0_#ffffff]">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <SeverityBadge severity={selectedFinding.severity} />
                            <span className="font-mono text-xs font-bold text-[#000080]">
                              {selectedFinding.ruleId}
                            </span>
                            <span className="win98-sunken-gray px-1.5 py-0.5 text-[10px] font-bold text-black">
                              {CATEGORY_META[selectedFinding.category].label}
                            </span>
                            <StatusBadge status={selectedFinding.status} />
                          </div>
                          <h2 className="mt-1.5 text-sm font-bold text-black sm:text-base">
                            {selectedFinding.title}
                          </h2>
                          <p className="mt-1 font-mono text-[11px] text-[#404040]">
                            Routine:{" "}
                            <span className="font-bold text-[#000080]">
                              {selectedFinding.routineName}
                            </span>
                            {selectedFinding.lineNumber
                              ? ` | Line ${selectedFinding.lineNumber}`
                              : ""}
                            {selectedFinding.rungNumber !== undefined
                              ? ` | Rung ${selectedFinding.rungNumber}`
                              : ""}
                            {selectedFinding.symbol
                              ? ` | Symbol: ${selectedFinding.symbol}`
                              : ""}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleJumpToCode(selectedFinding)}
                          className="win98-btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-none px-3 py-1.5 text-xs text-black"
                        >
                          <Code2 className="h-3.5 w-3.5 text-[#000080]" />
                          Inspect in Code
                        </button>
                      </div>

                      {/* Triage Controls */}
                      <div className="win98-sunken-gray flex flex-wrap items-center gap-2 p-2">
                        <span className="font-mono text-[10px] font-bold uppercase text-[#202020]">
                          Triage Status:
                        </span>
                        {(
                          [
                            {
                              status: "confirmed",
                              label: "Confirm Issue",
                              icon: AlertTriangle,
                              activeCls: "bg-[#ffffcc] text-[#664400]",
                            },
                            {
                              status: "fixed",
                              label: "Mark Fixed",
                              icon: CheckCircle2,
                              activeCls: "bg-[#e6ffe6] text-[#006600]",
                            },
                            {
                              status: "dismissed",
                              label: "Dismiss (False Positive)",
                              icon: XCircle,
                              activeCls: "bg-[#dfdfdf] text-[#404040]",
                            },
                          ] as Array<{
                            status: FindingStatus;
                            label: string;
                            icon: typeof CheckCircle2;
                            activeCls: string;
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
                              className={`inline-flex items-center gap-1.5 rounded-none px-2.5 py-1 text-xs font-bold ${
                                active
                                  ? `border-2 border-t-[#404040] border-l-[#404040] border-r-white border-b-white ${btn.activeCls}`
                                  : "win98-btn text-black"
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5" />
                              {btn.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Etched GroupBoxes for Finding Details */}
                      <div className="space-y-2.5 text-xs leading-relaxed">
                        <fieldset className="win98-groupbox rounded-none p-2.5">
                          <legend className="px-1 font-mono text-[10px] font-bold uppercase text-black">
                            Technical Finding
                          </legend>
                          <div className="win98-sunken bg-white p-2.5 text-black">
                            {selectedFinding.description}
                          </div>
                        </fieldset>

                        <fieldset className="win98-groupbox rounded-none p-2.5">
                          <legend className="px-1 font-mono text-[10px] font-bold uppercase text-[#990000]">
                            Plant / Integrator Risk Impact
                          </legend>
                          <div className="border-2 border-t-[#808080] border-l-[#808080] border-r-white border-b-white bg-[#fff0f0] p-2.5 text-[#5c0000]">
                            {selectedFinding.impact}
                          </div>
                        </fieldset>

                        <fieldset className="win98-groupbox rounded-none p-2.5">
                          <legend className="flex items-center gap-1 px-1 font-mono text-[10px] font-bold uppercase text-[#006600]">
                            <Wrench className="h-3 w-3" />
                            Recommended Remediation (~
                            {selectedFinding.estimatedFixMinutes} min)
                          </legend>
                          <div className="border-2 border-t-[#808080] border-l-[#808080] border-r-white border-b-white bg-[#f0fff0] p-2.5 text-[#003d00]">
                            <p>{selectedFinding.recommendation}</p>
                            {selectedFinding.standardRef ? (
                              <p className="mt-1.5 border-t border-[#b8ddb8] pt-1 font-mono text-[10px] font-bold text-[#005500]">
                                Reference: {selectedFinding.standardRef}
                              </p>
                            ) : null}
                          </div>
                        </fieldset>
                      </div>

                      {/* Offending Code Snippet */}
                      {selectedFinding.codeSnippet ? (
                        <fieldset className="win98-groupbox rounded-none p-2.5">
                          <legend className="px-1 font-mono text-[10px] font-bold uppercase text-[#990000]">
                            Detected Logic Snippet
                          </legend>
                          <pre className="win98-sunken overflow-x-auto border-l-4 border-l-[#cc0000] bg-white p-2.5 font-mono text-xs text-black">
                            {renderPlcBlock(selectedFinding.codeSnippet)}
                          </pre>
                        </fieldset>
                      ) : null}

                      {/* Suggested Remediation Code */}
                      {selectedFinding.suggestedFixCode ? (
                        <fieldset className="win98-groupbox rounded-none p-2.5">
                          <legend className="px-1 font-mono text-[10px] font-bold uppercase text-[#006600]">
                            Suggested PLC Refactor
                          </legend>
                          <div className="mb-1.5 flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy(
                                  selectedFinding.id,
                                  selectedFinding.suggestedFixCode!
                                )
                              }
                              className="win98-btn inline-flex items-center gap-1 rounded-none px-2 py-0.5 font-mono text-[10px] font-bold text-black"
                            >
                              {copiedId === selectedFinding.id ? (
                                <>
                                  <Check className="h-3 w-3 text-[#008000]" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" /> Copy Fix
                                </>
                              )}
                            </button>
                          </div>
                          <pre className="win98-sunken overflow-x-auto border-l-4 border-l-[#008000] bg-white p-2.5 font-mono text-xs text-black">
                            {renderPlcBlock(selectedFinding.suggestedFixCode)}
                          </pre>
                        </fieldset>
                      ) : null}

                      {/* Auditor Notes */}
                      <fieldset className="win98-groupbox rounded-none p-2.5">
                        <legend className="px-1 font-mono text-[10px] font-bold uppercase text-black">
                          Lead Auditor Notes (Included in Client PDF Report)
                        </legend>
                        <textarea
                          rows={2}
                          value={selectedFinding.auditorNotes || ""}
                          onChange={(e) =>
                            onUpdateFinding(selectedFinding.id, {
                              auditorNotes: e.target.value,
                            })
                          }
                          placeholder="Add specific guidance, schematic page refs, or FAT sign-off comments for the system integrator..."
                          className="win98-input w-full rounded-none p-2 text-xs text-black"
                        />
                      </fieldset>
                    </div>
                  ) : (
                    <div className="win98-sunken bg-white p-8 text-center text-xs text-[#404040]">
                      Select a finding to inspect remediation details.
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {/* TAB 3: SOURCE CODE & TAG INSPECTOR (RSLogix 500 / STEP 7 Classic) */}
          {activeTab === "code" ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCodeSubView("code")}
                    className={`inline-flex items-center gap-1.5 rounded-none px-3 py-1.5 text-xs font-bold ${
                      codeSubView === "code"
                        ? "border-2 border-t-[#404040] border-l-[#404040] border-r-white border-b-white bg-[#000080] text-white"
                        : "win98-btn text-black"
                    }`}
                  >
                    <Code2 className="h-3.5 w-3.5" /> Routines / POUs (
                    {audit.project.routines.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCodeSubView("tags")}
                    className={`inline-flex items-center gap-1.5 rounded-none px-3 py-1.5 text-xs font-bold ${
                      codeSubView === "tags"
                        ? "border-2 border-t-[#404040] border-l-[#404040] border-r-white border-b-white bg-[#000080] text-white"
                        : "win98-btn text-black"
                    }`}
                  >
                    <Database className="h-3.5 w-3.5" /> Tag Cross-Reference (
                    {audit.project.tags.length})
                  </button>
                </div>
                <span className="win98-sunken-gray px-2.5 py-1 font-mono text-xs text-black">
                  Source: {audit.project.fileName}
                </span>
              </div>

              {codeSubView === "code" ? (
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                  {/* Left: Program Tree Listbox */}
                  <div className="win98-raised flex flex-col rounded-none lg:col-span-3">
                    <div className="win98-titlebar px-2 py-1 text-[11px] font-bold">
                      Program Tree
                    </div>
                    <div className="p-2">
                      <div className="win98-sunken max-h-[600px] overflow-y-auto divide-y divide-[#e0e0e0] bg-white">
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
                              className={`flex w-full items-center justify-between gap-2 rounded-none px-2 py-1.5 text-left text-xs ${
                                active
                                  ? "bg-[#000080] text-white"
                                  : "bg-white text-black hover:bg-[#e8eef8]"
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="truncate font-mono font-bold">
                                  {r.name}
                                </div>
                                <div
                                  className={`font-mono text-[10px] ${
                                    active ? "text-[#d0e0ff]" : "text-[#404040]"
                                  }`}
                                >
                                  {r.blockType} | {r.language} | {r.lines.length}L
                                </div>
                              </div>
                              {defectCount > 0 ? (
                                <span className="shrink-0 border border-black bg-[#cc0000] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                  {defectCount}
                                </span>
                              ) : (
                                <CheckCircle2
                                  className={`h-3.5 w-3.5 shrink-0 ${
                                    active ? "text-[#80ff80]" : "text-[#008000]"
                                  }`}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Right: RSLogix 500 / STEP 7 Classic Light-Mode Code Editor */}
                  <div className="win98-raised flex min-w-0 flex-col rounded-none lg:col-span-9">
                    {activeRoutine ? (
                      <>
                        <div className="win98-titlebar flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-[11px]">
                          <div className="flex flex-wrap items-center gap-2 font-mono">
                            <span className="font-bold">
                              {activeRoutine.program} / {activeRoutine.name}
                            </span>
                            <span className="border border-white/60 bg-white/15 px-1.5 py-0 text-[10px] font-bold uppercase text-white">
                              {activeRoutine.language}
                            </span>
                            {highlightedLine !== null ? (
                              <span className="border border-black bg-[#ffff99] px-1.5 py-0 text-[10px] font-bold text-black">
                                Line {highlightedLine}
                              </span>
                            ) : null}
                          </div>
                          <span className="font-mono text-[10px] text-[#dce6ff]">
                            Complexity: {activeRoutine.complexity} | Comments:{" "}
                            {activeRoutine.commentLineCount}/{activeRoutine.codeLineCount}
                          </span>
                        </div>

                        {/* Editor Toolbar Strip + Light-Mode Syntax Legend */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#808080] bg-[#c0c0c0] px-2.5 py-1.5 text-[11px]">
                          <div className="flex flex-wrap items-center gap-2.5 font-mono text-[10px]">
                            <span className="font-bold text-[#000080]">Mnemonic</span>
                            <span className="font-bold text-[#0000cc]">IEC/SCL</span>
                            <span className="font-bold text-[#993300]">Hw I/O</span>
                            <span className="font-semibold text-[#800080]">Literal</span>
                            <span className="italic text-[#008000]">Comment</span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                `routine-${activeRoutine.id}`,
                                activeRoutine.lines.map((l) => l.text).join("\n")
                              )
                            }
                            className="win98-btn inline-flex items-center gap-1 rounded-none px-2.5 py-0.5 font-mono text-[10px] font-bold text-black"
                          >
                            {copiedId === `routine-${activeRoutine.id}` ? (
                              <>
                                <Check className="h-3 w-3 text-[#008000]" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" /> Copy Routine
                              </>
                            )}
                          </button>
                        </div>

                        {/* Sunken White Code Canvas — Clean Wrapped Diagnostic Rows */}
                        <div className="p-2">
                          <div className="win98-sunken max-h-[600px] overflow-y-auto overflow-x-hidden bg-white font-mono text-xs leading-5">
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
                                  className="w-full"
                                >
                                  <div
                                    onClick={() => setHighlightedLine(line.lineNumber)}
                                    className={`flex w-full min-w-0 cursor-pointer items-stretch border-b border-[#f0f0f0] ${
                                      isHighlighted
                                        ? "bg-[#ffff99]"
                                        : hasCritical
                                          ? "bg-[#fff0f0]"
                                          : hasIssue
                                            ? "bg-[#fff8e6]"
                                            : "bg-white hover:bg-[#f2f6ff]"
                                    }`}
                                  >
                                    <span
                                      className={`w-11 shrink-0 select-none border-r border-[#808080] px-2 py-0.5 text-right tabular-nums ${
                                        isHighlighted
                                          ? "bg-[#ffff66] font-bold text-[#000080]"
                                          : hasCritical
                                            ? "bg-[#f8d0d0] font-bold text-[#990000]"
                                            : "bg-[#dfdfdf] text-[#404040]"
                                      }`}
                                    >
                                      {line.lineNumber}
                                    </span>
                                    <span className="min-w-0 flex-1 whitespace-pre-wrap break-words px-2.5 py-0.5 text-black">
                                      {highlightPlcLine(line.text)}
                                    </span>
                                  </div>

                                  {/* Cleanly Wrapped Inline Diagnostic Alert Rows — NEVER clips right edge */}
                                  {lineFindings.map((lf) => (
                                    <div
                                      key={lf.id}
                                      className="mx-2 my-1 flex flex-wrap items-center justify-between gap-2 whitespace-normal border border-[#990000] bg-[#ffffe1] px-2.5 py-1.5 font-sans text-[11px] text-black shadow-[1px_1px_0_rgba(0,0,0,0.25)]"
                                    >
                                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                                        <SeverityBadge severity={lf.severity} />
                                        <span className="break-words font-bold text-black">
                                          <span className="font-mono text-[#990000]">
                                            {lf.ruleId}:
                                          </span>{" "}
                                          {lf.title}
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedFindingId(lf.id);
                                          setActiveTab("findings");
                                        }}
                                        className="win98-btn shrink-0 rounded-none px-2.5 py-0.5 font-sans text-[11px] font-bold text-[#000080]"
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
                /* Tag Cross-Reference Database — Classic Win98 Spreadsheet */
                <div className="win98-raised rounded-none">
                  <div className="win98-titlebar flex items-center justify-between px-2 py-1 text-[11px]">
                    <span className="font-bold">
                      Tag Cross-Reference Database ({audit.project.tags.length} Tags)
                    </span>
                    <span className="font-mono text-[10px] text-[#dce6ff]">
                      Showing {filteredTags.length} of {audit.project.tags.length}
                    </span>
                  </div>
                  <div className="p-2.5">
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="relative w-full max-w-sm">
                        <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-[#404040]" />
                        <input
                          type="text"
                          value={tagSearch}
                          onChange={(e) => setTagSearch(e.target.value)}
                          placeholder="Filter tags by name, data type, scope..."
                          className="win98-input w-full rounded-none py-1 pl-7 pr-2 text-xs text-black"
                        />
                      </div>
                      <div className="win98-sunken-gray px-2 py-1 font-mono text-[11px] tabular-nums text-black">
                        {filteredTags.length} / {audit.project.tags.length} tags displayed
                      </div>
                    </div>

                    <div className="win98-sunken max-h-[540px] overflow-auto bg-white">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="sticky top-0 z-10">
                          <tr>
                            <th className="border-b border-r border-[#808080] bg-[#c0c0c0] px-2.5 py-1.5 font-sans text-[11px] font-bold text-black shadow-[inset_1px_1px_0_#ffffff]">
                              Tag Name
                            </th>
                            <th className="border-b border-r border-[#808080] bg-[#c0c0c0] px-2.5 py-1.5 font-sans text-[11px] font-bold text-black shadow-[inset_1px_1px_0_#ffffff]">
                              Data Type
                            </th>
                            <th className="border-b border-r border-[#808080] bg-[#c0c0c0] px-2.5 py-1.5 font-sans text-[11px] font-bold text-black shadow-[inset_1px_1px_0_#ffffff]">
                              Scope / Dir
                            </th>
                            <th className="border-b border-r border-[#808080] bg-[#c0c0c0] px-2.5 py-1.5 font-sans text-[11px] font-bold text-black shadow-[inset_1px_1px_0_#ffffff]">
                              R / W
                            </th>
                            <th className="border-b border-[#808080] bg-[#c0c0c0] px-2.5 py-1.5 font-sans text-[11px] font-bold text-black shadow-[inset_1px_1px_0_#ffffff]">
                              Description &amp; Hygiene
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#d4d4d4]">
                          {filteredTags.map((t, idx) => (
                            <tr
                              key={`${t.scope}-${t.name}-${idx}`}
                              className={
                                idx % 2 === 0
                                  ? "bg-white hover:bg-[#e8eef8]"
                                  : "bg-[#f7f7f7] hover:bg-[#e8eef8]"
                              }
                            >
                              <td className="border-r border-[#e0e0e0] px-2.5 py-1.5 font-mono font-bold text-black">
                                {t.name}
                                {t.isSafety ? (
                                  <span className="ml-1.5 border border-[#800000] bg-[#cc0000] px-1 py-0 text-[9px] font-bold text-white">
                                    SAFETY
                                  </span>
                                ) : null}
                              </td>
                              <td className="border-r border-[#e0e0e0] px-2.5 py-1.5 font-mono font-semibold text-[#000080]">
                                {t.dataType}
                              </td>
                              <td className="border-r border-[#e0e0e0] px-2.5 py-1.5 font-mono text-[#202020]">
                                {t.scope}{" "}
                                {t.direction ? (
                                  <span className="text-[#404040]">({t.direction})</span>
                                ) : null}
                              </td>
                              <td className="border-r border-[#e0e0e0] px-2.5 py-1.5 font-mono tabular-nums">
                                <span className="text-black">{t.readCount}R</span>{" "}
                                <span className="text-[#808080]">/</span>{" "}
                                <span
                                  className={
                                    t.writeCount > 1
                                      ? "bg-[#fff0f0] px-1 font-bold text-[#cc0000]"
                                      : "text-black"
                                  }
                                >
                                  {t.writeCount}W
                                </span>
                                {t.usageCount === 0 ? (
                                  <span className="ml-1.5 border border-[#808080] bg-[#dfdfdf] px-1 text-[9px] font-bold text-[#404040]">
                                    UNUSED
                                  </span>
                                ) : null}
                              </td>
                              <td className="px-2.5 py-1.5 text-black">
                                {t.description || (
                                  <span className="italic text-[#993300]">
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
                </div>
              )}
            </div>
          ) : null}

          {/* TAB 4: AI CONTROLS COPILOT — Classic Win98 Chat / Terminal Pane */}
          {activeTab === "copilot" ? (
            <div className="win98-raised flex flex-col rounded-none">
              <div className="win98-titlebar flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-[11px]">
                <div className="flex items-center gap-1.5 font-bold">
                  <Bot className="h-3.5 w-3.5 text-[#ffff80]" />
                  <span>
                    AI Controls Engineer Copilot — {audit.project.projectName}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-[#dce6ff]">
                  POST /api/v1/ask
                </span>
              </div>

              {/* Copilot Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#808080] bg-[#c0c0c0] px-3 py-2 text-xs">
                <span className="text-[#202020]">
                  Grounded in{" "}
                  <strong className="font-bold text-black">
                    {audit.project.projectName}
                  </strong>
                  &apos;s routines, tags &amp; audit findings
                </span>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="win98-btn rounded-none px-2.5 py-1 font-mono text-[11px] font-bold text-black"
                >
                  {aiConfig.provider} | {aiConfig.model}
                </button>
              </div>

              {/* Sunken White Transcript Well */}
              <div className="p-2.5">
                <div className="win98-sunken min-h-[360px] max-h-[540px] space-y-3 overflow-y-auto bg-white p-3.5">
                  {copilotMessages.length === 0 ? (
                    <div className="space-y-3">
                      <div className="win98-tooltip p-2.5 text-xs text-black">
                        Ask for refactored Ladder mnemonics, Siemens SCL fixes, PackML
                        state diagrams, or client-ready remediation explanations:
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {quickPrompts.map((p, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => void handleAskCopilot(p)}
                            className="win98-btn flex flex-col items-start rounded-none p-3 text-left text-xs leading-relaxed text-black"
                          >
                            <span className="mb-1 block font-mono text-[10px] font-bold uppercase text-[#000080]">
                              Quick Prompt 0{idx + 1}
                            </span>
                            <span>{p}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    copilotMessages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`flex ${
                          m.role === "user" ? "justify-end" : "justify-start"
                        }`}
                      >
                        {m.role === "user" ? (
                          <div className="max-w-[82%] border-2 border-t-[#3366cc] border-l-[#3366cc] border-r-black border-b-black bg-[#000080] px-3.5 py-2.5 text-xs leading-relaxed text-white shadow-[2px_2px_0_#808080]">
                            <div className="mb-1 font-mono text-[9px] font-bold uppercase text-[#ffff99]">
                              Controls Engineer
                            </div>
                            <p className="whitespace-pre-wrap">{m.text}</p>
                          </div>
                        ) : (
                          <div className="win98-raised max-w-[90%] rounded-none p-2.5 text-xs leading-relaxed text-black">
                            <div className="mb-2 flex items-center justify-between gap-3 border-b border-[#808080] pb-1 shadow-[0_1px_0_#ffffff]">
                              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-[#000080]">
                                <Sparkles className="h-3 w-3" />
                                ScanGuard Controls Copilot
                              </span>
                              {m.mode ? (
                                <span className="win98-sunken-gray px-1.5 py-0 font-mono text-[9px] font-bold uppercase text-black">
                                  {m.mode}
                                </span>
                              ) : null}
                            </div>

                            {!m.text ? (
                              <div className="flex items-center gap-2 py-1 font-mono text-[11px] text-[#404040]">
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#000080]" />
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
                                        className="my-2 border border-[#808080] bg-[#c0c0c0] p-1"
                                      >
                                        <div className="mb-1 flex items-center justify-between px-1">
                                          <span className="font-mono text-[10px] font-bold uppercase text-[#000080]">
                                            {seg.lang || "PLC"}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleCopy(copyKey, seg.content)
                                            }
                                            className="win98-btn inline-flex items-center gap-1 rounded-none px-2 py-0.5 font-mono text-[10px] font-bold text-black"
                                          >
                                            {isCopied ? (
                                              <>
                                                <Check className="h-3 w-3 text-[#008000]" />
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
                                        <pre className="win98-sunken overflow-x-auto bg-white p-2.5 font-mono text-[11px] leading-5 text-black">
                                          {renderPlcBlock(seg.content)}
                                        </pre>
                                      </div>
                                    );
                                  }

                                  const trimmed = seg.content.trim();
                                  if (!trimmed) return null;
                                  return (
                                    <Fragment key={segIdx}>
                                      <div className="whitespace-pre-wrap leading-relaxed text-black">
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
              </div>

              {/* Input Command Line */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAskCopilot();
                }}
                className="flex items-center gap-2 border-t border-[#808080] bg-[#c0c0c0] p-2.5 shadow-[inset_0_1px_0_#ffffff]"
              >
                <input
                  type="text"
                  value={copilotInput}
                  onChange={(e) => setCopilotInput(e.target.value)}
                  placeholder={`Ask about ${audit.project.projectName} routines, tags, or findings...`}
                  className="win98-input flex-1 rounded-none px-2.5 py-1.5 text-xs text-black"
                />
                <button
                  type="submit"
                  disabled={copilotStreaming || !copilotInput.trim()}
                  className="win98-btn-primary inline-flex items-center gap-1.5 rounded-none px-4 py-1.5 text-xs text-black"
                >
                  {copilotStreaming ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#000080]" />
                  ) : (
                    <Send className="h-3.5 w-3.5 text-[#000080]" />
                  )}
                  Send
                </button>
              </form>
            </div>
          ) : null}
        </div>
      </div>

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
