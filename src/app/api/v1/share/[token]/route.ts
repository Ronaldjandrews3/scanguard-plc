import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { buildSimulatedPreviewResult } from "@/lib/ai/audit-engine";
import { computeAuditScores, runStaticPlcAudit } from "@/lib/plc/analyzer";
import { parsePlcSource } from "@/lib/plc/parser";
import { SAMPLE_PLC_PROJECTS } from "@/lib/plc/samples";
import { DEFAULT_BRANDING, type AuditRecord } from "@/lib/plc/types";
import {
  getSharedAuditByToken,
  updateSharedAuditFindingByToken,
} from "@/lib/supabase/audits-repo";

const SHARE_TOKEN_RE = /^[a-zA-Z0-9_-]{32,128}$/;
const OFFLINE_DEMO_TOKEN = "demo";

function buildOfflineDemoPortalAudit(): AuditRecord {
  const sample = SAMPLE_PLC_PROJECTS[0];
  const project = parsePlcSource(sample.fileName, sample.content, sample.platform);
  const staticAudit = runStaticPlcAudit(project);
  const aiReview = buildSimulatedPreviewResult(
    project,
    staticAudit.findings,
    {
      clientName: sample.clientName,
      integratorName: sample.integratorName,
      machineType: sample.machineType,
      auditStage: sample.auditStage,
    },
    "Offline Demo",
    "deterministic-preview",
    Date.now()
  );

  const combinedFindings = [...staticAudit.findings, ...aiReview.aiFindings];
  const sevOrder = { critical: 0, high: 1, medium: 2, low: 3, info: 4 } as const;
  combinedFindings.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]);
  const scores = computeAuditScores(combinedFindings);
  const fixedTimestamp = "2026-12-10T00:00:00.000Z";

  return {
    id: "AUD-DEMO-CASEPACKER",
    createdAt: fixedTimestamp,
    updatedAt: fixedTimestamp,
    clientName: sample.clientName,
    integratorName: sample.integratorName,
    projectCode: sample.projectCode,
    machineType: sample.machineType,
    auditStage: sample.auditStage,
    healthScore: scores.healthScore,
    grade: scores.grade,
    categoryScores: scores.categoryScores,
    project,
    findings: combinedFindings,
    aiReview,
    branding: { ...DEFAULT_BRANDING },
  };
}

const INVALID_PORTAL_LINK_MESSAGE =
  "This audit portal link is invalid or does not exist.";

function formatShareBackendError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : "";
  const lower = raw.toLowerCase();
  if (
    lower.includes("fetch failed") ||
    lower.includes("enotfound") ||
    lower.includes("econnrefused") ||
    lower.includes("network") ||
    lower.includes("timeout")
  ) {
    return "Unable to reach the Supabase portal service right now. Please try again in a moment.";
  }
  if (
    lower.includes("could not find the function") ||
    lower.includes("schema cache") ||
    lower.includes("does not exist")
  ) {
    return "The Supabase portal schema migration is missing or out of date. Apply the ScanGuard migration and retry.";
  }
  if (raw) console.error("[scanguard] share portal error", raw);
  return fallback;
}

const UpdateSharedFindingSchema = z
  .object({
    findingId: z.string().trim().min(1).max(200),
    status: z.enum(["open", "confirmed", "fixed", "dismissed"]).optional(),
    auditorNotes: z.string().max(4000).optional(),
  })
  .refine(
    (data) => data.status !== undefined || data.auditorNotes !== undefined,
    { message: "Provide at least one of 'status' or 'auditorNotes'." }
  );

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const normalizedToken = token.trim();

    if (normalizedToken === OFFLINE_DEMO_TOKEN) {
      return NextResponse.json(
        {
          audit: buildOfflineDemoPortalAudit(),
          allowStatusUpdates: false,
          expiresAt: null,
          integratorEmail: "controls-lead@system-integrator.com",
        },
        {
          status: 200,
          headers: {
            "Cache-Control": "no-store",
            "X-ScanGuard-Mode": "demo",
          },
        }
      );
    }

    if (!SHARE_TOKEN_RE.test(normalizedToken)) {
      return NextResponse.json(
        { error: INVALID_PORTAL_LINK_MESSAGE },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const result = await getSharedAuditByToken(normalizedToken);

    if (result.status === "unconfigured") {
      return NextResponse.json(
        { error: "Supabase backend is not configured." },
        { status: 503 }
      );
    }

    if (result.status === "not_found") {
      return NextResponse.json(
        { error: INVALID_PORTAL_LINK_MESSAGE },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (result.status === "expired") {
      return NextResponse.json(
        {
          error: "This client portal share link has expired.",
          expiresAt: result.expiresAt,
        },
        { status: 410 }
      );
    }

    return NextResponse.json(
      {
        audit: result.audit,
        allowStatusUpdates: result.allowStatusUpdates,
        expiresAt: result.expiresAt,
        integratorEmail: result.integratorEmail,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: formatShareBackendError(err, "Failed to load shared audit.") },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const normalizedToken = token.trim();

    if (normalizedToken === OFFLINE_DEMO_TOKEN) {
      return NextResponse.json(
        {
          error:
            "Offline Client Portal preview (/portal/demo) is read-only. Configure Supabase to enable live integrator status updates.",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!SHARE_TOKEN_RE.test(normalizedToken)) {
      return NextResponse.json(
        { error: INVALID_PORTAL_LINK_MESSAGE },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const rawBody = (await req.json()) as unknown;
    const parsed = UpdateSharedFindingSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid finding update payload",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const result = await updateSharedAuditFindingByToken(normalizedToken, parsed.data);

    switch (result.status) {
      case "unconfigured":
        return NextResponse.json(
          { error: "Supabase backend is not configured." },
          { status: 503 }
        );
      case "not_found":
        return NextResponse.json(
          { error: INVALID_PORTAL_LINK_MESSAGE },
          { status: 404, headers: { "Cache-Control": "no-store" } }
        );
      case "expired":
        return NextResponse.json(
          {
            error: "This client portal share link has expired.",
            expiresAt: result.expiresAt,
          },
          { status: 410 }
        );
      case "forbidden":
        return NextResponse.json(
          { error: "Finding status updates are disabled for this portal link." },
          { status: 403 }
        );
      case "finding_not_found":
        return NextResponse.json(
          { error: "Finding not found in this audit." },
          { status: 404 }
        );
      case "error":
        return NextResponse.json(
          { error: formatShareBackendError(new Error(result.message), "Failed to update shared audit.") },
          { status: 500 }
        );
      case "ok":
        return NextResponse.json(
          { audit: result.audit },
          { status: 200, headers: { "Cache-Control": "no-store" } }
        );
    }
  } catch (err) {
    return NextResponse.json(
      { error: formatShareBackendError(err, "Failed to update shared audit.") },
      { status: 500 }
    );
  }
}
