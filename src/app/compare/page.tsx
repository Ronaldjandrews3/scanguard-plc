"use client";

import { useMemo, useState } from "react";
import { RaMark } from "@/components/RaMark";
import { ArrowUpRight, RotateCcw } from "lucide-react";
import { FindingComparison } from "@/components/FindingComparison";
import { BASE_GUARDS, inspectExample, METRICS, REVIEW_GUARDS } from "@/lib/plc/revision-example";

function Routine({ label, audit }: { label: string; audit: ReturnType<typeof inspectExample> }) {
  const flagged = new Set(audit.findings.map((finding) => finding.lineNumber));
  return (
    <section className="sg-routine min-w-0">
      <h2 className="flex items-center justify-between px-4 py-2 text-sm font-bold">
        {label}
        <span className="font-mono text-xs">{flagged.size} flagged</span>
      </h2>
      <pre className="py-3 font-mono text-[13px] leading-5 sm:text-sm">
        {audit.lines.map(({ lineNumber, text }) => {
          const hit = flagged.has(lineNumber);
          return (
            <code
              key={lineNumber}
              className={`flex gap-2 pr-1 ${hit ? "sg-hit font-bold" : text.startsWith("//") ? "text-[#9dbca6]" : "text-paper"}`}
            >
              <span className="w-10 shrink-0 select-none border-r border-[#636760] pr-1 text-right">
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
    <>
      <header className="sg-mast">
        <RaMark />
        <span className="sg-name">ScanGuard PLC</span>
        <a href="/" className="sg-btn ml-auto inline-flex items-center gap-2 px-3 py-2 text-sm">
          <span className="hidden sm:inline">Open audit studio</span>
          <span className="sm:hidden">Studio</span>
          <ArrowUpRight size={15} />
        </a>
      </header>
      <main className="sg-compare mx-auto max-w-[1180px] space-y-5 text-sm">
        <div>
          <div className="sg-label sg-kicker">Siemens SCL / FB_ShiftSummary / Synthetic demo</div>
          <h1>Can the same finding count hide a new defect?</h1>
          <p>
            A shift report divides by cycle time, total parts and sample duration. Each can be zero
            at startup. Toggle the checks in B and compare the flagged lines.
          </p>
        </div>
        <fieldset className="sg-checks flex flex-wrap items-center gap-2">
          <legend className="sg-label mb-2">B · Check for a positive denominator</legend>
          {METRICS.map(({ input, label }) => (
            <label
              key={input}
              className="flex cursor-pointer items-center gap-2 px-3 py-2 font-bold"
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-rust"
                checked={guards[input]}
                onChange={(event) => setGuards({ ...guards, [input]: event.target.checked })}
              />
              {label}
            </label>
          ))}
          <button
            type="button"
            className="sg-btn ml-auto flex items-center gap-2 px-3 py-2"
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
        <p className="text-xs leading-relaxed text-muted">
          Expand a finding for evidence. This local example shows one static rule on the block body.
          It checks nearby lines for guards and cannot verify runtime behavior. No upload, AI call
          or saved audit.
        </p>
      </main>
    </>
  );
}
