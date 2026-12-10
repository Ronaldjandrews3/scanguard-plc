"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  Clock,
  FileText,
  Filter,
  FolderOpen,
  Layers,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { VerdictBadge } from "./ui-helpers";
import { PLATFORM_CATALOG, type AuditRecord, type PlcPlatform } from "@/lib/plc/types";

interface ClientHistoryViewProps {
  audits: AuditRecord[];
  activeAuditId: string | null;
  onSelectAudit: (audit: AuditRecord, view: "workbench" | "report") => void;
  onDeleteAudit: (id: string) => void;
  onNewAudit: () => void;
}

const PLATFORM_BADGE_STYLES: Record<PlcPlatform, { dot: string; chip: string }> = {
  rockwell: {
    dot: "bg-rose-400",
    chip: "border-rose-500/30 bg-rose-500/12 text-rose-300",
  },
  siemens: {
    dot: "bg-cyan-400",
    chip: "border-cyan-500/30 bg-cyan-500/12 text-cyan-300",
  },
  beckhoff: {
    dot: "bg-amber-400",
    chip: "border-amber-500/30 bg-amber-500/12 text-amber-300",
  },
  codesys: {
    dot: "bg-indigo-400",
    chip: "border-indigo-500/30 bg-indigo-500/12 text-indigo-300",
  },
  schneider: {
    dot: "bg-emerald-400",
    chip: "border-emerald-500/30 bg-emerald-500/12 text-emerald-300",
  },
  omron: {
    dot: "bg-sky-400",
    chip: "border-sky-500/30 bg-sky-500/12 text-sky-300",
  },
  mitsubishi: {
    dot: "bg-fuchsia-400",
    chip: "border-fuchsia-500/30 bg-fuchsia-500/12 text-fuchsia-300",
  },
  "generic-iec": {
    dot: "bg-zinc-400",
    chip: "border-zinc-600/40 bg-zinc-700/20 text-zinc-300",
  },
};

function getHealthBarColor(score: number): {
  bar: string;
  text: string;
  gradeBg: string;
} {
  if (score >= 85) {
    return {
      bar: "from-emerald-500 to-emerald-400",
      text: "text-emerald-300",
      gradeBg: "border-emerald-500/35 bg-emerald-500/12 text-emerald-300",
    };
  }
  if (score >= 70) {
    return {
      bar: "from-cyan-500 to-sky-400",
      text: "text-cyan-300",
      gradeBg: "border-cyan-500/35 bg-cyan-500/12 text-cyan-300",
    };
  }
  if (score >= 50) {
    return {
      bar: "from-amber-500 to-amber-400",
      text: "text-amber-300",
      gradeBg: "border-amber-500/35 bg-amber-500/12 text-amber-300",
    };
  }
  return {
    bar: "from-red-500 to-rose-400",
    text: "text-rose-300",
    gradeBg: "border-red-500/35 bg-red-500/12 text-red-300",
  };
}

function scoreToGrade(score: number): string {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 55) return "D";
  return "F";
}

