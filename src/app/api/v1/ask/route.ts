import { NextRequest, NextResponse } from "next/server";
import { createTextStreamResponse, toTextStream } from "ai";
import { createPlcCopilotStream } from "@/lib/ai/audit-engine";
import type { AiClientConfig, AuditFinding, ParsedPlcProject } from "@/lib/plc/types";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      question: string;
      project: ParsedPlcProject;
      findings?: AuditFinding[];
      ai?: Partial<AiClientConfig>;
    };

    if (!body?.question?.trim() || !body?.project) {
      return NextResponse.json(
        { error: "Both 'question' and 'project' are required." },
        { status: 400 }
      );
    }

    const streamResult = createPlcCopilotStream({
      question: body.question.trim(),
      project: body.project,
      findings: body.findings || [],
      aiConfig: body.ai,
    });

    if (!streamResult) {
      // Friendly deterministic response stream when no API key is configured
      const fallbackText =
        `[AI Preview Mode — Connect an API Key in Settings to enable live LLM code copilot]\n\n` +
        `Question received for "${body.project.projectName}" (${body.project.platformLabel}):\n` +
        `> ${body.question.trim()}\n\n` +
        `Quick Engineering Guidance:\n` +
        `1. Inspect the ${(body.findings || []).filter((f) => f.severity === "critical").length} critical finding(s) in the Findings tab first—especially duplicate output coils, blocking loops, or leftover bypasses.\n` +
        `2. Once you add your Vercel AI Gateway, OpenAI, Anthropic, Gemini, or local Ollama API key in **AI API Settings**, this copilot will stream live refactored ${body.project.routines[0]?.language || "PLC"} code tailored directly to your tags and routines.`;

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
    const message = err instanceof Error ? err.message : "Copilot stream failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
