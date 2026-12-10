import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createUserApiKey,
  listUserApiKeys,
  revokeUserApiKey,
} from "@/lib/supabase/audits-repo";
import { getAuthenticatedServerContext } from "@/lib/supabase/server";

const CreateApiKeySchema = z.object({
  name: z.string().trim().min(1, "Key name is required").max(80),
});

const UuidParamSchema = z.string().uuid("Invalid API key id");

export async function GET() {
  try {
    const { supabase, user, configured } = await getAuthenticatedServerContext();
    if (!configured) {
      return NextResponse.json(
        { error: "Supabase backend is not configured.", keys: [] },
        { status: 503 }
      );
    }
    if (!supabase || !user) {
      return NextResponse.json(
        { error: "Authentication required.", keys: [] },
        { status: 401 }
      );
    }

    const keys = await listUserApiKeys(supabase, user.id);
    return NextResponse.json(
      { keys },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load API keys";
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
        { error: "Sign in to generate scoped integrator API keys." },
        { status: 401 }
      );
    }

    const rawBody = (await req.json()) as unknown;
    const parsed = CreateApiKeySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid API key request payload",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const created = await createUserApiKey(supabase, user.id, parsed.data.name);
    return NextResponse.json(created, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create API key";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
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
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const idParam = req.nextUrl.searchParams.get("id") || "";
    const parsedId = UuidParamSchema.safeParse(idParam);
    if (!parsedId.success) {
      return NextResponse.json(
        { error: "Query parameter 'id' must be a valid API key UUID." },
        { status: 400 }
      );
    }

    const revoked = await revokeUserApiKey(supabase, user.id, parsedId.data);
    if (!revoked) {
      return NextResponse.json(
        { error: "API key not found or already revoked." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { revoked: true, id: parsedId.data },
      { status: 200 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to revoke API key";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
