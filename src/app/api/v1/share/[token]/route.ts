import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getSharedAuditByToken,
  updateSharedAuditFindingByToken,
} from "@/lib/supabase/audits-repo";

const SHARE_TOKEN_RE = /^[a-zA-Z0-9_-]{32,128}$/;

const INVALID_PORTAL_LINK_MESSAGE =
  "This audit portal link is invalid or does not exist.";

function formatShareBackendError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : "";
  const lower = raw.toLowerCase();
  if (
    lower.includes("fetch failed") ||
    lower.includes("enotfound") ||
    lower.includes("econnrefused") ||
    lower.includes("network") ||
    lower.includes("timeout")
  ) {
    return "Unable to reach the Supabase portal service right now. Please try again in a moment.";
  }
  if (
    lower.includes("could not find the function") ||
    lower.includes("schema cache") ||
    lower.includes("does not exist")
  ) {
    return "The Supabase portal schema migration is missing or out of date. Apply the ScanGuard migration and retry.";
  }
  return raw || fallback;
}

const UpdateSharedFindingSchema = z
  .object({
    findingId: z.string().trim().min(1).max(200),
    status: z.enum(["open", "confirmed", "fixed", "dismissed"]).optional(),
    auditorNotes: z.string().max(4000).optional(),
  })
  .refine(
    (data) => data.status !== undefined || data.auditorNotes !== undefined,
    { message: "Provide at least one of 'status' or 'auditorNotes'." }
  );

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const normalizedToken = token.trim();

    if (!SHARE_TOKEN_RE.test(normalizedToken)) {
      return NextResponse.json(
        { error: INVALID_PORTAL_LINK_MESSAGE },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const result = await getSharedAuditByToken(normalizedToken);

    if (result.status === "unconfigured") {
      return NextResponse.json(
        { error: "Supabase backend is not configured." },
        { status: 503 }
      );
    }

    if (result.status === "not_found") {
      return NextResponse.json(
        { error: INVALID_PORTAL_LINK_MESSAGE },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (result.status === "expired") {
      return NextResponse.json(
        {
          error: "This client portal share link has expired.",
          expiresAt: result.expiresAt,
        },
        { status: 410 }
      );
    }

    return NextResponse.json(
      {
        audit: result.audit,
        allowStatusUpdates: result.allowStatusUpdates,
        expiresAt: result.expiresAt,
        integratorEmail: result.integratorEmail,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: formatShareBackendError(err, "Failed to load shared audit.") },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const normalizedToken = token.trim();

    if (!SHARE_TOKEN_RE.test(normalizedToken)) {
      return NextResponse.json(
        { error: INVALID_PORTAL_LINK_MESSAGE },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const rawBody = (await req.json()) as unknown;
    const parsed = UpdateSharedFindingSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid finding update payload",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const result = await updateSharedAuditFindingByToken(normalizedToken, parsed.data);

    switch (result.status) {
      case "unconfigured":
        return NextResponse.json(
          { error: "Supabase backend is not configured." },
          { status: 503 }
        );
      case "not_found":
        return NextResponse.json(
          { error: INVALID_PORTAL_LINK_MESSAGE },
          { status: 404, headers: { "Cache-Control": "no-store" } }
        );
      case "expired":
        return NextResponse.json(
          {
            error: "This client portal share link has expired.",
            expiresAt: result.expiresAt,
          },
          { status: 410 }
        );
      case "forbidden":
        return NextResponse.json(
          { error: "Finding status updates are disabled for this portal link." },
          { status: 403 }
        );
      case "finding_not_found":
        return NextResponse.json(
          { error: "Finding not found in this audit." },
          { status: 404 }
        );
      case "error":
        return NextResponse.json(
          { error: formatShareBackendError(new Error(result.message), "Failed to update shared audit.") },
          { status: 500 }
        );
      case "ok":
        return NextResponse.json(
          { audit: result.audit },
          { status: 200, headers: { "Cache-Control": "no-store" } }
        );
    }
  } catch (err) {
    return NextResponse.json(
      { error: formatShareBackendError(err, "Failed to update shared audit.") },
      { status: 500 }
    );
  }
}
