import { createAnthropic } from "@ai-sdk/anthropic";
import { createGateway, gateway } from "@ai-sdk/gateway";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { generateText, Output, streamText, type LanguageModel } from "ai";
import { z } from "zod";
import { checkCustomBaseUrlShape } from "./endpoint-guard";
import { AI_PROVIDER_CATALOG } from "./models";
import type {
  AiAuditResult,
  AiClientConfig,
  AiProviderId,
  AuditFinding,
  AuditStage,
  ParsedPlcProject,
} from "../plc/types";

const AiFindingSchema = z.object({
  ruleId: z.string().describe("Rule identifier like AI-SEM-001"),
  severity: z.enum(["critical", "high", "medium", "low", "info"]),
  category: z.enum([
    "logic-safety",
    "scan-runtime",
    "maintainability",
    "standards",
    "commissioning",
    "ot-security",
  ]),
  title: z.string().describe("Concise engineering title of the semantic finding"),
  description: z.string().describe("Detailed technical explanation referencing specific routines/tags"),
  impact: z.string().describe("Concrete operational, safety, or commissioning risk"),
  recommendation: z.string().describe("Specific remediation steps for the system integrator"),
  routineName: z.string().describe("Name of the routine/POU/FB where the issue occurs"),
  lineNumber: z.number().int().optional(),
  symbol: z.string().optional(),
  codeSnippet: z.string().optional(),
  suggestedFixCode: z.string().optional().describe("Corrected PLC code snippet in the project's native syntax"),
  standardRef: z.string().optional(),
  estimatedFixMinutes: z.number().int().min(5).max(480),
});

const AiStructuredAuditSchema = z.object({
  executiveSummary: z
    .string()
    .describe("3-5 sentence executive summary written for a small system integrator project lead and plant client."),
  integratorReadinessVerdict: z.enum([
    "READY_FOR_FAT",
    "NEEDS_MINOR_REWORK",
    "HOLD_FOR_REMEDIATION",
    "CRITICAL_DO_NOT_COMMISSION",
  ]),
  downtimeRiskLevel: z.enum(["low", "moderate", "high", "severe"]),
  estimatedRemediationHours: z.number().min(0.5).max(200),
  architectureObservations: z
    .array(z.string())
    .min(2)
    .max(6)
    .describe("High-level architectural strengths and structural weaknesses"),
  fatChecklist: z
    .array(
      z.object({
        item: z.string(),
        routine: z.string(),
        priority: z.enum(["must-test", "recommended"]),
        rationale: z.string(),
      })
    )
    .min(3)
    .max(8)
    .describe("Targeted FAT/SAT test cases derived directly from this PLC code"),
  additionalFindings: z
    .array(AiFindingSchema)
    .max(8)
    .describe("NEW semantic, race-condition, state-machine, or edge-case issues not already covered by static rules"),
});

export interface ServerAiStatus {
  hasEnvConfig: boolean;
  configuredProviders: AiProviderId[];
  defaultProvider: AiProviderId;
  defaultModel: string;
}

export function getServerAiStatus(): ServerAiStatus {
  const configuredProviders: AiProviderId[] = [];
  if (process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN) {
    configuredProviders.push("gateway");
  }
  if (process.env.OPENAI_API_KEY) configuredProviders.push("openai");
  if (process.env.ANTHROPIC_API_KEY) configuredProviders.push("anthropic");
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) configuredProviders.push("google");
  if (process.env.CUSTOM_AI_BASE_URL) configuredProviders.push("openai-compatible");

  const defaultProvider = configuredProviders[0] || "gateway";
  const defaultModel =
    defaultProvider === "gateway" && process.env.AI_GATEWAY_MODEL
      ? process.env.AI_GATEWAY_MODEL
      : defaultProvider === "openai-compatible" && process.env.CUSTOM_AI_MODEL
        ? process.env.CUSTOM_AI_MODEL
        : AI_PROVIDER_CATALOG[defaultProvider].defaultModel;

  return {
    hasEnvConfig: configuredProviders.length > 0,
    configuredProviders,
    defaultProvider,
    defaultModel,
  };
}

