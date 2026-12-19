import { compareStaticFindings, type FindingChange } from "@/lib/plc/compare";
import type { AuditFinding } from "@/lib/plc/types";
import { SeverityBadge } from "./ui-helpers";

const labels = {
  new: ["New", "bg-[#ffe2dd] text-[#8a180c]"],
  retained: ["In both", "bg-[#fff2bd] text-[#623900]"],
  absent: ["Baseline only", "bg-[#d9eaff] text-[#00216b]"],
} as const;

function location(f: AuditFinding) {
  if (f.rungNumber !== undefined) return `Rung ${f.rungNumber}`;
  if (f.lineNumber !== undefined) return `L${f.lineNumber}`;
  return "Project";
}

function Evidence({ change }: { change: FindingChange }) {
  const finding = change.kind === "absent" ? change.before : change.after;
  const [label, style] = labels[change.kind];
  return (
    <details className="border-b border-[#ddd] last:border-0">
      <summary className="cursor-pointer p-2 hover:bg-[#f0f6ff]">
        <span className={`inline-block min-w-24 px-1.5 py-0.5 font-bold ${style}`}>{label}</span>
        <span className="ml-2 font-mono text-xs font-bold text-[#000080]">{finding.ruleId}</span>
        <span className="mx-2 break-words">{finding.title}</span>
        <span className="inline-block font-mono text-xs">
          {"before" in change && `A · ${location(change.before)} `}
          {"after" in change && `B · ${location(change.after)}`}
        </span>
      </summary>
      <div className="space-y-1 bg-[#f4f4f4] p-3 [overflow-wrap:anywhere]">
        <SeverityBadge severity={finding.severity} />
        <strong className="ml-2">
          {[finding.programName, finding.routineName].filter(Boolean).join(" / ")}
        </strong>
        <p>{finding.description}</p>
        {finding.codeSnippet && finding.category !== "ot-security" && (
          <pre className="whitespace-pre-wrap border-l-4 border-[#000080] bg-white p-2">
            {finding.codeSnippet}
          </pre>
        )}
      </div>
    </details>
  );
}

export function FindingComparison({
  before,
  after,
}: {
  before: AuditFinding[];
  after: AuditFinding[];
}) {
  const result = compareStaticFindings(before, after);
  return (
    <div className="win98-sunken min-w-0 text-sm">
      <div
        role="status"
        aria-atomic="true"
        className="flex flex-wrap items-center gap-x-5 gap-y-1 bg-[#000080] px-3 py-2 font-bold text-white"
      >
        <span className="font-mono">
          A · {result.baselineCount} &nbsp; B · {result.candidateCount}
        </span>
        <span>{result.added} new</span>
        <span>{result.retained} in both</span>
        <span>{result.absent} baseline only</span>
      </div>
      {result.changes.length === 0 && (
        <p className="p-2">Neither revision has a matching static finding.</p>
      )}
      <div className="max-h-80 overflow-auto [overflow-wrap:anywhere]">
        {result.changes.map((change) => {
          const f = change.kind === "absent" ? change.before : change.after;
          return <Evidence key={JSON.stringify([change.kind, f.id, f.symbol])} change={change} />;
        })}
      </div>
    </div>
  );
}
