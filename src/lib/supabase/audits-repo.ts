import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { computeAuditScores } from "@/lib/plc/analyzer";
import {
  DEFAULT_BRANDING,
  type AiAuditResult,
  type AuditFinding,
  type AuditRecord,
  type AuditStage,
  type CompanyBranding,
  type FindingCategory,
  type FindingStatus,
  type ParsedPlcProject,
} from "@/lib/plc/types";
import {
  createSupabaseAdminClient,
  createSupabasePublicRpcClient,
} from "@/lib/supabase/server";

export interface DbAuditRow {
  id: string;
  owner_id?: string;
  client_name: string;
  integrator_name: string;
  project_code: string;
  machine_type: string;
  audit_stage: string;
  platform: string;
  project_name: string;
  health_score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  category_scores: Record<FindingCategory, number>;
  project_data: ParsedPlcProject;
  findings: AuditFinding[];
  ai_review: AiAuditResult | null;
  branding: CompanyBranding;
  created_at: string;
  updated_at: string;
}

export interface DbShareLinkRow {
  id: string;
  audit_id: string;
  owner_id: string;
  share_token: string;
  integrator_email: string | null;
  allow_status_updates: boolean;
  expires_at: string | null;
  created_at: string;
}

export interface ApiKeySummary {
  id: string;
  name: string;
  keyPrefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface AuditPatchInput {
  findings?: AuditFinding[];
  healthScore?: number;
  grade?: "A" | "B" | "C" | "D" | "F";
  categoryScores?: Record<FindingCategory, number>;
  aiReview?: AiAuditResult | null;
  branding?: CompanyBranding;
  clientName?: string;
  integratorName?: string;
  projectCode?: string;
  machineType?: string;
  auditStage?: AuditStage;
}

export type SharedAuditLookupResult =
  | { status: "unconfigured" }
  | { status: "not_found" }
  | { status: "expired"; expiresAt: string | null }
  | {
      status: "ok";
      audit: AuditRecord;
      allowStatusUpdates: boolean;
      expiresAt: string | null;
      integratorEmail: string | null;
    };

export type SharedAuditUpdateResult =
  | { status: "unconfigured" }
  | { status: "not_found" }
  | { status: "expired"; expiresAt: string | null }
  | { status: "forbidden" }
  | { status: "finding_not_found" }
  | { status: "error"; message: string }
  | { status: "ok"; audit: AuditRecord };

export function rowToAuditRecord(row: DbAuditRow): AuditRecord {
  const record: AuditRecord = {
    id: row.id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    clientName: row.client_name,
    integratorName: row.integrator_name,
    projectCode: row.project_code,
    machineType: row.machine_type,
    auditStage: row.audit_stage as AuditStage,
    healthScore: row.health_score,
    grade: row.grade,
    categoryScores: row.category_scores,
    project: row.project_data,
    findings: Array.isArray(row.findings) ? row.findings : [],
    branding: {
      ...DEFAULT_BRANDING,
      ...(row.branding || {}),
    },
  };

  if (row.ai_review) {
    record.aiReview = row.ai_review;
  }

  return record;
}

export function auditRecordToDbRow(
  record: AuditRecord,
  ownerId: string
): Omit<DbAuditRow, "created_at" | "updated_at"> & {
  created_at?: string;
  updated_at?: string;
} {
  return {
    id: record.id,
    owner_id: ownerId,
    client_name: record.clientName,
    integrator_name: record.integratorName,
    project_code: record.projectCode,
    machine_type: record.machineType,
    audit_stage: record.auditStage,
    platform: record.project.platform,
    project_name: record.project.projectName,
    health_score: record.healthScore,
    grade: record.grade,
    category_scores: record.categoryScores,
    project_data: record.project,
    findings: record.findings,
    ai_review: record.aiReview ?? null,
    branding: {
      ...DEFAULT_BRANDING,
      ...(record.branding || {}),
    },
    created_at: record.createdAt || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

export async function listUserAudits(
  supabase: SupabaseClient,
  ownerId: string
): Promise<AuditRecord[]> {
  const { data, error } = await supabase
    .from("audits")
    .select("*")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to list audits: ${error.message}`);
  }

  return ((data || []) as DbAuditRow[]).map(rowToAuditRecord);
}

export async function upsertUserAudit(
  supabase: SupabaseClient,
  ownerId: string,
  record: AuditRecord
): Promise<AuditRecord> {
  const payload = auditRecordToDbRow(record, ownerId);

  const { data, error } = await supabase
    .from("audits")
    .upsert(payload, { onConflict: "id" })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Failed to persist audit: ${error?.message || "No row returned"}`);
  }

  return rowToAuditRecord(data as DbAuditRow);
}

export async function updateUserAudit(
  supabase: SupabaseClient,
  ownerId: string,
  auditId: string,
  patch: AuditPatchInput
): Promise<AuditRecord | null> {
  const updateFields: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (patch.findings !== undefined) {
    updateFields.findings = patch.findings;
    if (
      patch.healthScore === undefined ||
      patch.grade === undefined ||
      patch.categoryScores === undefined
    ) {
      const recomputed = computeAuditScores(patch.findings);
      updateFields.health_score = patch.healthScore ?? recomputed.healthScore;
      updateFields.grade = patch.grade ?? recomputed.grade;
      updateFields.category_scores = patch.categoryScores ?? recomputed.categoryScores;
    } else {
      updateFields.health_score = patch.healthScore;
      updateFields.grade = patch.grade;
      updateFields.category_scores = patch.categoryScores;
    }
  } else {
    if (patch.healthScore !== undefined) updateFields.health_score = patch.healthScore;
    if (patch.grade !== undefined) updateFields.grade = patch.grade;
    if (patch.categoryScores !== undefined) updateFields.category_scores = patch.categoryScores;
  }

  if (patch.aiReview !== undefined) updateFields.ai_review = patch.aiReview;
  if (patch.branding !== undefined) updateFields.branding = patch.branding;
  if (patch.clientName !== undefined) updateFields.client_name = patch.clientName;
  if (patch.integratorName !== undefined) updateFields.integrator_name = patch.integratorName;
  if (patch.projectCode !== undefined) updateFields.project_code = patch.projectCode;
  if (patch.machineType !== undefined) updateFields.machine_type = patch.machineType;
  if (patch.auditStage !== undefined) updateFields.audit_stage = patch.auditStage;

  const { data, error } = await supabase
    .from("audits")
    .update(updateFields)
    .eq("id", auditId)
    .eq("owner_id", ownerId)
    .select("*")
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to update audit: ${error.message}`);
  }

  if (!data) {
    return null;
  }

  return rowToAuditRecord(data as DbAuditRow);
}

export async function deleteUserAudit(
  supabase: SupabaseClient,
  ownerId: string,
  auditId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from("audits")
    .delete()
    .eq("id", auditId)
    .eq("owner_id", ownerId)
    .select("id");

  if (error) {
    throw new Error(`Failed to delete audit: ${error.message}`);
  }

  return Array.isArray(data) && data.length > 0;
}

export async function createAuditShareLink(
  supabase: SupabaseClient,
  ownerId: string,
  params: {
    auditId: string;
    integratorEmail?: string | null;
    expiresInDays?: number | null;
    allowStatusUpdates?: boolean;
  }
): Promise<DbShareLinkRow | null> {
  // Confirm audit exists and is owned by the caller before minting a token
  const { data: auditRow, error: auditError } = await supabase
    .from("audits")
    .select("id")
    .eq("id", params.auditId)
    .eq("owner_id", ownerId)
    .maybeSingle();

  if (auditError) {
    throw new Error(`Failed to verify audit ownership: ${auditError.message}`);
  }
  if (!auditRow) {
    return null;
  }

  const shareToken = crypto.randomBytes(32).toString("hex");
  const expiresAt =
    typeof params.expiresInDays === "number" && params.expiresInDays > 0
      ? new Date(Date.now() + params.expiresInDays * 24 * 60 * 60 * 1000).toISOString()
      : null;

  const { data, error } = await supabase
    .from("client_share_links")
    .insert({
      audit_id: params.auditId,
      owner_id: ownerId,
      share_token: shareToken,
      integrator_email: params.integratorEmail?.trim() || null,
      allow_status_updates: params.allowStatusUpdates ?? true,
      expires_at: expiresAt,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Failed to create share link: ${error?.message || "No row returned"}`);
  }

  return data as DbShareLinkRow;
}

