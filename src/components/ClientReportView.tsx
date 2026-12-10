"use client";

import {
  ArrowLeft,
  Building2,
  Download,
  FileJson,
  Printer,
  ShieldCheck,
} from "lucide-react";
import { CATEGORY_META, SeverityBadge, VerdictBadge } from "./ui-helpers";
import { generateMarkdownReport } from "@/lib/plc/report-markdown";
import type {
  AuditRecord,
  CompanyBranding,
  FindingCategory,
  FindingSeverity,
} from "@/lib/plc/types";

interface ClientReportViewProps {
  audit: AuditRecord;
  branding: CompanyBranding;
  onBackToWorkbench: () => void;
  onEditBranding: () => void;
}

const PRINT_SEVERITY_BORDER: Record<FindingSeverity, string> = {
  critical: "border-l-red-600",
  high: "border-l-orange-500",
  medium: "border-l-amber-500",
  low: "border-l-sky-600",
  info: "border-l-slate-400",
};

export function ClientReportView({
  audit,
  branding,
  onBackToWorkbench,
  onEditBranding,
}: ClientReportViewProps) {
  const effectiveAudit: AuditRecord = { ...audit, branding };
  const reportableFindings = effectiveAudit.findings.filter(
    (f) => f.status !== "dismissed"
  );

  const openFindings = reportableFindings.filter((f) => f.status !== "fixed");
  const fixedFindingsCount = reportableFindings.length - openFindings.length;
  const severitySummary = {
    critical: openFindings.filter((f) => f.severity === "critical").length,
    high: openFindings.filter((f) => f.severity === "high").length,
    medium: openFindings.filter((f) => f.severity === "medium").length,
    low: openFindings.filter((f) => f.severity === "low").length,
  };

  const estimatedReworkHours =
    effectiveAudit.aiReview?.estimatedRemediationHours ??
    Math.round(
      (openFindings.reduce((s, f) => s + f.estimatedFixMinutes, 0) / 60) * 10
    ) / 10;

  const handleDownloadMarkdown = () => {
    const md = generateMarkdownReport(effectiveAudit);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${effectiveAudit.projectCode}_${effectiveAudit.project.projectName}_AuditReport.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(effectiveAudit, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${effectiveAudit.projectCode}_${effectiveAudit.project.projectName}_AuditData.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-3 text-black sm:p-4 print:p-0">
      {/* Classic Win98 Raised Toolbar (hidden when printing) */}
      <div className="no-print win98-raised rounded-none">
        <div className="win98-titlebar flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-[11px]">
          <div className="flex items-center gap-1.5 font-bold">
            <Printer className="h-3.5 w-3.5 text-[#ffff80]" />
            <span>
              Print Preview &amp; Client Deliverable — {effectiveAudit.project.projectName}
            </span>
          </div>
          <span className="font-mono text-[10px] text-[#dce6ff]">
            White-Label PDF / Markdown / JSON
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5">
          <button
            type="button"
            onClick={onBackToWorkbench}
            className="win98-btn inline-flex items-center gap-1.5 rounded-none px-3 py-1.5 text-xs font-bold text-black"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#000080]" /> Back to Workbench
          </button>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onEditBranding}
              className="win98-btn inline-flex items-center gap-1.5 rounded-none px-3 py-1.5 text-xs font-bold text-black"
            >
              <Building2 className="h-3.5 w-3.5 text-[#000080]" /> Customize Company
              Branding
            </button>
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="win98-btn inline-flex items-center gap-1.5 rounded-none px-3 py-1.5 text-xs font-bold text-black"
            >
              <Download className="h-3.5 w-3.5 text-[#006600]" /> Markdown
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="win98-btn inline-flex items-center gap-1.5 rounded-none px-3 py-1.5 text-xs font-bold text-black"
            >
              <FileJson className="h-3.5 w-3.5 text-[#993300]" /> JSON
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="win98-btn-primary inline-flex items-center gap-1.5 rounded-none px-3.5 py-1.5 text-xs text-black"
            >
              <Printer className="h-3.5 w-3.5 text-[#000080]" /> Print / Save PDF
            </button>
          </div>
        </div>
      </div>

      {/* White-Label Paper Report Surface (Print Preview Well on Screen, Pure Paper on Print) */}
      <article className="print-only-container overflow-hidden rounded-none border-2 border-black bg-white text-slate-900 shadow-[4px_4px_0_rgba(0,0,0,0.35)]">
        {/* Crisp top letterhead accent rule */}
        <div className="h-2 w-full bg-[#000080]" />

        <div className="p-8 sm:p-12">
          {/* Letterhead */}
          <header className="flex flex-col justify-between gap-5 border-b-2 border-slate-900 pb-6 sm:flex-row sm:items-end">
            <div>
              <div className="flex items-center gap-2 text-[#000080]">
                <ShieldCheck className="h-5 w-5" />
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.18em]">
                  Independent PLC Code Audit Deliverable
                </span>
              </div>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
                {branding.companyName}
              </h1>
              <p className="mt-0.5 text-xs text-slate-600">{branding.tagline}</p>
            </div>
            <div className="space-y-0.5 text-left text-xs text-slate-600 sm:text-right">
              <div className="font-bold text-slate-950">{branding.auditorName}</div>
              <div className="text-[11px] text-slate-600">
                {branding.auditorCredentials}
              </div>
              <div className="text-[11px] text-slate-700">{branding.contactEmail}</div>
              <div className="pt-1 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                Report ID:{" "}
                <span className="font-semibold text-slate-700">
                  {effectiveAudit.id}
                </span>
              </div>
            </div>
          </header>

          {/* Engagement Metadata Grid */}
          <section className="mt-6 grid grid-cols-2 gap-4 border border-slate-300 bg-slate-50 p-4 text-xs sm:grid-cols-4">
            <div className="sm:border-r sm:border-slate-300 sm:pr-3">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                System Integrator
              </div>
              <div className="mt-1 font-semibold text-slate-950">
                {effectiveAudit.integratorName}
              </div>
            </div>
            <div className="sm:border-r sm:border-slate-300 sm:pr-3">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                End-User Plant
              </div>
              <div className="mt-1 font-semibold text-slate-950">
                {effectiveAudit.clientName}
              </div>
            </div>
            <div className="sm:border-r sm:border-slate-300 sm:pr-3">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Project / Machine
              </div>
              <div className="mt-1 font-semibold text-slate-950">
                {effectiveAudit.projectCode} • {effectiveAudit.machineType}
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Platform &amp; Audit Date
              </div>
              <div className="mt-1 font-semibold text-slate-950">
                {effectiveAudit.project.platformLabel} •{" "}
                {new Date(effectiveAudit.createdAt).toLocaleDateString()}
              </div>
              <div className="mt-0.5 font-mono text-[10px] uppercase text-slate-500">
                Stage: {effectiveAudit.auditStage}
              </div>
            </div>
          </section>

          {/* Executive Score & Verdict */}
          <section className="print-break-avoid mt-8 grid grid-cols-1 gap-6 sm:grid-cols-12">
            <div className="flex flex-col items-center justify-center border-2 border-slate-900 bg-slate-950 p-6 text-center text-white sm:col-span-4">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                Overall Code Health
              </div>
              <div className="mt-2.5 font-mono text-5xl font-extrabold tabular-nums tracking-tight text-amber-400">
                {effectiveAudit.healthScore}
                <span className="text-xl font-semibold text-slate-400">/100</span>
              </div>
              <div className="mt-1 font-mono text-xs font-bold tracking-widest text-slate-200">
                GRADE {effectiveAudit.grade}
              </div>
              {effectiveAudit.aiReview ? (
                <div className="mt-4">
                  <VerdictBadge
                    verdict={effectiveAudit.aiReview.integratorReadinessVerdict}
                    light
                  />
                </div>
              ) : null}
            </div>

            <div className="flex flex-col justify-between space-y-4 sm:col-span-8">
              <div>
                <h2 className="border-b border-slate-300 pb-1.5 text-xs font-bold uppercase tracking-[0.14em] text-slate-900">
                  1. Executive Summary
                </h2>
                <p className="mt-2.5 text-[13px] leading-relaxed text-slate-700">
                  {effectiveAudit.aiReview?.executiveSummary ||
                    `Static analysis evaluated ${effectiveAudit.project.metrics.totalRoutines} routine(s) and ${effectiveAudit.project.metrics.totalLines} lines of ${effectiveAudit.project.platformLabel} code for ${effectiveAudit.clientName}.`}
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                  <div className="border border-slate-300 bg-slate-50 px-3 py-2.5">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Open Findings
                    </div>
                    <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-950">
                      {openFindings.length}
                    </div>
                  </div>
                  <div className="border border-slate-300 bg-slate-50 px-3 py-2.5">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Downtime Risk
                    </div>
                    <div className="mt-0.5 font-mono text-lg font-bold uppercase text-red-700">
                      {effectiveAudit.aiReview?.downtimeRiskLevel || "MODERATE"}
                    </div>
                  </div>
                  <div className="border border-slate-300 bg-slate-50 px-3 py-2.5">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Est. Rework
                    </div>
                    <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-950">
                      {estimatedReworkHours}h
                    </div>
                  </div>
                </div>

                {/* Compact Severity Tally Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-300 bg-white px-3 py-2 font-mono text-[10px] text-slate-600">
                  <span className="font-semibold uppercase tracking-wider text-slate-500">
                    Severity Mix:
                  </span>
                  <div className="flex flex-wrap items-center gap-3 tabular-nums">
                    <span className="font-semibold text-red-700">
                      Critical: {severitySummary.critical}
                    </span>
                    <span className="font-semibold text-orange-700">
                      High: {severitySummary.high}
                    </span>
                    <span className="font-semibold text-amber-700">
                      Medium: {severitySummary.medium}
                    </span>
                    <span className="font-semibold text-sky-700">
                      Low: {severitySummary.low}
                    </span>
                    {fixedFindingsCount > 0 ? (
                      <span className="font-semibold text-emerald-700">
                        Fixed: {fixedFindingsCount}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Category Breakdown */}
          <section className="print-break-avoid mt-9">
            <h2 className="mb-3.5 border-b border-slate-300 pb-1.5 text-xs font-bold uppercase tracking-[0.14em] text-slate-900">
              2. Domain Health Breakdown
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {(Object.keys(CATEGORY_META) as FindingCategory[]).map((cat) => {
                const score = effectiveAudit.categoryScores[cat];
                return (
                  <div
                    key={cat}
                    className="border border-slate-300 bg-slate-50 p-3.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">
                        {CATEGORY_META[cat].shortLabel}
                      </span>
                      <span className="font-mono font-bold tabular-nums text-slate-950">
                        {score}/100
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden bg-slate-200">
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

          {/* Detailed Findings */}
          <section className="mt-9">
            <div className="mb-3.5 flex items-baseline justify-between border-b border-slate-300 pb-1.5">
              <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-900">
                3. Prioritized Remediation Schedule ({reportableFindings.length} Items)
              </h2>
              <span className="font-mono text-[10px] text-slate-500">
                {effectiveAudit.project.metrics.totalRoutines} routines •{" "}
                {effectiveAudit.project.metrics.totalLines} lines •{" "}
                {effectiveAudit.project.metrics.totalTags} tags
              </span>
            </div>

            <div className="space-y-4">
              {reportableFindings.map((f, index) => (
                <div
                  key={f.id}
                  className={`print-break-avoid border border-slate-300 border-l-4 p-4 ${
                    f.status === "fixed"
                      ? "border-l-emerald-600 bg-emerald-50/25"
                      : `${PRINT_SEVERITY_BORDER[f.severity]} bg-white`
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10px] font-semibold text-slate-400">
                        #{String(index + 1).padStart(2, "0")}
                      </span>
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
                      {f.lineNumber ? `:${f.lineNumber}` : ""} • ~{f.estimatedFixMinutes}m
                    </span>
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-slate-700">
                    {f.description}
                  </p>

                  <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="border border-rose-200 bg-rose-50/70 p-3 text-xs leading-relaxed text-rose-950">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-rose-700">
                        Operational Impact
                      </div>
                      <div className="mt-1">{f.impact}</div>
                    </div>
                    <div className="border border-emerald-200 bg-emerald-50/70 p-3 text-xs leading-relaxed text-emerald-950">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                        Recommended Fix
                      </div>
                      <div className="mt-1">{f.recommendation}</div>
                      {f.standardRef ? (
                        <div className="mt-1.5 font-mono text-[10px] text-emerald-700">
                          Ref: {f.standardRef}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {f.codeSnippet ? (
                    <pre className="mt-3 overflow-x-auto border border-slate-300 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-900">
                      {f.codeSnippet}
                    </pre>
                  ) : null}

                  {f.auditorNotes ? (
                    <div className="mt-2.5 border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
                      <strong className="font-mono text-[10px] uppercase tracking-wider text-amber-800">
                        Auditor Note:
                      </strong>{" "}
                      {f.auditorNotes}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </section>

          {/* FAT Verification Sign-off */}
          {effectiveAudit.aiReview?.fatChecklist?.length ? (
            <section className="print-break-avoid mt-9">
              <h2 className="mb-3.5 border-b border-slate-300 pb-1.5 text-xs font-bold uppercase tracking-[0.14em] text-slate-900">
                4. Pre-FAT / Commissioning Verification Sign-Off
              </h2>
              <div className="overflow-hidden border border-slate-300">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-300 bg-slate-100 font-mono text-[10px] uppercase tracking-wider text-slate-600">
                      <th className="w-16 border-r border-slate-300 px-3 py-2.5">
                        Pass
                      </th>
                      <th className="w-28 border-r border-slate-300 px-3 py-2.5">
                        Priority
                      </th>
                      <th className="w-40 border-r border-slate-300 px-3 py-2.5">
                        Routine
                      </th>
                      <th className="px-3 py-2.5">Verification Procedure</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {effectiveAudit.aiReview.fatChecklist.map((item, idx) => (
                      <tr key={idx}>
                        <td className="border-r border-slate-200 px-3 py-2.5 font-mono text-slate-700">
                          [ &nbsp; ]
                        </td>
                        <td className="border-r border-slate-200 px-3 py-2.5 font-mono text-[10px] font-bold uppercase text-slate-700">
                          {item.priority}
                        </td>
                        <td className="border-r border-slate-200 px-3 py-2.5 font-mono text-[11px] text-slate-600">
                          {item.routine}
                        </td>
                        <td className="px-3 py-2.5 text-slate-800">
                          <div className="font-semibold text-slate-900">{item.item}</div>
                          <div className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                            {item.rationale}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {/* Formal Deliverable Sign-Off Block */}
          <section className="print-break-avoid mt-9 grid grid-cols-1 gap-6 border-t border-slate-300 pt-6 text-xs sm:grid-cols-3">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                Lead Controls Auditor
              </div>
              <div className="mt-6 border-b border-slate-400" />
              <div className="mt-1 text-[11px] text-slate-600">
                {branding.auditorName} • Date
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                System Integrator Representative
              </div>
              <div className="mt-6 border-b border-slate-400" />
              <div className="mt-1 text-[11px] text-slate-600">
                {effectiveAudit.integratorName} • Date
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                Plant Engineering Acceptance
              </div>
              <div className="mt-6 border-b border-slate-400" />
              <div className="mt-1 text-[11px] text-slate-600">
                {effectiveAudit.clientName} • Date
              </div>
            </div>
          </section>

          {/* Footer Disclaimer */}
          <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-slate-300 pt-4 text-[11px] text-slate-500">
            <span className="font-medium text-slate-600">
              {branding.companyName} • {branding.website}
            </span>
            <span>
              Independent PLC audit report — final on-machine safety validation remains
              under licensed PE / site safety responsibility.
            </span>
          </footer>
        </div>
      </article>
    </div>
  );
}
