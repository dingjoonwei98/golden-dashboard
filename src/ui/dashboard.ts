import type { DashboardData } from "../../supabase/functions/_shared/parse.ts";
import { dayLabel, esc, num, pct, rm, shortDate } from "../lib/format";
import { costMatch, monthSummary, purchaseSplit, type MonthSummary } from "../lib/metrics";
import { salesDays, salesReport, type SalesMode } from "../lib/sales";

export interface ViewState {
  monthIdx: number;
  salesMode: SalesMode;
  fullPnlOpen: boolean;
  daysOpen: boolean;
}

const signClass = (n: number | null | undefined) => (n === null || n === undefined ? "" : n < 0 ? "neg" : "");

function statusTag(status: string): string {
  if (!status) return "";
  const final = /final/i.test(status);
  return `<span class="tag ${final ? "tag-final" : "tag-mtd"}">${esc(status)}</span>`;
}

// ---------- 1 + 2: month picker, headline, KPI cards ----------
function renderOverview(data: DashboardData, s: MonthSummary): string {
  const t = data.settings;
  const months = data.pnl.months;
  const options = months
    .map((m, i) => `<option value="${i}" ${i === s.idx ? "selected" : ""}>${esc(m.label)}${m.status ? " · " + esc(m.status) : ""}</option>`)
    .join("");

  const np = s.netProfit ?? 0;
  const profitWord = np < 0 ? "a net loss of" : "a net profit of";
  const period =
    s.start && s.end ? `${shortDate(s.start)} – ${shortDate(s.end, true)}` : esc(s.label);
  const soFar = s.isFinal ? "" : " so far";
  const vsTarget =
    t.netProfitTarget !== null && s.netProfitPct !== null
      ? s.netProfitPct >= t.netProfitTarget
        ? `, on or above the ${pct(t.netProfitTarget)} target`
        : `, below the ${pct(t.netProfitTarget)} target`
      : "";
  const headline = `<p class="headline">${esc(s.label)} (${period}${s.isFinal ? "" : ", month to date"}): sales of
    <strong>${rm(s.totalSales)}</strong>${soFar} and ${profitWord}
    <strong class="${np < 0 ? "neg" : "pos"}">${rm(Math.abs(np))}</strong>, a margin of
    <strong>${pct(s.netProfitPct)}</strong>${vsTarget}. Food cost was <strong>${pct(s.foodCostPct)}</strong> of sales${
      t.foodCostTarget !== null ? ` (target ${pct(t.foodCostTarget)})` : ""
    }.</p>`;

  const marginGood = t.netProfitTarget !== null && s.netProfitPct !== null ? s.netProfitPct >= t.netProfitTarget : null;
  const foodGood = t.foodCostTarget !== null && s.foodCostPct !== null ? s.foodCostPct <= t.foodCostTarget : null;
  const gap =
    t.netProfitTarget !== null && s.netProfitPct !== null
      ? ((s.netProfitPct - t.netProfitTarget) * 100).toFixed(1)
      : null;
  const foodGap =
    t.foodCostTarget !== null && s.foodCostPct !== null ? ((s.foodCostPct - t.foodCostTarget) * 100).toFixed(1) : null;
  const cls = (good: boolean | null) => (good === null ? "" : good ? "good" : "bad");

  return `
  <section class="panel">
    <div class="panel-head">
      <div>
        <h2>Profit &amp; loss</h2>
      </div>
      <label class="month-picker">Month
        <select id="month-picker">${options}</select>
      </label>
    </div>
    ${headline}
    <div class="kpis">
      <div class="kpi">
        <div class="k-label">Total sales</div>
        <div class="k-value">${rm(s.totalSales)}</div>
        <div class="k-sub">Dine-in ${rm(s.dinein)} · Grab ${rm(s.grabNet)}${s.internal ? ` · Internal ${rm(s.internal)}` : ""}</div>
      </div>
      <div class="kpi ${np < 0 ? "bad" : "good"}">
        <div class="k-label">Net profit</div>
        <div class="k-value">${rm(s.netProfit)}</div>
        <div class="k-sub">Total costs ${rm(s.totalCosts)} ${statusTag(s.status)}</div>
      </div>
      <div class="kpi ${cls(marginGood)}">
        <div class="k-label">Net profit margin</div>
        <div class="k-value">${pct(s.netProfitPct)}</div>
        <div class="k-sub">Target ${pct(t.netProfitTarget)}${gap !== null ? ` · ${Number(gap) >= 0 ? "+" : ""}${gap} pts` : ""}</div>
      </div>
      <div class="kpi ${cls(foodGood)}">
        <div class="k-label">Food cost</div>
        <div class="k-value">${pct(s.foodCostPct)}</div>
        <div class="k-sub">Target ${pct(t.foodCostTarget)}${foodGap !== null ? ` · ${Number(foodGap) >= 0 ? "+" : ""}${foodGap} pts` : ""}</div>
      </div>
    </div>
  </section>`;
}

