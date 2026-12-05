import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// Reuse one client across hot reloads in dev (avoids "Multiple GoTrueClient instances").
const g = globalThis as typeof globalThis & { __supabase?: SupabaseClient };

/** null when Supabase env vars are not configured (the app still renders). */
export const supabase: SupabaseClient | null =
  url && key
    ? (g.__supabase ??= createClient(url, key, { auth: { flowType: "pkce" } }))
    : null;
