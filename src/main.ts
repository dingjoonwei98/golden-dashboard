import "./style.css";
import type { DashboardData } from "../supabase/functions/_shared/parse.ts";
import { fetchData } from "./lib/api";
import { esc } from "./lib/format";
import { emailToUsername, localMode, supabase } from "./lib/supabase";
import { renderDashboardBody, type ViewState } from "./ui/dashboard";
import { bindLogin, renderLogin } from "./ui/login";
import type { SalesMode } from "./lib/sales";

const app = document.getElementById("app")!;
const LOCAL_KEY = "gcr-local-test";
const STALE_HOURS = 26;

let view: "login" | "dashboard" | "none" = "none";
let data: DashboardData | null = null;
let loading = false;
let error = "";
let userLabel = "";
const vs: ViewState = { monthIdx: -1, salesMode: "daily", fullPnlOpen: false, daysOpen: false };

// ---------- Login ----------
function showLogin(): void {
  view = "login";
  data = null;
  error = "";
  app.innerHTML = renderLogin();
  bindLogin(() => {
    sessionStorage.setItem(LOCAL_KEY, "1");
    showDashboard("Local test");
  });
}

// ---------- Dashboard ----------
function grabReadHtml(): string {
  if (!data?.lastGrabRead) return `<span class="grab-read">Last Grab read: unknown</span>`;
  const t = new Date(data.lastGrabRead);
  const hours = (Date.now() - t.getTime()) / 3.6e6;
  const when = t.toLocaleString("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  const stale = hours > STALE_HOURS;
  return `<span class="grab-read ${stale ? "stale" : ""}">Last Grab read: ${esc(when)}${
    stale ? ` ⚠ ${Math.floor(hours)} hours ago. The nightly Grab read may have failed.` : ""
  }</span>`;
}

function renderShell(): void {
  const body = loading
    ? `<div class="state"><div class="spinner"></div>Reading the sheet…</div>`
    : error
      ? `<div class="state"><div class="msg msg-error"><strong>Could not load the data.</strong><br>${esc(error)}</div>
         <p><button class="btn" id="retry">Try again</button></p></div>`
      : data
        ? renderDashboardBody(data, vs)
        : "";
  app.innerHTML = `
    <header class="topbar">
      <div class="brand">Golden Chicken Rice <small>Private dashboard · ${esc(userLabel)}
        ${localMode ? '<span class="badge-local">LOCAL TEST DATA</span>' : ""}</small></div>
      ${data ? grabReadHtml() : ""}
      <button class="btn" id="refresh" ${loading ? "disabled" : ""}>↻ Refresh</button>
      <button class="btn" id="logout">Log out</button>
    </header>
    <main>${body}</main>`;
}

async function load(): Promise<void> {
  loading = true;
  error = "";
  renderShell();
  try {
    const fresh = await fetchData();
    const keepLabel = data && vs.monthIdx >= 0 ? data.pnl.months[vs.monthIdx]?.label : null;
    data = fresh;
    const found = keepLabel ? fresh.pnl.months.findIndex((m) => m.label === keepLabel) : -1;
    vs.monthIdx = found >= 0 ? found : fresh.pnl.months.length - 1; // default: latest month
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  } finally {
    loading = false;
    if (view === "dashboard") renderShell();
  }
}

function showDashboard(label: string): void {
  view = "dashboard";
  userLabel = label;
  void load();
}

async function logout(): Promise<void> {
  sessionStorage.removeItem(LOCAL_KEY);
  if (supabase) await supabase.auth.signOut();
  showLogin();
}

// ---------- Events (one listener for the whole page) ----------
app.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest("button");
  if (!el) return;
  if (el.id === "refresh" || el.id === "retry") void load();
  else if (el.id === "logout") void logout();
  else if (el.dataset.salesMode) {
    vs.salesMode = el.dataset.salesMode as SalesMode;
    renderShell();
  }
});

app.addEventListener("change", (e) => {
  const el = e.target as HTMLElement;
  if (el.id === "month-picker") {
    vs.monthIdx = Number((el as HTMLSelectElement).value);
    const y = window.scrollY;
    renderShell();
    window.scrollTo(0, y);
  }
});

// Remember which collapsible sections are open across re-renders.
app.addEventListener(
  "toggle",
  (e) => {
    const el = e.target as HTMLDetailsElement;
    const key = el.dataset?.key as "fullPnlOpen" | "daysOpen" | undefined;
    if (key) vs[key] = el.open;
  },
  true,
);

// ---------- Start ----------
if (supabase) {
  supabase.auth.onAuthStateChange((event, session) => {
    // Run outside the callback (Supabase advises not to await inside it).
    setTimeout(() => {
      if (!session) {
        if (view !== "login") showLogin();
      } else if ((event === "INITIAL_SESSION" || event === "SIGNED_IN") && view !== "dashboard") {
        showDashboard(emailToUsername(session.user.email));
      }
    }, 0);
  });
} else if (localMode && sessionStorage.getItem(LOCAL_KEY) === "1") {
  showDashboard("Local test");
} else {
  showLogin();
}
