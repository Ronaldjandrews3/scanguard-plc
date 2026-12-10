import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

function getBrowserSupabaseEnv(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !key) {
    return null;
  }

  return { url, key };
}

export function isSupabaseBrowserConfigured(): boolean {
  return getBrowserSupabaseEnv() !== null;
}

/**
 * Returns a browser Supabase client when NEXT_PUBLIC_SUPABASE_URL and either
 * NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY are set.
 * Returns null cleanly when running in offline/local-only mode.
 */
export function createSupabaseBrowserClient(): SupabaseClient | null {
  const env = getBrowserSupabaseEnv();
  if (!env) {
    return null;
  }

  return createBrowserClient(env.url, env.key);
}
