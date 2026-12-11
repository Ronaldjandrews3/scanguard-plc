import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { verifyIntegratorApiKey } from "@/lib/supabase/audits-repo";
import { getAuthenticatedServerContext } from "@/lib/supabase/server";

export type ServerSessionContext = Awaited<
  ReturnType<typeof getAuthenticatedServerContext>
>;

export interface ApiAuthResult {
  errorResponse: NextResponse | null;
  sessionContext: ServerSessionContext;
  apiKeyOwnerId: string | null;
  /** True when the caller proved who they are (server key, integrator key, or signed-in user). */
  authenticated: boolean;
  /**
   * True when the caller may spend the server's own AI provider credentials
   * (AI_GATEWAY_API_KEY, OPENAI_API_KEY, VERCEL_OIDC_TOKEN, ...). Anonymous
   * callers never may: they can still run static audits or bring their own key.
   */
  allowServerAiCredentials: boolean;
}

/**
 * Constant-time string comparison. Both sides are hashed first so the
 * comparison does not leak the expected key's length.
 */
export function timingSafeEquals(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a).digest();
  const hashB = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function envFlag(name: string): boolean {
  const raw = process.env[name]?.trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

/**
 * Optional allowlist of signed-in users (Supabase user ids or emails, comma
 * separated) who may use the server's AI credentials. Sign-up is open, so
 * without this list every account that signs up can spend them.
 */
function signedInUserMayUseServerAi(user: { id: string; email?: string | null }): boolean {
  const raw = process.env.SCANGUARD_SERVER_AI_USERS?.trim();
  if (!raw) return true;
  const allowed = raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  if (allowed.length === 0) return true;
  if (allowed.includes(user.id.toLowerCase())) return true;
  return Boolean(user.email && allowed.includes(user.email.toLowerCase()));
}

function unauthorized(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 401 });
}

/**
 * Shared authentication for every /api/v1 route that runs audits or AI.
 *
 * - A valid SCANGUARD_API_KEY or scoped integrator key authenticates the caller.
 * - An invalid key is always rejected, even when anonymous access is allowed.
 * - A signed-in Supabase user is authenticated.
 * - Anonymous callers are rejected when SCANGUARD_API_KEY is set, when
 *   SCANGUARD_REQUIRE_AUTH=true, or when the route asks for `requireAuth`.
 *   Otherwise they may run, but never with the server's AI credentials.
 */
export async function resolveApiAuth(
  req: NextRequest,
  options: { requireAuth?: boolean } = {}
): Promise<ApiAuthResult> {
  const requiredKey = process.env.SCANGUARD_API_KEY?.trim() || null;
  const headerKey = (
    req.headers.get("x-api-key") ||
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    ""
  ).trim();

  const sessionContext = await getAuthenticatedServerContext();

  if (headerKey) {
    if (requiredKey && timingSafeEquals(headerKey, requiredKey)) {
      return {
        errorResponse: null,
        sessionContext,
        apiKeyOwnerId: null,
        authenticated: true,
        allowServerAiCredentials: true,
      };
    }

    const apiKeyOwnerId = await verifyIntegratorApiKey(headerKey);
    if (apiKeyOwnerId) {
      return {
        errorResponse: null,
        sessionContext,
        apiKeyOwnerId,
        authenticated: true,
        allowServerAiCredentials: true,
      };
    }

    return {
      errorResponse: unauthorized("Unauthorized. Provided API key is invalid or revoked."),
      sessionContext,
      apiKeyOwnerId: null,
      authenticated: false,
      allowServerAiCredentials: false,
    };
  }

  if (sessionContext.user) {
    return {
      errorResponse: null,
      sessionContext,
      apiKeyOwnerId: null,
      authenticated: true,
      allowServerAiCredentials: signedInUserMayUseServerAi(sessionContext.user),
    };
  }

  const anonymousBlocked =
    Boolean(requiredKey) || envFlag("SCANGUARD_REQUIRE_AUTH") || options.requireAuth === true;

  if (anonymousBlocked) {
    return {
      errorResponse: unauthorized("Unauthorized. Provide a valid x-api-key or Bearer token."),
      sessionContext,
      apiKeyOwnerId: null,
      authenticated: false,
      allowServerAiCredentials: false,
    };
  }

  return {
    errorResponse: null,
    sessionContext,
    apiKeyOwnerId: null,
    authenticated: false,
    allowServerAiCredentials: false,
  };
}

/**
 * Best-effort caller identity for rate limiting. On Vercel the first
 * x-forwarded-for entry is set by the platform.
 */
export function rateLimitKeyFor(req: NextRequest, auth: ApiAuthResult): string {
  if (auth.sessionContext.user) return `user:${auth.sessionContext.user.id}`;
  if (auth.apiKeyOwnerId) return `key:${auth.apiKeyOwnerId}`;
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = req.headers.get("x-real-ip")?.trim();
  return `ip:${forwarded || realIp || "unknown"}`;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

/**
 * Simple fixed-window limiter. State lives in this server instance only, so on
 * serverless hosting it slows abuse down rather than stopping it outright; put
 * a shared limiter (for example Vercel Firewall rules) in front for a hard cap.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): NextResponse | null {
  const now = Date.now();
  if (rateBuckets.size > 10_000) {
    for (const [k, bucket] of rateBuckets) {
      if (bucket.resetAt <= now) rateBuckets.delete(k);
    }
  }
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return null;
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    return NextResponse.json(
      { error: "Too many requests. Please wait and try again." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }
  return null;
}

/** Default budget for AI-backed routes: 20 calls per caller per 10 minutes. */
export function checkAiRateLimit(req: NextRequest, auth: ApiAuthResult): NextResponse | null {
  const limit = Number.parseInt(process.env.SCANGUARD_AI_RATE_LIMIT || "", 10);
  return checkRateLimit(
    `ai:${rateLimitKeyFor(req, auth)}`,
    Number.isFinite(limit) && limit > 0 ? limit : 20,
    10 * 60 * 1000
  );
}

/**
 * Reads a JSON body with a hard size cap, so oversized payloads are refused
 * before they are parsed.
 */
export async function readJsonBody(
  req: NextRequest,
  maxBytes: number
): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse }> {
  const declared = Number.parseInt(req.headers.get("content-length") || "", 10);
  if (Number.isFinite(declared) && declared > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Request body is too large." }, { status: 413 }),
    };
  }
  const text = await req.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Request body is too large." }, { status: 413 }),
    };
  }
  try {
    return { ok: true, body: JSON.parse(text) as unknown };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 }),
    };
  }
}

/** Logs the real error on the server and returns a generic message to the caller. */
export function internalError(err: unknown, publicMessage: string, status = 500): NextResponse {
  console.error(`[scanguard] ${publicMessage}`, err);
  return NextResponse.json({ error: publicMessage }, { status });
}
