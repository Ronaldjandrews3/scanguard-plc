"use client";

import { useState } from "react";
import { canCompareAudits } from "@/lib/plc/compare";
import type { AuditRecord } from "@/lib/plc/types";
import { FindingComparison } from "./FindingComparison";

function option(audit: AuditRecord) {
  return (
    <option key={audit.id} value={audit.id}>
      {audit.clientName} · {audit.projectCode} · {audit.project.fileName} ·{" "}
      {new Date(audit.createdAt).toLocaleString()}
    </option>
  );
}

export function SavedAuditComparison({ audits }: { audits: AuditRecord[] }) {
  const [baseId, setBaseId] = useState("");
  const [reviewId, setReviewId] = useState("");
  const base = audits.find((audit) => audit.id === baseId);
  const choices = base ? audits.filter((audit) => canCompareAudits(base, audit)) : [];
  const review = choices.find((audit) => audit.id === reviewId);

  return (
    <details className="win98-raised p-2 text-sm">
      <summary className="cursor-pointer font-bold text-[#000080]">Compare saved audits</summary>
      <div className="mt-2 space-y-2">
        <p>
          Pick two revisions from all saved audits for the same client, project code and PLC platform.
          Confirm their export scope matches.
        </p>
        <div className="grid gap-2 md:grid-cols-2">
          <label className="min-w-0 font-bold">
            A · Baseline
            <select
              className="win98-input mt-1 block w-full p-1 font-normal"
              value={base?.id ?? ""}
              onChange={(event) => {
                setBaseId(event.target.value);
                setReviewId("");
              }}
            >
              <option value="">Select an audit</option>
              {audits.map(option)}
            </select>
          </label>
          <label className="min-w-0 font-bold">
            B · Candidate
            <select
              className="win98-input mt-1 block w-full p-1 font-normal"
              value={review?.id ?? ""}
              disabled={!choices.length}
              onChange={(event) => setReviewId(event.target.value)}
            >
              <option value="">
                {base && !choices.length ? "No other matching audit" : "Select a revision"}
              </option>
              {choices.map(option)}
            </select>
          </label>
        </div>
        {base && review && (
          <>
            <p>
              Static findings only. Status edits have no effect. Different titles, symbols or code
              snippets appear as separate findings. A missing match does not prove a fix.
            </p>
            <FindingComparison
              key={JSON.stringify([base.id, review.id])}
              before={base.findings}
              after={review.findings}
            />
          </>
        )}
      </div>
    </details>
  );
}
