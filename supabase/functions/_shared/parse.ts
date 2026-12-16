// Shared parsing rules. Used by:
//  - the Supabase Edge Function get-data (the real backend), and
//  - the local test mode in vite.config.ts (dev only).
// Pure TypeScript: no Deno or Node APIs here.

export const OUTLET = "Golden Chicken Rice";

/** Purchases with these statuses are never counted. */
export const EXCLUDED_STATUSES = ["payment slip", "duplicate", "excluded"];

export type Cell = string | number | boolean | null | undefined;
export type Rows = Cell[][];

export interface RawTabs {
  pnl: Rows;
  purchases: Rows;
  grab: Rows;
  dinein: Rows;
  settings: Rows;
}

export interface PnlMonth {
  label: string;
  start: string | null;
  end: string | null;
  daysInPeriod: number | null;
  daysInMonth: number | null;
  status: string;
}

export interface PnlLine {
  name: string;
  section: string;
  isSection: boolean;
  isTotal: boolean;
  values: (number | null)[];
  text: string[];
  note: string;
}

export interface Purchase {
  date: string | null;
  vendor: string;
  vendorClean: string;
  category: string;
  amount: number;
  status: string;
  group: string;
  notes: string;
  counted: boolean;
  leftOutReason: string;
}

export interface GrabDay {
  date: string;
  gross: number | null;
  net: number;
  orders: number | null;
  readOn: string;
  source: string;
  notes: string;
}

export interface DineInDay {
  date: string;
  sales: number;
  bills: number | null;
  readOn: string;
  source: string;
  notes: string;
}

export interface DashboardData {
  generatedAt: string;
  outlet: string;
  pnl: { months: PnlMonth[]; lines: PnlLine[] };
  purchases: Purchase[];
  grab: GrabDay[];
  dinein: DineInDay[];
  settings: { netProfitTarget: number | null; foodCostTarget: number | null };
  lastGrabRead: string | null;
}

const str = (c: Cell): string => (c === null || c === undefined ? "" : String(c).trim());

/**
 * "(21.42)" -> -21.42, "-" -> 0, "12.1%" -> 0.121, "RM 1,234.50" -> 1234.5, "" -> null
 */
export function parseNumber(v: Cell): number | null {
  if (v === null || v === undefined || typeof v === "boolean") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = v.trim();
  if (s === "") return null;
  if (/^[-–—]$/.test(s)) return 0;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/RM/gi, "").replace(/,/g, "").replace(/\s+/g, "");
  if (s.startsWith("-")) {
    neg = !neg;
    s = s.slice(1);
  }
  let pct = false;
  if (s.endsWith("%")) {
    pct = true;
    s = s.slice(0, -1);
  }
  if (!/^\d*\.?\d+$/.test(s)) return null;
  let n = parseFloat(s);
  if (pct) n /= 100;
  return neg ? -n : n;
}

/** yyyy-mm-dd, Excel serial number (5 digits) or dd/mm/yyyy -> "yyyy-mm-dd" */
export function parseDate(v: Cell): string | null {
  if (v === null || v === undefined || typeof v === "boolean") return null;
  const s = String(v).trim();
  if (s === "") return null;
  if (typeof v === "number" || /^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Math.floor(Number(s));
    if (serial < 20000 || serial > 80000) return null;
    return new Date(Date.UTC(1899, 11, 30) + serial * 86400000).toISOString().slice(0, 10);
  }
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  return null;
}

/** "2026-12-15 17:45" (Malaysia time) -> ISO string with +08:00, or null */
export function parseMalaysiaDateTime(v: Cell): string | null {
  const s = str(v);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})/);
  if (!m) {
    const d = parseDate(s);
    return d ? `${d}T00:00:00+08:00` : null;
  }
  return `${m[1]}-${m[2]}-${m[3]}T${m[4].padStart(2, "0")}:${m[5]}:00+08:00`;
}

const isOutlet = (c: Cell) => str(c).toLowerCase() === OUTLET.toLowerCase();

