import type { DashboardData } from "../../supabase/functions/_shared/parse.ts";
import { localMode, supabase } from "./supabase";

export async function fetchData(): Promise<DashboardData> {
  if (supabase) {
    const { data: s } = await supabase.auth.getSession();
    if (!s.session) throw new Error("You are not logged in. Please log in again.");
    const { data, error } = await supabase.functions.invoke<DashboardData>("get-data", { method: "POST" });
    if (error) {
      const ctx = (error as { context?: Response }).context;
      let detail = "";
      try {
        if (ctx && typeof ctx.json === "function") detail = (await ctx.json())?.error ?? "";
      } catch {
        /* ignore */
      }
      if (ctx?.status === 401) throw new Error("The server says you are not logged in. Please log out and in again.");
      throw new Error(detail || "Could not reach the data server. Check your internet and press Refresh.");
    }
    if (!data) throw new Error("The data server sent back nothing.");
    return data;
  }

  if (localMode) {
    const res = await fetch("/local-api/get-data", { cache: "no-store" });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error(body?.error ?? `Local test data failed (${res.status}).`);
    return body as DashboardData;
  }

  throw new Error(
    "This website is not set up yet: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are missing.",
  );
}