export async function getSharedAuditByToken(
  token: string
): Promise<SharedAuditLookupResult> {
  const trimmed = token.trim();
  if (!/^[a-zA-Z0-9_-]{32,128}$/.test(trimmed)) {
    return { status: "not_found" };
  }

  const admin = createSupabaseAdminClient();
  if (admin) {
    const { data: link, error: linkErr } = await admin
      .from("client_share_links")
      .select("audit_id, allow_status_updates, expires_at, integrator_email")
      .eq("share_token", trimmed)
      .maybeSingle();

    if (linkErr) {
      throw new Error(`Failed to look up share link: ${linkErr.message}`);
    }
    if (!link) {
      return { status: "not_found" };
    }
    if (link.expires_at && new Date(link.expires_at).getTime() <= Date.now()) {
      return { status: "expired", expiresAt: link.expires_at };
    }

    const { data: auditRow, error: auditErr } = await admin
      .from("audits")
      .select("*")
      .eq("id", link.audit_id)
      .maybeSingle();

    if (auditErr) {
      throw new Error(`Failed to load shared audit: ${auditErr.message}`);
    }
    if (!auditRow) {
      return { status: "not_found" };
    }

    return {
      status: "ok",
      audit: rowToAuditRecord(auditRow as DbAuditRow),
      allowStatusUpdates: Boolean(link.allow_status_updates),
      expiresAt: link.expires_at ?? null,
      integratorEmail: link.integrator_email ?? null,
    };
  }

  // Fallback when SUPABASE_SERVICE_ROLE_KEY is absent: use hardened SECURITY DEFINER RPC
  const rpcClient = createSupabasePublicRpcClient();
  if (!rpcClient) {
    return { status: "unconfigured" };
  }

  const { data, error } = await rpcClient.rpc("get_shared_audit_by_token", {
    p_token: trimmed,
  });

  if (error) {
    throw new Error(`Failed to load shared audit via RPC: ${error.message}`);
  }
  if (!data || typeof data !== "object") {
    return { status: "not_found" };
  }

  const payload = data as {
    expired?: boolean;
    expires_at?: string | null;
    allow_status_updates?: boolean;
    integrator_email?: string | null;
    audit?: DbAuditRow;
  };

  if (payload.expired) {
    return { status: "expired", expiresAt: payload.expires_at ?? null };
  }
  if (!payload.audit) {
    return { status: "not_found" };
  }

  return {
    status: "ok",
    audit: rowToAuditRecord(payload.audit),
    allowStatusUpdates: Boolean(payload.allow_status_updates),
    expiresAt: payload.expires_at ?? null,
    integratorEmail: payload.integrator_email ?? null,
  };
}