// ---------- P&L by Month ----------
export function parsePnl(rows: Rows): DashboardData["pnl"] {
  const headerIdx = rows.findIndex((r) => str(r?.[0]).toLowerCase() === "line");
  if (headerIdx < 0) {
    throw new Error('Could not find the "Line" header row on the "P&L by Month" tab.');
  }
  const header = rows[headerIdx];
  const monthCols: number[] = [];
  let noteCol = -1;
  for (let c = 1; c < header.length; c++) {
    const h = str(header[c]);
    if (!h) continue;
    if (/^how /i.test(h)) {
      noteCol = c;
      break;
    }
    monthCols.push(c);
  }

  const meta = (label: string) =>
    rows.slice(0, headerIdx).find((r) => str(r?.[0]).toLowerCase().startsWith(label));
  const startRow = meta("period start");
  const endRow = meta("period end");
  const dipRow = meta("days in period");
  const dimRow = meta("days in month");
  const statusRow = meta("status");

  const months: PnlMonth[] = monthCols.map((c) => ({
    label: str(header[c]),
    start: parseDate(startRow?.[c]),
    end: parseDate(endRow?.[c]),
    daysInPeriod: parseNumber(dipRow?.[c]),
    daysInMonth: parseNumber(dimRow?.[c]),
    status: str(statusRow?.[c]),
  }));

  const lines: PnlLine[] = [];
  let section = "";
  for (const r of rows.slice(headerIdx + 1)) {
    const name = str(r?.[0]);
    if (!name) continue;
    const text = monthCols.map((c) => str(r[c]));
    const hasValues = text.some((t) => t !== "");
    const isSection = !hasValues && /[A-Z]/.test(name) && name === name.toUpperCase();
    if (isSection) section = name;
    lines.push({
      name,
      section: isSection ? name : section,
      isSection,
      isTotal: /^(total|gross profit|net profit)/i.test(name),
      values: monthCols.map((c) => parseNumber(r[c])),
      text,
      note: noteCol >= 0 ? str(r[noteCol]) : "",
    });
  }
  return { months, lines };
}

// ---------- Purchases ----------
export function parsePurchases(rows: Rows): Purchase[] {
  const out: Purchase[] = [];
  for (const r of rows) {
    if (!r || !isOutlet(r[2])) continue;
    const amount = parseNumber(r[4]);
    if (amount === null) continue;
    const date = parseDate(r[0]);
    const status = str(r[6]);
    const category = str(r[3]);
    let leftOutReason = "";
    if (EXCLUDED_STATUSES.includes(status.toLowerCase())) leftOutReason = status;
    else if (/not a purchase|not a receipt/i.test(category)) leftOutReason = category;
    else if (!date) leftOutReason = "No date";
    out.push({
      date,
      vendor: str(r[1]),
      vendorClean: str(r[11]) || str(r[1]),
      category,
      amount,
      status,
      group: str(r[10]),
      notes: str(r[8]),
      counted: leftOutReason === "",
      leftOutReason,
    });
  }
  return out;
}

// ---------- Grab Daily ----------
export function parseGrab(rows: Rows): GrabDay[] {
  const byDate = new Map<string, GrabDay>();
  for (const r of rows) {
    if (!r || !isOutlet(r[1])) continue;
    const date = parseDate(r[0]);
    if (!date) continue;
    const day: GrabDay = {
      date,
      gross: parseNumber(r[2]),
      net: parseNumber(r[3]) ?? 0,
      orders: parseNumber(r[4]),
      readOn: str(r[5]),
      source: str(r[6]),
      notes: str(r[7]),
    };
    const prev = byDate.get(date);
    // If a date appears twice, keep the most recently read row.
    if (!prev || day.readOn >= prev.readOn) byDate.set(date, day);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// ---------- Dine-in Daily ----------
export function parseDineIn(rows: Rows): DineInDay[] {
  const byDate = new Map<string, DineInDay>();
  for (const r of rows) {
    if (!r || !isOutlet(r[1])) continue;
    const date = parseDate(r[0]);
    if (!date) continue;
    const day: DineInDay = {
      date,
      sales: parseNumber(r[2]) ?? 0,
      bills: parseNumber(r[3]),
      source: str(r[4]),
      readOn: str(r[5]),
      notes: str(r[6]),
    };
    const prev = byDate.get(date);
    if (!prev || day.readOn >= prev.readOn) byDate.set(date, day);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// ---------- Settings ----------
export function parseSettings(rows: Rows): DashboardData["settings"] {
  const find = (re: RegExp) => rows.find((r) => re.test(str(r?.[0])));
  const np = find(/net profit target/i);
  const food = find(/food cost target/i);
  return {
    netProfitTarget: parseNumber(np?.[2]) ?? parseNumber(rows[4]?.[2]),
    foodCostTarget: parseNumber(food?.[2]),
  };
}

export function buildData(raw: RawTabs): DashboardData {
  const grab = parseGrab(raw.grab);
  let lastGrabRead: string | null = null;
  for (const g of grab) {
    const t = parseMalaysiaDateTime(g.readOn);
    if (t && (!lastGrabRead || Date.parse(t) > Date.parse(lastGrabRead))) lastGrabRead = t;
  }
  return {
    generatedAt: new Date().toISOString(),
    outlet: OUTLET,
    pnl: parsePnl(raw.pnl),
    purchases: parsePurchases(raw.purchases),
    grab,
    dinein: parseDineIn(raw.dinein),
    settings: parseSettings(raw.settings),
    lastGrabRead,
  };
}