// ---------- 3: month by month ----------
function renderMonthTable(all: MonthSummary[], selected: number): string {
  const rows: [string, (m: MonthSummary) => string, boolean?][] = [
    ["Total sales", (m) => rm(m.totalSales), true],
    ["Sales per calendar day", (m) => rm(m.salesPerDay)],
    ["Dine-in", (m) => rm(m.dinein)],
    ["Grab net", (m) => rm(m.grabNet)],
    ["Food & stock", (m) => rm(m.food)],
    ["Grab fees", (m) => rm(m.grabFees)],
    ["Staff", (m) => rm(m.staff)],
    ["Rent & utilities", (m) => rm(m.occupancy)],
    ["Other running costs", (m) => rm(m.other)],
    ["Total costs", (m) => rm(m.totalCosts), true],
    ["Net profit", (m) => `<span class="${signClass(m.netProfit)}">${rm(m.netProfit)}</span>`, true],
    ["Net profit %", (m) => `<span class="${signClass(m.netProfitPct)}">${pct(m.netProfitPct)}</span>`],
    ["Food cost %", (m) => pct(m.foodCostPct)],
    ["Days open", (m) => num(m.daysOpen)],
    ["Status", (m) => statusTag(m.status)],
  ];
  const head = all.map((m) => `<th class="${m.idx === selected ? "sel" : ""}">${esc(m.label)}</th>`).join("");
  const body = rows
    .map(
      ([label, f, total]) =>
        `<tr class="${total ? "total" : ""}"><td>${label}</td>${all
          .map((m) => `<td class="${m.idx === selected ? "sel" : ""}">${f(m)}</td>`)
          .join("")}</tr>`,
    )
    .join("");
  return `
  <section class="panel">
    <h2>Month by month</h2>
    <p class="hint">Every month in the sheet, side by side. The highlighted column is the month you picked.</p>
    <div class="table-wrap"><table><thead><tr><th>Line</th>${head}</tr></thead><tbody>${body}</tbody></table></div>
  </section>`;
}

// ---------- 4: where the money goes ----------
function bar(name: string, value: number | null, base: number, cls = "", extra = ""): string {
  const share = base > 0 && value !== null ? value / base : 0;
  const width = Math.max(0, Math.min(100, Math.abs(share) * 100));
  return `<div class="bar-row">
    <div class="bar-name" title="${esc(name)}">${esc(name)}</div>
    <div class="bar-track"><div class="bar-fill ${cls}" style="width:${width.toFixed(1)}%"></div>
      <div class="bar-text">${rm(value)}${extra}</div></div>
  </div>`;
}

function renderMoney(s: MonthSummary): string {
  const items: [string, number | null][] = [
    ["Food & stock", s.food],
    ["Grab fees", s.grabFees],
    ["Staff", s.staff],
    ["Rent & utilities", s.occupancy],
    ["Other", s.other],
  ];
  const base = s.totalSales;
  const bars = items.map(([n, v]) => bar(n, v, base, "", ` · ${pct(base && v !== null ? v / base : null)} of sales`)).join("");
  const np = s.netProfit;
  const profitBar = bar(
    np !== null && np < 0 ? "Net loss" : "Left as profit",
    np,
    base,
    np !== null && np < 0 ? "loss" : "profit",
    ` · ${pct(s.netProfitPct)} of sales`,
  );
  return `
  <section class="panel">
    <h2>Where the money goes</h2>
    <p class="hint">Out of every RM 100 of sales in ${esc(s.label)} (${rm(s.totalSales)} total).</p>
    <div class="bars">${bars}${profitBar}</div>
  </section>`;
}

