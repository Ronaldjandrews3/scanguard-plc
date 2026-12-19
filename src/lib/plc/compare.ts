import type { AuditFinding, AuditRecord } from "./types";

export type FindingChange =
  | { kind: "new"; after: AuditFinding }
  | { kind: "retained"; before: AuditFinding; after: AuditFinding }
  | { kind: "absent"; before: AuditFinding };

// ST-001 etc. are allocated in scan order. Even a small edit can renumber
// everything below it. Match the evidence, keeping repeated hits distinct.
function evidenceKey(f: AuditFinding): string {
  return JSON.stringify([
    f.ruleId,
    f.severity,
    f.programName,
    f.routineName,
    f.symbol,
    f.title,
    f.codeSnippet?.trim(),
  ]);
}

export function compareStaticFindings(before: AuditFinding[], after: AuditFinding[]) {
  const pending = new Map<string, number[]>();
  const matched = new Set<number>();
  const added: FindingChange[] = [];
  const retained: FindingChange[] = [];
  const absent: FindingChange[] = [];

  // Walk backwards so pop() pairs duplicate occurrences in source order.
  for (let i = before.length - 1; i >= 0; i--) {
    const f = before[i];
    if (f.source !== "static") continue;
    const key = evidenceKey(f);
    const bucket = pending.get(key) ?? [];
    bucket.push(i);
    pending.set(key, bucket);
  }
  for (const f of after) {
    if (f.source !== "static") continue;
    const previous = pending.get(evidenceKey(f))?.pop();
    if (previous !== undefined) {
      matched.add(previous);
      retained.push({ kind: "retained", before: before[previous], after: f });
    } else {
      added.push({ kind: "new", after: f });
    }
  }
  before.forEach((f, i) => {
    if (f.source === "static" && !matched.has(i)) absent.push({ kind: "absent", before: f });
  });
  return {
    baselineCount: retained.length + absent.length,
    candidateCount: retained.length + added.length,
    added: added.length,
    retained: retained.length,
    absent: absent.length,
    changes: [...added, ...retained, ...absent],
  };
}

export function canCompareAudits(a: AuditRecord, b: AuditRecord): boolean {
  return (
    a.id !== b.id &&
    a.clientName.trim() === b.clientName.trim() &&
    a.projectCode.trim() === b.projectCode.trim() &&
    a.project.platform === b.project.platform
  );
}
