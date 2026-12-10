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
    <section className="win98-raised rounded-none text-black">
      {/* Win98 Title Bar */}
      <div className="win98-titlebar flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-[11px]">
        <div className="flex items-center gap-1.5 font-bold">
          <KeyRound className="h-3.5 w-3.5 text-[#ffff80]" />
          <span>Scoped Integrator API Key Manager</span>
          {isSignedIn ? (
            <span className="border border-black bg-[#008000] px-1.5 py-0 font-mono text-[10px] font-bold text-white">
              {activeCount} ACTIVE
            </span>
          ) : null}
        </div>
        {isSignedIn && userEmail ? (
          <span className="font-mono text-[10px] text-[#dce6ff]">{userEmail}</span>
        ) : null}
      </div>

      <div className="p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="max-w-3xl text-xs leading-relaxed text-[#202020]">
            Issue revocable{" "}
            <code className="border border-[#808080] bg-white px-1 py-0.5 font-mono text-[11px] font-bold text-[#000080]">
              sg_live_...
            </code>{" "}
            keys for system integrators &amp; CI pipelines calling{" "}
            <code className="font-mono text-[11px] font-bold text-[#000080]">
              POST /api/v1/audit
            </code>{" "}
            via the{" "}
            <code className="font-mono text-[11px] font-bold text-black">
              x-api-key
            </code>{" "}
            header. Keys are stored as SHA-256 hashes only.
          </p>

          {isSignedIn ? (
            <button
              type="button"
              onClick={() => void loadKeys()}
              disabled={loading}
              className="win98-btn inline-flex items-center gap-1.5 rounded-none px-2.5 py-1 text-xs font-bold text-black"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          ) : null}
        </div>

        {!supabaseConfigured ? (
          <div className="win98-tooltip mt-3 flex flex-col items-start justify-between gap-2.5 rounded-none p-3 text-xs text-black sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-[#993300]" />
              <div>
                <div className="font-bold text-black">
                  Supabase Not Configured (Local Mode)
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#202020]">
                  Configure{" "}
                  <code className="font-mono font-bold text-[#000080]">
                    NEXT_PUBLIC_SUPABASE_URL
                  </code>{" "}
                  and{" "}
                  <code className="font-mono font-bold text-[#000080]">
                    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
                  </code>{" "}
                  to issue per-integrator keys. You can still protect{" "}
                  <code className="font-mono font-bold text-black">
                    POST /api/v1/audit
                  </code>{" "}
                  via the static{" "}
                  <code className="font-mono font-bold text-black">
                    SCANGUARD_API_KEY
                  </code>{" "}
                  env variable.
                </p>
              </div>
            </div>
          </div>
        ) : !isSignedIn ? (
          <div className="win98-tooltip mt-3 flex flex-col items-start justify-between gap-3 rounded-none p-3 text-xs text-black sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#000080]" />
              <div>
                <div className="font-bold text-black">
                  Sign In to Issue Scoped Integrator API Keys
                </div>
                <p className="mt-0.5 text-[11px] text-[#202020]">
                  Authenticate with Supabase to generate revocable{" "}
                  <code className="font-mono font-bold text-[#000080]">
                    sg_live_...
                  </code>{" "}
                  keys, track last-used timestamps, and auto-archive integrator API
                  audits into your cloud portfolio.
                </p>
              </div>
            </div>
            {onOpenAuth ? (
              <button
                type="button"
                onClick={onOpenAuth}
                className="win98-btn-primary shrink-0 rounded-none px-3.5 py-1.5 text-xs text-black"
              >
                Sign In / Cloud Sync
              </button>
            ) : null}
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {error ? (
              <div className="flex items-start gap-2 border-2 border-t-[#808080] border-l-[#808080] border-r-white border-b-white bg-[#fff0f0] p-2.5 text-xs text-[#800000]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#cc0000]" />
                <span>{error}</span>
              </div>
            ) : null}

            {/* One-Time Key Reveal Banner */}
            {createdKey ? (
              <div className="win98-tooltip rounded-none border-2 border-[#990000] p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#800000]">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-[#cc0000]" />
                    Copy Your New API Key Now — It Will Not Be Shown Again
                  </div>
                  <button
                    type="button"
                    onClick={() => setCreatedKey(null)}
                    className="win98-btn flex h-5 w-5 items-center justify-center rounded-none p-0 text-black"
                    aria-label="Dismiss key reveal"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-black">
                  Key <strong className="font-bold">{createdKey.name}</strong> is active
                  immediately. Pass it as{" "}
                  <code className="font-mono font-bold text-[#000080]">
                    -H &quot;x-api-key: {createdKey.keyPrefix}...&quot;
                  </code>
                  .
                </p>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <code className="flex-1 overflow-x-auto border-2 border-t-[#808080] border-l-[#808080] border-r-white border-b-white bg-black px-2.5 py-1.5 font-mono text-xs text-[#00ff00]">
                    {createdKey.plainKey}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyPlainKey}
                    className="win98-btn-primary inline-flex shrink-0 items-center justify-center gap-1.5 rounded-none px-3 py-1.5 text-xs text-black"
                  >
                    {copiedPlainKey ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#008000]" /> Copied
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
                className="win98-input flex-1 rounded-none px-2.5 py-1.5 text-xs text-black"
              />
              <button
                type="submit"
                disabled={creating || !newKeyName.trim()}
                className="win98-btn-primary inline-flex items-center justify-center gap-1.5 rounded-none px-3.5 py-1.5 text-xs text-black"
              >
                {creating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#000080]" />{" "}
                    Generating...
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5 text-[#008000]" /> Generate API Key
                  </>
                )}
              </button>
            </form>

            {/* Classic Win98 ListView Keys Table */}
            {loading && keys.length === 0 ? (
              <div className="win98-sunken flex items-center justify-center gap-2 bg-white py-6 text-xs text-[#404040]">
                <Loader2 className="h-4 w-4 animate-spin text-[#000080]" />
                Loading scoped API keys...
              </div>
            ) : keys.length === 0 ? (
              <div className="win98-sunken bg-white p-5 text-center text-xs text-[#404040]">
                No scoped API keys issued yet. Generate one above to authorize an
                integrator or CI pipeline.
              </div>
            ) : (
              <div className="win98-sunken overflow-x-auto bg-white">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr>
                      <th className="border-b border-r border-[#808080] bg-[#c0c0c0] px-3 py-1.5 font-sans text-[11px] font-bold text-black shadow-[inset_1px_1px_0_#ffffff]">
                        Name
                      </th>
                      <th className="border-b border-r border-[#808080] bg-[#c0c0c0] px-3 py-1.5 font-sans text-[11px] font-bold text-black shadow-[inset_1px_1px_0_#ffffff]">
                        Key Prefix
                      </th>
                      <th className="border-b border-r border-[#808080] bg-[#c0c0c0] px-3 py-1.5 font-sans text-[11px] font-bold text-black shadow-[inset_1px_1px_0_#ffffff]">
                        Last Used
                      </th>
                      <th className="border-b border-r border-[#808080] bg-[#c0c0c0] px-3 py-1.5 font-sans text-[11px] font-bold text-black shadow-[inset_1px_1px_0_#ffffff]">
                        Created
                      </th>
                      <th className="border-b border-r border-[#808080] bg-[#c0c0c0] px-3 py-1.5 font-sans text-[11px] font-bold text-black shadow-[inset_1px_1px_0_#ffffff]">
                        Status
                      </th>
                      <th className="border-b border-[#808080] bg-[#c0c0c0] px-3 py-1.5 text-right font-sans text-[11px] font-bold text-black shadow-[inset_1px_1px_0_#ffffff]">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#d4d4d4]">
                    {keys.map((k, idx) => {
                      const revoked = Boolean(k.revokedAt);
                      return (
                        <tr
                          key={k.id}
                          className={
                            revoked
                              ? "bg-[#f0f0f0] text-[#606060]"
                              : idx % 2 === 0
                                ? "bg-white hover:bg-[#e8eef8]"
                                : "bg-[#f7f7f7] hover:bg-[#e8eef8]"
                          }
                        >
                          <td className="border-r border-[#e0e0e0] px-3 py-2 font-bold text-black">
                            {k.name}
                          </td>
                          <td className="border-r border-[#e0e0e0] px-3 py-2 font-mono font-semibold text-[#000080]">
                            {k.keyPrefix}••••••••
                          </td>
                          <td className="border-r border-[#e0e0e0] px-3 py-2 font-mono text-[11px] text-[#404040]">
                            {formatDate(k.lastUsedAt)}
                          </td>
                          <td className="border-r border-[#e0e0e0] px-3 py-2 font-mono text-[11px] text-[#404040]">
                            {formatDate(k.createdAt)}
                          </td>
                          <td className="border-r border-[#e0e0e0] px-3 py-2">
                            {revoked ? (
                              <span className="inline-flex items-center gap-1 border border-[#800000] bg-[#fff0f0] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#990000]">
                                Revoked
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 border border-[#006600] bg-[#e6ffe6] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#006600]">
                                <ShieldCheck className="h-3 w-3" /> Active
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {revoked ? (
                              <span className="font-mono text-[10px] text-[#606060]">
                                {formatDate(k.revokedAt)}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={revokingId === k.id}
                                onClick={() => void handleRevoke(k.id)}
                                className="win98-btn inline-flex items-center gap-1 rounded-none px-2 py-0.5 text-[11px] font-bold text-[#990000]"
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
      </div>
    </section>
  );
}