// ---------- 5 + 6: purchases split and cost match ----------
function renderPurchases(data: DashboardData, s: MonthSummary): string {
  const sp = purchaseSplit(data.purchases, s.start, s.end);
  const vendors = sp.vendors.slice(0, 12);
  const maxV = vendors[0]?.amount ?? 0;
  const vendorBars = vendors.length
    ? vendors.map((v) => bar(`${v.name} (${v.count})`, v.amount, maxV, v.group)).join("")
    : `<p class="hint">No receipts in this period.</p>`;

  const cm = costMatch(data, s.idx);
  const cmRows = cm
    .map((r) => {
      const d = r.difference;
      const diffCls = d === null || Math.abs(d) < 0.5 ? "" : d > 0 ? "neg" : "pos";
      return `<tr><td>${esc(r.label)}</td><td>${rm(r.pnl, 2)}</td><td>${rm(r.receipts, 2)} <small>(${r.receiptCount})</small></td>
        <td class="${diffCls}">${d === null ? "–" : rm(d, 2)}</td><td class="note">${esc(r.note)}</td></tr>`;
    })
    .join("");

  const period = s.start && s.end ? `${shortDate(s.start)} – ${shortDate(s.end, true)}` : "";
  return `
  <section class="panel">
    <h2>Purchases</h2>
    <p class="hint">Receipts on the Purchases tab dated ${period}. Payment slips, duplicates, excluded items and
      things that are not purchases (staff pay, owner/loan, personal) are left out${
        sp.leftOut.length ? `: ${sp.leftOut.length} items, ${rm(sp.leftOutTotal)}` : ""
      }.</p>
    <div class="split-cards">
      <div class="kpi"><div class="k-label">Food &amp; supplies</div><div class="k-value">${rm(sp.food)}</div>
        <div class="k-sub">${sp.foodCount} receipts</div></div>
      <div class="kpi"><div class="k-label">Other expenses</div><div class="k-value">${rm(sp.other)}</div>
        <div class="k-sub">${sp.otherCount} receipts · rent, gas, bills, supplies</div></div>
      <div class="kpi oneoff"><div class="k-label">Renovation (one-off)</div><div class="k-value">${rm(sp.renovation)}</div>
        <div class="k-sub">${sp.renovationCount} receipts · kept out of monthly costs</div></div>
    </div>
    <div class="two-col">
      <div>
        <h3>Top vendors</h3>
        <div class="legend"><span class="l-food">Food &amp; supplies</span><span class="l-other">Other expenses</span></div>
        <div class="bars">${vendorBars}</div>
      </div>
      <div>
        <h3>Cost match: P&amp;L vs receipts</h3>
        <p class="hint">Difference = P&amp;L amount minus receipts counted. Red means the P&amp;L has more than the receipts
          (estimate, or receipts missing); green means more receipts than the P&amp;L.</p>
        <div class="table-wrap"><table>
          <thead><tr><th>Line</th><th>P&amp;L</th><th>Receipts</th><th>Difference</th><th>How the P&amp;L got it</th></tr></thead>
          <tbody>${cmRows || `<tr><td colspan="5">Nothing to compare.</td></tr>`}</tbody>
        </table></div>
      </div>
    </div>
  </section>`;
}

