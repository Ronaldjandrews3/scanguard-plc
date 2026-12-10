import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { AuditPatchInput, DbAuditRow } from "@/lib/supabase/audits-repo";
import {
  deleteUserAudit,
  rowToAuditRecord,
  updateUserAudit,
} from "@/lib/supabase/audits-repo";
import { getAuthenticatedServerContext } from "@/lib/supabase/server";

const PatchAuditSchema = z.object({
  findings: z.array(z.record(z.string(), z.unknown())).optional(),
  healthScore: z.number().int().min(0).max(100).optional(),
  grade: z.enum(["A", "B", "C", "D", "F"]).optional(),
  categoryScores: z.record(z.string(), z.number()).optional(),
  aiReview: z.record(z.string(), z.unknown()).nullable().optional(),
  branding: z.record(z.string(), z.unknown()).optional(),
  clientName: z.string().min(1).max(200).optional(),
  integratorName: z.string().min(1).max(200).optional(),
  projectCode: z.string().min(1).max(120).optional(),
  machineType: z.string().min(1).max(200).optional(),
  auditStage: z
    .enum(["pre-fat", "pre-sat", "retrofit", "troubleshooting", "handover"])
    .optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { supabase, user, configured } = await getAuthenticatedServerContext();

    if (!configured) {
      return NextResponse.json(
        { error: "Supabase backend is not configured." },
        { status: 503 }
      );
    }
    if (!supabase || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const { data, error } = await supabase
      .from("audits")
      .select("*")
      .eq("id", id)
      .eq("owner_id", user.id)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: "Audit not found." }, { status: 404 });
    }

    return NextResponse.json(
      { audit: rowToAuditRecord(data as DbAuditRow) },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch audit";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { supabase, user, configured } = await getAuthenticatedServerContext();

    if (!configured) {
      return NextResponse.json(
        { error: "Supabase backend is not configured." },
        { status: 503 }
      );
    }
    if (!supabase || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const rawBody = (await req.json()) as unknown;
    const parsed = PatchAuditSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid audit update payload",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const updated = await updateUserAudit(
      supabase,
      user.id,
      id,
      parsed.data as unknown as AuditPatchInput
    );

    if (!updated) {
      return NextResponse.json({ error: "Audit not found." }, { status: 404 });
    }

    return NextResponse.json({ audit: updated }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update audit";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { supabase, user, configured } = await getAuthenticatedServerContext();

    if (!configured) {
      return NextResponse.json(
        { error: "Supabase backend is not configured." },
        { status: 503 }
      );
    }
    if (!supabase || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const deleted = await deleteUserAudit(supabase, user.id, id);
    if (!deleted) {
      return NextResponse.json({ error: "Audit not found." }, { status: 404 });
    }

    return NextResponse.json({ deleted: true, id }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete audit";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