export interface AiCredentialAccess {
  /**
   * When false (the default), only credentials the caller supplied in the
   * request are used. The server's own keys and VERCEL_OIDC_TOKEN are used
   * only for authenticated callers.
   */
  allowServerCredentials?: boolean;
}

function serverDefaultModel(provider: AiProviderId): string {
  if (provider === "gateway" && process.env.AI_GATEWAY_MODEL?.trim()) {
    return process.env.AI_GATEWAY_MODEL.trim();
  }
  if (provider === "openai-compatible" && process.env.CUSTOM_AI_MODEL?.trim()) {
    return process.env.CUSTOM_AI_MODEL.trim();
  }
  return AI_PROVIDER_CATALOG[provider].defaultModel;
}

/**
 * When the server pays for the call, keep callers to the models in the
 * catalog (plus the configured default), so a caller cannot pick an
 * arbitrary or more expensive model on the server's account.
 */
function serverApprovedModel(provider: AiProviderId, requested: string): string {
  const fallback = serverDefaultModel(provider);
  if (!requested) return fallback;
  if (requested === fallback) return requested;
  const known = AI_PROVIDER_CATALOG[provider].models.some((m) => m.id === requested);
  return known ? requested : fallback;
}

export function resolveLanguageModel(
  config?: Partial<AiClientConfig>,
  access: AiCredentialAccess = {}
): { model: LanguageModel; provider: AiProviderId; modelId: string } | null {
  const allowServer = access.allowServerCredentials === true;
  const status = getServerAiStatus();
  const provider: AiProviderId = config?.provider || status.defaultProvider;
  if (!AI_PROVIDER_CATALOG[provider]) return null;
  const requestedModel = (config?.model || "").trim();
  const userKey = config?.apiKey?.trim();
  const userBaseUrl = config?.baseUrl?.trim();

  if (provider === "gateway") {
    if (userKey) {
      const modelId = requestedModel || serverDefaultModel(provider);
      const gw = createGateway({ apiKey: userKey });
      return { model: gw(modelId), provider, modelId };
    }
    if (!allowServer) return null;
    const key = process.env.AI_GATEWAY_API_KEY;
    const oidc = process.env.VERCEL_OIDC_TOKEN;
    if (!key && !oidc) return null;
    const modelId = serverApprovedModel(provider, requestedModel);
    if (key) {
      const gw = createGateway({ apiKey: key });
      return { model: gw(modelId), provider, modelId };
    }
    return { model: gateway(modelId), provider, modelId };
  }

  if (provider === "openai" || provider === "anthropic" || provider === "google") {
    const envKey =
      provider === "openai"
        ? process.env.OPENAI_API_KEY
        : provider === "anthropic"
          ? process.env.ANTHROPIC_API_KEY
          : process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const usingServerKey = !userKey;
    const key = userKey || (allowServer ? envKey : undefined);
    if (!key) return null;
    const modelId = usingServerKey
      ? serverApprovedModel(provider, requestedModel)
      : requestedModel || AI_PROVIDER_CATALOG[provider].defaultModel;
    if (provider === "openai") {
      const client = createOpenAI({ apiKey: key });
      return { model: client(modelId), provider, modelId };
    }
    if (provider === "anthropic") {
      const client = createAnthropic({ apiKey: key });
      return { model: client(modelId), provider, modelId };
    }
    const client = createGoogleGenerativeAI({ apiKey: key });
    return { model: client(modelId), provider, modelId };
  }

  if (provider === "openai-compatible") {
    if (userBaseUrl) {
      // A caller-chosen endpoint never receives the server's key.
      if (checkCustomBaseUrlShape(userBaseUrl)) return null;
      const modelId = requestedModel || AI_PROVIDER_CATALOG[provider].defaultModel;
      const client = createOpenAICompatible({
        name: "scanguard-custom",
        baseURL: userBaseUrl,
        apiKey: userKey || "ollama",
      });
      return { model: client.chatModel(modelId), provider, modelId };
    }
    const envBaseUrl = process.env.CUSTOM_AI_BASE_URL?.trim();
    if (!envBaseUrl || !allowServer) return null;
    const modelId = serverApprovedModel(provider, requestedModel);
    const client = createOpenAICompatible({
      name: "scanguard-custom",
      baseURL: envBaseUrl,
      apiKey: userKey || process.env.CUSTOM_AI_API_KEY || "ollama",
    });
    return { model: client.chatModel(modelId), provider, modelId };
  }

  return null;
}

