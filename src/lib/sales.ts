import type { DashboardData } from "../../supabase/functions/_shared/parse.ts";
import { monthName, parseYmd, shortDate, ymd } from "./format";

export type SalesMode = "daily" | "weekly" | "monthly" | "quarterly" | "yearly";

export interface SalesDay {
  date: string;
  dinein: number | null;
  grabGross: number | null;
  grabNet: number | null;
  orders: number | null;
  provisional: boolean;
  note: string;
}

export interface SalesRow {
  key: string;
  label: string;
  days: number;
  dinein: number;
  grabGross: number | null;
  offers: number | null;
  grossPartial: boolean;
  grabNet: number;
  orders: number;
  total: number;
  grabShare: number | null;
  change: number | null;
  provisional: boolean;
}

export function salesDays(data: DashboardData): SalesDay[] {
  const map = new Map<string, SalesDay>();
  const get = (date: string) => {
    let d = map.get(date);
    if (!d) {
      d = { date, dinein: null, grabGross: null, grabNet: null, orders: null, provisional: false, note: "" };
      map.set(date, d);
    }
    return d;
  };
  for (const r of data.dinein) {
    const d = get(r.date);
    d.dinein = r.sales;
    if (/provisional/i.test(r.notes)) {
      d.provisional = true;
      d.note = "Dine-in still trading";
    }
  }
  for (const g of data.grab) {
    const d = get(g.date);
    d.grabGross = g.gross;
    d.grabNet = g.net;
    d.orders = g.orders;
    if (/provisional/i.test(g.source) || /provisional/i.test(g.notes)) {
      d.provisional = true;
      d.note = d.note ? d.note + "; Grab provisional" : "Grab provisional";
    }
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function mondayOf(date: string): string {
  const d = parseYmd(date);
  const dow = (d.getUTCDay() + 6) % 7; // Mon = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return ymd(d);
}

function periodKey(date: string, mode: SalesMode): string {
  const [y, m] = date.split("-");
  switch (mode) {
    case "daily":
      return date;
    case "weekly":
      return mondayOf(date);
    case "monthly":
      return `${y}-${m}`;
    case "quarterly":
      return `${y}-Q${Math.floor((Number(m) - 1) / 3) + 1}`;
    case "yearly":
      return y;
  }
}

function periodLabel(key: string, mode: SalesMode): string {
  switch (mode) {
    case "daily":
      return shortDate(key, true);
    case "weekly": {
      const end = parseYmd(key);
      end.setUTCDate(end.getUTCDate() + 6);
      return `${shortDate(key)} – ${shortDate(ymd(end), true)}`;
    }
    case "monthly": {
      const [y, m] = key.split("-");
      return `${monthName(Number(m) - 1)} ${y}`;
    }
    case "quarterly": {
      const [y, q] = key.split("-");
      return `${q} ${y}`;
    }
    case "yearly":
      return key;
  }
}

export function salesReport(days: SalesDay[], mode: SalesMode): SalesRow[] {
  const groups = new Map<string, SalesDay[]>();
  for (const d of days) {
    const k = periodKey(d.date, mode);
    const list = groups.get(k) ?? [];
    list.push(d);
    groups.set(k, list);
  }
  const rows: SalesRow[] = [];
  for (const [key, list] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    let dinein = 0,
      grabNet = 0,
      orders = 0,
      gross = 0,
      offers = 0,
      grossDays = 0,
      grabDays = 0;
    for (const d of list) {
      dinein += d.dinein ?? 0;
      grabNet += d.grabNet ?? 0;
      orders += d.orders ?? 0;
      if (d.grabNet !== null) grabDays++;
      if (d.grabGross !== null && d.grabNet !== null) {
        gross += d.grabGross;
        offers += d.grabGross - d.grabNet;
        grossDays++;
      }
    }
    const total = dinein + grabNet;
    rows.push({
      key,
      label: periodLabel(key, mode),
      days: list.length,
      dinein,
      grabGross: grossDays ? gross : null,
      offers: grossDays ? offers : null,
      grossPartial: grossDays > 0 && grossDays < grabDays,
      grabNet,
      orders,
      total,
      grabShare: total ? grabNet / total : null,
      change: null,
      provisional: list.some((d) => d.provisional),
    });
  }
  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1].total;
    rows[i].change = prev ? (rows[i].total - prev) / prev : null;
  }
  return rows;
}
