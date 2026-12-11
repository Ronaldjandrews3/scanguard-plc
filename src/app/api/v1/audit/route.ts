import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runAiDeepAudit } from "@/lib/ai/audit-engine";
import { computeAuditScores, runStaticPlcAudit } from "@/lib/plc/analyzer";
import { parsePlcSource } from "@/lib/plc/parser";
import {
  DEFAULT_BRANDING,
  type AuditRecord,
  type AuditRequestPayload,
  type AuditStage,
  type PlcPlatform,
} from "@/lib/plc/types";
import { insertUserAudit, upsertUserAudit } from "@/lib/supabase/audits-repo";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { AiConfigSchema, vetAiConfig } from "@/lib/server/ai-request";
import { checkAiRateLimit, internalError, resolveApiAuth } from "@/lib/server/api-auth";

/** Largest PLC export accepted, in bytes (matches the JSON content limit). */
const MAX_UPLOAD_BYTES = 2_500_000;

const AuditRequestSchema = z.object({
  fileName: z.string().min(1).max(260),
  content: z.string().min(1).max(2_500_000),
  platform: z
    .enum([
      "auto",
      "rockwell",
      "siemens",
      "beckhoff",
      "codesys",
      "schneider",
      "omron",
      "mitsubishi",
      "generic-iec",
    ])
    .optional()
    .default("auto"),
  clientName: z.string().max(160).optional().default("End-User Plant Facility"),
  integratorName: z.string().max(160).optional().default("Partner System Integrator"),
  projectCode: z.string().max(80).optional(),
  machineType: z.string().max(160).optional().default("Industrial Automated Cell"),
  auditStage: z
    .enum(["pre-fat", "pre-sat", "retrofit", "troubleshooting", "handover"])
    .optional()
    .default("pre-fat"),
  ai: AiConfigSchema.optional(),
  branding: z
    .object({
      companyName: z.string().optional(),
      tagline: z.string().optional(),
      auditorName: z.string().optional(),
      auditorCredentials: z.string().optional(),
      contactEmail: z.string().optional(),
      website: z.string().optional(),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  const auth = await resolveApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;
  const { sessionContext, apiKeyOwnerId } = auth;

  try {
    let rawPayload: Record<string, unknown>;
    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: "Missing 'file' field in multipart/form-data payload." },
          { status: 400 }
        );
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: "PLC export is too large (2.5 MB limit)." },
          { status: 413 }
        );
      }
      const text = await file.text();
      const aiEnabled = form.get("aiEnabled") !== "false";
      rawPayload = {
        fileName: file.name,
        content: text,
        platform: (form.get("platform") as PlcPlatform | "auto") || "auto",
        clientName: (form.get("clientName") as string) || undefined,
        integratorName: (form.get("integratorName") as string) || undefined,
        projectCode: (form.get("projectCode") as string) || undefined,
        machineType: (form.get("machineType") as string) || undefined,
        auditStage: (form.get("auditStage") as AuditStage) || undefined,
        ai: {
          enabled: aiEnabled,
          provider: (form.get("aiProvider") as string) || "gateway",
          model: (form.get("aiModel") as string) || "",
          apiKey: (form.get("aiApiKey") as string) || undefined,
          baseUrl: (form.get("aiBaseUrl") as string) || undefined,
          allowPreviewFallback: form.get("allowPreviewFallback") !== "false",
        },
      };
    } else {
      const declared = Number.parseInt(req.headers.get("content-length") || "", 10);
      if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES * 2) {
        return NextResponse.json({ error: "Request body is too large." }, { status: 413 });
      }
      rawPayload = (await req.json()) as Record<string, unknown>;
    }

    const parsedInput = AuditRequestSchema.safeParse(rawPayload);
    if (!parsedInput.success) {
      return NextResponse.json(
        {
          error: "Invalid audit request payload",
          details: parsedInput.error.flatten(),
        },
        { status: 400 }
      );
    }

    const input: AuditRequestPayload = parsedInput.data;

    if (input.ai?.enabled !== false) {
      const limited = checkAiRateLimit(req, auth);
      if (limited) return limited;
      const urlError = await vetAiConfig(input.ai);
      if (urlError) {
        return NextResponse.json({ error: urlError }, { status: 400 });
      }
    }

    const project = parsePlcSource(input.fileName, input.content, input.platform || "auto");
    const staticAudit = runStaticPlcAudit(project);

    let aiReview;
    let combinedFindings = [...staticAudit.findings];

    if (input.ai?.enabled !== false) {
      aiReview = await runAiDeepAudit({
        project,
        staticFindings: staticAudit.findings,
        clientName: input.clientName || "End-User Plant Facility",
        integratorName: input.integratorName || "Partner System Integrator",
        machineType: input.machineType || "Industrial Automated Cell",
        auditStage: input.auditStage || "pre-fat",
        aiConfig: input.ai,
        allowServerCredentials: auth.allowServerAiCredentials,
      });
      combinedFindings = [...staticAudit.findings, ...aiReview.aiFindings];
    }

    const sevOrder = { critical: 0, high: 1, medium: 2, low: 3, info: 4 } as const;
    combinedFindings.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]);

    const scores = computeAuditScores(combinedFindings);
    const now = new Date().toISOString();

    const record: AuditRecord = {
      id: `AUD-${Date.now().toString(36).toUpperCase()}-${crypto
        .randomBytes(5)
        .toString("hex")
        .toUpperCase()}`,
      createdAt: now,
      updatedAt: now,
      clientName: input.clientName || "End-User Plant Facility",
      integratorName: input.integratorName || "Partner System Integrator",
      projectCode:
        input.projectCode || `SI-${new Date().getFullYear()}-${crypto.randomInt(1000, 10000)}`,
      machineType: input.machineType || "Industrial Automated Cell",
      auditStage: input.auditStage || "pre-fat",
      healthScore: scores.healthScore,
      grade: scores.grade,
      categoryScores: scores.categoryScores,
      project,
      findings: combinedFindings,
      aiReview,
      branding: {
        ...DEFAULT_BRANDING,
        ...(input.branding || {}),
      },
    };

    // Auto-persist to public.audits when invoked by an authenticated user (or via scoped key when service role is configured)
    let persisted = false;
    try {
      if (sessionContext.supabase && sessionContext.user) {
        await upsertUserAudit(sessionContext.supabase, sessionContext.user.id, record);
        persisted = true;
      } else if (apiKeyOwnerId) {
        const admin = createSupabaseAdminClient();
        if (admin) {
          // Service-role writes bypass row-level security, so never upsert here:
          // a plain insert cannot overwrite another account's audit.
          await insertUserAudit(admin, apiKeyOwnerId, record);
          persisted = true;
        }
      }
    } catch {
      // Do not fail the PLC audit response if optional cloud persistence encounters a transient error
      persisted = false;
    }

    return NextResponse.json(record, {
      status: 200,
      headers: {
        "X-ScanGuard-Persisted": persisted ? "true" : "false",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.startsWith("No API credentials")) {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    return internalError(err, "Unexpected audit error.");
  }
}