function buildAuditPromptContext(
  project: ParsedPlcProject,
  staticFindings: AuditFinding[],
  meta: {
    clientName: string;
    integratorName: string;
    machineType: string;
    auditStage: AuditStage;
  }
): string {
  // Trim source payload to a generous yet bounded size for reliable API calls
  const maxCodeChars = 28000;
  let codeBundle = "";
  for (const r of project.routines) {
    const block = `\n=== ROUTINE: ${r.program}/${r.name} [${r.blockType} | ${r.language}] ===\n${r.rawCode}\n`;
    if (codeBundle.length + block.length > maxCodeChars) {
      codeBundle += `\n... [truncated remaining routines for token budget] ...\n`;
      break;
    }
    codeBundle += block;
  }

  const tagSummary = project.tags
    .slice(0, 80)
    .map(
      (t) =>
        `- ${t.name} (${t.dataType}, scope=${t.scope}, dir=${t.direction || "N/A"}, writes=${t.writeCount}, uses=${t.usageCount})${t.description ? ` // ${t.description}` : " // [NO DESCRIPTION]"}`
    )
    .join("\n");

  const staticSummary = staticFindings
    .map(
      (f) =>
        `- [${f.severity.toUpperCase()}] ${f.ruleId} (${f.routineName}${f.lineNumber ? `:${f.lineNumber}` : ""}): ${f.title}`
    )
    .join("\n");

  return `AUDIT CONTEXT:
- End Client: ${meta.clientName}
- System Integrator: ${meta.integratorName}
- Machine / Process: ${meta.machineType}
- Lifecycle Stage: ${meta.auditStage.toUpperCase()}
- PLC Platform: ${project.platformLabel} (${project.controllerType || "Unknown CPU"} ${project.firmwareVersion || ""})
- Metrics: ${project.metrics.totalRoutines} routines, ${project.metrics.totalLines} lines, ${project.metrics.totalTags} tags (${project.metrics.undocumentedTagsCount} undocumented, ${project.metrics.unusedTagsCount} unused), ${project.metrics.commentCoveragePct}% comment coverage.

DECLARED TAGS:
${tagSummary || "(No separate tag declarations parsed)"}

STATIC ENGINE FINDINGS ALREADY DETECTED (do NOT duplicate these — focus on deeper semantic, sequence, safety, race-condition, and recovery risks):
${staticSummary || "(None)"}

PLC SOURCE CODE:
${codeBundle}`;
}

