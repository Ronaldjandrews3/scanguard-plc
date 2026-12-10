import { NextRequest, NextResponse } from "next/server";
import { generateText } from "ai";
import { z } from "zod";
import { getServerAiStatus, resolveLanguageModel } from "@/lib/ai/audit-engine";
import { AI_PROVIDER_CATALOG } from "@/lib/ai/models";
import {
  calculateAuditPricingAndRoi,
  formatCurrencyUsd,
  generateDeterministicProposalMarkdown,
  type AuditServiceTierId,
  type AuditUrgency,
  type ProposalPriceSummary,
} from "@/lib/business/templates";
import {
  DEFAULT_BRANDING,
  PLATFORM_CATALOG,
  type CompanyBranding,
  type PlcPlatform,
} from "@/lib/plc/types";

const PriceEstimateObjectSchema = z
  .object({
    suggestedFlatFee: z.number().min(0),
    feeRangeLow: z.number().min(0).optional(),
    feeRangeHigh: z.number().min(0).optional(),
    estimatedIntegratorHoursSaved: z.number().min(0).optional(),
    integratorLaborSavingsUsd: z.number().min(0).optional(),
    typicalDowntimeHoursAvoided: z.number().min(0).optional(),
    typicalDowntimeRiskAvoidedUsd: z.number().min(0).optional(),
    turnaroundBusinessDays: z.string().optional(),
    billingCadence: z.enum(["one-time", "quarterly"]).optional(),
  })
  .passthrough();