export async function updateSharedAuditFindingByToken(
  token: string,
  update: {
    findingId: string;
    status?: FindingStatus;
    auditorNotes?: string;
  }
): Promise<SharedAuditUpdateResult> {
  const lookup = await getSharedAuditByToken(token);
  if (lookup.status === "unconfigured") return { status: "unconfigured" };
  if (lookup.status === "not_found") return { status: "not_found" };
  if (lookup.status === "expired") {
    return { status: "expired", expiresAt: lookup.expiresAt };
  }
  if (!lookup.allowStatusUpdates) {
    return { status: "forbidden" };
  }

  const targetIndex = lookup.audit.findings.findIndex((f) => f.id === update.findingId);
  if (targetIndex === -1) {
    return { status: "finding_not_found" };
  }

  const updatedFindings: AuditFinding[] = lookup.audit.findings.map((finding, idx) => {
    if (idx !== targetIndex) return finding;
    return {
      ...finding,
      ...(update.status !== undefined ? { status: update.status } : {}),
      ...(update.auditorNotes !== undefined ? { auditorNotes: update.auditorNotes } : {}),
    };
  });

  const scores = computeAuditScores(updatedFindings);

  const admin = createSupabaseAdminClient();
  if (admin) {
    const { data, error } = await admin
      .from("audits")
      .update({
        findings: updatedFindings,
        health_score: scores.healthScore,
        grade: scores.grade,
        category_scores: scores.categoryScores,
        updated_at: new Date().toISOString(),
      })
      .eq("id", lookup.audit.id)
      .select("*")
      .single();

    if (error || !data) {
      return {
        status: "error",
        message: error?.message || "Failed to save finding update",
      };
    }

    return {
      status: "ok",
      audit: rowToAuditRecord(data as DbAuditRow),
    };
  }

  const rpcClient = createSupabasePublicRpcClient();
  if (!rpcClient) {
    return { status: "unconfigured" };
  }

  const { data, error } = await rpcClient.rpc("update_shared_audit_by_token", {
    p_token: token.trim(),
    p_findings: updatedFindings,
    p_health_score: scores.healthScore,
    p_grade: scores.grade,
    p_category_scores: scores.categoryScores,
  });

  if (error) {
    return { status: "error", message: error.message };
  }
  if (!data || typeof data !== "object") {
    return { status: "forbidden" };
  }

  return {
    status: "ok",
    audit: rowToAuditRecord(data as DbAuditRow),
  };
}

