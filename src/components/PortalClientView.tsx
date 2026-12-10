"use client";

import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  FileText,
  Filter,
  Loader2,
  Lock,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import {
  CATEGORY_META,
  ScoreRing,
  SeverityBadge,
  StatusBadge,
  VerdictBadge,
} from "./ui-helpers";
import { computeAuditScores } from "@/lib/plc/analyzer";
import {
  DEFAULT_BRANDING,
  type AuditFinding,
  type AuditRecord,
  type FindingCategory,
  type FindingSeverity,
  type FindingStatus,
} from "@/lib/plc/types";

interface PortalClientViewProps {
  token: string;
}

interface SharePayload {
  audit: AuditRecord;
  allowStatusUpdates: boolean;
  expiresAt: string | null;
  integratorEmail: string | null;
}

type PortalLoadError =
  | { kind: "not_found"; message: string }
  | { kind: "expired"; message: string; expiresAt?: string | null }
  | { kind: "error"; message: string };

const SEVERITY_ACCENT: Record<FindingSeverity, string> = {
  critical: "bg-red-500",
  high: "bg-orange-500",
  medium: "bg-amber-400",
  low: "bg-sky-400",
  info: "bg-zinc-500",
};

const PLC_TOKEN_REGEX =
  /(\/\/.*$|\(\*(?:[\s\S]*?\*\)|[\s\S]*$)|\/\*[\s\S]*?(?:\*\/|$))|('[^']*'|"[^"]*")|(\b(?:Local|[A-Za-z_]\w*):\d+:[ICO](?:\.[A-Za-z0-9_\[\]]+)*|%[IQMiqm][XBWDLxbwdl]?\d+(?:\.\d+)?(?::[Pp])?(?!\w))|(\b(?:T|TIME|LTIME)#[\w.]+|\b(?:16|8|2)#[0-9A-Fa-f_]+\b)|(\b(?:XIC|XIO|OTE|OTL|OTU|TON|TOF|RTO|JSR|ONS|OSR|OSF|MAM|MSO|MAJ|MAS|MSF|JMP|LBL|SSV|GSV|AFI|NOP|MOV|COP|CPS|ADD|SUB|MUL|DIV|EQU|NEQ|LES|LEQ|GRT|GEQ|LIM|CTU|CTD|RES|BST|NXB|BND|SBR|RET|MSG|PID|PIDE)\b)|(\b(?:END_FUNCTION_BLOCK|FUNCTION_BLOCK|END_PROGRAM|PROGRAM|END_FUNCTION|FUNCTION|VAR_INPUT|VAR_OUTPUT|VAR_IN_OUT|VAR_TEMP|VAR_GLOBAL|VAR_STAT|VAR_EXTERNAL|END_VAR|VAR|END_IF|ELSIF|IF|THEN|ELSE|END_CASE|CASE|OF|END_WHILE|WHILE|DO|END_REPEAT|REPEAT|UNTIL|END_FOR|FOR|TO|BY|END_STRUCT|STRUCT|END_TYPE|TYPE|END_REGION|REGION|BEGIN|RETURN|EXIT|AND|OR|XOR|NOT|MOD|CONSTANT|RETAIN|PERSISTENT)\b)|(\b(?:TRUE|FALSE)\b)|(\b(?:BOOL|Bool|SINT|SInt|INT|Int|DINT|DInt|LINT|LInt|USINT|USInt|UINT|UInt|UDINT|UDInt|ULINT|ULInt|REAL|Real|LREAL|LReal|BYTE|Byte|WORD|Word|DWORD|DWord|LWORD|LWord|TIME|Time|TON_TIME|STRING|String|WSTRING|ARRAY)\b)|(\b\d+(?:\.\d+)?\b)/g;

function renderHighlightedPlc(code: string): ReactNode {
  return code.split("\n").map((line, lineIdx) => {
    const nodes: ReactNode[] = [];
    let lastIndex = 0;
    let tokIdx = 0;
    for (const match of line.matchAll(PLC_TOKEN_REGEX)) {
      const start = match.index ?? 0;
      if (start > lastIndex) nodes.push(line.slice(lastIndex, start));
      let cls = "";
      if (match[1]) cls = "italic text-emerald-400/75";
      else if (match[2]) cls = "text-lime-300/90";
      else if (match[3])
        cls = "rounded bg-cyan-500/12 px-0.5 font-semibold text-cyan-300";
      else if (match[4]) cls = "font-medium text-orange-300";
      else if (match[5]) cls = "font-semibold text-amber-300";
      else if (match[6]) cls = "font-semibold text-violet-300";
      else if (match[7]) cls = "font-semibold text-fuchsia-300";
      else if (match[8]) cls = "text-sky-300";
      else if (match[9]) cls = "text-orange-300";
      nodes.push(
        <span key={tokIdx++} className={cls}>
          {match[0]}
        </span>
      );
      lastIndex = start + match[0].length;
    }
    if (lastIndex < line.length) nodes.push(line.slice(lastIndex));
    return (
      <div key={lineIdx} className="leading-5">
        {nodes.length > 0 ? nodes : " "}
      </div>
    );
  });
}

