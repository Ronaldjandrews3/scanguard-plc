"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  CloudOff,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Lock,
  Mail,
  Share2,
  ShieldCheck,
  X,
} from "lucide-react";
import type { AuditRecord } from "@/lib/plc/types";

interface ClientPortalShareModalProps {
  open: boolean;
  audit: AuditRecord;
  isSignedIn: boolean;
  supabaseConfigured: boolean;
  onClose: () => void;
  onOpenAuth?: () => void;
  onEnsureCloudSync?: (audit: AuditRecord) => Promise<boolean>;
}

interface ShareResult {
  id: string;
  shareToken: string;
  shareUrl: string;
  expiresAt: string | null;
  allowStatusUpdates: boolean;
}

const EXPIRATION_OPTIONS = [
  { days: 7, label: "7 Days" },
  { days: 30, label: "30 Days" },
  { days: 90, label: "90 Days" },
] as const;

export function ClientPortalShareModal({
  open,
  audit,
  isSignedIn,
  supabaseConfigured,
  onClose,
  onOpenAuth,
  onEnsureCloudSync,
}: ClientPortalShareModalProps) {
  const [integratorEmail, setIntegratorEmail] = useState("");
  const [expiresInDays, setExpiresInDays] = useState<7 | 30 | 90>(30);
  const [allowStatusUpdates, setAllowStatusUpdates] = useState(true);
  const [isMinting, setIsMinting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareResult, setShareResult] = useState<ShareResult | null>(null);
  const [existingLinks, setExistingLinks] = useState<
    Array<ShareResult & { integratorEmail: string | null; createdAt: string }>
  >([]);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);

    let active = true;
    if (isSignedIn && supabaseConfigured) {
      fetch(`/api/v1/share?auditId=${encodeURIComponent(audit.id)}`, {
        cache: "no-store",
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!active || !Array.isArray(data?.links)) return;
          setExistingLinks(data.links);
        })
        .catch(() => {
          // Ignore transient share list failure
        });
    } else {
      setExistingLinks([]);
    }

    return () => {
      active = false;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose, isSignedIn, supabaseConfigured, audit.id]);

  if (!open) return null;

  const absolutePortalUrl = shareResult
    ? shareResult.shareUrl.startsWith("http")
      ? shareResult.shareUrl
      : `${typeof window !== "undefined" ? window.location.origin : ""}${
          shareResult.shareUrl.startsWith("/")
            ? shareResult.shareUrl
            : `/portal/${shareResult.shareToken}`
        }`
    : "";

  const handleMintLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsMinting(true);
    try {
      if (onEnsureCloudSync) {
        const synced = await onEnsureCloudSync(audit);
        if (!synced) {
          throw new Error(
            "Unable to sync this audit to Supabase before creating a share link. Please check your session and try again."
          );
        }
      }

      const res = await fetch("/api/v1/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          auditId: audit.id,
          integratorEmail: integratorEmail.trim() || undefined,
          expiresInDays,
          allowStatusUpdates,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data?.error || `Failed to create client portal link (HTTP ${res.status})`
        );
      }
      const minted = data as ShareResult;
      setShareResult(minted);
      setExistingLinks((prev) => [
        {
          ...minted,
          integratorEmail: integratorEmail.trim() || null,
          createdAt: new Date().toISOString(),
        },
        ...prev.filter((l) => l.id !== minted.id),
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to mint shareable client portal link."
      );
    } finally {
      setIsMinting(false);
    }
  };

  const handleCopyUrl = () => {
    if (!absolutePortalUrl) return;
    void navigator.clipboard.writeText(absolutePortalUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-portal-modal-title"
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/35 bg-cyan-500/10 text-cyan-400">
              <Share2 className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="share-portal-modal-title"
                className="text-base font-semibold text-zinc-100"
              >
                Share Integrator Client Portal
              </h2>
              <p className="text-xs text-zinc-400">
                Mint a secure, tokenized link for interactive remediation &amp; PDF sign-off
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
            aria-label="Close share modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {/* Audit Target Summary */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3.5">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-zinc-100">
                {audit.project.projectName}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-zinc-400">
                {audit.integratorName} • {audit.clientName} •{" "}
                <span className="font-mono text-zinc-500">{audit.projectCode}</span>
              </div>
            </div>
            <div className="shrink-0 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-right font-mono">
              <div className="text-xs font-bold text-amber-400">
                {audit.healthScore}/100
              </div>
              <div className="text-[9px] uppercase text-zinc-500">
                Grade {audit.grade}
              </div>
            </div>
          </div>

          {!supabaseConfigured ? (
            /* Supabase not configured */
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-200">
                <div className="flex items-center gap-2 font-semibold text-amber-300">
                  <CloudOff className="h-4 w-4 shrink-0" />
                  Supabase Cloud Backend Required for Live Portals
                </div>
                <p className="mt-1.5 leading-relaxed text-amber-100/85">
                  Tokenized <code className="font-mono">/portal/&lt;token&gt;</code> links
                  are persisted in Supabase so your system integrator can view findings and
                  mark fixes live from their own browser. Configure{" "}
                  <code className="font-mono text-amber-300">
                    NEXT_PUBLIC_SUPABASE_URL
                  </code>{" "}
                  and{" "}
                  <code className="font-mono text-amber-300">
                    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
                  </code>{" "}
                  to enable shareable portals.
                </p>
                <p className="mt-2 text-[11px] text-zinc-300">
                  In Local Mode, you can still use <strong>Client PDF Report</strong> to
                  export a white-label PDF, Markdown, or JSON deliverable offline.
                </p>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                >
                  Close
                </button>
              </div>
            </div>
          ) : !isSignedIn ? (
            /* Configured, but not signed in */
            <div className="space-y-4">
              <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-4 text-xs text-cyan-100">
                <div className="flex items-center gap-2 font-semibold text-cyan-300">
                  <Lock className="h-4 w-4 shrink-0" />
                  Sign In to Mint Shareable Client Portals
                </div>
                <p className="mt-1.5 leading-relaxed text-zinc-300">
                  Client portal links are owned by your authenticated Supabase account so
                  only you can issue tokens and sync integrator status updates back into
                  your workbench. Sign in once and this audit will sync automatically.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-zinc-700 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
                >
                  Cancel
                </button>
                {onOpenAuth ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAuth();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
                  >
                    Sign In / Cloud Sync
                  </button>
                ) : null}
              </div>
            </div>
          ) : shareResult ? (
            /* Success state with copyable URL & open portal tab */
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Client Portal Link Ready
                </div>
                <p className="mt-1 text-[11px] text-emerald-100/80">
                  Send this private tokenized link to your system integrator or plant
                  engineering lead. No login is required on their end.
                </p>

                <div className="mt-3 flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 p-2">
                  <Link2 className="ml-1 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                  <input
                    type="text"
                    readOnly
                    value={absolutePortalUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full bg-transparent font-mono text-[11px] text-cyan-200 focus:outline-none"
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Copied Portal URL
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Portal URL
                      </>
                    )}
                  </button>
                  <a
                    href={absolutePortalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Portal
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-2.5">
                  <div className="font-mono text-[10px] uppercase text-zinc-500">
                    Permissions
                  </div>
                  <div className="mt-0.5 font-medium text-zinc-200">
                    {shareResult.allowStatusUpdates
                      ? "Can mark Fixed & add notes"
                      : "Read-only portal"}
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-2.5">
                  <div className="font-mono text-[10px] uppercase text-zinc-500">
                    Expires
                  </div>
                  <div className="mt-0.5 font-medium text-zinc-200">
                    {shareResult.expiresAt
                      ? new Date(shareResult.expiresAt).toLocaleDateString()
                      : "Never"}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-zinc-800 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setShareResult(null);
                    setError(null);
                  }}
                  className="text-xs font-medium text-zinc-400 hover:text-zinc-200"
                >
                  Create Another Link
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-zinc-700 px-4 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            /* Minting form */
            <form onSubmit={(e) => void handleMintLink(e)} className="space-y-4">
              {error ? (
                <div className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <span>{error}</span>
                </div>
              ) : null}

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Integrator Contact Email (Optional)
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                  <input
                    type="email"
                    value={integratorEmail}
                    onChange={(e) => setIntegratorEmail(e.target.value)}
                    placeholder="controls-lead@system-integrator.com"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 py-2 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <p className="mt-1 text-[11px] text-zinc-500">
                  Displayed on the portal header to confirm intended recipient.
                </p>
              </div>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  <CalendarClock className="h-3.5 w-3.5 text-cyan-400" />
                  Link Expiration Window
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {EXPIRATION_OPTIONS.map((opt) => {
                    const active = expiresInDays === opt.days;
                    return (
                      <button
                        key={opt.days}
                        type="button"
                        onClick={() => setExpiresInDays(opt.days)}
                        className={`rounded-lg border px-3 py-2 font-mono text-xs font-semibold transition ${
                          active
                            ? "border-cyan-500/60 bg-cyan-500/15 text-cyan-200"
                            : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3.5">
                <div>
                  <div className="text-xs font-semibold text-zinc-100">
                    Allow integrator to mark findings fixed &amp; add notes
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    Updates recalculate the audit health score live and sync back to your
                    Supabase workspace.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={allowStatusUpdates}
                  onClick={() => setAllowStatusUpdates((v) => !v)}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                    allowStatusUpdates ? "bg-emerald-500" : "bg-zinc-700"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${
                      allowStatusUpdates ? "left-5" : "left-0.5"
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-2.5 text-[11px] text-zinc-400">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                <span>
                  Uses a 256-bit cryptographic share token scoped exclusively to this
                  single audit record.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-zinc-800 pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-zinc-700 px-3.5 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isMinting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-cyan-400 disabled:opacity-50"
                >
                  {isMinting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Minting Portal Link...
                    </>
                  ) : (
                    <>
                      <Share2 className="h-3.5 w-3.5" />
                      Generate Portal Link
                    </>
                  )}
                </button>
              </div>

              {existingLinks.length > 0 ? (
                <div className="space-y-2 border-t border-zinc-800 pt-4">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Existing Portal Links ({existingLinks.length})
                  </div>
                  <div className="max-h-36 space-y-1.5 overflow-y-auto">
                    {existingLinks.map((lnk) => {
                      const url = lnk.shareUrl.startsWith("http")
                        ? lnk.shareUrl
                        : `${typeof window !== "undefined" ? window.location.origin : ""}/portal/${lnk.shareToken}`;
                      const expired = Boolean(
                        lnk.expiresAt && Date.parse(lnk.expiresAt) < Date.now()
                      );
                      return (
                        <div
                          key={lnk.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-mono text-zinc-200">
                              {lnk.integratorEmail || `/portal/${lnk.shareToken.slice(0, 12)}…`}
                            </div>
                            <div className="text-[10px] text-zinc-500">
                              {lnk.allowStatusUpdates ? "Interactive" : "Read-only"} •{" "}
                              {expired
                                ? "Expired"
                                : lnk.expiresAt
                                  ? `Expires ${new Date(lnk.expiresAt).toLocaleDateString()}`
                                  : "No expiry"}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(url);
                                setCopiedLinkId(lnk.id);
                                setTimeout(() => setCopiedLinkId(null), 1500);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 font-mono text-[10px] text-zinc-300 hover:border-amber-500/50"
                            >
                              {copiedLinkId === lnk.id ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" /> Copy
                                </>
                              )}
                            </button>
                            <a
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded border border-zinc-700 bg-zinc-950 p-1 text-cyan-400 hover:border-cyan-500/50"
                              aria-label="Open portal link"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
