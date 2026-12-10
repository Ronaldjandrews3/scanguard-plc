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
        className="win98-window flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-none text-black shadow-[4px_4px_0_rgba(0,0,0,0.45)]"
      >
        {/* Classic Win98 Blue Title Bar */}
        <div className="win98-titlebar flex items-center justify-between gap-2 px-2 py-1 text-xs">
          <div className="flex min-w-0 items-center gap-1.5">
            <Share2 className="h-3.5 w-3.5 shrink-0 text-[#ffff80]" />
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
            className="win98-btn flex h-5 w-5 shrink-0 items-center justify-center rounded-none p-0 text-black"
            aria-label="Close share modal"
          >
            <X className="h-3 w-3 stroke-[2.5]" />
          </button>
        </div>

        {/* Sub-caption Strip */}
        <div className="border-b border-[#808080] bg-[#c0c0c0] px-3 py-1.5 text-[11px] text-[#202020] shadow-[0_1px_0_#ffffff]">
          Mint a secure, tokenized link for interactive remediation &amp; PDF sign-off
        </div>

        {/* Dialog Body */}
        <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
          {/* Audit Target Summary GroupBox */}
          <fieldset className="win98-groupbox rounded-none p-2.5">
            <legend className="px-1 text-[10px] font-bold uppercase text-black">
              Audit Target
            </legend>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-black">
                  {audit.project.projectName}
                </div>
                <div className="mt-0.5 truncate text-[11px] text-[#404040]">
                  {audit.integratorName} | {audit.clientName} |{" "}
                  <span className="font-mono text-black">{audit.projectCode}</span>
                </div>
              </div>
              <div className="win98-sunken shrink-0 bg-white px-2.5 py-1 text-right font-mono">
                <div className="text-xs font-bold text-[#000080]">
                  {audit.healthScore}/100
                </div>
                <div className="text-[9px] font-bold uppercase text-[#404040]">
                  Grade {audit.grade}
                </div>
              </div>
            </div>
          </fieldset>

          {!supabaseConfigured ? (
            /* Supabase not configured */
            <div className="space-y-3">
              <div className="win98-tooltip rounded-none p-3 text-xs text-black">
                <div className="flex items-center gap-2 font-bold text-[#993300]">
                  <CloudOff className="h-4 w-4 shrink-0" />
                  Supabase Cloud Backend Required for Live Portals
                </div>
                <p className="mt-1.5 leading-relaxed text-[#202020]">
                  Tokenized{" "}
                  <code className="font-mono font-bold text-[#000080]">
                    /portal/&lt;token&gt;
                  </code>{" "}
                  links are persisted in Supabase so your system integrator can view
                  findings and mark fixes live from their own browser. Configure{" "}
                  <code className="font-mono font-bold text-[#000080]">
                    NEXT_PUBLIC_SUPABASE_URL
                  </code>{" "}
                  and{" "}
                  <code className="font-mono font-bold text-[#000080]">
                    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
                  </code>{" "}
                  to enable shareable portals.
                </p>
                <p className="mt-2 text-[11px] text-[#404040]">
                  In Local Mode, you can still use <strong>Client PDF Report</strong>{" "}
                  to export a white-label PDF, Markdown, or JSON deliverable offline.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#808080] pt-3 shadow-[inset_0_1px_0_#ffffff]">
                <a
                  href="/portal/demo"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="win98-btn inline-flex items-center gap-1.5 rounded-none px-3 py-1.5 text-xs font-bold text-[#000080]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Preview Offline Portal (/portal/demo)
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="win98-btn-primary rounded-none px-4 py-1.5 text-xs text-black"
                >
                  OK
                </button>
              </div>
            </div>
          ) : !isSignedIn ? (
            /* Configured, but not signed in */
            <div className="space-y-3">
              <div className="win98-tooltip rounded-none p-3 text-xs text-black">
                <div className="flex items-center gap-2 font-bold text-[#000080]">
                  <Lock className="h-4 w-4 shrink-0" />
                  Sign In to Mint Shareable Client Portals
                </div>
                <p className="mt-1.5 leading-relaxed text-[#202020]">
                  Client portal links are owned by your authenticated Supabase account
                  so only you can issue tokens and sync integrator status updates back
                  into your workbench. Sign in once and this audit will sync
                  automatically.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-[#808080] pt-3 shadow-[inset_0_1px_0_#ffffff]">
                <button
                  type="button"
                  onClick={onClose}
                  className="win98-btn rounded-none px-3.5 py-1.5 text-xs font-bold text-black"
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
                    className="win98-btn-primary inline-flex items-center gap-1.5 rounded-none px-4 py-1.5 text-xs text-black"
                  >
                    Sign In / Cloud Sync
                  </button>
                ) : null}
              </div>
            </div>
          ) : shareResult ? (
            /* Success state with copyable URL & open portal tab */
            <div className="space-y-3">
              <fieldset className="win98-groupbox rounded-none p-3">
                <legend className="flex items-center gap-1.5 px-1 text-xs font-bold text-[#006600]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Client Portal Link Ready
                </legend>
                <p className="text-[11px] text-[#202020]">
                  Send this private tokenized link to your system integrator or plant
                  engineering lead. No login is required on their end.
                </p>

                <div className="mt-2.5 flex items-center gap-1.5">
                  <div className="win98-sunken flex flex-1 items-center gap-1.5 bg-white px-2 py-1.5">
                    <Link2 className="h-3.5 w-3.5 shrink-0 text-[#000080]" />
                    <input
                      type="text"
                      readOnly
                      value={absolutePortalUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      className="w-full bg-transparent font-mono text-[11px] text-black focus:outline-none"
                    />
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="win98-btn-primary inline-flex flex-1 items-center justify-center gap-1.5 rounded-none px-3 py-1.5 text-xs text-black"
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
                    className="win98-btn inline-flex items-center justify-center gap-1.5 rounded-none px-3 py-1.5 text-xs font-bold text-[#000080]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Portal
                  </a>
                </div>
              </fieldset>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="win98-sunken-gray p-2">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#404040]">
                    Permissions
                  </div>
                  <div className="mt-0.5 font-bold text-black">
                    {shareResult.allowStatusUpdates
                      ? "Can mark Fixed & add notes"
                      : "Read-only portal"}
                  </div>
                </div>
                <div className="win98-sunken-gray p-2">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#404040]">
                    Expires
                  </div>
                  <div className="mt-0.5 font-bold text-black">
                    {shareResult.expiresAt
                      ? new Date(shareResult.expiresAt).toLocaleDateString()
                      : "Never"}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[#808080] pt-3 shadow-[inset_0_1px_0_#ffffff]">
                <button
                  type="button"
                  onClick={() => {
                    setShareResult(null);
                    setError(null);
                  }}
                  className="win98-btn rounded-none px-3 py-1.5 text-xs font-bold text-black"
                >
                  Create Another Link
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="win98-btn-primary rounded-none px-4 py-1.5 text-xs text-black"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            /* Minting Form */
            <form onSubmit={(e) => void handleMintLink(e)} className="space-y-3">
              {error ? (
                <div className="flex items-start gap-2 border-2 border-t-[#808080] border-l-[#808080] border-r-white border-b-white bg-[#fff0f0] p-2.5 text-xs text-[#800000]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#cc0000]" />
                  <span>{error}</span>
                </div>
              ) : null}

              <fieldset className="win98-groupbox space-y-3 rounded-none p-3">
                <legend className="px-1 text-[11px] font-bold text-black">
                  Portal Link Options
                </legend>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-black">
                    Integrator Contact Email (Optional):
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-[#404040]" />
                    <input
                      type="email"
                      value={integratorEmail}
                      onChange={(e) => setIntegratorEmail(e.target.value)}
                      placeholder="controls-lead@system-integrator.com"
                      className="win98-input w-full rounded-none py-1.5 pl-7 pr-2.5 text-xs text-black"
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-[#404040]">
                    Displayed on the portal header to confirm intended recipient.
                  </p>
                </div>

                <div>
                  <label className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-black">
                    <CalendarClock className="h-3.5 w-3.5 text-[#000080]" />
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
                          className={`rounded-none px-2.5 py-1.5 font-mono text-xs font-bold ${
                            active
                              ? "border-2 border-t-[#404040] border-l-[#404040] border-r-white border-b-white bg-[#000080] text-white"
                              : "win98-btn text-black"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="win98-sunken flex items-center justify-between gap-3 bg-white p-2.5">
                  <div>
                    <div className="text-xs font-bold text-black">
                      Allow integrator to mark findings fixed &amp; add notes
                    </div>
                    <p className="mt-0.5 text-[10px] text-[#404040]">
                      Updates recalculate the audit health score live and sync back to
                      your Supabase workspace.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={allowStatusUpdates}
                    onClick={() => setAllowStatusUpdates((v) => !v)}
                    className={`win98-btn shrink-0 rounded-none px-2.5 py-1 font-mono text-[10px] font-bold ${
                      allowStatusUpdates
                        ? "bg-[#e6ffe6] text-[#006600]"
                        : "text-[#404040]"
                    }`}
                  >
                    {allowStatusUpdates ? "[ X ] ON" : "[   ] OFF"}
                  </button>
                </div>
              </fieldset>

              <div className="win98-sunken-gray flex items-start gap-2 p-2 text-[11px] text-[#202020]">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#000080]" />
                <span>
                  Uses a 256-bit cryptographic share token scoped exclusively to this
                  single audit record.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#808080] pt-3 shadow-[inset_0_1px_0_#ffffff]">
                <button
                  type="button"
                  onClick={onClose}
                  className="win98-btn rounded-none px-3.5 py-1.5 text-xs font-bold text-black"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isMinting}
                  className="win98-btn-primary inline-flex items-center gap-1.5 rounded-none px-4 py-1.5 text-xs text-black"
                >
                  {isMinting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#000080]" />
                      Minting Portal Link...
                    </>
                  ) : (
                    <>
                      <Share2 className="h-3.5 w-3.5 text-[#000080]" />
                      Generate Portal Link
                    </>
                  )}
                </button>
              </div>

              {existingLinks.length > 0 ? (
                <fieldset className="win98-groupbox rounded-none p-2.5">
                  <legend className="px-1 font-mono text-[10px] font-bold uppercase text-black">
                    Existing Portal Links ({existingLinks.length})
                  </legend>
                  <div className="win98-sunken max-h-36 divide-y divide-[#d4d4d4] overflow-y-auto bg-white">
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
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-mono font-bold text-black">
                              {lnk.integratorEmail ||
                                `/portal/${lnk.shareToken.slice(0, 12)}…`}
                            </div>
                            <div className="text-[10px] text-[#404040]">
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
                              className="win98-btn inline-flex items-center gap-1 rounded-none px-2 py-0.5 font-mono text-[10px] font-bold text-black"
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
                              className="win98-btn inline-flex items-center justify-center rounded-none p-1 text-[#000080]"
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