export function buildSimulatedPreviewResult(
  project: ParsedPlcProject,
  staticFindings: AuditFinding[],
  meta: {
    clientName: string;
    integratorName: string;
    machineType: string;
    auditStage: AuditStage;
  },
  providerLabel: string,
  modelId: string,
  startedAt: number
): AiAuditResult {
  const criticalCount = staticFindings.filter((f) => f.severity === "critical").length;
  const highCount = staticFindings.filter((f) => f.severity === "high").length;

  const verdict: AiAuditResult["integratorReadinessVerdict"] =
    criticalCount >= 2
      ? "CRITICAL_DO_NOT_COMMISSION"
      : criticalCount === 1 || highCount >= 2
        ? "HOLD_FOR_REMEDIATION"
        : highCount === 1
          ? "NEEDS_MINOR_REWORK"
          : "READY_FOR_FAT";

  const downtimeRiskLevel: AiAuditResult["downtimeRiskLevel"] =
    criticalCount >= 2
      ? "severe"
      : criticalCount === 1
        ? "high"
        : highCount >= 1
          ? "moderate"
          : "low";

  const mainRoutine = project.routines[0]?.name || "MainRoutine";
  const secondRoutine = project.routines[1]?.name || mainRoutine;

  const aiFindings: AuditFinding[] = [
    {
      id: "AI-001",
      ruleId: "AI-SEM-001",
      source: "ai",
      severity: "high",
      category: "logic-safety",
      title: "Unsafe State Recovery & Output De-Energization Sequence After E-Stop Reset",
      description: `Reviewing ${project.projectName} (${project.platformLabel}) reveals that while immediate outputs are referenced in fault/stop conditions, there is no explicit two-step Safe Restart / Mode Interlock (e.g., requiring AutoMode re-arm and home-position verification after E-Stop recovery).`,
      impact:
        "Re-establishing the safety relay without clearing prior step commands or requiring an explicit Start edge can cause sudden unexpected actuator motion during operator recovery.",
      recommendation:
        "Introduce a dedicated PackML-aligned State Manager (Stopped -> Resetting -> Idle -> Execute -> Aborting) where E-Stop drops AutoMode and requires an explicit rising-edge Reset + Start after all guards are closed.",
      routineName: secondRoutine,
      lineNumber: 1,
      suggestedFixCode: `// Recommended rising-edge safe restart guard:\nIF NOT bEStopOK THEN\n    bAutoMode := FALSE;\n    nSeqState := 0;\nEND_IF;\nIF bStartPB_OneShot AND bEStopOK AND bAllGuardsClosed AND (nSeqState = 0) THEN\n    bAutoMode := TRUE;\nEND_IF;`,
      standardRef: "ISO 13849-1 / ANSI B11.19 Unexpected Startup Prevention",
      estimatedFixMinutes: 45,
      status: "open",
    },
    {
      id: "AI-002",
      ruleId: "AI-SEM-002",
      source: "ai",
      severity: "medium",
      category: "commissioning",
      title: "Timer Reset & State Entry Determinism Gap Under Rapid Mode Cycling",
      description: `Timers inside ${secondRoutine} rely on conditional execution rather than unconditional state-gated IN assignments, which can preserve stale accumulated elapsed time (.ACC / .ET) across aborted cycles.`,
      impact:
        "During jam clearing or short-cycling in production, a timer may fire prematurely on the very first scan of the next cycle, causing false jam faults or short dwells.",
      recommendation:
        "Call IEC timers unconditionally every scan with their IN input driven strictly by `(nState = TARGET_STATE) AND bAutoMode` so elapsed time deterministically resets on every state exit.",
      routineName: secondRoutine,
      lineNumber: Math.min(12, project.routines[1]?.lines.length || 1),
      standardRef: "IEC 61131-3 Timer Execution Semantics",
      estimatedFixMinutes: 25,
      status: "open",
    },
  ];

  const totalFixMins =
    staticFindings.reduce((s, f) => s + f.estimatedFixMinutes, 0) +
    aiFindings.reduce((s, f) => s + f.estimatedFixMinutes, 0);

  return {
    mode: "preview",
    provider: providerLabel,
    model: `${modelId} (preview fallback)`,
    latencyMs: Math.max(12, Date.now() - startedAt),
    executiveSummary: `ScanGuard completed a ${meta.auditStage.toUpperCase()} audit of "${project.projectName}" (${project.platformLabel}) for ${meta.clientName} on behalf of ${meta.integratorName}. Deterministic static analysis flagged ${criticalCount} critical and ${highCount} high-severity defects—paired with ${aiFindings.length} additional semantic observations—most notably commissioning bypasses, output control conflicts, or runtime scan hazards that must be remediated prior to energized commissioning. Addressing the prioritized remediation plan (est. ${Math.max(1.5, Math.round((totalFixMins / 60) * 10) / 10)} engineering hours) will significantly reduce FAT punch-list delays and post-handover support calls.`,
    integratorReadinessVerdict: verdict,
    downtimeRiskLevel,
    estimatedRemediationHours: Math.max(1.5, Math.round((totalFixMins / 60) * 10) / 10),
    architectureObservations: [
      `Platform & Structure: ${project.platformLabel} project containing ${project.metrics.totalRoutines} routine(s), ${project.metrics.totalLines} lines of logic, and ${project.metrics.totalTags} declared tags.`,
      `I/O Isolation: ${project.metrics.ioPointsCount > 0 ? `${project.metrics.ioPointsCount} direct physical I/O reference(s) detected; isolating these into dedicated Input/Output mapping routines will streamline dry-run FAT simulation.` : "No scattered raw hardware I/O addresses detected—good encapsulation baseline."}`,
      `Maintainability Baseline: Current tag documentation is ${project.metrics.totalTags > 0 ? Math.round(((project.metrics.totalTags - project.metrics.undocumentedTagsCount) / project.metrics.totalTags) * 100) : 100}% and inline comment coverage is ${project.metrics.commentCoveragePct}%.`,
      "Safety & Commissioning Readiness: Enforce a strict pre-FAT checklist that strips all AFI/debug bypasses and verifies safe-state de-energization on power cycle and E-Stop.",
    ],
    fatChecklist: [
      {
        item: "Verify zero active AFI(), force tables, or bypass tags before energized dry-run",
        routine: secondRoutine,
        priority: "must-test",
        rationale: "Leftover shop-floor debug overrides can silently bypass jam and safety interlocks.",
      },
      {
        item: "Trigger E-Stop mid-sequence, reset safety relay, and confirm machine remains stopped until explicit Start command",
        routine: mainRoutine,
        priority: "must-test",
        rationale: "Validates safe-restart compliance and eliminates latched-output unexpected motion.",
      },
      {
        item: "Force sensor/flow/cycle-time inputs to 0.0 and verify zero math faults or NaN KPI values",
        routine: project.routines[project.routines.length - 1]?.name || mainRoutine,
        priority: "must-test",
        rationale: "Confirms arithmetic guards prevent CPU faults during idle or sensor-disconnect conditions.",
      },
      {
        item: "Cycle controller power while mid-step and verify deterministic First-Scan safe idle initialization",
        routine: mainRoutine,
        priority: "recommended",
        rationale: "Prevents retentive step numbers from resuming motion unexpectedly after a plant brownout.",
      },
    ],
    aiFindings,
    notice:
      "AI Preview Mode active — no live AI key is available for this request. Sign in, add your own key in AI API Settings (top right), or set AI_GATEWAY_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY / GOOGLE_GENERATIVE_AI_API_KEY in .env.local to run live LLM audits.",
  };
}

