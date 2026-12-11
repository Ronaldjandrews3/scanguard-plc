import { NextRequest, NextResponse } from "next/server";
import { createTextStreamResponse, toTextStream } from "ai";
import { z } from "zod";
import { createPlcCopilotStream } from "@/lib/ai/audit-engine";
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

const AskRequestSchema = z.object({
  question: z.string().trim().min(1).max(4000),
  project: ParsedProjectSchema,
  findings: FindingsSchema.optional().default([]),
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

    const parsed = AskRequestSchema.safeParse(read.body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Both 'question' and 'project' are required.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }
    const body = parsed.data;
    const project = body.project as unknown as ParsedPlcProject;
    const findings = body.findings as unknown as AuditFinding[];

    const urlError = await vetAiConfig(body.ai);
    if (urlError) {
      return NextResponse.json({ error: urlError }, { status: 400 });
    }

    const streamResult = createPlcCopilotStream({
      question: body.question,
      project,
      findings,
      aiConfig: body.ai,
      allowServerCredentials: auth.allowServerAiCredentials,
    });

    if (!streamResult) {
      // Friendly deterministic response stream when no API key is available for this caller
      const fallbackText =
        `[AI Preview Mode — Sign in or connect an API Key in Settings to enable live LLM code copilot]\n\n` +
        `Question received for "${project.projectName}" (${project.platformLabel}):\n` +
        `> ${body.question}\n\n` +
        `Quick Engineering Guidance:\n` +
        `1. Inspect the ${findings.filter((f) => f.severity === "critical").length} critical finding(s) in the Findings tab first—especially duplicate output coils, blocking loops, or leftover bypasses.\n` +
        `2. Once you add your Vercel AI Gateway, OpenAI, Anthropic, Gemini, or local Ollama API key in **AI API Settings**, this copilot will stream live refactored ${project.routines[0]?.language || "PLC"} code tailored directly to your tags and routines.`;

      return new Response(fallbackText, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "X-ScanGuard-Mode": "preview",
        },
      });
    }

    return createTextStreamResponse({
      stream: toTextStream({ stream: streamResult.stream }),
      headers: {
        "X-ScanGuard-Mode": "live",
      },
    });
  } catch (err) {
    return internalError(err, "Copilot stream failed.");
  }
}
