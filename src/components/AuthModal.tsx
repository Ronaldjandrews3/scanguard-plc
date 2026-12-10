"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
  X,
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface AuthModalProps {
  open: boolean;
  supabaseConfigured: boolean;
  onClose: () => void;
  onAuthSuccess?: (user: { id: string; email: string | null }) => void;
}

type AuthMode = "signin" | "signup";

export function AuthModal({
  open,
  supabaseConfigured,
  onClose,
  onAuthSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [hasBrowserClient, setHasBrowserClient] = useState<boolean>(supabaseConfigured);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSuccessNotice(null);
    const client = createSupabaseBrowserClient();
    setHasBrowserClient(Boolean(client));

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, supabaseConfigured, onClose]);

  if (!open) return null;

  const isConfigured = supabaseConfigured || hasBrowserClient;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Please enter both your email address and password.");
      return;
    }

    if (mode === "signup" && password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError(
        "Supabase environment variables are not configured in this deployment."
      );
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "signin") {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signInError) {
          setError(signInError.message);
          return;
        }
        if (data.user) {
          onAuthSuccess?.({
            id: data.user.id,
            email: data.user.email ?? null,
          });
          onClose();
        }
      } else {
        const emailRedirectTo =
          typeof window !== "undefined"
            ? `${window.location.origin}/auth/callback`
            : undefined;
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo,
            data: fullName.trim() ? { full_name: fullName.trim() } : undefined,
          },
        });
        if (signUpError) {
          setError(signUpError.message);
          return;
        }
        if (data.session && data.user) {
          onAuthSuccess?.({
            id: data.user.id,
            email: data.user.email ?? null,
          });
          onClose();
        } else {
          setSuccessNotice(
            `Account created for ${trimmedEmail}. Check your inbox to confirm your email address, then sign in.`
          );
          setMode("signin");
          setPassword("");
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Authentication request failed."
      );
    } finally {
      setSubmitting(false);
    }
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
        aria-labelledby="auth-modal-title"
        className="win98-window flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-none text-black shadow-[4px_4px_0_rgba(0,0,0,0.45)]"
      >
        {/* Classic Win98 Blue Title Bar */}
        <div className="win98-titlebar flex items-center justify-between gap-2 px-2 py-1 text-xs">
          <div className="flex min-w-0 items-center gap-1.5">
            {isConfigured ? (
              <Cloud className="h-3.5 w-3.5 shrink-0 text-[#ffff80]" />
            ) : (
              <CloudOff className="h-3.5 w-3.5 shrink-0 text-[#ffff80]" />
            )}
            <h2 id="auth-modal-title" className="truncate text-xs font-bold text-white">
              {isConfigured
                ? mode === "signin"
                  ? "Sign In to Cloud Sync"
                  : "Create Auditor Account"
                : "Supabase Cloud Sync Setup"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="win98-btn flex h-5 w-5 shrink-0 items-center justify-center rounded-none p-0 text-black"
            aria-label="Close authentication modal"
          >
            <X className="h-3 w-3 stroke-[2.5]" />
          </button>
        </div>

        {/* Sub-caption Strip */}
        <div className="border-b border-[#808080] bg-[#c0c0c0] px-3 py-1.5 text-[11px] text-[#202020] shadow-[0_1px_0_#ffffff]">
          {isConfigured
            ? "Sync audits, mint client portals & manage scoped API keys"
            : "Local Mode is active — configure Supabase to enable cloud features"}
        </div>

        {!isConfigured ? (
          /* Unconfigured Local Mode Setup Notice */
          <div className="space-y-3 overflow-y-auto p-3.5">
            <div className="win98-tooltip rounded-none p-3 text-xs text-black">
              <div className="flex items-center gap-2 font-bold text-[#006600]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Local Mode Active — Everything Works Offline
              </div>
              <p className="mt-1 leading-relaxed text-[#202020]">
                Static PLC analysis, AI semantic reviews, white-label PDF reports, and
                your audit history work seamlessly in browser Local Mode without any
                database setup.
              </p>
            </div>

            <fieldset className="win98-groupbox space-y-2 rounded-none p-3 text-xs text-black">
              <legend className="px-1 font-bold text-black">
                Cloud Environment Configuration
              </legend>
              <p className="leading-relaxed text-[#202020]">
                To unlock <strong>multi-device Supabase Cloud Sync</strong>, tokenized{" "}
                <strong>Integrator Client Portals</strong>, and scoped{" "}
                <strong>Integrator API Keys</strong>, add these environment variables
                to{" "}
                <code className="border border-[#808080] bg-white px-1 font-mono text-[11px] font-bold text-[#000080]">
                  .env.local
                </code>{" "}
                (or your Vercel project settings):
              </p>
              <pre className="overflow-x-auto border-2 border-t-[#808080] border-l-[#808080] border-r-white border-b-white bg-black p-2.5 font-mono text-[11px] leading-relaxed text-[#00ff00]">
{`NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...`}
              </pre>
              <p className="text-[11px] text-[#404040]">
                Apply the migration in{" "}
                <code className="font-mono font-bold text-black">
                  supabase/migrations/20261209000001_scanguard_schema.sql
                </code>{" "}
                and restart the dev server to activate Email + Password authentication.
              </p>
            </fieldset>

            <div className="flex justify-end border-t border-[#808080] pt-3 shadow-[inset_0_1px_0_#ffffff]">
              <button
                type="button"
                onClick={onClose}
                className="win98-btn-primary rounded-none px-4 py-1.5 text-xs text-black"
              >
                Continue in Local Mode
              </button>
            </div>
          </div>
        ) : (
          /* Configured Supabase Email + Password Dialog with Property Sheet Tabs */
          <div className="overflow-y-auto p-3.5">
            {/* Classic Overlapping Property Sheet Tabs */}
            <div className="relative z-10 flex items-end gap-0.5 pl-1">
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setError(null);
                }}
                className={`${
                  mode === "signin"
                    ? "win98-tab-active text-black"
                    : "win98-tab text-[#202020]"
                } text-xs`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError(null);
                  setSuccessNotice(null);
                }}
                className={`${
                  mode === "signup"
                    ? "win98-tab-active text-black"
                    : "win98-tab text-[#202020]"
                } text-xs`}
              >
                Sign Up
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="win98-raised relative z-0 space-y-3 rounded-none p-3.5"
            >
              {error ? (
                <div className="flex items-start gap-2 border-2 border-t-[#808080] border-l-[#808080] border-r-white border-b-white bg-[#fff0f0] p-2.5 text-xs text-[#800000]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#cc0000]" />
                  <span>{error}</span>
                </div>
              ) : null}

              {successNotice ? (
                <div className="flex items-start gap-2 border-2 border-t-[#808080] border-l-[#808080] border-r-white border-b-white bg-[#f0fff0] p-2.5 text-xs text-[#004d00]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#008000]" />
                  <span>{successNotice}</span>
                </div>
              ) : null}

              <fieldset className="win98-groupbox space-y-3 rounded-none p-3">
                <legend className="px-1 text-[11px] font-bold text-black">
                  Auditor Credentials
                </legend>

                {mode === "signup" ? (
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-black">
                      Full Name (Optional):
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-[#404040]" />
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Alex Rivera, PE"
                        autoComplete="name"
                        className="win98-input w-full rounded-none py-1.5 pl-7 pr-2.5 text-xs text-black"
                      />
                    </div>
                  </div>
                ) : null}

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-black">
                    Work Email:
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-[#404040]" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="auditor@controls-firm.com"
                      autoComplete="email"
                      className="win98-input w-full rounded-none py-1.5 pl-7 pr-2.5 text-xs text-black"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-black">
                    Password:
                  </label>
                  <div className="flex items-stretch gap-1">
                    <div className="relative flex-1">
                      <Lock className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-[#404040]" />
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          mode === "signup"
                            ? "Minimum 6 characters"
                            : "Enter your password"
                        }
                        autoComplete={
                          mode === "signup" ? "new-password" : "current-password"
                        }
                        className="win98-input w-full rounded-none py-1.5 pl-7 pr-2.5 text-xs text-black"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="win98-btn flex items-center justify-center rounded-none px-2 text-black"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </fieldset>

              <div className="win98-sunken-gray flex items-start gap-2 p-2 text-[11px] text-[#202020]">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#008000]" />
                <span>
                  Audits are protected by Supabase Row-Level Security. Existing local
                  audits are merged automatically on sign-in.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#808080] pt-3 shadow-[inset_0_1px_0_#ffffff]">
                <button
                  type="button"
                  onClick={onClose}
                  className="win98-btn rounded-none px-4 py-1.5 text-xs font-bold text-black"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="win98-btn-primary inline-flex items-center gap-1.5 rounded-none px-4 py-1.5 text-xs text-black"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#000080]" />
                      {mode === "signin" ? "Signing In..." : "Creating Account..."}
                    </>
                  ) : mode === "signin" ? (
                    "Sign In"
                  ) : (
                    "Create Account"
                  )}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
