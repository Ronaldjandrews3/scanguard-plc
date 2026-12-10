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
import {
  upsertUserAudit,
  verifyIntegratorApiKey,
} from "@/lib/supabase/audits-repo";
import {
  createSupabaseAdminClient,
  getAuthenticatedServerContext,
} from "@/lib/supabase/server";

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
  ai: z
    .object({
      enabled: z.boolean().default(true),
      provider: z
        .enum(["gateway", "openai", "anthropic", "google", "openai-compatible"])
        .default("gateway"),
      model: z.string().default("anthropic/claude-sonnet-5.5"),
      apiKey: z.string().optional(),
      baseUrl: z.string().optional(),
      allowPreviewFallback: z.boolean().optional().default(true),
    })
    .optional(),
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

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function resolveAuditAuth(req: NextRequest): Promise<{
  errorResponse: NextResponse | null;
  sessionContext: Awaited<ReturnType<typeof getAuthenticatedServerContext>>;
  apiKeyOwnerId: string | null;
}> {
  const requiredKey = process.env.SCANGUARD_API_KEY?.trim() || null;
  const headerKey = (
    req.headers.get("x-api-key") ||
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    ""
  ).trim();

  const sessionContext = await getAuthenticatedServerContext();

  if (headerKey) {
    // 1. Static environment SCANGUARD_API_KEY
    if (requiredKey && timingSafeEquals(headerKey, requiredKey)) {
      return { errorResponse: null, sessionContext, apiKeyOwnerId: null };
    }

    // 2. Scoped integrator API key (SHA-256 verified against public.integrator_api_keys)
    const apiKeyOwnerId = await verifyIntegratorApiKey(headerKey);
    if (apiKeyOwnerId) {
      return { errorResponse: null, sessionContext, apiKeyOwnerId };
    }

    // Reject explicitly provided invalid or revoked API keys
    return {
      errorResponse: NextResponse.json(
        { error: "Unauthorized. Provided API key is invalid or revoked." },
        { status: 401 }
      ),
      sessionContext,
      apiKeyOwnerId: null,
    };
  }

  // No API key header: enforce SCANGUARD_API_KEY unless caller is a signed-in Supabase user
  if (requiredKey && !sessionContext.user) {
    return {
      errorResponse: NextResponse.json(
        { error: "Unauthorized. Provide a valid x-api-key or Bearer token." },
        { status: 401 }
      ),
      sessionContext,
      apiKeyOwnerId: null,
    };
  }

  return { errorResponse: null, sessionContext, apiKeyOwnerId: null };
}

export async function POST(req: NextRequest) {
  const { errorResponse, sessionContext, apiKeyOwnerId } = await resolveAuditAuth(req);
  if (errorResponse) return errorResponse;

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
          model: (form.get("aiModel") as string) || "anthropic/claude-sonnet-5.5",
          apiKey: (form.get("aiApiKey") as string) || undefined,
          baseUrl: (form.get("aiBaseUrl") as string) || undefined,
          allowPreviewFallback: form.get("allowPreviewFallback") !== "false",
        },
      };
    } else {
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
      });
      combinedFindings = [...staticAudit.findings, ...aiReview.aiFindings];
    }

    const sevOrder = { critical: 0, high: 1, medium: 2, low: 3, info: 4 } as const;
    combinedFindings.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]);

    const scores = computeAuditScores(combinedFindings);
    const now = new Date().toISOString();

    const record: AuditRecord = {
      id: `AUD-${Date.now().toString(36).toUpperCase()}`,
      createdAt: now,
      updatedAt: now,
      clientName: input.clientName || "End-User Plant Facility",
      integratorName: input.integratorName || "Partner System Integrator",
      projectCode:
        input.projectCode || `SI-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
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
          await upsertUserAudit(admin, apiKeyOwnerId, record);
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
    const message = err instanceof Error ? err.message : "Unexpected audit error";
    const status = message.includes("No API credentials") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
