/**
 * Public Supabase endpoint shared by the browser RPC helper and the build
 * (vite.config.ts writes the same values into index.html). The anon key is
 * public by design; RLS blocks everything except the get_public_* functions.
 * JSX-free and free of import.meta.env so the Vite config can import it.
 */

const DEFAULT_URL = "https://trhmcunttvpmylcxjkbd.supabase.co";
const DEFAULT_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRyaG1jdW50dHZwbXlsY3hqa2JkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMwMDgzNDcsImV4cCI6MjA4ODU4NDM0N30.zzccv_H7YbqDml3YQgd05eiSSQSgg_v8Ov1w17BaPc4";

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

// Today plus 41 days: the weekly change compares 7 days with the 28 before
// them, replayed for the last 7 days (week-shift.ts). The function caps this
// at 42. Used by both the data hook and the early fetch in index.html.
export const SCORE_HISTORY_DAYS = 42;

/** Vite env values win; the hardcoded project is the fallback. */
export function supabaseConfig(env: Record<string, unknown> = {}): SupabaseConfig {
  return {
    url: (env.VITE_SUPABASE_URL as string) || DEFAULT_URL,
    anonKey: (env.VITE_SUPABASE_PUBLISHABLE_KEY as string) || DEFAULT_ANON_KEY,
  };
}

/**
 * URL for a read-only RPC as a plain GET. The key travels in the query string
 * instead of headers so the browser can skip the CORS preflight, which costs
 * one extra round trip per function on a cold visit.
 */
export function rpcUrl(config: SupabaseConfig, fn: string, args: Record<string, unknown> = {}): string {
  const query = new URLSearchParams({ apikey: config.anonKey });
  for (const [name, value] of Object.entries(args)) {
    // An omitted argument takes the function's SQL default, which is NULL
    // for every optional parameter the app passes null to.
    if (value != null) {
      query.set(name, String(value));
    }
  }
  return `${config.url}/rest/v1/rpc/${fn}?${query}`;
}
