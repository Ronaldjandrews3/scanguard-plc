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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
              {isConfigured ? (
                <Cloud className="h-5 w-5" />
              ) : (
                <CloudOff className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 id="auth-modal-title" className="text-base font-semibold text-zinc-100">
                {isConfigured
                  ? mode === "signin"
                    ? "Sign In to Cloud Sync"
                    : "Create Auditor Account"
                  : "Supabase Cloud Sync Setup"}
              </h2>
              <p className="text-xs text-zinc-400">
                {isConfigured
                  ? "Sync audits, mint client portals & manage API keys"
                  : "Local Mode is active — configure Supabase to enable cloud features"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
            aria-label="Close authentication modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!isConfigured ? (
          /* Unconfigured Local Mode Setup Notice */
          <div className="space-y-4 overflow-y-auto p-6">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
              <div className="flex items-center gap-2 font-semibold text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Local Mode Active — Everything Works Offline
              </div>
              <p className="mt-1.5 leading-relaxed text-emerald-100/85">
                Static PLC analysis, AI semantic reviews, white-label PDF reports, and
                your audit history work seamlessly in browser Local Mode without any
                database setup.
              </p>
            </div>

            <div className="space-y-2.5 text-xs text-zinc-300">
              <p className="leading-relaxed">
                To unlock <strong className="text-zinc-100">multi-device Supabase Cloud Sync</strong>,
                tokenized <strong className="text-zinc-100">Integrator Client Portals</strong>, and
                scoped <strong className="text-zinc-100">Integrator API Keys</strong>, add these
                environment variables to <code className="font-mono text-amber-300">.env.local</code>{" "}
                (or your Vercel project settings):
              </p>
              <pre className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/90 p-3.5 font-mono text-[11px] leading-relaxed text-cyan-200">
{`NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...`}
              </pre>
              <p className="text-[11px] text-zinc-400">
                Apply the migration in{" "}
                <code className="font-mono text-zinc-300">
                  supabase/migrations/20261209000001_scanguard_schema.sql
                </code>{" "}
                and restart the dev server to activate Email + Password authentication.
              </p>
            </div>

            <div className="flex justify-end border-t border-zinc-800 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
              >
                Continue in Local Mode
              </button>
            </div>
          </div>
        ) : (
          /* Configured Supabase Email + Password Form */
          <>
            {/* Mode Tabs */}
            <div className="flex border-b border-zinc-800 px-6">
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setError(null);
                }}
                className={`border-b-2 px-4 py-2.5 text-xs font-semibold uppercase tracking-wider transition ${
                  mode === "signin"
                    ? "border-amber-400 text-amber-300"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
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
                className={`border-b-2 px-4 py-2.5 text-xs font-semibold uppercase tracking-wider transition ${
                  mode === "signup"
                    ? "border-amber-400 text-amber-300"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Sign Up
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6">
              {error ? (
                <div className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <span>{error}</span>
                </div>
              ) : null}

              {successNotice ? (
                <div className="flex items-start gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{successNotice}</span>
                </div>
              ) : null}

              {mode === "signup" ? (
                <div>
                  <label className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Full Name (Optional)
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Rivera, PE"
                      autoComplete="name"
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-900 py-2 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>
              ) : null}

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Work Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="auditor@controls-firm.com"
                    autoComplete="email"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 py-2 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === "signup" ? "Minimum 6 characters" : "Enter your password"
                    }
                    autoComplete={
                      mode === "signup" ? "new-password" : "current-password"
                    }
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 py-2 pl-9 pr-10 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2.5 top-2 text-zinc-400 hover:text-zinc-200"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-2.5 text-[11px] text-zinc-400">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>
                  Audits are protected by Supabase Row-Level Security. Existing local
                  audits are merged automatically on sign-in.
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
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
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
          </>
        )}
      </div>
    </div>
  );
}