export function hashApiKey(plainKey: string): string {
  return crypto.createHash("sha256").update(plainKey).digest("hex");
}

export function generateIntegratorApiKey(): {
  plainKey: string;
  keyPrefix: string;
  keyHash: string;
} {
  const randomHex = crypto.randomBytes(24).toString("hex");
  const plainKey = `sg_live_${randomHex}`;
  const keyPrefix = plainKey.slice(0, 16);
  const keyHash = hashApiKey(plainKey);
  return { plainKey, keyPrefix, keyHash };
}

export async function listUserApiKeys(
  supabase: SupabaseClient,
  ownerId: string
): Promise<ApiKeySummary[]> {
  const { data, error } = await supabase
    .from("integrator_api_keys")
    .select("id, name, key_prefix, last_used_at, revoked_at, created_at")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to list API keys: ${error.message}`);
  }

  return (data || []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    keyPrefix: row.key_prefix as string,
    lastUsedAt: (row.last_used_at as string | null) ?? null,
    revokedAt: (row.revoked_at as string | null) ?? null,
    createdAt: row.created_at as string,
  }));
}

export async function createUserApiKey(
  supabase: SupabaseClient,
  ownerId: string,
  name: string
): Promise<{
  id: string;
  name: string;
  keyPrefix: string;
  plainKey: string;
  createdAt: string;
}> {
  const { plainKey, keyPrefix, keyHash } = generateIntegratorApiKey();

  const { data, error } = await supabase
    .from("integrator_api_keys")
    .insert({
      owner_id: ownerId,
      name: name.trim(),
      key_prefix: keyPrefix,
      key_hash: keyHash,
    })
    .select("id, name, key_prefix, created_at")
    .single();

  if (error || !data) {
    throw new Error(`Failed to create API key: ${error?.message || "No row returned"}`);
  }

  return {
    id: data.id as string,
    name: data.name as string,
    keyPrefix: data.key_prefix as string,
    plainKey,
    createdAt: data.created_at as string,
  };
}

export async function revokeUserApiKey(
  supabase: SupabaseClient,
  ownerId: string,
  keyId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from("integrator_api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", keyId)
    .eq("owner_id", ownerId)
    .is("revoked_at", null)
    .select("id");

  if (error) {
    throw new Error(`Failed to revoke API key: ${error.message}`);
  }

  return Array.isArray(data) && data.length > 0;
}

/**
 * Verifies a plaintext integrator API key against public.integrator_api_keys (SHA-256 hash),
 * stamps last_used_at, and returns the key owner's UUID (or null if invalid/revoked/unconfigured).
 */
export async function verifyIntegratorApiKey(plainKey: string): Promise<string | null> {
  const trimmed = plainKey.trim();
  if (!trimmed) return null;

  const keyHash = hashApiKey(trimmed);

  const admin = createSupabaseAdminClient();
  if (admin) {
    const { data, error } = await admin
      .from("integrator_api_keys")
      .update({ last_used_at: new Date().toISOString() })
      .eq("key_hash", keyHash)
      .is("revoked_at", null)
      .select("owner_id")
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return (data.owner_id as string) || null;
  }

  const rpcClient = createSupabasePublicRpcClient();
  if (!rpcClient) {
    return null;
  }

  const { data, error } = await rpcClient.rpc("verify_integrator_api_key", {
    p_key_hash: keyHash,
  });

  if (error || !data || typeof data !== "string") {
    return null;
  }

  return data;
}
