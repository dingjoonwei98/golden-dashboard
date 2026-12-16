import type { DashboardData, PnlLine, Purchase } from "../../supabase/functions/_shared/parse.ts";

type Pnl = DashboardData["pnl"];

export function findLine(pnl: Pnl, re: RegExp): PnlLine | undefined {
  return pnl.lines.find((l) => !l.isSection && re.test(l.name));
}

const val = (pnl: Pnl, re: RegExp, i: number): number | null => findLine(pnl, re)?.values[i] ?? null;
const sum = (...xs: (number | null)[]) => xs.reduce<number>((a, b) => a + (b ?? 0), 0);

export interface MonthSummary {
  idx: number;
  label: string;
  status: string;
  start: string | null;
  end: string | null;
  daysInPeriod: number | null;
  dinein: number | null;
  grabNet: number | null;
  internal: number | null;
  totalSales: number;
  salesPerDay: number | null;
  food: number;
  grabFees: number | null;
  staff: number | null;
  occupancy: number | null;
  other: number | null;
  totalCosts: number | null;
  netProfit: number | null;
  netProfitPct: number | null;
  foodCostPct: number | null;
  daysOpen: number | null;
  renovation: number | null;
  isFinal: boolean;
}

export function monthSummary(pnl: Pnl, i: number): MonthSummary {
  const m = pnl.months[i];
  const dinein = val(pnl, /^in-store sales/i, i);
  const grabNet = val(pnl, /^grab \+ foodpanda sales/i, i);
  const internal = val(pnl, /sold to other outlet/i, i);
  const totalSales = val(pnl, /^total sales/i, i) ?? sum(dinein, grabNet, internal);
  const food = sum(val(pnl, /^food & supplies bought/i, i), val(pnl, /bought from other outlet/i, i));
  const grabFees = val(pnl, /^grab \/ foodpanda commission/i, i);
  const staff = val(pnl, /^total staff/i, i);
  const occupancy = val(pnl, /^total occupancy/i, i);
  const other = val(pnl, /^total other running costs/i, i);
  const totalCosts = val(pnl, /^total costs/i, i);
  const netProfit = val(pnl, /^net profit \(/i, i) ?? (totalCosts !== null ? totalSales - totalCosts : null);
  const netProfitPct = val(pnl, /^net profit %/i, i) ?? (netProfit !== null && totalSales ? netProfit / totalSales : null);
  const foodCostPct = val(pnl, /^food cost %/i, i) ?? (totalSales ? food / totalSales : null);
  return {
    idx: i,
    label: m.label,
    status: m.status,
    start: m.start,
    end: m.end,
    daysInPeriod: m.daysInPeriod,
    dinein,
    grabNet,
    internal,
    totalSales,
    salesPerDay: m.daysInPeriod ? totalSales / m.daysInPeriod : null,
    food,
    grabFees,
    staff,
    occupancy,
    other,
    totalCosts,
    netProfit,
    netProfitPct,
    foodCostPct,
    daysOpen: val(pnl, /^days open/i, i),
    renovation: val(pnl, /^one-off: renovation/i, i),
    isFinal: /final/i.test(m.status),
  };
}

// ---------- Purchases for a period ----------
const isRenovation = (p: Purchase) => /renovation/i.test(p.category);

export interface PurchaseSplit {
  counted: Purchase[];
  leftOut: Purchase[];
  food: number;
  foodCount: number;
  other: number;
  otherCount: number;
  renovation: number;
  renovationCount: number;
  leftOutTotal: number;
  vendors: { name: string; amount: number; group: string; count: number }[];
}

export function purchasesInPeriod(all: Purchase[], start: string | null, end: string | null): Purchase[] {
  if (!start || !end) return [];
  return all.filter((p) => p.date !== null && p.date >= start && p.date <= end);
}

export function purchaseSplit(all: Purchase[], start: string | null, end: string | null): PurchaseSplit {
  const inPeriod = purchasesInPeriod(all, start, end);
  const counted = inPeriod.filter((p) => p.counted);
  const leftOut = inPeriod.filter((p) => !p.counted);
  const s: PurchaseSplit = {
    counted,
    leftOut,
    food: 0,
    foodCount: 0,
    other: 0,
    otherCount: 0,
    renovation: 0,
    renovationCount: 0,
    leftOutTotal: leftOut.reduce((a, p) => a + p.amount, 0),
    vendors: [],
  };
  const vendors = new Map<string, { name: string; amount: number; group: string; count: number }>();
  for (const p of counted) {
    if (isRenovation(p)) {
      s.renovation += p.amount;
      s.renovationCount++;
      continue;
    }
    const isFood = /food/i.test(p.group) || (!p.group && /food/i.test(p.category));
    if (isFood) {
      s.food += p.amount;
      s.foodCount++;
    } else {
      s.other += p.amount;
      s.otherCount++;
    }
    const key = p.vendorClean.toLowerCase();
    const v = vendors.get(key) ?? { name: p.vendorClean, amount: 0, group: isFood ? "food" : "other", count: 0 };
    v.amount += p.amount;
    v.count++;
    vendors.set(key, v);
  }
  s.vendors = [...vendors.values()].sort((a, b) => b.amount - a.amount);
  return s;
}

// ---------- Cost match: P&L line vs receipts ----------
const COST_MATCH: { label: string; line: RegExp; categories: RegExp }[] = [
  { label: "Food & supplies", line: /^food & supplies bought/i, categories: /^food & supplies$/i },
  { label: "Robot rental", line: /^robot rental/i, categories: /robot rental/i },
  { label: "Staff meals", line: /^staff meals/i, categories: /^staff meal/i },
  { label: "Rent", line: /^rent$/i, categories: /^rent$/i },
  { label: "Electricity", line: /^electricity/i, categories: /^electricity/i },
  { label: "Water", line: /^water/i, categories: /^water/i },
  { label: "Phone & wifi", line: /^phone, wifi/i, categories: /^phone/i },
  { label: "Gas", line: /^gas$/i, categories: /^gas$/i },
  { label: "Cleaning & other supplies", line: /^cleaning & other supplies/i, categories: /^cleaning & other supplies/i },
  { label: "Repairs & aircon service", line: /^repairs/i, categories: /^repairs/i },
  { label: "Equipment", line: /^equipment/i, categories: /^equipment$/i },
  { label: "Renovation (one-off)", line: /^one-off: renovation/i, categories: /renovation/i },
];

export interface CostMatchRow {
  label: string;
  pnl: number | null;
  receipts: number;
  receiptCount: number;
  difference: number | null;
  note: string;
}

export function costMatch(data: DashboardData, i: number): CostMatchRow[] {
  const m = data.pnl.months[i];
  const counted = purchasesInPeriod(data.purchases, m.start, m.end).filter((p) => p.counted);
  return COST_MATCH.map((c) => {
    const line = findLine(data.pnl, c.line);
    const pnl = line?.values[i] ?? null;
    const matching = counted.filter((p) => c.categories.test(p.category));
    const receipts = matching.reduce((a, p) => a + p.amount, 0);
    const isLatest = i === data.pnl.months.length - 1;
    return {
      label: c.label,
      pnl,
      receipts,
      receiptCount: matching.length,
      difference: pnl === null ? null : pnl - receipts,
      note: isLatest ? line?.note ?? "" : "",
    };
  }).filter((r) => (r.pnl ?? 0) !== 0 || r.receipts !== 0);
}