// ---------- 7: sales report ----------
function renderSales(data: DashboardData, v: ViewState): string {
  const days = salesDays(data);
  const rows = salesReport(days, v.salesMode).reverse();
  const dec = v.salesMode === "daily" ? 2 : 0;
  const modes: [SalesMode, string][] = [
    ["daily", "Daily"],
    ["weekly", "Weekly"],
    ["monthly", "Monthly"],
    ["quarterly", "Quarterly"],
    ["yearly", "Yearly"],
  ];
  const seg = modes
    .map(([m, l]) => `<button type="button" data-sales-mode="${m}" class="${v.salesMode === m ? "on" : ""}">${l}</button>`)
    .join("");
  const changeCell = (c: number | null) =>
    c === null ? "<td>–</td>" : `<td class="${c < 0 ? "neg" : "pos"}">${c >= 0 ? "+" : ""}${pct(c)}</td>`;
  const body = rows
    .map(
      (r) => `<tr>
      <td>${esc(r.label)}${r.provisional ? '<span class="tag tag-prov">provisional</span>' : ""}${
        v.salesMode !== "daily" ? ` <small>(${r.days} days)</small>` : ""
      }</td>
      <td>${rm(r.dinein, dec)}</td>
      <td>${rm(r.grabGross, dec)}${r.grossPartial ? "*" : ""}</td>
      <td>${rm(r.offers, dec)}${r.grossPartial ? "*" : ""}</td>
      <td>${rm(r.grabNet, dec)}</td>
      <td>${num(r.orders)}</td>
      <td><strong>${rm(r.total, dec)}</strong></td>
      <td>${pct(r.grabShare)}</td>
      ${changeCell(r.change)}
    </tr>`,
    )
    .join("");

  const dayRows = [...days]
    .reverse()
    .map((d) => {
      const offers = d.grabGross !== null && d.grabNet !== null ? d.grabGross - d.grabNet : null;
      const total = (d.dinein ?? 0) + (d.grabNet ?? 0);
      return `<tr><td>${dayLabel(d.date)}${d.provisional ? '<span class="tag tag-prov">provisional</span>' : ""}</td>
        <td>${rm(d.dinein, 2)}</td><td>${rm(d.grabGross, 2)}</td><td>${rm(offers, 2)}</td><td>${rm(d.grabNet, 2)}</td>
        <td>${num(d.orders)}</td><td><strong>${rm(total, 2)}</strong></td><td class="note">${esc(d.note)}</td></tr>`;
    })
    .join("");

  return `
  <section class="panel">
    <div class="panel-head">
      <div>
        <h2>Sales report</h2>
      </div>
      <div class="seg" role="group" aria-label="Sales period">${seg}</div>
    </div>
    <p class="hint">Total = dine-in + Grab net. Offers &amp; deductions = Grab gross minus Grab net. Change compares
      each period with the one before it (the latest period may still be running). * Grab gross is only known for
      some days in that period, so gross and offers cover those days only.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Period</th><th>Dine-in</th><th>Grab gross</th><th>Offers &amp; deductions</th><th>Grab net</th>
        <th>Orders</th><th>Total</th><th>Grab share</th><th>Change</th></tr></thead>
      <tbody>${body || `<tr><td colspan="9">No sales data.</td></tr>`}</tbody>
    </table></div>
    <details class="days" ${v.daysOpen ? "open" : ""} data-key="daysOpen">
      <summary>Day by day (${days.length} days)</summary>
      <div class="table-wrap"><table>
        <thead><tr><th>Date</th><th>Dine-in</th><th>Grab gross</th><th>Offers</th><th>Grab net</th><th>Orders</th>
          <th>Total</th><th>Note</th></tr></thead>
        <tbody>${dayRows}</tbody>
      </table></div>
    </details>
  </section>`;
}

// ---------- 8: full P&L ----------
function renderFullPnl(data: DashboardData, v: ViewState): string {
  const months = data.pnl.months;
  const head = months
    .map((m, i) => `<th class="${i === v.monthIdx ? "sel" : ""}">${esc(m.label)}<br>${statusTag(m.status)}</th>`)
    .join("");
  const body = data.pnl.lines
    .map((l) => {
      if (l.isSection) return `<tr class="section"><td colspan="${months.length + 1}">${esc(l.name)}</td></tr>`;
      const cells = l.text
        .map((t, i) => {
          const n = l.values[i];
          return `<td class="${i === v.monthIdx ? "sel " : ""}${n !== null && n < 0 ? "neg" : ""}">${esc(t) || "–"}</td>`;
        })
        .join("");
      return `<tr class="${l.isTotal ? "total" : ""}"><td title="${esc(l.note)}">${esc(l.name)}</td>${cells}</tr>`;
    })
    .join("");
  return `
  <section class="panel">
    <details class="full-pnl" ${v.fullPnlOpen ? "open" : ""} data-key="fullPnlOpen">
      <summary>Full P&amp;L (all lines, all months)</summary>
      <div class="table-wrap"><table>
        <thead><tr><th>Line</th>${head}</tr></thead><tbody>${body}</tbody>
      </table></div>
    </details>
  </section>`;
}

export function renderDashboardBody(data: DashboardData, v: ViewState): string {
  if (!data.pnl.months.length) {
    return `<div class="state"><div class="msg msg-error">The "P&amp;L by Month" tab has no month columns.</div></div>`;
  }
  const all = data.pnl.months.map((_, i) => monthSummary(data.pnl, i));
  const s = all[v.monthIdx];
  return [
    renderOverview(data, s),
    renderMonthTable(all, v.monthIdx),
    renderMoney(s),
    renderPurchases(data, s),
    renderSales(data, v),
    renderFullPnl(data, v),
    `<p class="footer">Data read ${new Date(data.generatedAt).toLocaleString("en-MY", {
      timeZone: "Asia/Kuala_Lumpur",
      dateStyle: "medium",
      timeStyle: "short",
    })} (Malaysia time). The sheet is read only; this website never changes it.</p>`,
  ].join("");
}