export async function runAiDeepAudit(params: {
  project: ParsedPlcProject;
  staticFindings: AuditFinding[];
  clientName: string;
  integratorName: string;
  machineType: string;
  auditStage: AuditStage;
  aiConfig?: Partial<AiClientConfig>;
  allowServerCredentials?: boolean;
}): Promise<AiAuditResult> {
  const startedAt = Date.now();
  const resolved = resolveLanguageModel(params.aiConfig, {
    allowServerCredentials: params.allowServerCredentials,
  });
  const providerKey = params.aiConfig?.provider || getServerAiStatus().defaultProvider;
  const providerLabel = AI_PROVIDER_CATALOG[providerKey].shortLabel;
  const requestedModelId =
    params.aiConfig?.model?.trim() || AI_PROVIDER_CATALOG[providerKey].defaultModel;

  if (!resolved) {
    if (params.aiConfig?.allowPreviewFallback === false) {
      throw new Error(
        `No API credentials configured for provider "${providerKey}". Pass ai.apiKey in the request or set ${AI_PROVIDER_CATALOG[providerKey].envVar} in your environment.`
      );
    }
    return buildSimulatedPreviewResult(
      params.project,
      params.staticFindings,
      {
        clientName: params.clientName,
        integratorName: params.integratorName,
        machineType: params.machineType,
        auditStage: params.auditStage,
      },
      providerLabel,
      requestedModelId,
      startedAt
    );
  }

  const promptContext = buildAuditPromptContext(
    params.project,
    params.staticFindings,
    {
      clientName: params.clientName,
      integratorName: params.integratorName,
      machineType: params.machineType,
      auditStage: params.auditStage,
    }
  );

  const result = await generateText({
    model: resolved.model,
    instructions:
      "You are a Principal Industrial Automation & Controls Auditor (PE, CAP) specializing in independent PLC code audits for small system integrators (Rockwell Studio 5000, Siemens TIA Portal, Beckhoff TwinCAT 3, CODESYS, Schneider, Omron, Mitsubishi). Analyze the provided PLC code deeply for semantic logic bugs, race conditions, unsafe recovery paths, state-machine traps, timer/counter edge cases, PackML/ISA-88 defects, and FAT/SAT commissioning risks. Never invent tag names or routines that are not present in the provided source. Be crisp, practical, and directly actionable for a controls engineer.",
    prompt: promptContext,
    output: Output.object({
      schema: AiStructuredAuditSchema,
    }),
  });

  const structured = result.output;
  const aiFindings: AuditFinding[] = structured.additionalFindings.map((f, idx) => ({
    id: `AI-${String(idx + 1).padStart(3, "0")}`,
    ruleId: f.ruleId || `AI-SEM-${String(idx + 1).padStart(3, "0")}`,
    source: "ai",
    severity: f.severity,
    category: f.category,
    title: f.title,
    description: f.description,
    impact: f.impact,
    recommendation: f.recommendation,
    routineName: f.routineName,
    lineNumber: f.lineNumber,
    symbol: f.symbol,
    codeSnippet: f.codeSnippet,
    suggestedFixCode: f.suggestedFixCode,
    standardRef: f.standardRef,
    estimatedFixMinutes: f.estimatedFixMinutes,
    status: "open",
  }));

  return {
    mode: "live",
    provider: AI_PROVIDER_CATALOG[resolved.provider].shortLabel,
    model: resolved.modelId,
    latencyMs: Date.now() - startedAt,
    tokensUsed: result.usage
      ? {
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          totalTokens: result.usage.totalTokens,
        }
      : undefined,
    executiveSummary: structured.executiveSummary,
    integratorReadinessVerdict: structured.integratorReadinessVerdict,
    downtimeRiskLevel: structured.downtimeRiskLevel,
    estimatedRemediationHours: structured.estimatedRemediationHours,
    architectureObservations: structured.architectureObservations,
    fatChecklist: structured.fatChecklist,
    aiFindings,
  };
}

