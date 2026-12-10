import { NextRequest, NextResponse } from "next/server";
import { runAiDeepAudit } from "@/lib/ai/audit-engine";
import type {
  AiClientConfig,
  AuditFinding,
  AuditStage,
  ParsedPlcProject,
} from "@/lib/plc/types";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      project: ParsedPlcProject;
      staticFindings: AuditFinding[];
      clientName?: string;
      integratorName?: string;
      machineType?: string;
      auditStage?: AuditStage;
      ai?: Partial<AiClientConfig>;
    };

    if (!body?.project || !Array.isArray(body.project.routines)) {
      return NextResponse.json(
        { error: "Request must include a parsed 'project' object with routines." },
        { status: 400 }
      );
    }

    const aiReview = await runAiDeepAudit({
      project: body.project,
      staticFindings: body.staticFindings || [],
      clientName: body.clientName || "End-User Plant Facility",
      integratorName: body.integratorName || "Partner System Integrator",
      machineType: body.machineType || "Industrial Automated Cell",
      auditStage: body.auditStage || "pre-fat",
      aiConfig: body.ai,
    });

    return NextResponse.json(aiReview, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "AI review failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
