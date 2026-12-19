"use client";

import { useMemo, useState } from "react";
import { GitCompare, RotateCcw } from "lucide-react";
import { FindingComparison } from "@/components/FindingComparison";
import { BASE_GUARDS, inspectExample, METRICS, REVIEW_GUARDS } from "@/lib/plc/revision-example";

function Routine({ label, audit }: { label: string; audit: ReturnType<typeof inspectExample> }) {
  const flagged = new Set(audit.findings.map((finding) => finding.lineNumber));
  return (
    <section className="win98-sunken min-w-0">
      <h2 className="flex items-center justify-between bg-[#dedede] px-2 py-1 text-sm font-bold">
        {label}
        <span className="font-mono text-xs">{flagged.size} flagged</span>
      </h2>
      <pre className="py-1 font-mono text-[13px] leading-5 sm:text-sm">
        {audit.lines.map(({ lineNumber, text }) => {
          const hit = flagged.has(lineNumber);
          return (
            <code
              key={lineNumber}
              className={`flex gap-2 pr-1 ${hit ? "bg-[#ffe1cd] font-bold text-[#812800]" : text.startsWith("//") ? "text-[#166239]" : "text-[#000080]"}`}
            >
              <span className="w-10 shrink-0 select-none border-r border-[#ccc] pr-1 text-right">
                {hit && <span aria-label="Flagged">! </span>}
                {lineNumber}
              </span>
              <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</span>
            </code>
          );
        })}
      </pre>
    </section>
  );
}

export default function ComparePage() {
  const [guards, setGuards] = useState(REVIEW_GUARDS);
  const base = useMemo(() => inspectExample(BASE_GUARDS), []);
  const review = useMemo(() => inspectExample(guards), [guards]);

  return (
    <main className="mx-auto max-w-[1140px] p-2 md:p-6">
      <div className="win98-window">
        <div className="win98-titlebar flex flex-wrap items-center justify-between gap-2 px-2 py-1">
          <span className="flex items-center gap-2 text-sm">
            <GitCompare className="h-4 w-4 text-yellow-200" />
            ScanGuard PLC 98 · Revision comparison
          </span>
          <a href="/" className="win98-btn px-2 py-1 text-xs">
            Open audit studio
          </a>
        </div>
        <div className="space-y-3 p-3 text-sm sm:p-4">
          <div className="win98-sunken p-3">
            <div className="font-mono text-xs font-bold text-[#000080]">
              SIEMENS SCL · FB_ShiftSummary · SYNTHETIC DEMO
            </div>
            <h1 className="mt-1 text-xl font-bold">Can the same finding count hide a new defect?</h1>
            <p className="mt-1">
              A shift report divides by cycle time, total parts and sample duration. Each can be zero
              at startup. Toggle the checks in B and compare the flagged lines.
            </p>
          </div>
          <fieldset className="win98-groupbox flex flex-wrap items-center gap-2 p-2">
            <legend className="px-1 font-bold">B · Check for a positive denominator</legend>
            {METRICS.map(({ input, label }) => (
              <label
                key={input}
                className="win98-raised flex cursor-pointer items-center gap-2 px-2 py-2 font-bold"
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[#000080]"
                  checked={guards[input]}
                  onChange={(event) => setGuards({ ...guards, [input]: event.target.checked })}
                />
                {label}
              </label>
            ))}
            <button
              type="button"
              className="win98-btn ml-auto flex items-center gap-2 px-3 py-2"
              onClick={() => setGuards(REVIEW_GUARDS)}
            >
              <RotateCcw className="h-4 w-4" /> Reset example
            </button>
          </fieldset>
          <div className="flex flex-col gap-3">
            <div className="space-y-2 lg:order-2">
              <h2 className="font-bold">PLC-LOG-003 · Unguarded divisions</h2>
              <FindingComparison before={base.findings} after={review.findings} />
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              <Routine label="A · Baseline" audit={base} />
              <Routine label="B · Candidate" audit={review} />
            </div>
          </div>
          <p className="win98-status-cell p-2 text-xs">
            Expand a finding for evidence. This local example shows one static rule on the block body.
            It checks nearby lines for guards and cannot verify runtime behavior. No upload, AI call
            or saved audit.
          </p>
        </div>
      </div>
    </main>
  );
}
