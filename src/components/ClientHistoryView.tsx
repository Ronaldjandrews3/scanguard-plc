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
  Trash2,
  X,
} from "lucide-react";
import { SavedAuditComparison } from "./SavedAuditComparison";
import { VerdictBadge } from "./ui-helpers";
import { PLATFORM_CATALOG, type AuditRecord, type PlcPlatform } from "@/lib/plc/types";

interface ClientHistoryViewProps {
  audits: AuditRecord[];
  activeAuditId: string | null;
  onSelectAudit: (audit: AuditRecord, view: "workbench" | "report") => void;
  onDeleteAudit: (id: string) => void;
  onNewAudit: () => void;
}

const PLATFORM_WIN98_STYLES: Record<
  PlcPlatform,
  { swatch: string; badge: string; shortLabel: string }
> = {
  rockwell: {
    swatch: "bg-[#cc0000]",
    badge: "border-[#990000] bg-[#fff0f0] text-[#800000]",
    shortLabel: "Rockwell",
  },
  siemens: {
    swatch: "bg-[#008080]",
    badge: "border-[#006666] bg-[#eef9f9] text-[#005555]",
    shortLabel: "Siemens TIA",
  },
  beckhoff: {
    swatch: "bg-[#b85c00]",
    badge: "border-[#994d00] bg-[#fff5eb] text-[#7a3d00]",
    shortLabel: "TwinCAT 3",
  },
  codesys: {
    swatch: "bg-[#000080]",
    badge: "border-[#000080] bg-[#eef2ff] text-[#000080]",
    shortLabel: "CODESYS",
  },
  schneider: {
    swatch: "bg-[#007a33]",
    badge: "border-[#006622] bg-[#edfaef] text-[#005522]",
    shortLabel: "Schneider",
  },
  omron: {
    swatch: "bg-[#0055aa]",
    badge: "border-[#004488] bg-[#edf5ff] text-[#003d7a]",
    shortLabel: "Omron",
  },
  mitsubishi: {
    swatch: "bg-[#800080]",
    badge: "border-[#660066] bg-[#faf0fa] text-[#660066]",
    shortLabel: "Mitsubishi",
  },
  "generic-iec": {
    swatch: "bg-[#404040]",
    badge: "border-[#606060] bg-[#efefef] text-[#222222]",
    shortLabel: "IEC 61131-3",
  },
};

