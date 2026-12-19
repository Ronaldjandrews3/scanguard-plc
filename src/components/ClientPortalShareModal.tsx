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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-portal-modal-title"
        className="sg-window flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden text-black"
      >
        {/* Dialog header */}
        <div className="sg-title flex items-center justify-between gap-2 px-2 py-1 text-xs">
          <div className="flex min-w-0 items-center gap-1.5">
            <Share2 className="h-3.5 w-3.5 shrink-0 text-[#ff8955]" />
            <h2
              id="share-portal-modal-title"
              className="truncate text-xs font-bold text-white"
            >
              Share Integrator Client Portal
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="sg-btn flex h-5 w-5 shrink-0 items-center justify-center p-0 text-black"
            aria-label="Close share modal"
          >
            <X className="h-3 w-3 stroke-[2.5]" />
          </button>
        </div>

        {/* Sub-caption Strip */}
        <div className="border-b border-line bg-paper px-3 py-1.5 text-[13px] text-ink">
          Mint a secure, tokenized link for interactive remediation &amp; PDF sign-off
        </div>

        {/* Dialog Body */}
        <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
          {/* Audit Target Summary GroupBox */}
          <fieldset className="sg-group p-2.5">
            <legend className="px-1 text-[12px] font-bold uppercase text-black">
              Audit Target
            </legend>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-black">
                  {audit.project.projectName}
                </div>
                <div className="mt-0.5 truncate text-[13px] text-muted">
                  {audit.integratorName} | {audit.clientName} |{" "}
                  <span className="font-mono text-black">{audit.projectCode}</span>
                </div>
              </div>
              <div className="sg-sheet shrink-0 bg-white px-2.5 py-1 text-right font-mono">
                <div className="text-xs font-bold text-ink">
                  {audit.healthScore}/100
                </div>
                <div className="text-[11px] font-bold uppercase text-muted">
                  Grade {audit.grade}
                </div>
              </div>
            </div>
          </fieldset>

          {!supabaseConfigured ? (
            /* Supabase not configured */
            <div className="space-y-3">
              <div className="sg-notice p-3 text-xs text-black">
                <div className="flex items-center gap-2 font-bold text-[#993300]">
                  <CloudOff className="h-4 w-4 shrink-0" />
                  Supabase Cloud Backend Required for Live Portals
                </div>
                <p className="mt-1.5 leading-relaxed text-ink">
                  Tokenized{" "}
                  <code className="font-mono font-bold text-ink">
                    /portal/&lt;token&gt;
                  </code>{" "}
                  links are persisted in Supabase so your system integrator can view
                  findings and mark fixes live from their own browser. Configure{" "}
                  <code className="font-mono font-bold text-ink">
                    NEXT_PUBLIC_SUPABASE_URL
                  </code>{" "}
                  and{" "}
                  <code className="font-mono font-bold text-ink">
                    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
                  </code>{" "}
                  to enable shareable portals.
                </p>
                <p className="mt-2 text-[13px] text-muted">
                  In Local Mode, you can still use <strong>Client PDF Report</strong>{" "}
                  to export a white-label PDF, Markdown, or JSON deliverable offline.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                <a
                  href="/portal/demo"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sg-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-ink"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Preview Offline Portal (/portal/demo)
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="sg-btn-primary px-4 py-1.5 text-xs text-black"
                >
                  OK
                </button>
              </div>
            </div>
          ) : !isSignedIn ? (
            /* Configured, but not signed in */
            <div className="space-y-3">
              <div className="sg-notice p-3 text-xs text-black">
                <div className="flex items-center gap-2 font-bold text-ink">
                  <Lock className="h-4 w-4 shrink-0" />
                  Sign In to Mint Shareable Client Portals
                </div>
                <p className="mt-1.5 leading-relaxed text-ink">
                  Client portal links are owned by your authenticated Supabase account
                  so only you can issue tokens and sync integrator status updates back
                  into your workbench. Sign in once and this audit will sync
                  automatically.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="sg-btn px-3.5 py-1.5 text-xs font-bold text-black"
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
                    className="sg-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-xs text-black"
                  >
                    Sign In / Cloud Sync
                  </button>
                ) : null}
              </div>
            </div>
          ) : shareResult ? (
            /* Success state with copyable URL & open portal tab */
            <div className="space-y-3">
              <fieldset className="sg-group p-3">
                <legend className="flex items-center gap-1.5 px-1 text-xs font-bold text-[#006600]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Client Portal Link Ready
                </legend>
                <p className="text-[13px] text-ink">
                  Send this private tokenized link to your system integrator or plant
                  engineering lead. No login is required on their end.
                </p>

                <div className="mt-2.5 flex items-center gap-1.5">
                  <div className="sg-sheet flex flex-1 items-center gap-1.5 bg-white px-2 py-1.5">
                    <Link2 className="h-3.5 w-3.5 shrink-0 text-ink" />
                    <input
                      type="text"
                      readOnly
                      value={absolutePortalUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      className="w-full bg-transparent font-mono text-[13px] text-black focus:outline-none"
                    />
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="sg-btn-primary inline-flex flex-1 items-center justify-center gap-1.5 px-3 py-1.5 text-xs text-black"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#008000]" />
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
                    className="sg-btn inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold text-ink"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Portal
                  </a>
                </div>
              </fieldset>

              <div className="grid grid-cols-2 gap-2 text-[13px]">
                <div className="sg-inset p-2">
                  <div className="font-mono text-[12px] font-bold uppercase text-muted">
                    Permissions
                  </div>
                  <div className="mt-0.5 font-bold text-black">
                    {shareResult.allowStatusUpdates
                      ? "Can mark Fixed & add notes"
                      : "Read-only portal"}
                  </div>
                </div>
                <div className="sg-inset p-2">
                  <div className="font-mono text-[12px] font-bold uppercase text-muted">
                    Expires
                  </div>
                  <div className="mt-0.5 font-bold text-black">
                    {shareResult.expiresAt
                      ? new Date(shareResult.expiresAt).toLocaleDateString()
                      : "Never"}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-line pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setShareResult(null);
                    setError(null);
                  }}
                  className="sg-btn px-3 py-1.5 text-xs font-bold text-black"
                >
                  Create Another Link
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="sg-btn-primary px-4 py-1.5 text-xs text-black"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            /* Minting Form */
            <form onSubmit={(e) => void handleMintLink(e)} className="space-y-3">
              {error ? (
                <div className="flex items-start gap-2 border border-line rounded bg-[#fff0f0] p-2.5 text-xs text-[#800000]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#cc0000]" />
                  <span>{error}</span>
                </div>
              ) : null}

              <fieldset className="sg-group space-y-3 p-3">
                <legend className="px-1 text-[13px] font-bold text-black">
                  Portal Link Options
                </legend>

                <div>
                  <label className="mb-1 block text-[13px] font-bold text-black">
                    Integrator Contact Email (Optional):
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-muted" />
                    <input
                      type="email"
                      value={integratorEmail}
                      onChange={(e) => setIntegratorEmail(e.target.value)}
                      placeholder="controls-lead@system-integrator.com"
                      className="sg-input w-full py-1.5 pl-7 pr-2.5 text-xs text-black"
                    />
                  </div>
                  <p className="mt-1 text-[12px] text-muted">
                    Displayed on the portal header to confirm intended recipient.
                  </p>
                </div>

                <div>
                  <label className="mb-1 flex items-center gap-1.5 text-[13px] font-bold text-black">
                    <CalendarClock className="h-3.5 w-3.5 text-ink" />
                    Link Expiration Window:
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {EXPIRATION_OPTIONS.map((opt) => {
                      const active = expiresInDays === opt.days;
                      return (
                        <button
                          key={opt.days}
                          type="button"
                          onClick={() => setExpiresInDays(opt.days)}
                          className={`px-2.5 py-1.5 font-mono text-xs font-bold ${
                            active
                              ? "border border-ink rounded bg-carbon text-white"
                              : "sg-btn text-black"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="sg-sheet flex items-center justify-between gap-3 bg-white p-2.5">
                  <div>
                    <div className="text-xs font-bold text-black">
                      Allow integrator to mark findings fixed &amp; add notes
                    </div>
                    <p className="mt-0.5 text-[12px] text-muted">
                      Updates recalculate the audit health score live and sync back to
                      your Supabase workspace.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={allowStatusUpdates}
                    onClick={() => setAllowStatusUpdates((v) => !v)}
                    className={`sg-btn shrink-0 px-2.5 py-1 font-mono text-[12px] font-bold ${
                      allowStatusUpdates
                        ? "bg-[#e6ffe6] text-[#006600]"
                        : "text-muted"
                    }`}
                  >
                    {allowStatusUpdates ? "[ X ] ON" : "[   ] OFF"}
                  </button>
                </div>
              </fieldset>

              <div className="sg-inset flex items-start gap-2 p-2 text-[13px] text-ink">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink" />
                <span>
                  Uses a 256-bit cryptographic share token scoped exclusively to this
                  single audit record.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="sg-btn px-3.5 py-1.5 text-xs font-bold text-black"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isMinting}
                  className="sg-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-xs text-black"
                >
                  {isMinting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-ink" />
                      Minting Portal Link...
                    </>
                  ) : (
                    <>
                      <Share2 className="h-3.5 w-3.5 text-ink" />
                      Generate Portal Link
                    </>
                  )}
                </button>
              </div>

              {existingLinks.length > 0 ? (
                <fieldset className="sg-group p-2.5">
                  <legend className="px-1 font-mono text-[12px] font-bold uppercase text-black">
                    Existing Portal Links ({existingLinks.length})
                  </legend>
                  <div className="sg-sheet max-h-36 divide-y divide-line overflow-y-auto bg-white">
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
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[13px]"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-mono font-bold text-black">
                              {lnk.integratorEmail ||
                                `/portal/${lnk.shareToken.slice(0, 12)}…`}
                            </div>
                            <div className="text-[12px] text-muted">
                              {lnk.allowStatusUpdates ? "Interactive" : "Read-only"} |{" "}
                              {expired
                                ? "Expired"
                                : lnk.expiresAt
                                  ? `Expires ${new Date(lnk.expiresAt).toLocaleDateString()}`
                                  : "No expiry"}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(url);
                                setCopiedLinkId(lnk.id);
                                setTimeout(() => setCopiedLinkId(null), 1500);
                              }}
                              className="sg-btn inline-flex items-center gap-1 px-2 py-0.5 font-mono text-[12px] font-bold text-black"
                            >
                              {copiedLinkId === lnk.id ? (
                                <>
                                  <Check className="h-3 w-3 text-[#008000]" /> Copied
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
                              className="sg-btn inline-flex items-center justify-center p-1 text-ink"
                              aria-label="Open portal link"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </fieldset>
              ) : null}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
