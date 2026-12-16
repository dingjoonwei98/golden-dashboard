// Compares the dashboard's numbers with the test checklist in PLAN.md section 6.
// Run: npm run check-numbers   (uses local-data/snapshot.json)
import { readFileSync } from "node:fs";
import { buildData, parseDate, parseNumber } from "../supabase/functions/_shared/parse.ts";
import { monthSummary, purchaseSplit } from "../src/lib/metrics.ts";
import { salesDays, salesReport } from "../src/lib/sales.ts";

let failures = 0;
function check(name: string, actual: number | string | null, expected: number | string, tol = 0.006) {
  const ok =
    typeof expected === "number"
      ? typeof actual === "number" && Math.abs(actual - expected) <= tol
      : actual === expected;
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: got ${actual}, expected ${expected}`);
}

// Parsing rules
check("brackets are negative", parseNumber("(21.42)"), -21.42);
check('"-" is zero', parseNumber("-"), 0);
check('"12.1%" is 0.121', parseNumber("12.1%"), 0.121, 1e-9);
check('"RM 1,234.50"', parseNumber("RM 1,234.50"), 1234.5);
check("Excel serial date", parseDate(46357), "2026-12-01");

const data = buildData(JSON.parse(readFileSync("local-data/snapshot.json", "utf8")));
const months = data.pnl.months.map((m) => m.label);
console.log("\nMonths found:", months.join(", "));

const nov = monthSummary(data.pnl, months.indexOf("Nov 2026"));
check("Nov status", nov.status, "Final");
check("Nov total sales", nov.totalSales, 39722.95);
check("Nov total costs", nov.totalCosts, 39744.37);
check("Nov net profit", nov.netProfit, -21.42);
check("Nov net profit %", nov.netProfitPct, -0.001, 0.0001);
check("Nov food cost %", nov.foodCostPct, 0.422, 0.0001);

const dec = monthSummary(data.pnl, data.pnl.months.length - 1);
check("Dec total sales", dec.totalSales, 23072.81);
check("Dec dine-in", dec.dinein, 9581.9);
check("Dec Grab net", dec.grabNet, 13490.91);
check("Dec net profit (about)", dec.netProfit, 2978, 1);

// Cross-checks between tabs
const days = salesDays(data).filter((d) => d.date >= "2026-12-01" && d.date <= "2026-12-13");
check("Dec 1-13 dine-in from Dine-in Daily", days.reduce((a, d) => a + (d.dinein ?? 0), 0), 9581.9);
check("Dec 1-13 Grab net from Grab Daily", days.reduce((a, d) => a + (d.grabNet ?? 0), 0), 13490.91);
const novSplit = purchaseSplit(data.purchases, nov.start, nov.end);
check("Nov renovation receipts = P&L one-off line", novSplit.renovation, nov.renovation ?? 0);
const monthly = salesReport(salesDays(data), "monthly");
console.log(
  "\nMonthly sales report:",
  monthly.map((r) => `${r.label} total ${r.total.toFixed(2)}`).join(" | "),
);

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed.");
process.exit(failures ? 1 : 0);