function getHealthWin98Palette(score: number): {
  text: string;
  gradeBox: string;
  barColor: string;
} {
  if (score >= 85) {
    return {
      text: "text-[#006400]",
      gradeBox: "border-[#006400] bg-[#d8f5d8] text-[#004d00]",
      barColor: "#008000",
    };
  }
  if (score >= 70) {
    return {
      text: "text-[#000080]",
      gradeBox: "border-[#000080] bg-[#dde8ff] text-[#000080]",
      barColor: "#000080",
    };
  }
  if (score >= 50) {
    return {
      text: "text-[#994d00]",
      gradeBox: "border-[#996600] bg-[#fff3c4] text-[#663d00]",
      barColor: "#cc6600",
    };
  }
  return {
    text: "text-[#aa0000]",
    gradeBox: "border-[#aa0000] bg-[#ffd8d8] text-[#800000]",
    barColor: "#cc0000",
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
    analytics.avgHealthScore !== null
      ? getHealthWin98Palette(analytics.avgHealthScore)
      : null;

  const hasActiveFilters = query.trim().length > 0 || activePlatformFilter !== "all";

  return (
    <div className="mx-auto max-w-[1320px] space-y-3.5 p-3 text-[#000000] sm:p-4">
      {/* Main Portfolio Window Frame */}
      <section className="win98-window rounded-none bg-[#c0c0c0]">
        <div className="win98-titlebar flex items-center justify-between gap-2 px-2 py-1 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <Layers className="h-3.5 w-3.5 shrink-0 text-[#ffff00]" />
            <span className="truncate font-bold text-[#ffffff]">
              Client Audit Portfolio — Integrator Engagement Explorer
            </span>
          </div>
          <span className="shrink-0 font-mono text-[10px] text-[#ffff99]">
            {audits.length} {audits.length === 1 ? "Record" : "Records"}
          </span>
        </div>

        <div className="space-y-3 p-3">
          {/* Header Action Strip */}
          <div className="flex flex-col justify-between gap-2.5 border-b border-[#808080] pb-2.5 shadow-[0_1px_0_#ffffff] sm:flex-row sm:items-center">
            <div>
              <h1 className="text-sm font-bold text-[#000000] sm:text-base">
                Integrator Engagement Ledger
              </h1>
              <p className="text-[11px] text-[#333333]">
                Track pre-FAT PLC health scores, critical interlock blockers caught, and
                white-label client PDF deliverables.
              </p>
            </div>
            <button
              type="button"
              onClick={onNewAudit}
              className="win98-btn-primary inline-flex shrink-0 items-center justify-center gap-1.5 rounded-none px-3.5 py-1.5 text-xs font-bold text-[#000000]"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5] text-[#000080]" />
              New Client Audit
            </button>
          </div>

          {/* Top 4-Cell Classic Recessed KPI Strip inside Win98 GroupBoxes */}
          <div
            aria-label="Portfolio analytics summary"
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
          >
            {/* KPI 1: Total Client Audits */}
            <fieldset className="win98-groupbox rounded-none p-2">
              <legend className="flex items-center gap-1 px-1 text-[11px] font-bold text-[#000000]">
                <Layers className="h-3 w-3 text-[#000080]" />
                Total Client Audits
              </legend>
              <div className="win98-sunken mt-1 rounded-none bg-[#ffffff] px-2.5 py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-2xl font-bold leading-none tabular-nums text-[#000080]">
                    {analytics.totalAudits}
                  </span>
                  {analytics.platformCount > 0 ? (
                    <span className="border border-[#808080] bg-[#efefef] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#000000]">
                      {analytics.platformCount}{" "}
                      {analytics.platformCount === 1 ? "platform" : "platforms"}
                    </span>
                  ) : null}
                </div>
                <div className="mt-1.5 truncate text-[10px] text-[#404040]">
                  {analytics.uniqueIntegrators > 0
                    ? `${analytics.uniqueIntegrators} active ${
                        analytics.uniqueIntegrators === 1 ? "integrator" : "integrators"
                      } tracked`
                    : "Run an audit to populate metrics"}
                </div>
              </div>
            </fieldset>

            {/* KPI 2: Avg Health Score */}
            <fieldset className="win98-groupbox rounded-none p-2">
              <legend className="flex items-center gap-1 px-1 text-[11px] font-bold text-[#000000]">
                <Activity className="h-3 w-3 text-[#000080]" />
                Avg Health Score
              </legend>
              <div className="win98-sunken mt-1 rounded-none bg-[#ffffff] px-2.5 py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1">
                    <span
                      className={`font-mono text-2xl font-bold leading-none tabular-nums ${
                        avgStyle ? avgStyle.text : "text-[#666666]"
                      }`}
                    >
                      {analytics.avgHealthScore !== null ? analytics.avgHealthScore : "—"}
                    </span>
                    {analytics.avgHealthScore !== null ? (
                      <span className="font-mono text-[11px] text-[#404040]">/100</span>
                    ) : null}
                  </div>
                  {analytics.avgHealthScore !== null && avgStyle ? (
                    <span
                      className={`border px-1.5 py-0.5 font-mono text-[10px] font-bold ${avgStyle.gradeBox}`}
                    >
                      GRADE {scoreToGrade(analytics.avgHealthScore)}
                    </span>
                  ) : null}
                </div>
                <div className="win98-progress mt-1.5 h-3 w-full">
                  <div
                    className="win98-progress-fill"
                    style={{
                      width: `${analytics.avgHealthScore ?? 0}%`,
                      ["--win98-progress-color" as string]: "#000080",
                    }}
                  />
                </div>
              </div>
            </fieldset>

            {/* KPI 3: Critical Blockers Caught */}
            <fieldset className="win98-groupbox rounded-none p-2">
              <legend className="flex items-center gap-1 px-1 text-[11px] font-bold text-[#000000]">
                <ShieldAlert className="h-3 w-3 text-[#aa0000]" />
                Critical Blockers Caught
              </legend>
              <div className="win98-sunken mt-1 rounded-none bg-[#ffffff] px-2.5 py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-2xl font-bold leading-none tabular-nums text-[#800000]">
                    {analytics.totalCriticalCaught}
                  </span>
                  {analytics.openCriticalCount > 0 ? (
                    <span className="border border-[#aa0000] bg-[#ffd8d8] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#800000]">
                      {analytics.openCriticalCount} OPEN
                    </span>
                  ) : analytics.totalCriticalCaught > 0 ? (
                    <span className="border border-[#006400] bg-[#d8f5d8] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#004d00]">
                      ALL FIXED
                    </span>
                  ) : null}
                </div>
                <div className="mt-1.5 truncate text-[10px] text-[#404040]">
                  {analytics.totalCriticalCaught > 0
                    ? `${analytics.fixedCriticalCount} verified fixed before FAT/SAT`
                    : "Zero critical interlock blockers"}
                </div>
              </div>
            </fieldset>

            {/* KPI 4: Est. Rework Hours */}
            <fieldset className="win98-groupbox rounded-none p-2">
              <legend className="flex items-center gap-1 px-1 text-[11px] font-bold text-[#000000]">
                <Clock className="h-3 w-3 text-[#000080]" />
                Est. Rework Hours
              </legend>
              <div className="win98-sunken mt-1 rounded-none bg-[#ffffff] px-2.5 py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-2xl font-bold leading-none tabular-nums text-[#000000]">
                    {analytics.totalReworkHours}
                    <span className="text-sm font-normal text-[#404040]">h</span>
                  </span>
                  {analytics.totalOpenFindings > 0 ? (
                    <span className="border border-[#808080] bg-[#efefef] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#000000]">
                      {analytics.totalOpenFindings} open
                    </span>
                  ) : null}
                </div>
                <div className="mt-1.5 truncate text-[10px] text-[#404040]">
                  {analytics.totalOpenFindings > 0
                    ? "Remaining remediation backlog"
                    : "No open remediation hours left"}
                </div>
              </div>
            </fieldset>
          </div>

          {audits.length > 0 && <SavedAuditComparison audits={audits} />}

          {/* Search & Raised Platform Filter Toolbar */}
          {audits.length > 0 ? (
            <div className="win98-sunken-gray flex flex-col gap-2 rounded-none bg-[#c0c0c0] p-2 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative flex w-full items-center lg:max-w-xs">
                <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-[#404040]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find integrator, plant, job code..."
                  className="win98-input w-full rounded-none py-1 pl-7 pr-7 text-xs text-[#000000]"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setQuery("")}
                    className="win98-btn absolute right-1 inline-flex h-5 w-5 items-center justify-center rounded-none p-0 text-[#000000]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#000000]">
                  <Filter className="h-3 w-3 text-[#000080]" />
                  Platform:
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedPlatform("all")}
                  className={`inline-flex items-center gap-1 rounded-none px-2 py-1 text-[11px] ${
                    activePlatformFilter === "all"
                      ? "win98-sunken !bg-[#000080] !text-[#ffffff] font-bold"
                      : "win98-btn font-medium text-[#000000]"
                  }`}
                >
                  All
                  <span
                    className={`font-mono text-[10px] ${
                      activePlatformFilter === "all" ? "text-[#ffff99]" : "text-[#404040]"
                    }`}
                  >
                    ({audits.length})
                  </span>
                </button>
                {availablePlatforms.map(([platformKey, count]) => {
                  const pStyle = PLATFORM_WIN98_STYLES[platformKey];
                  const isSelected = activePlatformFilter === platformKey;
                  return (
                    <button
                      key={platformKey}
                      type="button"
                      title={PLATFORM_CATALOG[platformKey].label}
                      onClick={() =>
                        setSelectedPlatform((curr) =>
                          curr === platformKey ? "all" : platformKey
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-none px-2 py-1 text-[11px] ${
                        isSelected
                          ? "win98-sunken !bg-[#000080] !text-[#ffffff] font-bold"
                          : "win98-btn font-medium text-[#000000]"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 shrink-0 rounded-none border ${
                          isSelected ? "border-[#ffffff]" : "border-[#000000]"
                        } ${pStyle.swatch}`}
                      />
                      <span>{pStyle.shortLabel}</span>
                      <span
                        className={`font-mono text-[10px] ${
                          isSelected ? "text-[#ffff99]" : "text-[#404040]"
                        }`}
                      >
                        ({count})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Explorer Details View Table / Empty States */}
          {audits.length === 0 ? (
            <div className="win98-sunken flex flex-col items-center justify-center rounded-none bg-[#ffffff] px-6 py-12 text-center">
              <div className="win98-raised flex h-12 w-12 items-center justify-center rounded-none bg-[#c0c0c0] text-[#000080]">
                <FolderOpen className="h-6 w-6" />
              </div>
              <h2 className="mt-3 text-sm font-bold text-[#000000]">
                No Saved Client Audits Yet
              </h2>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-[#333333]">
                Upload a Rockwell, Siemens, Beckhoff, CODESYS, Schneider, Omron, or Mitsubishi
                PLC export—or launch one of the 6 sample projects—to populate the engagement
                ledger.
              </p>
              <button
                type="button"
                onClick={onNewAudit}
                className="win98-btn-primary mt-4 inline-flex items-center gap-1.5 rounded-none px-4 py-1.5 text-xs font-bold text-[#000000]"
              >
                <Plus className="h-3.5 w-3.5 text-[#000080]" />
                Start First Client Audit
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="win98-sunken flex flex-col items-center justify-center rounded-none bg-[#ffffff] px-6 py-10 text-center">
              <p className="text-xs font-bold text-[#000000]">
                No audit records match your current search or platform filter.
              </p>
              <p className="mt-1 text-[11px] text-[#404040]">
                Clear the search box or switch back to All platforms to view every record.
              </p>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setSelectedPlatform("all");
                  }}
                  className="win98-btn mt-3 inline-flex items-center gap-1.5 rounded-none px-3 py-1 text-xs font-bold text-[#000000]"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[#000080]" />
                  Reset Filters
                </button>
              ) : null}
            </div>
          ) : (
            <div className="win98-sunken rounded-none bg-[#ffffff]">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs lg:table-fixed">
                  <thead>
                    <tr className="bg-[#c0c0c0] text-[11px] text-[#000000] select-none">
                      <th className="w-[21%] border-b border-r border-[#808080] px-2.5 py-1.5 font-bold shadow-[inset_1px_1px_0_#ffffff]">
                        Project / Job
                      </th>
                      <th className="w-[17%] border-b border-r border-[#808080] px-2.5 py-1.5 font-bold shadow-[inset_1px_1px_0_#ffffff]">
                        Integrator &amp; Plant
                      </th>
                      <th className="w-[12%] border-b border-r border-[#808080] px-2 py-1.5 font-bold shadow-[inset_1px_1px_0_#ffffff]">
                        Platform
                      </th>
                      <th className="w-[12%] border-b border-r border-[#808080] px-2 py-1.5 font-bold shadow-[inset_1px_1px_0_#ffffff]">
                        Code Health
                      </th>
                      <th className="w-[17%] border-b border-r border-[#808080] px-2 py-1.5 font-bold shadow-[inset_1px_1px_0_#ffffff]">
                        Readiness
                      </th>
                      <th className="w-[7%] border-b border-r border-[#808080] px-2 py-1.5 font-bold shadow-[inset_1px_1px_0_#ffffff]">
                        Date
                      </th>
                      <th className="w-[14%] min-w-[148px] border-b border-[#808080] px-2 py-1.5 text-right font-bold shadow-[inset_1px_1px_0_#ffffff]">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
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
                      const healthStyle = getHealthWin98Palette(a.healthScore);
                      const platformStyle = PLATFORM_WIN98_STYLES[a.project.platform];

                      return (
                        <tr
                          key={a.id}
                          className={`border-b border-[#e0e0e0] ${
                            isCurrent
                              ? "bg-[#000080] text-[#ffffff]"
                              : "bg-[#ffffff] text-[#000000] hover:bg-[#eef4ff]"
                          }`}
                        >
                          {/* Project / Job */}
                          <td className="px-2.5 py-2 align-middle">
                            <div className="flex items-center gap-1.5">
                              <span
                                title={a.project.projectName}
                                className={`truncate text-xs font-bold ${
                                  isCurrent ? "text-[#ffffff]" : "text-[#000000]"
                                }`}
                              >
                                {a.project.projectName}
                              </span>
                              {isCurrent ? (
                                <span className="shrink-0 border border-[#ffff00] bg-[#ffff00] px-1 py-0 font-mono text-[9px] font-bold uppercase text-[#000000]">
                                  OPEN
                                </span>
                              ) : null}
                            </div>
                            <div
                              className={`mt-0.5 flex items-center gap-1 truncate font-mono text-[10px] ${
                                isCurrent ? "text-[#dfdfdf]" : "text-[#404040]"
                              }`}
                            >
                              <span className="truncate">{a.projectCode}</span>
                              <span>·</span>
                              <span className="uppercase">{a.auditStage}</span>
                            </div>
                          </td>

                          {/* Integrator & Plant */}
                          <td className="px-2.5 py-2 align-middle">
                            <div
                              title={a.integratorName}
                              className={`truncate text-xs font-medium ${
                                isCurrent ? "text-[#ffffff]" : "text-[#000000]"
                              }`}
                            >
                              {a.integratorName}
                            </div>
                            <div
                              title={a.clientName}
                              className={`mt-0.5 truncate text-[10px] ${
                                isCurrent ? "text-[#dfdfdf]" : "text-[#404040]"
                              }`}
                            >
                              {a.clientName}
                            </div>
                          </td>

                          {/* Platform */}
                          <td className="px-2 py-2 align-middle">
                            <span
                              title={a.project.platformLabel}
                              className={`inline-flex max-w-full items-center gap-1 truncate rounded-none border px-1.5 py-0.5 font-mono text-[10px] font-bold ${platformStyle.badge}`}
                            >
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-none ${platformStyle.swatch}`}
                              />
                              <span className="truncate">{platformStyle.shortLabel}</span>
                            </span>
                          </td>

                          {/* Code Health + Segmented Navy Bar */}
                          <td className="px-2 py-2 align-middle">
                            <div className="flex items-center gap-1.5 font-mono">
                              <span
                                className={`text-xs font-bold tabular-nums ${
                                  isCurrent ? "text-[#ffffff]" : healthStyle.text
                                }`}
                              >
                                {a.healthScore}
                              </span>
                              <span
                                className={`border px-1 py-0 text-[10px] font-bold leading-tight ${healthStyle.gradeBox}`}
                              >
                                {a.grade}
                              </span>
                            </div>
                            <div className="win98-progress mt-1 h-2.5 w-full max-w-[88px]">
                              <div
                                className="win98-progress-fill"
                                style={{
                                  width: `${Math.max(6, Math.min(100, a.healthScore))}%`,
                                  ["--win98-progress-color" as string]: "#000080",
                                }}
                              />
                            </div>
                            {openCrit > 0 ? (
                              <div
                                className={`mt-0.5 font-mono text-[10px] font-bold ${
                                  isCurrent ? "text-[#ffff80]" : "text-[#aa0000]"
                                }`}
                              >
                                {openCrit} crit open
                              </div>
                            ) : null}
                          </td>

                          {/* Readiness & Fix Progress */}
                          <td className="px-2 py-2 align-middle">
                            <div className="flex flex-col items-start gap-1">
                              {a.aiReview ? (
                                <div className="max-w-full [&>span]:whitespace-normal [&>span]:text-[10px] [&>span]:leading-tight">
                                  <VerdictBadge
                                    verdict={a.aiReview.integratorReadinessVerdict}
                                  />
                                </div>
                              ) : (
                                <span className="inline-flex items-center gap-1 border border-[#000080] bg-[#eef2ff] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#000080]">
                                  <span className="h-1.5 w-1.5 bg-[#000080]" />
                                  Static Only
                                </span>
                              )}
                              {totalFindings > 0 ? (
                                <span
                                  className={`font-mono text-[10px] ${
                                    isCurrent ? "text-[#dfdfdf]" : "text-[#404040]"
                                  }`}
                                >
                                  {fixedCount}/{totalFindings} fixed
                                </span>
                              ) : null}
                            </div>
                          </td>

                          {/* Date */}
                          <td
                            className={`px-2 py-2 align-middle font-mono text-[10px] tabular-nums whitespace-nowrap ${
                              isCurrent ? "text-[#ffffff]" : "text-[#333333]"
                            }`}
                          >
                            {new Date(a.createdAt).toLocaleDateString()}
                          </td>

                          {/* Compact Actions — Guaranteed Fit Without Clipping */}
                          <td className="px-2 py-2 align-middle">
                            <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => onSelectAudit(a, "workbench")}
                                className="win98-btn inline-flex items-center gap-1 rounded-none px-1.5 py-1 text-[11px] font-bold text-[#000000]"
                              >
                                <FolderOpen className="h-3 w-3 text-[#996600]" />
                                Open
                              </button>
                              <button
                                type="button"
                                onClick={() => onSelectAudit(a, "report")}
                                className="win98-btn inline-flex items-center gap-1 rounded-none px-1.5 py-1 text-[11px] font-bold text-[#000000]"
                              >
                                <FileText className="h-3 w-3 text-[#000080]" />
                                PDF
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteAudit(a.id)}
                                className="win98-btn inline-flex items-center justify-center rounded-none px-1.5 py-1 text-[#800000]"
                                aria-label={`Delete ${a.project.projectName}`}
                                title="Delete audit"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Explorer Details Footer Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#808080] bg-[#c0c0c0] px-2.5 py-1 text-[11px] text-[#000000]">
                <span>
                  Showing <strong>{filtered.length}</strong> of{" "}
                  <strong>{audits.length}</strong> client audit{" "}
                  {audits.length === 1 ? "record" : "records"}
                </span>
                <span className="font-mono text-[10px] text-[#333333]">
                  Highlighted navy row = active workbench project
                </span>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
