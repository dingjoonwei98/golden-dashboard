/** "RM 12,345" (0 decimals) or "RM 12,345.67"; negatives "-RM 21.42"; null -> "–" */
export function rm(n: number | null | undefined, decimals = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  const rounded = Number(n.toFixed(decimals));
  const s = Math.abs(rounded).toLocaleString("en-MY", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${rounded < 0 ? "-" : ""}RM ${s}`;
}

/** 0.121 -> "12.1%" */
export function pct(n: number | null | undefined, decimals = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  const v = Number((n * 100).toFixed(decimals));
  return `${v.toFixed(decimals)}%`;
}

export function num(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  return n.toLocaleString("en-MY", { maximumFractionDigits: 0 });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function parseYmd(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** "2026-12-01" -> "Tue 1 Dec 2026" */
export function dayLabel(date: string, withYear = true): string {
  const d = parseYmd(date);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${withYear ? " " + d.getUTCFullYear() : ""}`;
}

export function shortDate(date: string, withYear = false): string {
  const d = parseYmd(date);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${withYear ? " " + d.getUTCFullYear() : ""}`;
}

export function monthName(m: number): string {
  return MONTHS[m];
}

/** Escape text from the sheet before putting it in HTML. */
export function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