export function createPlcCopilotStream(params: {
  question: string;
  project: ParsedPlcProject;
  findings: AuditFinding[];
  aiConfig?: Partial<AiClientConfig>;
  allowServerCredentials?: boolean;
}) {
  const resolved = resolveLanguageModel(params.aiConfig, {
    allowServerCredentials: params.allowServerCredentials,
  });
  if (!resolved) {
    return null;
  }

  const codeExcerpt = params.project.routines
    .map((r) => `--- ${r.program}/${r.name} (${r.language}) ---\n${r.rawCode}`)
    .join("\n\n")
    .slice(0, 22000);

  const findingsSummary = params.findings
    .slice(0, 25)
    .map(
      (f) =>
        `[${f.severity.toUpperCase()}] ${f.ruleId} (${f.routineName}:${f.lineNumber ?? "?"}): ${f.title} — ${f.description}`
    )
    .join("\n");

  return streamText({
    model: resolved.model,
    instructions:
      "You are ScanGuard's Senior Controls Engineer Copilot helping a small system integrator fix PLC audit findings and prepare for FAT/SAT. Provide exact, copy-pasteable PLC code fixes in the controller's native dialect (Studio 5000 Ladder mnemonics or ST, Siemens SCL, IEC 61131-3 ST). Keep answers concise, technically accurate, and reference only real tags and routines from the provided project.",
    prompt: `PROJECT: ${params.project.projectName} (${params.project.platformLabel})

ACTIVE AUDIT FINDINGS:
${findingsSummary}

PLC SOURCE CODE:
${codeExcerpt}

ENGINEER QUESTION:
${params.question}`,
    onError({ error }) {
      console.error("[ScanGuard Copilot Stream Error]", error);
    },
  });
}
