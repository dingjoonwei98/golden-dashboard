// Supabase Edge Function: get-data
// Reads the Google Sheet (READ ONLY) with a service account and returns JSON.
// Only answers to logged-in users: verify_jwt is on (config.toml) AND we check
// the token belongs to a real signed-in user (the public anon key is refused).
//
// Secrets (set with `npx supabase secrets set ...`, never in code):
//   SHEET_ID, GOOGLE_SERVICE_ACCOUNT_JSON, ALLOWED_ORIGINS (optional, comma separated)

import { createClient } from "jsr:@supabase/supabase-js@2";
import { buildData, type RawTabs } from "../_shared/parse.ts";

const SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";

const RANGES: Record<keyof RawTabs, string> = {
  pnl: "'P&L by Month'!A1:Z80",
  purchases: "Purchases!A:L",
  grab: "'Grab Daily'!A:H",
  dinein: "'Dine-in Daily'!A:G",
  settings: "Settings!A1:C60",
};

function corsHeaders(req: Request): Record<string, string> {
  const allowed = (Deno.env.get("ALLOWED_ORIGINS") ?? "http://localhost:5173")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const origin = req.headers.get("Origin") ?? "";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    Vary: "Origin",
  };
  if (allowed.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

let cachedToken: { token: string; exp: number } | null = null;

async function getGoogleToken(sa: { client_email: string; private_key: string }): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.exp - 60 > now) return cachedToken.token;

  const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const header = enc({ alg: "RS256", typ: "JWT" });
  const claim = enc({
    iss: sa.client_email,
    scope: SCOPE,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  });
  const pem = sa.private_key
    .replace(/\\n/g, "")
    .replace(/-----[^-]+-----/g, "")
    .replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claim}`)),
  );
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claim}.${b64url(sig)}`,
    }),
  });
  const body = await res.json();
  if (!res.ok || !body.access_token) {
    throw new Error(`Google refused the service account (${res.status}): ${body.error_description ?? body.error ?? "unknown"}`);
  }
  cachedToken = { token: body.access_token, exp: now + (body.expires_in ?? 3600) };
  return cachedToken.token;
}

async function readTabs(sheetId: string, token: string): Promise<RawTabs> {
  const keys = Object.keys(RANGES) as (keyof RawTabs)[];
  const url = new URL(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values:batchGet`,
  );
  for (const k of keys) url.searchParams.append("ranges", RANGES[k]);
  url.searchParams.set("valueRenderOption", "FORMATTED_VALUE");
  // GET only: this function never writes to the sheet.
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json();
  if (!res.ok) {
    throw new Error(`Google Sheets error (${res.status}): ${body?.error?.message ?? "unknown"}`);
  }
  const out = {} as RawTabs;
  keys.forEach((k, i) => {
    out[k] = body.valueRanges?.[i]?.values ?? [];
  });
  return out;
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });

  try {
    // 1. Must be a real logged-in user (not just the public anon key).
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Not logged in" }, 401);
    const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      auth: { persistSession: false },
    });
    const { data, error } = await supa.auth.getUser(token);
    if (error || !data?.user) return json({ error: "Not logged in" }, 401);

    // 2. Read the sheet.
    const sheetId = Deno.env.get("SHEET_ID");
    const saJson = Deno.env.get("GOOGLE_SERVICE_ACCOUNT_JSON");
    if (!sheetId || !saJson) {
      return json({ error: "The server is missing the SHEET_ID or GOOGLE_SERVICE_ACCOUNT_JSON secret." }, 500);
    }
    const googleToken = await getGoogleToken(JSON.parse(saJson));
    const raw = await readTabs(sheetId, googleToken);
    return json(buildData(raw));
  } catch (e) {
    console.error(e);
    return json({ error: `Could not read the sheet: ${e instanceof Error ? e.message : String(e)}` }, 500);
  }
});
