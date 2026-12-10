import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { cookies } from "next/headers";

export interface SupabaseEnvConfig {
  url: string | null;
  publishableKey: string | null;
  serviceRoleKey: string | null;
  configured: boolean;
  serviceRoleConfigured: boolean;
}

export function getSupabaseServerConfig(): SupabaseEnvConfig {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || null;
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    null;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;

  return {
    url,
    publishableKey,
    serviceRoleKey,
    configured: Boolean(url && publishableKey),
    serviceRoleConfigured: Boolean(url && serviceRoleKey),
  };
}

/**
 * Per-request SSR Supabase client bound to Next.js cookies.
 * Returns null cleanly when Supabase env vars are not configured.
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient | null> {
  const config = getSupabaseServerConfig();
  if (!config.configured || !config.url || !config.publishableKey) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a read-only Server Component context; middleware handles cookie refresh.
        }
      },
    },
  });
}

/**
 * Server-only privileged client using SUPABASE_SERVICE_ROLE_KEY.
 * NEVER import this module into browser/client components.
 * Returns null cleanly when SUPABASE_SERVICE_ROLE_KEY is unset.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  const config = getSupabaseServerConfig();
  if (!config.serviceRoleConfigured || !config.url || !config.serviceRoleKey) {
    return null;
  }

  return createClient(config.url, config.serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Stateless server-side Supabase client using the publishable/anon key (no user cookies).
 * Used exclusively to invoke hardened SECURITY DEFINER RPCs when SUPABASE_SERVICE_ROLE_KEY is absent.
 */
export function createSupabasePublicRpcClient(): SupabaseClient | null {
  const config = getSupabaseServerConfig();
  if (!config.configured || !config.url || !config.publishableKey) {
    return null;
  }

  return createClient(config.url, config.publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Resolves the verified authenticated Supabase user for the current request
 * using supabase.auth.getUser() (never trusting unverified cookies alone).
 */
export async function getAuthenticatedServerContext(): Promise<{
  supabase: SupabaseClient | null;
  user: User | null;
  configured: boolean;
}> {
  const config = getSupabaseServerConfig();
  if (!config.configured) {
    return { supabase: null, user: null, configured: false };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { supabase: null, user: null, configured: false };
  }

  try {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) {
      return { supabase, user: null, configured: true };
    }
    return { supabase, user, configured: true };
  } catch {
    return { supabase, user: null, configured: true };
  }
}
