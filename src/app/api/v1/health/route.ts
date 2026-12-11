import { NextResponse } from "next/server";
import { getServerAiStatus } from "@/lib/ai/audit-engine";
import { PLATFORM_CATALOG } from "@/lib/plc/types";
import {
  getAuthenticatedServerContext,
  getSupabaseServerConfig,
} from "@/lib/supabase/server";

export async function GET() {
  const aiStatus = getServerAiStatus();
  const supabaseConfig = getSupabaseServerConfig();
  // Server AI credentials are only usable by signed-in callers, so only they
  // learn which providers are configured. Nothing here names the backend.
  let signedIn = false;
  try {
    const session = await getAuthenticatedServerContext();
    signedIn = Boolean(session.user);
  } catch {
    signedIn = false;
  }

  return NextResponse.json({
    service: "ScanGuard PLC Audit API",
    version: "1.1.0",
    status: "ok",
    timestamp: new Date().toISOString(),
    supabase: {
      configured: supabaseConfig.configured,
    },
    ai: {
      serverConfigured: signedIn && aiStatus.hasEnvConfig,
      configuredProviders: signedIn ? aiStatus.configuredProviders : [],
      defaultProvider: aiStatus.defaultProvider,
      defaultModel: aiStatus.defaultModel,
      supportsPerRequestApiKey: true,
    },
    supportedPlatforms: Object.entries(PLATFORM_CATALOG).map(([id, info]) => ({
      id,
      label: info.label,
      vendor: info.vendor,
      extensions: info.extensions,
    })),
    endpoints: [
      { method: "GET", path: "/api/v1/health", description: "Service health, Supabase & AI status, and supported platforms" },
      { method: "GET", path: "/api/v1/samples", description: "List built-in multi-platform sample PLC exports" },
      {
        method: "POST",
        path: "/api/v1/audit",
        description: "Parse PLC project + run static audit + optional AI semantic audit (JSON or multipart/form-data)",
      },
      {
        method: "POST",
        path: "/api/v1/ai-review",
        description: "Run standalone AI semantic deep-review on a parsed PLC project",
      },
      {
        method: "POST",
        path: "/api/v1/ask",
        description: "Stream an AI Controls Engineer response for a specific PLC code question",
      },
      {
        method: "POST",
        path: "/api/v1/proposal",
        description: "Generate tailored client-ready PLC audit SOW & proposal",
      },
      {
        method: "GET",
        path: "/api/v1/audits",
        description: "List authenticated auditor's cloud-synced PLC audits (graceful local fallback when signed out)",
      },
      {
        method: "POST",
        path: "/api/v1/audits",
        description: "Persist/upsert an audit record for the authenticated Supabase user",
      },
      {
        method: "PATCH",
        path: "/api/v1/audits/[id]",
        description: "Update findings, scores, AI review, or branding on an owned audit",
      },
      {
        method: "DELETE",
        path: "/api/v1/audits/[id]",
        description: "Delete an owned audit record",
      },
      {
        method: "POST",
        path: "/api/v1/share",
        description: "Create a tokenized integrator client portal share link for an owned audit",
      },
      {
        method: "GET",
        path: "/api/v1/share/[token]",
        description: "Fetch a shared audit for the public integrator client portal",
      },
      {
        method: "PATCH",
        path: "/api/v1/share/[token]",
        description: "Update a finding's status/notes via an authorized client portal share link",
      },
      {
        method: "GET",
        path: "/api/v1/api-keys",
        description: "List scoped integrator API keys owned by the authenticated user",
      },
      {
        method: "POST",
        path: "/api/v1/api-keys",
        description: "Mint a new scoped sg_live_* API key (plaintext returned once)",
      },
      {
        method: "DELETE",
        path: "/api/v1/api-keys?id=<id>",
        description: "Soft-revoke an integrator API key",
      },
    ],
  });
}
