import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAuditShareLink } from "@/lib/supabase/audits-repo";
import { getAuthenticatedServerContext } from "@/lib/supabase/server";

const CreateShareSchema = z.object({
  auditId: z.string().trim().min(1).max(160),
  integratorEmail: z
    .union([z.string().trim().email().max(254), z.literal(""), z.null()])
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  expiresInDays: z
    .union([z.coerce.number().int().min(1).max(365), z.null()])
    .optional()
    .default(30),
  allowStatusUpdates: z.boolean().optional().default(true),
});

function resolvePublicOrigin(req: NextRequest): string {
  const forwardedHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto =
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  return req.nextUrl.origin;
}

export async function GET(req: NextRequest) {
  try {
    const { supabase, user, configured } = await getAuthenticatedServerContext();
    if (!configured) {
      return NextResponse.json(
        { error: "Supabase backend is not configured.", links: [] },
        { status: 503 }
      );
    }
    if (!supabase || !user) {
      return NextResponse.json(
        { error: "Authentication required.", links: [] },
        { status: 401 }
      );
    }

    const auditId = req.nextUrl.searchParams.get("auditId")?.trim();
    let query = supabase
      .from("client_share_links")
      .select("id, audit_id, share_token, integrator_email, allow_status_updates, expires_at, created_at")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false });

    if (auditId) {
      query = query.eq("audit_id", auditId);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const origin = resolvePublicOrigin(req);
    const links = (data || []).map((row) => ({
      id: row.id as string,
      auditId: row.audit_id as string,
      shareToken: row.share_token as string,
      shareUrl: `${origin}/portal/${row.share_token as string}`,
      integratorEmail: (row.integrator_email as string | null) ?? null,
      allowStatusUpdates: Boolean(row.allow_status_updates),
      expiresAt: (row.expires_at as string | null) ?? null,
      createdAt: row.created_at as string,
    }));

    return NextResponse.json(
      { links },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to list share links";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { supabase, user, configured } = await getAuthenticatedServerContext();
    if (!configured) {
      return NextResponse.json(
        { error: "Supabase backend is not configured." },
        { status: 503 }
      );
    }
    if (!supabase || !user) {
      return NextResponse.json(
        { error: "Sign in to create an integrator client portal share link." },
        { status: 401 }
      );
    }

    const rawBody = (await req.json()) as unknown;
    const parsed = CreateShareSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid share link request payload",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const link = await createAuditShareLink(supabase, user.id, parsed.data);
    if (!link) {
      return NextResponse.json(
        {
          error:
            "Audit not found in your cloud account. Ensure the audit is saved to Supabase before sharing.",
        },
        { status: 404 }
      );
    }

    const origin = resolvePublicOrigin(req);
    const shareUrl = `${origin}/portal/${link.share_token}`;

    return NextResponse.json(
      {
        id: link.id,
        shareToken: link.share_token,
        shareUrl,
        expiresAt: link.expires_at,
        allowStatusUpdates: link.allow_status_updates,
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create share link";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