export function PortalClientView({ token }: PortalClientViewProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<PortalLoadError | null>(null);
  const [audit, setAudit] = useState<AuditRecord | null>(null);
  const [allowStatusUpdates, setAllowStatusUpdates] = useState(false);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [integratorEmail, setIntegratorEmail] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"interactive" | "pdf">("interactive");
  const [searchQuery, setSearchQuery] = useState("");
  const [sevFilter, setSevFilter] = useState<FindingSeverity | "all">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "fixed">("all");
  const [checkedFat, setCheckedFat] = useState<Record<number, boolean>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingFindingIds, setSavingFindingIds] = useState<Record<string, boolean>>({});
  const [savedFindingIds, setSavedFindingIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const fetchSharedAudit = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/v1/share/${encodeURIComponent(token)}`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 404) {
        setLoadError({
          kind: "not_found",
          message:
            data?.error ||
            "This client portal link is invalid, mistyped, or has been revoked by the auditor.",
        });
        return;
      }

      if (res.status === 410) {
        setLoadError({
          kind: "expired",
          message:
            data?.error ||
            "This client portal share link has expired. Ask your controls auditor to generate a fresh link.",
          expiresAt: typeof data?.expiresAt === "string" ? data.expiresAt : null,
        });
        return;
      }

      if (!res.ok || !data?.audit) {
        setLoadError({
          kind: "error",
          message:
            data?.error || `Failed to load shared audit report (HTTP ${res.status}).`,
        });
        return;
      }

      const payload = data as SharePayload;
      setAudit(payload.audit);
      setAllowStatusUpdates(Boolean(payload.allowStatusUpdates));
      setExpiresAt(payload.expiresAt ?? null);
      setIntegratorEmail(payload.integratorEmail ?? null);

      const initialNotes: Record<string, string> = {};
      for (const f of payload.audit.findings) {
        initialNotes[f.id] = f.auditorNotes || "";
      }
      setNoteDrafts(initialNotes);
    } catch (err) {
      setLoadError({
        kind: "error",
        message:
          err instanceof Error
            ? err.message
            : "Network error while loading the client portal.",
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchSharedAudit();
  }, [fetchSharedAudit]);

  const branding = useMemo(
    () => ({
      ...DEFAULT_BRANDING,
      ...(audit?.branding || {}),
    }),
    [audit]
  );

  const reportableFindings = useMemo(
    () => (audit ? audit.findings.filter((f) => f.status !== "dismissed") : []),
    [audit]
  );

  const filteredFindings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reportableFindings.filter((f) => {
      if (sevFilter !== "all" && f.severity !== sevFilter) return false;
      if (statusFilter === "active" && f.status === "fixed") return false;
      if (statusFilter === "fixed" && f.status !== "fixed") return false;
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.ruleId.toLowerCase().includes(q) ||
        f.routineName.toLowerCase().includes(q) ||
        (f.symbol || "").toLowerCase().includes(q)
      );
    });
  }, [reportableFindings, searchQuery, sevFilter, statusFilter]);

  const severityCounts = useMemo(() => {
    const counts = { critical: 0, high: 0, medium: 0, low: 0, fixed: 0 };
    for (const f of reportableFindings) {
      if (f.status === "fixed") {
        counts.fixed++;
        continue;
      }
      if (f.severity in counts) {
        counts[f.severity as keyof typeof counts]++;
      }
    }
    return counts;
  }, [reportableFindings]);

  const totalReportable = reportableFindings.length;
  const fixedCount = severityCounts.fixed;
  const openCount = Math.max(0, totalReportable - fixedCount);
  const remediationPct =
    totalReportable > 0 ? Math.round((fixedCount / totalReportable) * 100) : 100;

  const remainingFixHours = useMemo(() => {
    const mins = reportableFindings
      .filter((f) => f.status !== "fixed")
      .reduce((acc, f) => acc + f.estimatedFixMinutes, 0);
    return Math.round((mins / 60) * 10) / 10;
  }, [reportableFindings]);

  const handleCopyFix = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handlePatchFinding = async (
    finding: AuditFinding,
    patch: { status?: FindingStatus; auditorNotes?: string }
  ) => {
    if (!audit || !allowStatusUpdates) return;

    setMutationError(null);
    const previousAudit = audit;

    // Optimistic update + immediate score recalculation
    const optimisticFindings = audit.findings.map((f) =>
      f.id === finding.id
        ? {
            ...f,
            ...(patch.status !== undefined ? { status: patch.status } : {}),
            ...(patch.auditorNotes !== undefined
              ? { auditorNotes: patch.auditorNotes }
              : {}),
          }
        : f
    );
    const recomputed = computeAuditScores(optimisticFindings);
    const optimisticAudit: AuditRecord = {
      ...audit,
      updatedAt: new Date().toISOString(),
      findings: optimisticFindings,
      healthScore: recomputed.healthScore,
      grade: recomputed.grade,
      categoryScores: recomputed.categoryScores,
    };
    setAudit(optimisticAudit);
    setSavingFindingIds((prev) => ({ ...prev, [finding.id]: true }));

    try {
      const res = await fetch(`/api/v1/share/${encodeURIComponent(token)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          findingId: finding.id,
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          ...(patch.auditorNotes !== undefined
            ? { auditorNotes: patch.auditorNotes }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.audit) {
        throw new Error(
          data?.error || `Failed to save finding update (HTTP ${res.status})`
        );
      }
      const serverAudit = data.audit as AuditRecord;
      setAudit(serverAudit);
      const updatedFinding = serverAudit.findings.find((f) => f.id === finding.id);
      if (updatedFinding) {
        setNoteDrafts((prev) => ({
          ...prev,
          [finding.id]: updatedFinding.auditorNotes || "",
        }));
      }
      setSavedFindingIds((prev) => ({ ...prev, [finding.id]: true }));
      setTimeout(() => {
        setSavedFindingIds((prev) => {
          const next = { ...prev };
          delete next[finding.id];
          return next;
        });
      }, 2000);
    } catch (err) {
      setAudit(previousAudit);
      setMutationError(
        err instanceof Error
          ? err.message
          : "Could not save finding update. Please retry."
      );
    } finally {
      setSavingFindingIds((prev) => {
        const next = { ...prev };
        delete next[finding.id];
        return next;
      });
    }
  };

  const handlePrintPdf = () => {
    if (viewMode !== "pdf") {
      setViewMode("pdf");
      setTimeout(() => window.print(), 120);
    } else {
      window.print();
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#07090e] bg-industrial-grid px-4 text-zinc-100">
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/[0.08] bg-zinc-900/70 px-8 py-10 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_24px_60px_-20px_rgba(0,0,0,0.85)] backdrop-blur-md">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-400">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <h1 className="text-sm font-semibold text-zinc-100">
            Loading Client Audit Portal
          </h1>
          <p className="max-w-xs text-xs text-zinc-400">
            Validating share token and loading PLC findings, health scorecard, and FAT
            checklist...
          </p>
        </div>
      </div>
    );
  }

  if (loadError || !audit) {
    const isExpired = loadError?.kind === "expired";
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#07090e] bg-industrial-grid px-4 text-zinc-100">
        <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-zinc-900/75 p-7 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_24px_60px_-20px_rgba(0,0,0,0.85)] backdrop-blur-md">
          <div
            className={`mx-auto flex h-12 w-12 items-center justify-center rounded-xl border ${
              isExpired
                ? "border-amber-500/40 bg-amber-500/15 text-amber-400"
                : "border-red-500/40 bg-red-500/15 text-red-400"
            }`}
          >
            {isExpired ? (
              <CalendarClock className="h-6 w-6" />
            ) : (
              <AlertTriangle className="h-6 w-6" />
            )}
          </div>
          <h1 className="mt-4 text-lg font-bold text-zinc-50">
            {isExpired
              ? "Client Portal Link Expired"
              : loadError?.kind === "not_found"
                ? "Audit Portal Link Not Found"
                : "Unable to Open Audit Portal"}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-zinc-400">
            {loadError?.message ||
              "We could not locate an active PLC audit for this token."}
          </p>
          {loadError?.kind === "expired" && loadError.expiresAt ? (
            <p className="mt-2 font-mono text-[11px] text-amber-300/90">
              Expired on {new Date(loadError.expiresAt).toLocaleString()}
            </p>
          ) : null}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            {loadError?.kind === "error" ? (
              <button
                type="button"
                onClick={() => void fetchSharedAudit()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </button>
            ) : null}
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
              Open ScanGuard PLC
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#07090e] bg-industrial-grid text-zinc-100">
      {/* Modern Top Firm Banner (hidden when printing) */}
      <header className="no-print sticky top-0 z-30 border-b border-white/[0.08] bg-zinc-950/85 backdrop-blur-xl">
        <div
          aria-hidden="true"
          className="h-[2px] w-full bg-gradient-to-r from-amber-500 via-cyan-400 to-emerald-400 opacity-85"
        />
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-gradient-to-br from-amber-500/25 to-amber-600/10 text-amber-400 shadow-[inset_0_1px_0_rgba(251,191,36,0.3)]">
              <ShieldCheck className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-zinc-50">
                  {branding.companyName}
                </span>
                <span className="rounded-full border border-cyan-500/35 bg-cyan-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                  Client Portal
                </span>
                {allowStatusUpdates ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Live Remediation
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                    <Lock className="h-2.5 w-2.5" /> Read-Only
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-zinc-400">
                <span className="text-zinc-300">{branding.auditorName}</span>
                {integratorEmail ? (
                  <>
                    <span className="text-zinc-600">•</span>
                    <span>Shared with {integratorEmail}</span>
                  </>
                ) : null}
                {expiresAt ? (
                  <>
                    <span className="text-zinc-600">•</span>
                    <span>
                      Expires {new Date(expiresAt).toLocaleDateString()}
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          {/* View Mode Toggle + Print PDF */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-white/[0.08] bg-zinc-900/90 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("interactive")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === "interactive"
                    ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/35"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Interactive
              </button>
              <button
                type="button"
                onClick={() => setViewMode("pdf")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === "pdf"
                    ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/35"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                PDF View
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-amber-400 to-amber-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 shadow-[0_8px_20px_-8px_rgba(245,158,11,0.55)] transition hover:from-amber-300 hover:to-amber-400"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
          </div>
        </div>
      </header>

      {viewMode === "pdf" ? (
        /* PRINT / WHITE-LABEL PDF VIEW */
        <main className="mx-auto max-w-5xl p-4 sm:p-6">
          <article className="print-only-container rounded-2xl border border-zinc-200 bg-white p-8 text-slate-900 shadow-2xl sm:p-12">
            <header className="flex flex-col justify-between gap-4 border-b-2 border-slate-900 pb-6 sm:flex-row sm:items-end">
              <div>
                <div className="flex items-center gap-2 text-amber-600">
                  <ShieldCheck className="h-6 w-6" />
                  <span className="font-mono text-xs font-bold uppercase tracking-widest">
                    Independent PLC Code Audit Deliverable
                  </span>
                </div>
                <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-950">
                  {branding.companyName}
                </h1>
                <p className="text-xs text-slate-600">{branding.tagline}</p>
              </div>
              <div className="text-left text-xs text-slate-600 sm:text-right">
                <div className="font-semibold text-slate-900">
                  {branding.auditorName}
                </div>
                <div>{branding.auditorCredentials}</div>
                <div>{branding.contactEmail}</div>
                <div className="font-mono text-[11px] text-slate-500">
                  Report ID: {audit.id}
                </div>
              </div>
            </header>

            <section className="mt-6 grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-4">
              <div>
                <div className="font-mono text-[10px] uppercase text-slate-500">
                  System Integrator
                </div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {audit.integratorName}
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-slate-500">
                  End-User Plant
                </div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {audit.clientName}
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-slate-500">
                  Project / Machine
                </div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {audit.projectCode} • {audit.machineType}
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-slate-500">
                  PLC Platform &amp; Updated
                </div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {audit.project.platformLabel} •{" "}
                  {new Date(audit.updatedAt || audit.createdAt).toLocaleDateString()}
                </div>
              </div>
            </section>

            <section className="print-break-avoid mt-8 grid grid-cols-1 gap-6 sm:grid-cols-12">
              <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-950 p-5 text-center text-white sm:col-span-4">
                <div className="font-mono text-[10px] uppercase tracking-widest text-slate-400">
                  Overall Code Health
                </div>
                <div className="mt-2 font-mono text-5xl font-extrabold text-amber-400">
                  {audit.healthScore}
                  <span className="text-xl text-slate-400">/100</span>
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-slate-200">
                  GRADE {audit.grade}
                </div>
                {audit.aiReview ? (
                  <div className="mt-3">
                    <VerdictBadge
                      verdict={audit.aiReview.integratorReadinessVerdict}
                      light
                    />
                  </div>
                ) : null}
              </div>

              <div className="space-y-3 sm:col-span-8">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                  1. Executive Summary
                </h2>
                <p className="text-xs leading-relaxed text-slate-700">
                  {audit.aiReview?.executiveSummary ||
                    `Static analysis evaluated ${audit.project.metrics.totalRoutines} routine(s) and ${audit.project.metrics.totalLines} lines of ${audit.project.platformLabel} code for ${audit.clientName}.`}
                </p>
                <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
                  <div className="rounded-lg border border-slate-200 p-2">
                    <div className="font-mono text-[10px] uppercase text-slate-500">
                      Open Findings
                    </div>
                    <div className="mt-0.5 font-mono text-base font-bold text-slate-900">
                      {openCount}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-2">
                    <div className="font-mono text-[10px] uppercase text-slate-500">
                      Marked Fixed
                    </div>
                    <div className="mt-0.5 font-mono text-base font-bold text-emerald-700">
                      {fixedCount} / {totalReportable}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-2">
                    <div className="font-mono text-[10px] uppercase text-slate-500">
                      Remaining Rework
                    </div>
                    <div className="mt-0.5 font-mono text-base font-bold text-slate-900">
                      {remainingFixHours}h
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section className="print-break-avoid mt-8">
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-900">
                2. Domain Health Breakdown
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {(Object.keys(CATEGORY_META) as FindingCategory[]).map((cat) => {
                  const score = audit.categoryScores[cat];
                  return (
                    <div
                      key={cat}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">
                          {CATEGORY_META[cat].shortLabel}
                        </span>
                        <span className="font-mono font-bold text-slate-900">
                          {score}/100
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full rounded-full ${
                            score >= 85
                              ? "bg-emerald-600"
                              : score >= 65
                                ? "bg-cyan-600"
                                : score >= 45
                                  ? "bg-amber-500"
                                  : "bg-red-600"
                          }`}
                          style={{ width: `${score}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="mt-8">
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-900">
                3. Remediation Schedule ({reportableFindings.length} Items)
              </h2>
              <div className="space-y-4">
                {reportableFindings.map((f) => (
                  <div
                    key={f.id}
                    className={`print-break-avoid rounded-xl border p-4 ${
                      f.status === "fixed"
                        ? "border-emerald-300 bg-emerald-50/30"
                        : "border-slate-200"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <SeverityBadge severity={f.severity} light />
                        <span className="font-mono text-xs font-bold text-slate-700">
                          {f.ruleId}
                        </span>
                        <h3 className="text-sm font-bold text-slate-950">{f.title}</h3>
                        {f.status === "fixed" ? (
                          <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-800">
                            FIXED
                          </span>
                        ) : null}
                      </div>
                      <span className="font-mono text-[11px] text-slate-500">
                        {f.routineName}
                        {f.lineNumber ? `:${f.lineNumber}` : ""} • ~
                        {f.estimatedFixMinutes}m
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-700">
                      {f.description}
                    </p>
                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="rounded-lg bg-rose-50 p-2.5 text-xs text-rose-950">
                        <strong className="font-mono text-[10px] uppercase text-rose-700">
                          Operational Impact:
                        </strong>{" "}
                        {f.impact}
                      </div>
                      <div className="rounded-lg bg-emerald-50 p-2.5 text-xs text-emerald-950">
                        <strong className="font-mono text-[10px] uppercase text-emerald-700">
                          Recommended Fix:
                        </strong>{" "}
                        {f.recommendation}
                      </div>
                    </div>
                    {f.codeSnippet ? (
                      <pre className="mt-2.5 overflow-x-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-slate-100">
                        {f.codeSnippet}
                      </pre>
                    ) : null}
                    {f.auditorNotes ? (
                      <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950">
                        <strong>Remediation / Auditor Note:</strong> {f.auditorNotes}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>

            {audit.aiReview?.fatChecklist?.length ? (
              <section className="print-break-avoid mt-8">
                <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-900">
                  4. Pre-FAT / Commissioning Verification Sign-Off
                </h2>
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-300 bg-slate-100 font-mono text-[10px] uppercase text-slate-600">
                      <th className="p-2">Pass</th>
                      <th className="p-2">Priority</th>
                      <th className="p-2">Routine</th>
                      <th className="p-2">Verification Procedure</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {audit.aiReview.fatChecklist.map((item, idx) => (
                      <tr key={idx}>
                        <td className="p-2 font-mono">
                          {checkedFat[idx] ? "[ X ]" : "[   ]"}
                        </td>
                        <td className="p-2 font-mono text-[10px] font-bold uppercase text-slate-700">
                          {item.priority}
                        </td>
                        <td className="p-2 font-mono text-slate-600">
                          {item.routine}
                        </td>
                        <td className="p-2 text-slate-800">
                          <div className="font-medium">{item.item}</div>
                          <div className="text-[11px] text-slate-500">
                            {item.rationale}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ) : null}

            <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-[11px] text-slate-500">
              <span>
                {branding.companyName} • {branding.website}
              </span>
              <span>
                Independent PLC audit report — final on-machine safety validation remains
                under licensed PE / site safety responsibility.
              </span>
            </footer>
          </article>
        </main>
      ) : (
        /* INTERACTIVE INTEGRATOR CLIENT PORTAL */
        <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
          {mutationError ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                <span>{mutationError}</span>
              </div>
              <button
                type="button"
                onClick={() => setMutationError(null)}
                className="font-mono text-[11px] text-red-300 hover:underline"
              >
                Dismiss
              </button>
            </div>
          ) : null}

          {/* Branded Audit Hero Card */}
          <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_20px_50px_-24px_rgba(0,0,0,0.85)] backdrop-blur-md">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 right-10 h-52 w-96 rounded-full bg-amber-500/[0.07] blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 left-12 h-44 w-80 rounded-full bg-emerald-500/[0.06] blur-3xl"
            />

            <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
              <div className="flex items-start gap-5">
                <ScoreRing score={audit.healthScore} grade={audit.grade} size={92} />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-cyan-500/30 bg-cyan-500/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-300">
                      {audit.project.platformLabel}
                    </span>
                    {audit.project.controllerType ? (
                      <span className="rounded-md border border-white/[0.07] bg-zinc-950/75 px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                        {audit.project.controllerType}{" "}
                        {audit.project.firmwareVersion || ""}
                      </span>
                    ) : null}
                    <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                      {audit.auditStage}
                    </span>
                    {audit.aiReview ? (
                      <VerdictBadge
                        verdict={audit.aiReview.integratorReadinessVerdict}
                      />
                    ) : null}
                  </div>

                  <h1 className="mt-2 text-2xl font-bold tracking-tight text-zinc-50">
                    {audit.project.projectName}
                  </h1>
                  <p className="mt-1 text-xs text-zinc-400">
                    Integrator:{" "}
                    <span className="font-medium text-zinc-200">
                      {audit.integratorName}
                    </span>{" "}
                    <span className="mx-1 text-zinc-600">•</span>
                    Client:{" "}
                    <span className="font-medium text-zinc-200">
                      {audit.clientName}
                    </span>{" "}
                    <span className="mx-1 text-zinc-600">•</span>
                    {audit.machineType}{" "}
                    <span className="mx-1 text-zinc-600">•</span>
                    <span className="font-mono text-zinc-500">{audit.projectCode}</span>
                  </p>
                </div>
              </div>

              {/* Auditor Firm Signature Box */}
              <div className="rounded-xl border border-white/[0.08] bg-zinc-950/75 p-4 text-xs shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] lg:min-w-[245px] lg:text-right">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-widest text-amber-400">
                  Independent Audit Firm
                </div>
                <div className="mt-1 font-semibold text-zinc-100">
                  {branding.companyName}
                </div>
                <div className="text-[11px] text-zinc-300">{branding.auditorName}</div>
                <div className="text-[10px] text-zinc-500">
                  {branding.auditorCredentials}
                </div>
                <div className="mt-1.5 font-mono text-[10px] text-cyan-400">
                  {branding.contactEmail}
                </div>
              </div>
            </div>

            {/* Interactive Remediation Progress Bar (X of Y findings fixed) */}
            <div className="relative mt-5 rounded-xl border border-white/[0.08] bg-zinc-950/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                    Remediation Progress
                  </span>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-300">
                    {fixedCount} of {totalReportable} findings fixed
                  </span>
                  {totalReportable > 0 && fixedCount === totalReportable ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-200">
                      <CheckCircle2 className="h-3 w-3" /> All Remediated
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
                  <span className="text-zinc-400">
                    {openCount} open • ~{remainingFixHours}h remaining
                  </span>
                  <span className="font-bold text-emerald-300">{remediationPct}%</span>
                </div>
              </div>

              <div
                className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-zinc-900 p-[1px] ring-1 ring-white/[0.07]"
                role="progressbar"
                aria-valuenow={remediationPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${fixedCount} of ${totalReportable} findings fixed`}
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 shadow-[0_0_14px_rgba(16,185,129,0.55)] transition-all duration-500"
                  style={{ width: `${remediationPct}%` }}
                />
              </div>
            </div>

            {/* Live Counters Strip */}
            <div className="relative mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-6">
              <div className="rounded-xl border border-red-500/20 bg-red-500/[0.06] px-3 py-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-red-400">
                  Critical Open
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-red-200">
                  {severityCounts.critical}
                </div>
              </div>
              <div className="rounded-xl border border-orange-500/20 bg-orange-500/[0.06] px-3 py-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-orange-400">
                  High Open
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-orange-200">
                  {severityCounts.high}
                </div>
              </div>
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-amber-400">
                  Medium Open
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-amber-200">
                  {severityCounts.medium}
                </div>
              </div>
              <div className="rounded-xl border border-sky-500/20 bg-sky-500/[0.06] px-3 py-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-sky-400">
                  Low Open
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-sky-200">
                  {severityCounts.low}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.09] px-3 py-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
                  Marked Fixed
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-emerald-200">
                  {severityCounts.fixed}
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-zinc-950/75 px-3 py-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  Est. Rework
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-zinc-100">
                  {remainingFixHours}h
                </div>
              </div>
            </div>
          </section>

          {/* Executive Brief + Category Scores + FAT Checklist */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left 8 cols: AI Executive Brief + FAT Checklist */}
            <div className="space-y-6 lg:col-span-8">
              {audit.aiReview ? (
                <section className="rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/12 text-amber-400">
                        <Sparkles className="h-3.5 w-3.5" />
                      </div>
                      <h2 className="text-sm font-semibold text-zinc-100">
                        AI Lead Auditor Executive Brief
                      </h2>
                    </div>
                    <span className="rounded-md border border-white/[0.08] bg-zinc-950/80 px-2.5 py-0.5 font-mono text-[10px] uppercase text-zinc-300">
                      Downtime Risk: {audit.aiReview.downtimeRiskLevel}
                    </span>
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
                </section>
              ) : null}

              {audit.aiReview?.fatChecklist?.length ? (
                <section className="rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/12 text-emerald-400">
                        <ClipboardCheck className="h-3.5 w-3.5" />
                      </div>
                      <h2 className="text-sm font-semibold text-zinc-100">
                        Targeted FAT / Commissioning Test Checklist
                      </h2>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-zinc-300">
                      {Object.values(checkedFat).filter(Boolean).length} /{" "}
                      {audit.aiReview.fatChecklist.length} Verified
                    </span>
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
                              setCheckedFat((prev) => ({
                                ...prev,
                                [idx]: !prev[idx],
                              }))
                            }
                            className="mt-0.5 h-4 w-4 rounded border-zinc-700 accent-emerald-500"
                          />
                          <div className="flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-xs font-medium ${
                                  checked
                                    ? "text-zinc-500 line-through"
                                    : "text-zinc-100"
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
                </section>
              ) : null}
            </div>

            {/* Right 4 cols: Domain Scorecard & Project Telemetry */}
            <div className="space-y-6 lg:col-span-4">
              <section className="rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md">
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
              </section>

              <section className="rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md">
                <h2 className="mb-3 text-sm font-semibold text-zinc-100">
                  Analyzed PLC Scope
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
                </dl>
              </section>
            </div>
          </div>

          {/* Interactive Findings Remediation Punchlist */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/12 text-amber-400">
                  <ShieldAlert className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold tracking-tight text-zinc-50">
                    Interactive Remediation Punchlist ({reportableFindings.length})
                  </h2>
                  <p className="font-mono text-[10px] text-zinc-400">
                    {fixedCount} fixed • {openCount} remaining
                  </p>
                </div>
              </div>
              {allowStatusUpdates ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 font-mono text-[10px] font-semibold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Mark items Fixed below to recalculate score live
                </span>
              ) : null}
            </div>

            {/* Filter Bar */}
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md">
              <div className="relative min-w-[200px] flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search rule ID, routine, tag, or description..."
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

              <div className="inline-flex rounded-xl border border-white/[0.07] bg-zinc-950/80 p-1">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "active", label: "Open" },
                    { id: "fixed", label: "Fixed" },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFilter(st.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      statusFilter === st.id
                        ? "bg-white/[0.1] text-zinc-100"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Refined Findings Cards */}
            {filteredFindings.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/50 p-10 text-center text-xs text-zinc-400">
                No findings match the current filter criteria.
              </div>
            ) : (
              <div className="space-y-4">
                {filteredFindings.map((f) => {
                  const isFixed = f.status === "fixed";
                  const isSaving = Boolean(savingFindingIds[f.id]);
                  const isSaved = Boolean(savedFindingIds[f.id]);
                  const draftNote = noteDrafts[f.id] ?? f.auditorNotes ?? "";
                  const noteDirty = draftNote !== (f.auditorNotes || "");

                  return (
                    <article
                      key={f.id}
                      className={`relative overflow-hidden rounded-2xl border p-5 pl-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md transition ${
                        isFixed
                          ? "border-emerald-500/35 bg-emerald-950/20"
                          : "border-white/[0.08] bg-zinc-900/60 hover:border-white/[0.14]"
                      }`}
                    >
                      {/* Severity / Fixed Left Stripe */}
                      <span
                        aria-hidden="true"
                        className={`absolute inset-y-0 left-0 w-1.5 ${
                          isFixed ? "bg-emerald-500" : SEVERITY_ACCENT[f.severity]
                        }`}
                      />

                      {/* Finding Header */}
                      <div className="flex flex-col justify-between gap-3 border-b border-white/[0.07] pb-4 sm:flex-row sm:items-start">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <SeverityBadge severity={f.severity} />
                            <span className="font-mono text-xs font-semibold text-zinc-300">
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
                            <span className="rounded-md border border-white/[0.07] bg-zinc-950/75 px-2 py-0.5 text-[11px] text-zinc-300">
                              {CATEGORY_META[f.category].shortLabel}
                            </span>
                            <StatusBadge status={f.status} />
                          </div>
                          <h3 className="mt-2 text-sm font-bold tracking-tight text-zinc-50">
                            {f.title}
                          </h3>
                          <p className="mt-1 font-mono text-[11px] text-zinc-400">
                            Routine:{" "}
                            <span className="text-cyan-300">{f.routineName}</span>
                            {f.lineNumber ? ` • Line ${f.lineNumber}` : ""}
                            {f.rungNumber !== undefined
                              ? ` • Rung ${f.rungNumber}`
                              : ""}
                            {f.symbol ? ` • Symbol: ${f.symbol}` : ""} • ~
                            {f.estimatedFixMinutes}m fix
                          </p>
                        </div>

                        {/* Interactive Status Action */}
                        {allowStatusUpdates ? (
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() =>
                                void handlePatchFinding(f, {
                                  status: isFixed ? "open" : "fixed",
                                  ...(noteDirty ? { auditorNotes: draftNote } : {}),
                                })
                              }
                              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                                isFixed
                                  ? "border-white/[0.1] bg-zinc-900/90 text-zinc-300 hover:border-amber-500/50 hover:text-amber-200"
                                  : "border-emerald-500/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500 hover:text-zinc-950"
                              }`}
                            >
                              {isSaving ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : isFixed ? (
                                <RotateCcw className="h-3.5 w-3.5" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              )}
                              {isFixed ? "Reopen Finding" : "Mark Fixed"}
                            </button>
                          </div>
                        ) : null}
                      </div>

                      {/* Finding Body */}
                      <div className="mt-4 space-y-3 text-xs leading-relaxed">
                        <p className="text-zinc-200">{f.description}</p>

                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                          <div className="rounded-xl border border-rose-500/20 bg-rose-500/[0.06] p-3.5">
                            <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                              Operational / Safety Impact
                            </div>
                            <p className="mt-1 text-zinc-200">{f.impact}</p>
                          </div>
                          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-3.5">
                            <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                              <Wrench className="h-3.5 w-3.5" />
                              Recommended Remediation
                            </div>
                            <p className="mt-1 text-zinc-200">{f.recommendation}</p>
                            {f.standardRef ? (
                              <p className="mt-1.5 font-mono text-[10px] text-emerald-400/85">
                                Reference: {f.standardRef}
                              </p>
                            ) : null}
                          </div>
                        </div>

                        {f.codeSnippet ? (
                          <div>
                            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                              Detected Logic Snippet
                            </div>
                            <pre className="overflow-x-auto rounded-xl border border-red-500/25 bg-[#06080d] p-3 font-mono text-xs text-zinc-200">
                              {renderHighlightedPlc(f.codeSnippet)}
                            </pre>
                          </div>
                        ) : null}

                        {f.suggestedFixCode ? (
                          <div>
                            <div className="mb-1.5 flex items-center justify-between">
                              <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
                                Suggested PLC Refactor
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyFix(f.id, f.suggestedFixCode!)
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-zinc-950/75 px-2 py-0.5 font-mono text-[10px] text-zinc-300 transition hover:border-emerald-500/40 hover:text-emerald-200"
                              >
                                {copiedId === f.id ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-400" />{" "}
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" /> Copy Fix
                                  </>
                                )}
                              </button>
                            </div>
                            <pre className="overflow-x-auto rounded-xl border border-emerald-500/25 bg-[#06080d] p-3 font-mono text-xs text-zinc-200">
                              {renderHighlightedPlc(f.suggestedFixCode)}
                            </pre>
                          </div>
                        ) : null}

                        {/* Remediation Notes */}
                        {allowStatusUpdates ? (
                          <div className="rounded-xl border border-white/[0.07] bg-zinc-950/70 p-3.5">
                            <div className="mb-1.5 flex items-center justify-between gap-2">
                              <label className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                                Integrator Remediation &amp; Auditor Notes
                              </label>
                              {isSaved ? (
                                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-400">
                                  <Check className="h-3 w-3" /> Saved to audit
                                </span>
                              ) : null}
                            </div>
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                              <textarea
                                rows={2}
                                value={draftNote}
                                onChange={(e) =>
                                  setNoteDrafts((prev) => ({
                                    ...prev,
                                    [f.id]: e.target.value,
                                  }))
                                }
                                placeholder="Document your PLC revision, commit hash, FAT bench test result, or questions for the auditor..."
                                className="flex-1 rounded-xl border border-white/[0.08] bg-zinc-900/90 p-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-500/70 focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={isSaving || !noteDirty}
                                onClick={() =>
                                  void handlePatchFinding(f, {
                                    auditorNotes: draftNote,
                                  })
                                }
                                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                {isSaving ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Save className="h-3.5 w-3.5" />
                                )}
                                Save Note
                              </button>
                            </div>
                          </div>
                        ) : f.auditorNotes ? (
                          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-100">
                            <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                              Auditor Notes
                            </div>
                            <p className="mt-1">{f.auditorNotes}</p>
                          </div>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Portal Footer */}
          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-5 text-[11px] text-zinc-500">
            <span>
              Powered by ScanGuard PLC • {branding.companyName} ({branding.website})
            </span>
            <span>
              Independent PLC code audit — final on-machine safety validation remains
              under licensed PE / site safety responsibility.
            </span>
          </footer>
        </main>
      )}
    </div>
  );
}