export function ClientHistoryView({
  audits,
  activeAuditId,
  onSelectAudit,
  onDeleteAudit,
  onNewAudit,
}: ClientHistoryViewProps) {
  const [query, setQuery] = useState("");
  const [selectedPlatform, setSelectedPlatform] = useState<PlcPlatform | "all">("all");

  // Live portfolio analytics computed directly from audits
  const analytics = useMemo(() => {
    const totalAudits = audits.length;
    const uniqueIntegrators = new Set(
      audits.map((a) => a.integratorName.trim().toLowerCase()).filter(Boolean)
    ).size;

    const platformCounts = new Map<PlcPlatform, number>();
    let scoreSum = 0;
    let totalCriticalCaught = 0;
    let openCriticalCount = 0;
    let totalOpenFindings = 0;
    let totalReworkHours = 0;

    for (const audit of audits) {
      platformCounts.set(
        audit.project.platform,
        (platformCounts.get(audit.project.platform) ?? 0) + 1
      );
      scoreSum += audit.healthScore;

      let auditOpenMinutes = 0;
      let auditOpenCount = 0;

      for (const finding of audit.findings) {
        const isActive = finding.status !== "fixed" && finding.status !== "dismissed";
        if (finding.severity === "critical") {
          totalCriticalCaught += 1;
          if (isActive) openCriticalCount += 1;
        }
        if (isActive) {
          auditOpenCount += 1;
          auditOpenMinutes += Number.isFinite(finding.estimatedFixMinutes)
            ? Math.max(0, finding.estimatedFixMinutes)
            : 0;
        }
      }

      totalOpenFindings += auditOpenCount;

      if (auditOpenMinutes > 0) {
        totalReworkHours += auditOpenMinutes / 60;
      } else if (auditOpenCount > 0 && audit.aiReview?.estimatedRemediationHours) {
        totalReworkHours += audit.aiReview.estimatedRemediationHours;
      }
    }

    const avgHealthScore = totalAudits > 0 ? Math.round(scoreSum / totalAudits) : null;

    return {
      totalAudits,
      uniqueIntegrators,
      platformCount: platformCounts.size,
      platformCounts,
      avgHealthScore,
      totalCriticalCaught,
      openCriticalCount,
      fixedCriticalCount: totalCriticalCaught - openCriticalCount,
      totalOpenFindings,
      totalReworkHours: Math.round(totalReworkHours * 10) / 10,
    };
  }, [audits]);

  const availablePlatforms = useMemo(() => {
    return Array.from(analytics.platformCounts.entries()).sort((a, b) => b[1] - a[1]);
  }, [analytics.platformCounts]);

  const activePlatformFilter =
    selectedPlatform !== "all" && !analytics.platformCounts.has(selectedPlatform)
      ? "all"
      : selectedPlatform;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return audits.filter((a) => {
      if (activePlatformFilter !== "all" && a.project.platform !== activePlatformFilter) {
        return false;
      }
      if (!q) return true;
      return (
        a.project.projectName.toLowerCase().includes(q) ||
        a.clientName.toLowerCase().includes(q) ||
        a.integratorName.toLowerCase().includes(q) ||
        a.projectCode.toLowerCase().includes(q) ||
        a.project.platformLabel.toLowerCase().includes(q) ||
        a.auditStage.toLowerCase().includes(q)
      );
    });
  }, [audits, query, activePlatformFilter]);

  const avgStyle =
    analytics.avgHealthScore !== null ? getHealthBarColor(analytics.avgHealthScore) : null;

  const hasActiveFilters = query.trim().length > 0 || activePlatformFilter !== "all";

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-5 sm:p-6 lg:p-8">
      {/* Header Row */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            <Layers className="h-3 w-3 text-amber-400" />
            Integrator Engagement Ledger
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Client Audit Portfolio
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            Track system integrator engagements, pre-FAT code health trajectories, critical
            defects caught, and white-label PDF deliverables.
          </p>
        </div>

        <button
          type="button"
          onClick={onNewAudit}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 px-4 py-2.5 text-xs font-bold text-zinc-950 shadow-[0_8px_24px_-8px_rgba(245,158,11,0.5)] transition hover:from-amber-400 hover:to-amber-300 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" /> New Client Audit
        </button>
      </div>

      {/* 4-Card Portfolio Analytics Bento Strip */}
      <section
        aria-label="Portfolio analytics summary"
        className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4"
      >
        {/* Card 1: Total Client Audits */}
        <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b0f17]/85 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl transition hover:border-white/[0.14]">
          <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-amber-500/10 blur-2xl" />
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Total Client Audits
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-400">
              <Layers className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tracking-tight tabular-nums text-white">
              {analytics.totalAudits}
            </span>
            {analytics.platformCount > 0 ? (
              <span className="rounded-md border border-white/[0.08] bg-zinc-900/90 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                {analytics.platformCount}{" "}
                {analytics.platformCount === 1 ? "platform" : "platforms"}
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 text-[11px] text-zinc-500">
            {analytics.uniqueIntegrators > 0
              ? `${analytics.uniqueIntegrators} active ${
                  analytics.uniqueIntegrators === 1 ? "integrator" : "integrators"
                } tracked`
              : "Run an audit to populate metrics"}
          </p>
        </div>

        {/* Card 2: Average Code Health Score */}
        <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b0f17]/85 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl transition hover:border-white/[0.14]">
          <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-cyan-500/10 blur-2xl" />
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Avg Code Health Score
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-400">
              <Activity className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span
              className={`font-mono text-3xl font-bold tracking-tight tabular-nums ${
                avgStyle ? avgStyle.text : "text-zinc-500"
              }`}
            >
              {analytics.avgHealthScore !== null ? analytics.avgHealthScore : "—"}
            </span>
            {analytics.avgHealthScore !== null && avgStyle ? (
              <>
                <span className="font-mono text-xs text-zinc-500">/ 100</span>
                <span
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold ${avgStyle.gradeBg}`}
                >
                  Grade {scoreToGrade(analytics.avgHealthScore)}
                </span>
              </>
            ) : null}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800/90">
            <div
              className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${
                avgStyle ? avgStyle.bar : "from-zinc-700 to-zinc-700"
              }`}
              style={{ width: `${analytics.avgHealthScore ?? 0}%` }}
            />
          </div>
        </div>

        {/* Card 3: Critical Blockers Caught */}
        <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b0f17]/85 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl transition hover:border-white/[0.14]">
          <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-rose-500/10 blur-2xl" />
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Critical Blockers Caught
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-400">
              <ShieldAlert className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tracking-tight tabular-nums text-white">
              {analytics.totalCriticalCaught}
            </span>
            {analytics.openCriticalCount > 0 ? (
              <span className="rounded-md border border-red-500/35 bg-red-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-300">
                {analytics.openCriticalCount} open
              </span>
            ) : analytics.totalCriticalCaught > 0 ? (
              <span className="rounded-md border border-emerald-500/35 bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                All resolved
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 text-[11px] text-zinc-500">
            {analytics.totalCriticalCaught > 0
              ? `${analytics.fixedCriticalCount} verified fixed before FAT/SAT`
              : "Zero critical interlock or safety blockers"}
          </p>
        </div>

        {/* Card 4: Total Est. Rework Hours */}
        <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b0f17]/85 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl transition hover:border-white/[0.14]">
          <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-emerald-500/10 blur-2xl" />
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Total Est. Rework Hours
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tracking-tight tabular-nums text-white">
              {analytics.totalReworkHours}
              <span className="text-lg text-zinc-400">h</span>
            </span>
            {analytics.totalOpenFindings > 0 ? (
              <span className="rounded-md border border-white/[0.08] bg-zinc-900/90 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                {analytics.totalOpenFindings} open
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 text-[11px] text-zinc-500">
            {analytics.totalOpenFindings > 0
              ? "Remaining engineering remediation backlog"
              : "No open remediation hours remaining"}
          </p>
        </div>
      </section>

      {/* Search & Platform Filter Chips Bar */}
      {audits.length > 0 ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#0b0f17]/75 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] backdrop-blur-xl lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search integrator, plant, job code, or platform..."
              className="w-full rounded-xl border border-white/[0.08] bg-zinc-950/90 py-2 pl-9 pr-8 text-xs text-zinc-100 placeholder:text-zinc-500 transition focus:border-amber-400/70 focus:outline-none focus:ring-2 focus:ring-amber-500/15"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-500 transition hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          {/* Platform Filter Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
              <Filter className="h-3 w-3" />
              Platform:
            </span>
            <button
              type="button"
              onClick={() => setSelectedPlatform("all")}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                activePlatformFilter === "all"
                  ? "border-amber-400/60 bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/25"
                  : "border-white/[0.08] bg-zinc-950/70 text-zinc-400 hover:border-white/20 hover:text-zinc-200"
              }`}
            >
              All
              <span className="font-mono text-[10px] opacity-75">{audits.length}</span>
            </button>
            {availablePlatforms.map(([platformKey, count]) => {
              const pStyle = PLATFORM_BADGE_STYLES[platformKey];
              const isSelected = activePlatformFilter === platformKey;
              return (
                <button
                  key={platformKey}
                  type="button"
                  onClick={() =>
                    setSelectedPlatform((curr) => (curr === platformKey ? "all" : platformKey))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                    isSelected
                      ? `${pStyle.chip} ring-1 ring-white/15`
                      : "border-white/[0.08] bg-zinc-950/70 text-zinc-400 hover:border-white/20 hover:text-zinc-200"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${pStyle.dot}`} />
                  <span>{PLATFORM_CATALOG[platformKey].label}</span>
                  <span className="font-mono text-[10px] opacity-75">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Empty State vs Portfolio Table */}
      {audits.length === 0 ? (
        <div className="relative overflow-hidden rounded-3xl border border-dashed border-white/[0.12] bg-gradient-to-b from-[#0d121c]/90 to-[#080b12]/90 px-6 py-16 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
          <div className="pointer-events-none absolute left-1/2 top-0 h-44 w-72 -translate-x-1/2 rounded-full bg-amber-500/10 blur-3xl" />
          <div className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/12 text-amber-400 shadow-[0_0_30px_-8px_rgba(245,158,11,0.45)]">
            <Sparkles className="h-6 w-6" />
          </div>
          <h2 className="relative mt-4 text-lg font-bold tracking-tight text-white">
            Your Client Audit Portfolio Is Ready
          </h2>
          <p className="relative mx-auto mt-2 max-w-md text-xs leading-relaxed text-zinc-400">
            Upload a Rockwell, Siemens, Beckhoff, CODESYS, Schneider, Omron, or Mitsubishi PLC
            export—or launch one of 6 built-in industrial sample audits—to track pre-FAT health
            scores and generate client-ready PDF deliverables.
          </p>
          <div className="relative mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onNewAudit}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 px-5 py-2.5 text-xs font-bold text-zinc-950 shadow-[0_10px_28px_-8px_rgba(245,158,11,0.55)] transition hover:from-amber-400 hover:to-amber-300"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              Start First Client Audit
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/[0.12] bg-[#0b0f17]/60 px-6 py-12 text-center">
          <p className="text-sm font-semibold text-zinc-200">
            No audits match your current filters.
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Try clearing the search query or switching back to all PLC platforms.
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setSelectedPlatform("all");
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-amber-400/50 hover:text-amber-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filters
            </button>
          ) : null}
        </div>
      ) : (
        <div className="overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0b0f17]/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_20px_50px_-24px_rgba(0,0,0,0.8)] backdrop-blur-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.07] bg-zinc-950/90 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-zinc-400">
                <tr>
                  <th className="px-4 py-3.5">Project / Job</th>
                  <th className="px-4 py-3.5">Integrator &amp; Plant</th>
                  <th className="px-4 py-3.5">Platform</th>
                  <th className="px-4 py-3.5">Code Health</th>
                  <th className="px-4 py-3.5">Readiness &amp; Progress</th>
                  <th className="px-4 py-3.5">Date</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filtered.map((a) => {
                  const openCrit = a.findings.filter(
                    (f) =>
                      f.severity === "critical" &&
                      f.status !== "fixed" &&
                      f.status !== "dismissed"
                  ).length;
                  const fixedCount = a.findings.filter((f) => f.status === "fixed").length;
                  const totalFindings = a.findings.length;
                  const isCurrent = a.id === activeAuditId;
                  const healthStyle = getHealthBarColor(a.healthScore);
                  const platformStyle = PLATFORM_BADGE_STYLES[a.project.platform];

                  return (
                    <tr
                      key={a.id}
                      className={`group transition-colors ${
                        isCurrent
                          ? "bg-amber-500/[0.06] hover:bg-amber-500/[0.09]"
                          : "hover:bg-white/[0.03]"
                      }`}
                    >
                      <td className="relative px-4 py-3.5">
                        {isCurrent ? (
                          <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-amber-400" />
                        ) : null}
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-zinc-100 group-hover:text-white">
                            {a.project.projectName}
                          </span>
                          {isCurrent ? (
                            <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-amber-300">
                              Active
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 font-mono text-[10px] text-zinc-500">
                          <span>{a.projectCode}</span>
                          <span>•</span>
                          <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[9px] uppercase text-zinc-400">
                            {a.auditStage}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="font-medium text-zinc-200">{a.integratorName}</div>
                        <div className="mt-0.5 text-[11px] text-zinc-500">{a.clientName}</div>
                      </td>

                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[10px] font-semibold ${platformStyle.chip}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${platformStyle.dot}`} />
                          {a.project.platformLabel}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2 font-mono">
                          <span className={`text-sm font-bold tabular-nums ${healthStyle.text}`}>
                            {a.healthScore}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${healthStyle.gradeBg}`}
                          >
                            {a.grade}
                          </span>
                        </div>
                        {/* Visual Mini Health-Score Progress Bar */}
                        <div className="mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-zinc-800/90">
                          <div
                            className={`h-full rounded-full bg-gradient-to-r ${healthStyle.bar}`}
                            style={{ width: `${Math.max(4, Math.min(100, a.healthScore))}%` }}
                          />
                        </div>
                        {openCrit > 0 ? (
                          <div className="mt-1 inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-red-400">
                            <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
                            {openCrit} critical open
                          </div>
                        ) : null}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-col items-start gap-1.5">
                          {a.aiReview ? (
                            <VerdictBadge verdict={a.aiReview.integratorReadinessVerdict} />
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-zinc-900/90 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
                              Static Only
                            </span>
                          )}
                          {totalFindings > 0 ? (
                            <span className="font-mono text-[10px] text-zinc-500">
                              {fixedCount}/{totalFindings} findings fixed
                            </span>
                          ) : null}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 font-mono text-[11px] tabular-nums text-zinc-400">
                        {new Date(a.createdAt).toLocaleDateString()}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectAudit(a, "workbench")}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-zinc-900/90 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 transition hover:border-amber-400/50 hover:bg-amber-500/10 hover:text-amber-200"
                          >
                            <FolderOpen className="h-3.5 w-3.5" /> Open
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectAudit(a, "report")}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-zinc-900/90 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 transition hover:border-cyan-400/50 hover:bg-cyan-500/10 hover:text-cyan-200"
                          >
                            <FileText className="h-3.5 w-3.5" /> PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteAudit(a.id)}
                            className="rounded-xl p-1.5 text-zinc-500 transition hover:bg-red-500/12 hover:text-red-400"
                            aria-label="Delete audit"
                            title="Delete audit"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
