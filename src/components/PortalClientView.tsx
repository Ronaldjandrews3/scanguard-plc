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
  critical: "bg-[#cc0000]",
  high: "bg-[#cc5500]",
  medium: "bg-[#cc9900]",
  low: "bg-[#000080]",
  info: "bg-[#808080]",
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
      if (match[1]) cls = "italic text-[#008000]";
      else if (match[2]) cls = "text-[#800080]";
      else if (match[3])
        cls = "border border-[#e0b894] bg-[#fff4e6] px-0.5 font-bold text-[#993300]";
      else if (match[4]) cls = "font-semibold text-[#800080]";
      else if (match[5]) cls = "font-bold text-[#000080]";
      else if (match[6]) cls = "font-bold text-[#0000cc]";
      else if (match[7]) cls = "font-bold text-[#800080]";
      else if (match[8]) cls = "font-semibold text-[#006699]";
      else if (match[9]) cls = "text-[#800080]";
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

  /* Loading Dialog on Classic Win98 #008080 Teal Desktop */
  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#008080] px-4 text-black">
        <div className="win98-window w-full max-w-md rounded-none shadow-[4px_4px_0_rgba(0,0,0,0.45)]">
          <div className="win98-titlebar flex items-center gap-1.5 px-2 py-1 text-xs font-bold">
            <ShieldCheck className="h-3.5 w-3.5 text-[#ffff80]" />
            <span>ScanGuard 98 — Integrator Client Portal</span>
          </div>
          <div className="flex flex-col items-center gap-3 p-6 text-center">
            <Loader2 className="h-7 w-7 animate-spin text-[#000080]" />
            <h1 className="text-sm font-bold text-black">
              Loading Client Audit Portal...
            </h1>
            <p className="max-w-xs text-xs text-[#202020]">
              Validating share token and loading PLC findings, health scorecard, and
              FAT checklist...
            </p>
            <div className="win98-sunken mt-1 h-4 w-full bg-white p-[2px]">
              <div
                className="h-full w-2/3 animate-pulse"
                style={{
                  backgroundImage:
                    "repeating-linear-gradient(90deg, #000080 0 10px, transparent 10px 12px)",
                }}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* Clean 404 / 410 / Error Win98 Error Dialog Box */
  if (loadError || !audit) {
    const isExpired = loadError?.kind === "expired";
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#008080] px-4 text-black">
        <div
          role="alertdialog"
          aria-labelledby="portal-error-title"
          className="win98-window w-full max-w-md rounded-none shadow-[4px_4px_0_rgba(0,0,0,0.45)]"
        >
          <div className="win98-titlebar flex items-center justify-between px-2 py-1 text-xs font-bold">
            <div className="flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-[#ffff00]" />
              <span>
                ScanGuard 98 —{" "}
                {isExpired
                  ? "Portal Link Expired"
                  : loadError?.kind === "not_found"
                    ? "Portal Link Not Found"
                    : "Portal Access Error"}
              </span>
            </div>
            <span className="font-mono text-[10px] text-[#dce6ff]">
              {isExpired ? "HTTP 410" : loadError?.kind === "not_found" ? "HTTP 404" : "ERR"}
            </span>
          </div>

          <div className="p-4">
            <div className="flex items-start gap-3.5">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center border-2 border-black ${
                  isExpired
                    ? "bg-[#ffff00] text-black"
                    : "bg-[#cc0000] text-white"
                }`}
              >
                {isExpired ? (
                  <CalendarClock className="h-5 w-5" />
                ) : (
                  <AlertTriangle className="h-5 w-5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h1
                  id="portal-error-title"
                  className="text-sm font-bold text-black"
                >
                  {isExpired
                    ? "Client Portal Link Expired"
                    : loadError?.kind === "not_found"
                      ? "Audit Portal Link Not Found"
                      : "Unable to Open Audit Portal"}
                </h1>
                <p className="mt-1.5 text-xs leading-relaxed text-[#202020]">
                  {loadError?.message ||
                    "We could not locate an active PLC audit for this token."}
                </p>
                {loadError?.kind === "expired" && loadError.expiresAt ? (
                  <p className="win98-tooltip mt-2 px-2 py-1 font-mono text-[11px] font-bold text-[#800000]">
                    Expired on {new Date(loadError.expiresAt).toLocaleString()}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-[#808080] pt-3 shadow-[inset_0_1px_0_#ffffff]">
              {loadError?.kind === "error" ? (
                <button
                  type="button"
                  onClick={() => void fetchSharedAudit()}
                  className="win98-btn-primary inline-flex items-center gap-1.5 rounded-none px-4 py-1.5 text-xs text-black"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[#000080]" />
                  Retry
                </button>
              ) : null}
              <Link
                href="/"
                className="win98-btn-primary inline-flex items-center gap-1.5 rounded-none px-4 py-1.5 text-xs text-black"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#000080]" />
                Open ScanGuard PLC
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#008080] p-2 text-black sm:p-4">
      <div className="win98-window mx-auto max-w-6xl rounded-none shadow-[4px_4px_0_rgba(0,0,0,0.45)] print:border-0 print:bg-white print:shadow-none">
        {/* Classic Win98 Application Title Bar (hidden on print) */}
        <div className="no-print win98-titlebar flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-xs">
          <div className="flex min-w-0 items-center gap-1.5 font-bold">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#ffff80]" />
            <span className="truncate">
              ScanGuard 98 — Integrator Client Portal — {audit.project.projectName}
            </span>
          </div>
          <span className="shrink-0 font-mono text-[10px] text-[#dce6ff]">
            {branding.companyName}
          </span>
        </div>

        {/* Classic Raised Toolbar Header (hidden on print) */}
        <header className="no-print border-b-2 border-[#808080] bg-[#c0c0c0] px-3 py-2.5 shadow-[inset_0_1px_0_#ffffff]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="win98-sunken flex h-9 w-9 shrink-0 items-center justify-center bg-white text-[#000080]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-bold text-black">
                    {branding.companyName}
                  </span>
                  <span className="border border-black bg-[#000080] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                    Client Portal
                  </span>
                  {allowStatusUpdates ? (
                    <span className="inline-flex items-center gap-1 border border-[#006600] bg-[#e6ffe6] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#006600]">
                      <span className="h-2 w-2 border border-black bg-[#008000]" />
                      Live Remediation
                    </span>
                  ) : (
                    <span className="win98-sunken-gray inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#404040]">
                      <Lock className="h-2.5 w-2.5" /> Read-Only
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[#404040]">
                  <span className="font-bold text-black">{branding.auditorName}</span>
                  {integratorEmail ? (
                    <>
                      <span>|</span>
                      <span>Shared with {integratorEmail}</span>
                    </>
                  ) : null}
                  {expiresAt ? (
                    <>
                      <span>|</span>
                      <span>
                        Expires {new Date(expiresAt).toLocaleDateString()}
                      </span>
                    </>
                  ) : null}
                </div>
              </div>
            </div>

            {/* View Mode Toggle + Print PDF */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewMode("interactive")}
                className={`inline-flex items-center gap-1.5 rounded-none px-2.5 py-1 text-xs font-bold ${
                  viewMode === "interactive"
                    ? "border-2 border-t-[#404040] border-l-[#404040] border-r-white border-b-white bg-[#000080] text-white"
                    : "win98-btn text-black"
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Interactive
              </button>
              <button
                type="button"
                onClick={() => setViewMode("pdf")}
                className={`inline-flex items-center gap-1.5 rounded-none px-2.5 py-1 text-xs font-bold ${
                  viewMode === "pdf"
                    ? "border-2 border-t-[#404040] border-l-[#404040] border-r-white border-b-white bg-[#000080] text-white"
                    : "win98-btn text-black"
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                PDF View
              </button>
              <button
                type="button"
                onClick={handlePrintPdf}
                className="win98-btn-primary inline-flex items-center gap-1.5 rounded-none px-3.5 py-1 text-xs text-black"
              >
                <Printer className="h-3.5 w-3.5 text-[#000080]" />
                Print / Save PDF
              </button>
            </div>
          </div>
        </header>

        {viewMode === "pdf" ? (
          /* PRINT / WHITE-LABEL PDF VIEW */
          <main className="bg-[#808080] p-4 sm:p-6 print:bg-white print:p-0">
            <article className="print-only-container mx-auto max-w-5xl border-2 border-black bg-white p-8 text-slate-900 shadow-[4px_4px_0_rgba(0,0,0,0.4)] sm:p-12">
              <header className="flex flex-col justify-between gap-4 border-b-2 border-slate-900 pb-6 sm:flex-row sm:items-end">
                <div>
                  <div className="flex items-center gap-2 text-[#000080]">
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

              <section className="mt-6 grid grid-cols-2 gap-4 border border-slate-300 bg-slate-50 p-4 text-xs sm:grid-cols-4">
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
                <div className="flex flex-col items-center justify-center border border-slate-900 bg-slate-950 p-5 text-center text-white sm:col-span-4">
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
                    <div className="border border-slate-300 p-2">
                      <div className="font-mono text-[10px] uppercase text-slate-500">
                        Open Findings
                      </div>
                      <div className="mt-0.5 font-mono text-base font-bold text-slate-900">
                        {openCount}
                      </div>
                    </div>
                    <div className="border border-slate-300 p-2">
                      <div className="font-mono text-[10px] uppercase text-slate-500">
                        Marked Fixed
                      </div>
                      <div className="mt-0.5 font-mono text-base font-bold text-emerald-700">
                        {fixedCount} / {totalReportable}
                      </div>
                    </div>
                    <div className="border border-slate-300 p-2">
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
                        className="border border-slate-300 bg-slate-50 p-3"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700">
                            {CATEGORY_META[cat].shortLabel}
                          </span>
                          <span className="font-mono font-bold text-slate-900">
                            {score}/100
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden bg-slate-200">
                          <div
                            className={`h-full ${
                              score >= 85
                                ? "bg-emerald-600"
                                : score >= 65
                                  ? "bg-blue-800"
                                  : score >= 45
                                    ? "bg-amber-600"
                                    : "bg-red-700"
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
                      className={`print-break-avoid border p-4 ${
                        f.status === "fixed"
                          ? "border-emerald-400 bg-emerald-50/30"
                          : "border-slate-300"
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
                            <span className="border border-emerald-400 bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-800">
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
                        <div className="border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-950">
                          <strong className="font-mono text-[10px] uppercase text-rose-700">
                            Operational Impact:
                          </strong>{" "}
                          {f.impact}
                        </div>
                        <div className="border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-950">
                          <strong className="font-mono text-[10px] uppercase text-emerald-700">
                            Recommended Fix:
                          </strong>{" "}
                          {f.recommendation}
                        </div>
                      </div>
                      {f.codeSnippet ? (
                        <pre className="mt-2.5 overflow-x-auto border border-slate-300 bg-slate-50 p-2.5 font-mono text-[11px] text-slate-900">
                          {f.codeSnippet}
                        </pre>
                      ) : null}
                      {f.auditorNotes ? (
                        <div className="mt-2 border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950">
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
                  <table className="w-full border-collapse border border-slate-300 text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-300 bg-slate-100 font-mono text-[10px] uppercase text-slate-600">
                        <th className="border-r border-slate-300 p-2">Pass</th>
                        <th className="border-r border-slate-300 p-2">Priority</th>
                        <th className="border-r border-slate-300 p-2">Routine</th>
                        <th className="p-2">Verification Procedure</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {audit.aiReview.fatChecklist.map((item, idx) => (
                        <tr key={idx}>
                          <td className="border-r border-slate-200 p-2 font-mono">
                            {checkedFat[idx] ? "[ X ]" : "[   ]"}
                          </td>
                          <td className="border-r border-slate-200 p-2 font-mono text-[10px] font-bold uppercase text-slate-700">
                            {item.priority}
                          </td>
                          <td className="border-r border-slate-200 p-2 font-mono text-slate-600">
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

              <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-slate-300 pt-4 text-[11px] text-slate-500">
                <span>
                  {branding.companyName} • {branding.website}
                </span>
                <span>
                  Independent PLC audit report — final on-machine safety validation
                  remains under licensed PE / site safety responsibility.
                </span>
              </footer>
            </article>
          </main>
        ) : (
          /* INTERACTIVE INTEGRATOR CLIENT PORTAL (Win98 Style) */
          <main className="space-y-4 bg-[#c0c0c0] p-3 sm:p-4">
            {mutationError ? (
              <div className="flex items-center justify-between gap-3 border-2 border-t-[#808080] border-l-[#808080] border-r-white border-b-white bg-[#fff0f0] px-3 py-2 text-xs text-[#800000]">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-[#cc0000]" />
                  <span>{mutationError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMutationError(null)}
                  className="win98-btn rounded-none px-2 py-0.5 text-[11px] font-bold text-black"
                >
                  Dismiss
                </button>
              </div>
            ) : null}

            {/* Branded Audit Telemetry Card */}
            <section className="win98-raised rounded-none p-3.5">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div className="flex items-start gap-4">
                  <ScoreRing score={audit.healthScore} grade={audit.grade} size={92} />
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="border border-black bg-[#000080] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                        {audit.project.platformLabel}
                      </span>
                      {audit.project.controllerType ? (
                        <span className="win98-sunken-gray px-2 py-0.5 font-mono text-[10px] font-semibold text-black">
                          {audit.project.controllerType}{" "}
                          {audit.project.firmwareVersion || ""}
                        </span>
                      ) : null}
                      <span className="border border-[#808080] bg-[#dfdfdf] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#202020]">
                        {audit.auditStage}
                      </span>
                      {audit.aiReview ? (
                        <VerdictBadge
                          verdict={audit.aiReview.integratorReadinessVerdict}
                        />
                      ) : null}
                    </div>

                    <h1 className="mt-1.5 text-xl font-bold tracking-tight text-black">
                      {audit.project.projectName}
                    </h1>
                    <p className="mt-0.5 text-xs text-[#202020]">
                      Integrator:{" "}
                      <strong className="font-bold text-black">
                        {audit.integratorName}
                      </strong>{" "}
                      <span className="mx-1 text-[#808080]">|</span>
                      Client:{" "}
                      <strong className="font-bold text-black">
                        {audit.clientName}
                      </strong>{" "}
                      <span className="mx-1 text-[#808080]">|</span>
                      {audit.machineType}{" "}
                      <span className="mx-1 text-[#808080]">|</span>
                      <span className="font-mono text-[#404040]">
                        {audit.projectCode}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Auditor Firm Signature GroupBox */}
                <fieldset className="win98-groupbox rounded-none p-2.5 text-xs lg:min-w-[245px] lg:text-right">
                  <legend className="px-1 font-mono text-[10px] font-bold uppercase text-[#000080]">
                    Independent Audit Firm
                  </legend>
                  <div className="font-bold text-black">{branding.companyName}</div>
                  <div className="text-[11px] text-[#202020]">
                    {branding.auditorName}
                  </div>
                  <div className="text-[10px] text-[#404040]">
                    {branding.auditorCredentials}
                  </div>
                  <div className="mt-1 font-mono text-[10px] font-bold text-[#000080]">
                    {branding.contactEmail}
                  </div>
                </fieldset>
              </div>

              {/* Segmented Navy Remediation Progress Bar */}
              <fieldset className="win98-groupbox mt-3.5 rounded-none p-3">
                <legend className="px-1 font-mono text-[10px] font-bold uppercase text-black">
                  Remediation Progress
                </legend>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="border border-[#006600] bg-[#e6ffe6] px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#006600]">
                      {fixedCount} of {totalReportable} findings fixed
                    </span>
                    {totalReportable > 0 && fixedCount === totalReportable ? (
                      <span className="inline-flex items-center gap-1 border border-black bg-[#008000] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        <CheckCircle2 className="h-3 w-3" /> All Remediated
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2.5 font-mono text-[11px] tabular-nums">
                    <span className="text-[#404040]">
                      {openCount} open | ~{remainingFixHours}h remaining
                    </span>
                    <span className="font-bold text-[#000080]">{remediationPct}%</span>
                  </div>
                </div>

                <div
                  className="win98-sunken mt-2 h-5 w-full overflow-hidden bg-white p-[2px]"
                  role="progressbar"
                  aria-valuenow={remediationPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${fixedCount} of ${totalReportable} findings fixed`}
                >
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${remediationPct}%`,
                      backgroundImage:
                        "repeating-linear-gradient(90deg, #000080 0 10px, transparent 10px 12px)",
                    }}
                  />
                </div>
              </fieldset>

              {/* Live Sunken Counters Strip */}
              <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-6">
                <div className="win98-sunken border-l-4 border-l-[#cc0000] bg-white px-2.5 py-1.5">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#990000]">
                    Critical Open
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#cc0000]">
                    {severityCounts.critical}
                  </div>
                </div>
                <div className="win98-sunken border-l-4 border-l-[#cc5500] bg-white px-2.5 py-1.5">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#993d00]">
                    High Open
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#cc5500]">
                    {severityCounts.high}
                  </div>
                </div>
                <div className="win98-sunken border-l-4 border-l-[#cc9900] bg-white px-2.5 py-1.5">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#7a5c00]">
                    Medium Open
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#8a6500]">
                    {severityCounts.medium}
                  </div>
                </div>
                <div className="win98-sunken border-l-4 border-l-[#000080] bg-white px-2.5 py-1.5">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#000080]">
                    Low Open
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#000080]">
                    {severityCounts.low}
                  </div>
                </div>
                <div className="win98-sunken-gray border-l-4 border-l-[#008000] px-2.5 py-1.5">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#006600]">
                    Marked Fixed
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#006600]">
                    {severityCounts.fixed}
                  </div>
                </div>
                <div className="win98-sunken-gray px-2.5 py-1.5">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#404040]">
                    Est. Rework
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-black">
                    {remainingFixHours}h
                  </div>
                </div>
              </div>
            </section>

            {/* Executive Brief + Category Scores + FAT Checklist */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-8">
                {audit.aiReview ? (
                  <fieldset className="win98-groupbox rounded-none p-3">
                    <legend className="flex items-center gap-1.5 px-1 text-xs font-bold text-black">
                      <Sparkles className="h-3.5 w-3.5 text-[#000080]" />
                      AI Lead Auditor Executive Brief
                    </legend>
                    <div className="mb-2 flex justify-end">
                      <span className="win98-sunken-gray px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-black">
                        Downtime Risk: {audit.aiReview.downtimeRiskLevel}
                      </span>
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
                            <li
                              key={idx}
                              className="flex items-start gap-2 px-2.5 py-2"
                            >
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-[#000080]" />
                              <span className="leading-relaxed">{obs}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </fieldset>
                ) : null}

                {audit.aiReview?.fatChecklist?.length ? (
                  <fieldset className="win98-groupbox rounded-none p-3">
                    <legend className="flex items-center gap-1.5 px-1 text-xs font-bold text-black">
                      <ClipboardCheck className="h-3.5 w-3.5 text-[#008000]" />
                      Targeted FAT / Commissioning Test Checklist
                    </legend>
                    <div className="mb-2 flex justify-end">
                      <span className="win98-sunken-gray px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-black">
                        {Object.values(checkedFat).filter(Boolean).length} /{" "}
                        {audit.aiReview.fatChecklist.length} Verified
                      </span>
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

              {/* Right 4 cols */}
              <div className="space-y-4 lg:col-span-4">
                <fieldset className="win98-groupbox rounded-none p-3">
                  <legend className="px-1 text-xs font-bold text-black">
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
                              className="h-full"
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
                  <legend className="px-1 text-xs font-bold text-black">
                    Analyzed PLC Scope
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
                  </dl>
                </fieldset>
              </div>
            </div>

            {/* Interactive Findings Remediation Punchlist */}
            <section className="win98-raised rounded-none">
              <div className="win98-titlebar flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-[11px]">
                <div className="flex items-center gap-1.5 font-bold">
                  <ShieldAlert className="h-3.5 w-3.5 text-[#ffff80]" />
                  <span>
                    Interactive Remediation Punchlist ({reportableFindings.length})
                  </span>
                </div>
                <span className="font-mono text-[10px] text-[#dce6ff]">
                  {fixedCount} fixed | {openCount} remaining
                </span>
              </div>

              <div className="space-y-3 p-3">
                {allowStatusUpdates ? (
                  <div className="win98-tooltip flex items-center gap-2 px-2.5 py-1.5 text-xs text-black">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#008000]" />
                    <span>
                      Mark items <strong>Fixed</strong> below to recalculate the audit
                      health score live and sync updates to the auditor.
                    </span>
                  </div>
                ) : null}

                {/* Filter Bar */}
                <div className="win98-groupbox flex flex-wrap items-center gap-2 rounded-none p-2.5">
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-[#404040]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search rule ID, routine, tag, or description..."
                      className="win98-input w-full rounded-none py-1 pl-7 pr-2 text-xs text-black"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    <Filter className="mr-0.5 h-3.5 w-3.5 text-[#404040]" />
                    {(["all", "critical", "high", "medium", "low"] as const).map(
                      (sev) => (
                        <button
                          key={sev}
                          type="button"
                          onClick={() => setSevFilter(sev)}
                          className={`rounded-none px-2 py-1 font-mono text-[11px] font-bold uppercase ${
                            sevFilter === sev
                              ? "border-2 border-t-[#404040] border-l-[#404040] border-r-white border-b-white bg-[#000080] text-white"
                              : "win98-btn text-black"
                          }`}
                        >
                          {sev}
                        </button>
                      )
                    )}
                  </div>

                  <div className="inline-flex items-center gap-1">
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
                        className={`rounded-none px-2.5 py-1 text-[11px] font-bold ${
                          statusFilter === st.id
                            ? "border-2 border-t-[#404040] border-l-[#404040] border-r-white border-b-white bg-[#000080] text-white"
                            : "win98-btn text-black"
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Findings Cards */}
                {filteredFindings.length === 0 ? (
                  <div className="win98-sunken bg-white p-8 text-center text-xs text-[#404040]">
                    No findings match the current filter criteria.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredFindings.map((f) => {
                      const isFixed = f.status === "fixed";
                      const isSaving = Boolean(savingFindingIds[f.id]);
                      const isSaved = Boolean(savedFindingIds[f.id]);
                      const draftNote = noteDrafts[f.id] ?? f.auditorNotes ?? "";
                      const noteDirty = draftNote !== (f.auditorNotes || "");

                      return (
                        <article
                          key={f.id}
                          className={`win98-raised relative rounded-none p-3.5 pl-5 ${
                            isFixed ? "bg-[#e8f5e8]" : ""
                          }`}
                        >
                          {/* Severity / Fixed Left Stripe */}
                          <span
                            aria-hidden="true"
                            className={`absolute inset-y-0 left-0 w-2 ${
                              isFixed ? "bg-[#008000]" : SEVERITY_ACCENT[f.severity]
                            }`}
                          />

                          {/* Finding Header */}
                          <div className="flex flex-col justify-between gap-2.5 border-b border-[#808080] pb-3 shadow-[0_1px_0_#ffffff] sm:flex-row sm:items-start">
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <SeverityBadge severity={f.severity} />
                                <span className="font-mono text-xs font-bold text-[#000080]">
                                  {f.ruleId}
                                </span>
                                <span
                                  className={`border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                    f.source === "ai"
                                      ? "border-[#800080] bg-[#f8ecff] text-[#660066]"
                                      : "border-[#006666] bg-[#e6f7f7] text-[#004d4d]"
                                  }`}
                                >
                                  {f.source === "ai" ? "AI" : "STATIC"}
                                </span>
                                <span className="win98-sunken-gray px-1.5 py-0.5 text-[10px] font-bold text-black">
                                  {CATEGORY_META[f.category].shortLabel}
                                </span>
                                <StatusBadge status={f.status} />
                              </div>
                              <h3 className="mt-1.5 text-sm font-bold text-black">
                                {f.title}
                              </h3>
                              <p className="mt-0.5 font-mono text-[11px] text-[#404040]">
                                Routine:{" "}
                                <span className="font-bold text-[#000080]">
                                  {f.routineName}
                                </span>
                                {f.lineNumber ? ` | Line ${f.lineNumber}` : ""}
                                {f.rungNumber !== undefined
                                  ? ` | Rung ${f.rungNumber}`
                                  : ""}
                                {f.symbol ? ` | Symbol: ${f.symbol}` : ""} | ~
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
                                  className={`${
                                    isFixed ? "win98-btn" : "win98-btn-primary"
                                  } inline-flex items-center gap-1.5 rounded-none px-3 py-1.5 text-xs text-black`}
                                >
                                  {isSaving ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#000080]" />
                                  ) : isFixed ? (
                                    <RotateCcw className="h-3.5 w-3.5 text-[#993300]" />
                                  ) : (
                                    <CheckCircle2 className="h-3.5 w-3.5 text-[#008000]" />
                                  )}
                                  {isFixed ? "Reopen Finding" : "Mark Fixed"}
                                </button>
                              </div>
                            ) : null}
                          </div>

                          {/* Finding Body */}
                          <div className="mt-3 space-y-2.5 text-xs leading-relaxed">
                            <div className="win98-sunken bg-white p-2.5 text-black">
                              {f.description}
                            </div>

                            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                              <fieldset className="win98-groupbox rounded-none p-2">
                                <legend className="px-1 font-mono text-[10px] font-bold uppercase text-[#990000]">
                                  Operational / Safety Impact
                                </legend>
                                <div className="border-2 border-t-[#808080] border-l-[#808080] border-r-white border-b-white bg-[#fff0f0] p-2 text-[#5c0000]">
                                  {f.impact}
                                </div>
                              </fieldset>
                              <fieldset className="win98-groupbox rounded-none p-2">
                                <legend className="flex items-center gap-1 px-1 font-mono text-[10px] font-bold uppercase text-[#006600]">
                                  <Wrench className="h-3 w-3" />
                                  Recommended Remediation
                                </legend>
                                <div className="border-2 border-t-[#808080] border-l-[#808080] border-r-white border-b-white bg-[#f0fff0] p-2 text-[#003d00]">
                                  <p>{f.recommendation}</p>
                                  {f.standardRef ? (
                                    <p className="mt-1 font-mono text-[10px] font-bold text-[#005500]">
                                      Reference: {f.standardRef}
                                    </p>
                                  ) : null}
                                </div>
                              </fieldset>
                            </div>

                            {f.codeSnippet ? (
                              <fieldset className="win98-groupbox rounded-none p-2">
                                <legend className="px-1 font-mono text-[10px] font-bold uppercase text-[#990000]">
                                  Detected Logic Snippet
                                </legend>
                                <pre className="win98-sunken overflow-x-auto border-l-4 border-l-[#cc0000] bg-white p-2.5 font-mono text-xs text-black">
                                  {renderHighlightedPlc(f.codeSnippet)}
                                </pre>
                              </fieldset>
                            ) : null}

                            {f.suggestedFixCode ? (
                              <fieldset className="win98-groupbox rounded-none p-2">
                                <legend className="px-1 font-mono text-[10px] font-bold uppercase text-[#006600]">
                                  Suggested PLC Refactor
                                </legend>
                                <div className="mb-1.5 flex justify-end">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopyFix(f.id, f.suggestedFixCode!)
                                    }
                                    className="win98-btn inline-flex items-center gap-1 rounded-none px-2 py-0.5 font-mono text-[10px] font-bold text-black"
                                  >
                                    {copiedId === f.id ? (
                                      <>
                                        <Check className="h-3 w-3 text-[#008000]" />{" "}
                                        Copied
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3" /> Copy Fix
                                      </>
                                    )}
                                  </button>
                                </div>
                                <pre className="win98-sunken overflow-x-auto border-l-4 border-l-[#008000] bg-white p-2.5 font-mono text-xs text-black">
                                  {renderHighlightedPlc(f.suggestedFixCode)}
                                </pre>
                              </fieldset>
                            ) : null}

                            {/* Remediation Notes */}
                            {allowStatusUpdates ? (
                              <fieldset className="win98-groupbox rounded-none p-2.5">
                                <legend className="px-1 font-mono text-[10px] font-bold uppercase text-black">
                                  Integrator Remediation &amp; Auditor Notes
                                </legend>
                                {isSaved ? (
                                  <div className="mb-1 flex justify-end">
                                    <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-[#008000]">
                                      <Check className="h-3 w-3" /> Saved to audit
                                    </span>
                                  </div>
                                ) : null}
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
                                    className="win98-input flex-1 rounded-none p-2 text-xs text-black"
                                  />
                                  <button
                                    type="button"
                                    disabled={isSaving || !noteDirty}
                                    onClick={() =>
                                      void handlePatchFinding(f, {
                                        auditorNotes: draftNote,
                                      })
                                    }
                                    className="win98-btn-primary inline-flex shrink-0 items-center justify-center gap-1.5 rounded-none px-3.5 py-1.5 text-xs text-black"
                                  >
                                    {isSaving ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#000080]" />
                                    ) : (
                                      <Save className="h-3.5 w-3.5 text-[#000080]" />
                                    )}
                                    Save Note
                                  </button>
                                </div>
                              </fieldset>
                            ) : f.auditorNotes ? (
                              <div className="win98-tooltip rounded-none p-2.5 text-xs text-black">
                                <div className="font-mono text-[10px] font-bold uppercase text-[#000080]">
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
              </div>
            </section>
          </main>
        )}

        {/* Classic Win98 Status Bar Footer (hidden on print) */}
        <footer className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-[#808080] bg-[#c0c0c0] px-2 py-1 text-[11px] text-[#202020] shadow-[inset_0_1px_0_#ffffff]">
          <span className="win98-sunken-gray px-2 py-0.5">
            Powered by ScanGuard PLC 98 | {branding.companyName} ({branding.website})
          </span>
          <span className="win98-sunken-gray px-2 py-0.5">
            Independent PLC code audit — final on-machine safety validation remains
            under licensed PE / site safety responsibility.
          </span>
        </footer>
      </div>
    </div>
  );
}