const ProposalRequestSchema = z.object({
  clientName: z.string().min(1).max(160).optional().default("End-User Plant Facility"),
  integratorName: z.string().min(1).max(160).optional().default("Partner System Integrator"),
  projectCode: z
    .string()
    .min(1)
    .max(80)
    .optional()
    .default(`SOW-${new Date().getFullYear()}-001`),
  machineType: z.string().min(1).max(160).optional().default("Automated Production Cell"),
  platform: z
    .enum([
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
    .default("rockwell"),
  tier: z.string().min(1).max(100).optional().default("pre-fat-health-check"),
  routineCount: z.coerce.number().int().min(1).max(500).optional().default(14),
  ioCount: z.coerce.number().int().min(8).max(10000).optional().default(160),
  urgency: z
    .enum(["standard", "expedited", "emergency-fat"])
    .optional()
    .default("standard"),
  priceEstimate: z.union([PriceEstimateObjectSchema, z.number().min(0)]).optional(),
  findingsSummary: z.string().max(4000).optional().default(""),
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
  ai: z
    .object({
      enabled: z.boolean().optional().default(true),
      provider: z
        .enum(["gateway", "openai", "anthropic", "google", "openai-compatible"])
        .optional()
        .default("gateway"),
      model: z.string().optional().default("anthropic/claude-sonnet-5.5"),
      apiKey: z.string().optional(),
      baseUrl: z.string().optional(),
      allowPreviewFallback: z.boolean().optional().default(true),
    })
    .optional(),
});

function verifyApiAuth(req: NextRequest): NextResponse | null {
  const requiredKey = process.env.SCANGUARD_API_KEY?.trim();
  if (!requiredKey) return null;
  const headerKey =
    req.headers.get("x-api-key") ||
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (headerKey !== requiredKey) {
    return NextResponse.json(
      { error: "Unauthorized. Provide a valid x-api-key or Bearer token." },
      { status: 401 }
    );
  }
  return null;
}

function normalizeTierId(tier: string): AuditServiceTierId {
  const lower = tier.toLowerCase();
  if (lower.includes("retainer") || lower.includes("quarterly")) {
    return "quarterly-retainer";
  }
  if (lower.includes("full") || lower.includes("remediation") || lower.includes("pairing")) {
    return "full-audit-remediation";
  }
  return "pre-fat-health-check";
}

export async function POST(req: NextRequest) {
  const authError = verifyApiAuth(req);
  if (authError) return authError;

  const startedAt = Date.now();

  try {
    const rawBody = (await req.json()) as unknown;
    const parsed = ProposalRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid proposal request payload",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const platform: PlcPlatform = data.platform;
    const tierId = normalizeTierId(data.tier);
    const urgency: AuditUrgency = data.urgency;
    const branding: CompanyBranding = {
      ...DEFAULT_BRANDING,
      ...(data.branding || {}),
    };

    const baselinePricing = calculateAuditPricingAndRoi({
      platform,
      tier: tierId,
      routineCount: data.routineCount,
      ioCount: data.ioCount,
      urgency,
    });

    const normalizedPrice: ProposalPriceSummary =
      typeof data.priceEstimate === "number"
        ? {
            suggestedFlatFee: data.priceEstimate,
            estimatedIntegratorHoursSaved: baselinePricing.estimatedIntegratorHoursSaved,
            integratorLaborSavingsUsd: baselinePricing.integratorLaborSavingsUsd,
            typicalDowntimeHoursAvoided: baselinePricing.typicalDowntimeHoursAvoided,
            typicalDowntimeRiskAvoidedUsd: baselinePricing.typicalDowntimeRiskAvoidedUsd,
            turnaroundBusinessDays: baselinePricing.turnaroundBusinessDays,
            billingCadence: baselinePricing.billingCadence,
          }
        : {
            suggestedFlatFee:
              data.priceEstimate?.suggestedFlatFee ?? baselinePricing.suggestedFlatFee,
            feeRangeLow: data.priceEstimate?.feeRangeLow ?? baselinePricing.feeRangeLow,
            feeRangeHigh: data.priceEstimate?.feeRangeHigh ?? baselinePricing.feeRangeHigh,
            estimatedIntegratorHoursSaved:
              data.priceEstimate?.estimatedIntegratorHoursSaved ??
              baselinePricing.estimatedIntegratorHoursSaved,
            integratorLaborSavingsUsd:
              data.priceEstimate?.integratorLaborSavingsUsd ??
              baselinePricing.integratorLaborSavingsUsd,
            typicalDowntimeHoursAvoided:
              data.priceEstimate?.typicalDowntimeHoursAvoided ??
              baselinePricing.typicalDowntimeHoursAvoided,
            typicalDowntimeRiskAvoidedUsd:
              data.priceEstimate?.typicalDowntimeRiskAvoidedUsd ??
              baselinePricing.typicalDowntimeRiskAvoidedUsd,
            turnaroundBusinessDays:
              data.priceEstimate?.turnaroundBusinessDays ??
              baselinePricing.turnaroundBusinessDays,
            billingCadence:
              data.priceEstimate?.billingCadence ?? baselinePricing.billingCadence,
          };

    const deterministicMarkdown = generateDeterministicProposalMarkdown({
      clientName: data.clientName,
      integratorName: data.integratorName,
      projectCode: data.projectCode,
      machineType: data.machineType,
      platform,
      tier: tierId,
      routineCount: data.routineCount,
      ioCount: data.ioCount,
      urgency,
      priceEstimate: normalizedPrice,
      findingsSummary: data.findingsSummary,
      branding,
    });

    // Respect explicit static/offline mode
    if (data.ai?.enabled === false) {
      return NextResponse.json(
        {
          mode: "preview" as const,
          markdown: deterministicMarkdown,
          provider: "Offline Deterministic",
          model: "sow-template-v1",
          latencyMs: Math.max(4, Date.now() - startedAt),
          notice:
            "AI mode is disabled in Settings. Generated deterministic SOW & Proposal directly from ScanGuard templates.",
        },
        { status: 200 }
      );
    }

    const serverStatus = getServerAiStatus();
    const providerKey = data.ai?.provider || serverStatus.defaultProvider;
    const providerLabel = AI_PROVIDER_CATALOG[providerKey].shortLabel;
    const requestedModelId =
      data.ai?.model?.trim() || AI_PROVIDER_CATALOG[providerKey].defaultModel;

    const resolved = resolveLanguageModel(data.ai);

    if (!resolved) {
      if (data.ai?.allowPreviewFallback === false) {
        return NextResponse.json(
          {
            error: `No API credentials configured for provider "${providerKey}". Pass ai.apiKey in the request or set ${AI_PROVIDER_CATALOG[providerKey].envVar} in your environment.`,
          },
          { status: 400 }
        );
      }

      return NextResponse.json(
        {
          mode: "preview" as const,
          markdown: deterministicMarkdown,
          provider: providerLabel,
          model: `${requestedModelId} (preview fallback)`,
          latencyMs: Math.max(8, Date.now() - startedAt),
          notice:
            "Preview fallback active — configure a live AI API key in Settings (or .env.local) to generate custom LLM-tailored executive proposals.",
        },
        { status: 200 }
      );
    }

    const platformMeta = PLATFORM_CATALOG[platform];

    const prompt = `Draft a tailored, client-ready Statement of Work (SOW) & Executive Proposal in clean GitHub-Flavored Markdown for an independent PLC code audit engagement.

CONSULTANCY BRANDING:
- Company: ${branding.companyName}
- Tagline: ${branding.tagline}
- Lead Auditor: ${branding.auditorName} (${branding.auditorCredentials})
- Contact: ${branding.contactEmail} | ${branding.website}

ENGAGEMENT PARAMETERS:
- System Integrator (Buyer): ${data.integratorName}
- End-User Plant / Client: ${data.clientName}
- Project Code: ${data.projectCode}
- Machine / Process Type: ${data.machineType}
- PLC Platform: ${platformMeta.label} (${platformMeta.ide}; export formats: ${platformMeta.extensions.join(", ")})
- Service Tier: ${baselinePricing.tierName} (${normalizedPrice.billingCadence === "quarterly" ? "Quarterly Retainer" : "Fixed Flat Fee"})
- Codebase Footprint: ${data.routineCount} routines / blocks, ${data.ioCount} physical I/O points
- Urgency / Turnaround SLA: ${normalizedPrice.turnaroundBusinessDays}
- Fixed Fee: ${formatCurrencyUsd(normalizedPrice.suggestedFlatFee)}${normalizedPrice.billingCadence === "quarterly" ? " / quarter" : ""}
- Estimated Integrator Hours Saved: ~${normalizedPrice.estimatedIntegratorHoursSaved} hrs (~${formatCurrencyUsd(normalizedPrice.integratorLaborSavingsUsd ?? 0)} direct labor value)
- Typical Unplanned Downtime Risk Avoided: ~${formatCurrencyUsd(normalizedPrice.typicalDowntimeRiskAvoidedUsd ?? 0)}

PRELIMINARY AUDIT FINDINGS SUMMARY (incorporate seamlessly if present, otherwise frame as pre-FAT preventive assurance):
${data.findingsSummary?.trim() || "(No prior audit uploaded yet — position as proactive pre-FAT / commissioning risk reduction.)"}

MANDATORY SECTIONS TO INCLUDE (keep all dollar amounts, routine counts, I/O counts, and turnaround SLAs exact—do not invent different fees):
1. Title Header & Engagement Metadata block
2. Executive Summary & ROI Business Case (tailored specifically to ${data.machineType} on ${platformMeta.label}, with a concise commercial & ROI Markdown table)
3. Technical Audit Scope (covering logic safety/interlocks, scan-time & runtime hazards, FAT commissioning bypasses, IEC 61131-3/PackML architecture, and OT security hygiene tailored to ${platformMeta.label})
4. Strict Read-Only & Operational Safety Boundaries (100% offline text/XML export review; auditor NEVER connects to live PLCs or modifies running plant hardware; NDA & file purge option)
5. Deliverables & Acceptance Criteria (matching the "${baselinePricing.tierName}" tier)
6. Delivery Timeline & Milestones table
7. Commercial Investment & Payment Terms (exact fee ${formatCurrencyUsd(normalizedPrice.suggestedFlatFee)})
8. Engineering Liability, Functional Safety & Licensed PE Sign-Off Disclaimer (explicitly stating this is an advisory code quality review and does NOT replace ISO 12100 risk assessment, ISO 13849-1 / IEC 62061 / IEC 61511 safety validation, physical commissioning, or licensed PE sign-off)
9. Authorization & Acceptance Signature Block

Output ONLY the final Markdown document (no wrapping code fences around the whole document).`;

    const result = await generateText({
      model: resolved.model,
      instructions:
        "You are a Principal Controls Engineering Consultant (PE, CAP) who runs an independent PLC code audit practice serving small and mid-sized industrial system integrators. Write crisp, persuasive, engineering-authentic Statements of Work and proposals in clean Markdown. Never fabricate metrics, never overpromise functional safety certification, and always preserve exact commercial figures and strict read-only offline safety boundaries.",
      prompt,
    });

    const generatedMarkdown = result.text?.trim() || deterministicMarkdown;

    return NextResponse.json(
      {
        mode: "live" as const,
        markdown: generatedMarkdown,
        provider: AI_PROVIDER_CATALOG[resolved.provider].shortLabel,
        model: resolved.modelId,
        latencyMs: Date.now() - startedAt,
      },
      { status: 200 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate SOW & proposal";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
