// src/lib/server/supabase.ts
// Server-only Supabase client. Uses the anon/publishable key: all access is
// governed by RLS and the SECURITY DEFINER functions in supabase/migrations.
// The key is not prefixed with PUBLIC_, so it is never shipped to the browser.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function getEnv(key: string): string | undefined {
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    const processEnv = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process?.env;
    return metaEnv?.[key] ?? processEnv?.[key];
}

interface SupabaseGlobal {
    _supabaseClient?: SupabaseClient;
}

const globalStore = globalThis as unknown as SupabaseGlobal;

export function getSupabase(): SupabaseClient {
    if (globalStore._supabaseClient) return globalStore._supabaseClient;

    const url = getEnv("SUPABASE_URL");
    const key = getEnv("SUPABASE_PUBLISHABLE_KEY") ?? getEnv("SUPABASE_ANON_KEY");

    if (!url || !key) {
        throw new Error("SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY isn't set.");
    }

    globalStore._supabaseClient = createClient(url, key, {
        auth: {
            autoRefreshToken: false,
            persistSession: false,
            detectSessionInUrl: false,
        },
    });

    return globalStore._supabaseClient;
}
