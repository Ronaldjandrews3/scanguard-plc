import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runAiDeepAudit } from "@/lib/ai/audit-engine";
import type { AuditFinding, ParsedPlcProject } from "@/lib/plc/types";
import {
  AiConfigSchema,
  FindingsSchema,
  MAX_AI_BODY_BYTES,
  ParsedProjectSchema,
  vetAiConfig,
} from "@/lib/server/ai-request";
import {
  checkAiRateLimit,
  internalError,
  readJsonBody,
  resolveApiAuth,
} from "@/lib/server/api-auth";

const AiReviewRequestSchema = z.object({
  project: ParsedProjectSchema,
  staticFindings: FindingsSchema.optional().default([]),
  clientName: z.string().max(160).optional(),
  integratorName: z.string().max(160).optional(),
  machineType: z.string().max(160).optional(),
  auditStage: z
    .enum(["pre-fat", "pre-sat", "retrofit", "troubleshooting", "handover"])
    .optional(),
  ai: AiConfigSchema.optional(),
});

export async function POST(req: NextRequest) {
  const auth = await resolveApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  const limited = checkAiRateLimit(req, auth);
  if (limited) return limited;

  try {
    const read = await readJsonBody(req, MAX_AI_BODY_BYTES);
    if (!read.ok) return read.response;

    const parsed = AiReviewRequestSchema.safeParse(read.body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Request must include a parsed 'project' object with routines.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }
    const body = parsed.data;

    const urlError = await vetAiConfig(body.ai);
    if (urlError) {
      return NextResponse.json({ error: urlError }, { status: 400 });
    }

    const aiReview = await runAiDeepAudit({
      project: body.project as unknown as ParsedPlcProject,
      staticFindings: body.staticFindings as unknown as AuditFinding[],
      clientName: body.clientName || "End-User Plant Facility",
      integratorName: body.integratorName || "Partner System Integrator",
      machineType: body.machineType || "Industrial Automated Cell",
      auditStage: body.auditStage || "pre-fat",
      aiConfig: body.ai,
      allowServerCredentials: auth.allowServerAiCredentials,
    });

    return NextResponse.json(aiReview, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.startsWith("No API credentials")) {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    return internalError(err, "AI review failed.");
  }
}
