"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Check,
  CloudOff,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";

export interface ScopedApiKeyRecord {
  id: string;
  name: string;
  keyPrefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

interface NewlyCreatedKey {
  id: string;
  name: string;
  keyPrefix: string;
  plainKey: string;
  createdAt: string;
}

interface ApiKeysPanelProps {
  isSignedIn?: boolean;
  supabaseConfigured?: boolean;
  userEmail?: string | null;
  onOpenAuth?: () => void;
}

function formatDate(iso: string | null): string {
  if (!iso) return "Never";
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function ApiKeysPanel({
  isSignedIn = false,
  supabaseConfigured = false,
  userEmail = null,
  onOpenAuth,
}: ApiKeysPanelProps) {
  const [keys, setKeys] = useState<ScopedApiKeyRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState<NewlyCreatedKey | null>(null);
  const [copiedPlainKey, setCopiedPlainKey] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadKeys = useCallback(async () => {
    if (!isSignedIn) {
      setKeys([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/api-keys");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Failed to load API keys (HTTP ${res.status})`);
      }
      setKeys(Array.isArray(data?.keys) ? data.keys : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load API keys.");
    } finally {
      setLoading(false);
    }
  }, [isSignedIn]);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newKeyName.trim();
    if (!trimmed) {
      setError("Enter a descriptive name (e.g. Acme Integrator CI).");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Failed to generate API key (HTTP ${res.status})`);
      }
      const minted = data as NewlyCreatedKey;
      setCreatedKey(minted);
      setNewKeyName("");
      setCopiedPlainKey(false);
      setKeys((prev) => [
        {
          id: minted.id,
          name: minted.name,
          keyPrefix: minted.keyPrefix,
          lastUsedAt: null,
          revokedAt: null,
          createdAt: minted.createdAt,
        },
        ...prev.filter((k) => k.id !== minted.id),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate API key.");
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    setRevokingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/v1/api-keys?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Failed to revoke API key (HTTP ${res.status})`);
      }
      const nowIso = new Date().toISOString();
      setKeys((prev) =>
        prev.map((k) => (k.id === id ? { ...k, revokedAt: nowIso } : k))
      );
      if (createdKey?.id === id) {
        setCreatedKey(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke API key.");
    } finally {
      setRevokingId(null);
    }
  };

  const handleCopyPlainKey = () => {
    if (!createdKey) return;
    void navigator.clipboard.writeText(createdKey.plainKey);
    setCopiedPlainKey(true);
    setTimeout(() => setCopiedPlainKey(false), 1800);
  };

  const activeCount = keys.filter((k) => !k.revokedAt).length;

  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-zinc-100">
              Scoped Integrator API Keys
            </h2>
            {isSignedIn ? (
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                {activeCount} ACTIVE
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Issue revocable{" "}
            <code className="rounded bg-zinc-800 px-1 py-0.5 font-mono text-[11px] text-amber-300">
              sg_live_...
            </code>{" "}
            keys for system integrators &amp; CI pipelines calling{" "}
            <code className="font-mono text-[11px] text-cyan-300">
              POST /api/v1/audit
            </code>{" "}
            via the <code className="font-mono text-[11px] text-zinc-200">x-api-key</code>{" "}
            header. Keys are stored as SHA-256 hashes only.
          </p>
        </div>

        {isSignedIn ? (
          <div className="flex items-center gap-2">
            {userEmail ? (
              <span className="hidden rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-[10px] text-zinc-400 sm:inline-block">
                {userEmail}
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => void loadKeys()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        ) : null}
      </div>

      {!supabaseConfigured ? (
        <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4 text-xs text-zinc-400 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <div className="font-semibold text-zinc-200">
                Supabase Not Configured (Local Mode)
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed">
                Configure{" "}
                <code className="font-mono text-amber-300">
                  NEXT_PUBLIC_SUPABASE_URL
                </code>{" "}
                and{" "}
                <code className="font-mono text-amber-300">
                  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
                </code>{" "}
                to issue per-integrator keys. You can still protect{" "}
                <code className="font-mono text-zinc-200">POST /api/v1/audit</code> via
                the static <code className="font-mono text-zinc-200">SCANGUARD_API_KEY</code>{" "}
                env variable.
              </p>
            </div>
          </div>
        </div>
      ) : !isSignedIn ? (
        <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-4 text-xs sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
            <div>
              <div className="font-semibold text-zinc-100">
                Sign In to Issue Scoped Integrator API Keys
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                Authenticate with Supabase to generate revocable{" "}
                <code className="font-mono text-amber-300">sg_live_...</code> keys,
                track last-used timestamps, and auto-archive integrator API audits into
                your cloud portfolio.
              </p>
            </div>
          </div>
          {onOpenAuth ? (
            <button
              type="button"
              onClick={onOpenAuth}
              className="shrink-0 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
            >
              Sign In / Cloud Sync
            </button>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {error ? (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          ) : null}

          {/* One-Time Key Reveal Banner */}
          {createdKey ? (
            <div className="rounded-xl border border-amber-500/45 bg-amber-500/10 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                  Copy Your New API Key Now — It Will Not Be Shown Again
                </div>
                <button
                  type="button"
                  onClick={() => setCreatedKey(null)}
                  className="rounded p-1 text-amber-200/70 hover:bg-amber-500/20 hover:text-amber-100"
                  aria-label="Dismiss key reveal"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-1 text-[11px] text-amber-100/80">
                Key <strong className="text-amber-200">{createdKey.name}</strong> is
                active immediately. Pass it as{" "}
                <code className="font-mono text-amber-200">
                  -H &quot;x-api-key: {createdKey.keyPrefix}...&quot;
                </code>
                .
              </p>
              <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="flex-1 overflow-x-auto rounded-lg border border-amber-500/30 bg-zinc-950 px-3 py-2 font-mono text-xs text-emerald-300">
                  {createdKey.plainKey}
                </code>
                <button
                  type="button"
                  onClick={handleCopyPlainKey}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
                >
                  {copiedPlainKey ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy Key
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : null}

          {/* Generate Key Form */}
          <form
            onSubmit={(e) => void handleCreateKey(e)}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="text"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="Key label (e.g. Midwest Packaging Integrator CI, Pre-FAT Runner)"
              maxLength={80}
              className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={creating || !newKeyName.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
            >
              {creating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Generating...
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" /> Generate API Key
                </>
              )}
            </button>
          </form>

          {/* Keys List */}
          {loading && keys.length === 0 ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 py-8 text-xs text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
              Loading scoped API keys...
            </div>
          ) : keys.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/40 p-6 text-center text-xs text-zinc-500">
              No scoped API keys issued yet. Generate one above to authorize an
              integrator or CI pipeline.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950/70">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-zinc-950 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-3.5 py-2.5">Name</th>
                    <th className="px-3.5 py-2.5">Key Prefix</th>
                    <th className="px-3.5 py-2.5">Last Used</th>
                    <th className="px-3.5 py-2.5">Created</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {keys.map((k) => {
                    const revoked = Boolean(k.revokedAt);
                    return (
                      <tr
                        key={k.id}
                        className={revoked ? "opacity-55" : "hover:bg-zinc-900/60"}
                      >
                        <td className="px-3.5 py-2.5 font-medium text-zinc-100">
                          {k.name}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-cyan-300">
                          {k.keyPrefix}••••••••
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] text-zinc-400">
                          {formatDate(k.lastUsedAt)}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] text-zinc-400">
                          {formatDate(k.createdAt)}
                        </td>
                        <td className="px-3.5 py-2.5">
                          {revoked ? (
                            <span className="inline-flex items-center gap-1 rounded border border-red-500/30 bg-red-500/10 px-2 py-0.5 font-mono text-[10px] uppercase text-red-300">
                              Revoked
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] uppercase text-emerald-300">
                              <ShieldCheck className="h-3 w-3" /> Active
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          {revoked ? (
                            <span className="font-mono text-[10px] text-zinc-500">
                              {formatDate(k.revokedAt)}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={revokingId === k.id}
                              onClick={() => void handleRevoke(k.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-300 transition hover:bg-red-500/20 disabled:opacity-50"
                            >
                              {revokingId === k.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Ban className="h-3 w-3" />
                              )}
                              Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
