import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && anonKey ? createClient(url, anonKey) : null;

/**
 * Supabase logs in by email, so a plain username like "goldenadmin" becomes
 * "goldenadmin@golden-dashboard.test". ".test" is a reserved domain nobody can own,
 * so password-reset emails can never reach a stranger.
 */
const LOGIN_DOMAIN = (import.meta.env.VITE_LOGIN_EMAIL_DOMAIN as string | undefined) || "golden-dashboard.test";

export function usernameToEmail(username: string): string {
  const u = username.trim().toLowerCase();
  return u.includes("@") ? u : `${u}@${LOGIN_DOMAIN}`;
}

export function emailToUsername(email: string | undefined): string {
  if (!email) return "Logged in";
  const suffix = `@${LOGIN_DOMAIN}`;
  return email.toLowerCase().endsWith(suffix) ? email.slice(0, -suffix.length) : email;
}

/** Local test mode: only while developing on this computer AND Supabase not set up yet. */
export const localMode: boolean = !supabase && import.meta.env.DEV;
