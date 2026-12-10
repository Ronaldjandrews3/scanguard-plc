import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { AuditRecord } from "@/lib/plc/types";
import { listUserAudits, upsertUserAudit } from "@/lib/supabase/audits-repo";
import { getAuthenticatedServerContext } from "@/lib/supabase/server";

const AuditRecordSchema = z.object({
  id: z.string().min(1).max(160),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  clientName: z.string().max(200),
  integratorName: z.string().max(200),
  projectCode: z.string().max(120),
  machineType: z.string().max(200),
  auditStage: z.enum(["pre-fat", "pre-sat", "retrofit", "troubleshooting", "handover"]),
  healthScore: z.number().int().min(0).max(100),
  grade: z.enum(["A", "B", "C", "D", "F"]),
  categoryScores: z.record(z.string(), z.number()),
  project: z
    .object({
      platform: z.string().min(1),
      projectName: z.string().min(1),
    })
    .passthrough(),
  findings: z.array(z.record(z.string(), z.unknown())),
  aiReview: z.record(z.string(), z.unknown()).optional().nullable(),
  branding: z.record(z.string(), z.unknown()),
});

export async function GET() {
  try {
    const { supabase, user, configured } = await getAuthenticatedServerContext();

    if (!configured || !supabase || !user) {
      return NextResponse.json(
        {
          audits: [],
          source: "local" as const,
          configured,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    const audits = await listUserAudits(supabase, user.id);
    return NextResponse.json(
      {
        audits,
        source: "supabase" as const,
        configured: true,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load audits";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = (await req.json()) as unknown;
    const parsed = AuditRecordSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid audit record payload",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const record = parsed.data as unknown as AuditRecord;
    const { supabase, user, configured } = await getAuthenticatedServerContext();

    if (!configured || !supabase || !user) {
      return NextResponse.json(
        {
          audit: record,
          persisted: false,
        },
        { status: 200 }
      );
    }

    const saved = await upsertUserAudit(supabase, user.id, record);
    return NextResponse.json(
      {
        audit: saved,
        persisted: true,
      },
      { status: 200 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to persist audit";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
