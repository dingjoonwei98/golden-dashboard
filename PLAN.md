# PLAN.md: Golden Chicken Rice private dashboard

## 1. What we are building
A private web dashboard for ONE restaurant, **Golden Chicken Rice** (Malaysia, all money in RM).
It reads a Google Sheet and shows P&L by month, sales reports, purchases and cost checks.
Access is by shared login credentials (an email-style username + password). Anyone who has them can get in. Nobody else can.

**Architecture**
- Google Sheet = the data (read only, never changed by this app).
- Supabase Edge Function `get-data` = the backend. It reads the sheet with a Google service account and returns JSON. It only answers to logged-in users.
- Supabase Auth = the login (email + password, sign-ups switched OFF).
- Frontend = static website (Vite, plain TypeScript or React) hosted on Cloudflare Pages at a subdomain of my own domain.

## 2. Rules Cursor MUST follow
1. Never put any key, password or service-account JSON in code, in the repo or in the browser. Secrets live only in `.env` (local, listed in `.gitignore`) and in Supabase secrets.
2. The Google Sheet is READ ONLY. Use scope `https://www.googleapis.com/auth/spreadsheets.readonly`. No code may write to the sheet.
3. The login check happens on the SERVER. The Edge Function must reject any request without a valid Supabase session token (keep `verify_jwt` on). Never hide data with front-end code only.
4. Sign-ups are disabled. Users are created by hand in the Supabase dashboard.
5. Build ONE step at a time. After each step: tell me the command to run and what I should see. Stop and wait for me.
6. Explain errors in plain words. I am not a programmer. Windows 11, PowerShell.
7. Commit to Git after every working step.

## 3. Data map (Google Sheet)
Spreadsheet ID: `14f6_B4hTYv27TAF1UeGK5tP3LlzoPM9KD0K3U5NL-SU`  (keep in a secret/env `SHEET_ID`)

| Tab | Range to read | What it holds |
|---|---|---|
| P&L by Month | A2:F60 | Column A = line names. Row 7 is the header: "Line", then one column per month (e.g. "Nov 2026", "Dec 2026 (1-13)"), last column "How the latest month is worked out" (ignore it). Rows 2-3 period start/end (yyyy-mm-dd), row 4 days in period, row 5 days in month, row 6 status ("Final" or "Month to date"). Rows 8-52 are the P&L lines (SALES, COST OF SALES, STAFF, OCCUPANCY, OTHER RUNNING COSTS, TOTAL COSTS, NET PROFIT, KEY NUMBERS). |
| Purchases | A:L | A Date (yyyy-mm-dd), B Vendor, C Outlet, D Category, E Amount RM, F Receipt link, G Status, H file id, I Notes, J Period, K Group ("Food & Supplies" or "Other Expenses"), L Vendor clean |
| Grab Daily | A:H | A Date, B Outlet, C Gross, D Net, E Transactions, F Read on, G Source, H Notes |
| Dine-in Daily | A:G | A Date, B Outlet, C Dine-in sales, D Bills, E Source file, F Read on, G Notes |
| Settings | A:C | C5 = net profit target (e.g. 15%), food cost target |
| P&L Archive | all | old months, read only, optional page later |

Parsing rules: brackets mean negative, "-" means zero, "12.1%" means 0.121, dates may arrive as yyyy-mm-dd or as Excel serial numbers (5-digit), strip "RM" and commas.
Only show rows where Outlet = "Golden Chicken Rice".

## 4. Dashboard features to rebuild
1. **Month picker** (default latest month) driving everything in the P&L section.
2. **Headline sentence** and 4 KPI cards: Total sales, Net profit, Net profit margin (vs target), Food cost % (vs target).
3. **Month by month table** (all months in the sheet side by side): total sales, sales per calendar day, dine-in, Grab net, food, Grab fees, staff, rent & utilities, other running costs, total costs, net profit, net profit %, food cost %, days open, status.
4. **Where the money goes**: bars for Food & stock, Grab fees, Staff, Rent & utilities, Other, each with % of sales.
5. **Purchases split** for the selected month (use Purchases dates between Period start and Period end): Food & Supplies vs Other Expenses, vendor bars, renovation shown as a separate one-off card and kept OUT of monthly costs.
6. **Cost match table**: P&L line vs receipts counted, with the difference.
7. **Sales report** with selector Daily / Weekly (Mon-Sun) / Monthly / Quarterly / Yearly: dine-in, Grab gross, offers & deductions (gross - net), Grab net, orders, total, Grab share, change vs previous period, and a day-by-day table.
8. **Full P&L table** (collapsible), all months as columns.

Counting rules for purchases: EXCLUDE Status = "Payment slip", "Duplicate", "Excluded".
Total sales = dine-in + Grab net (+ internal sales line from the P&L).
Money format: "RM 12,345" (no decimals in cards, 2 decimals in daily tables), negatives with a minus sign.

## 5. Build steps (paste the prompt, run the command, check the result)

**Step 0: Install tools (PowerShell)**
```
winget install OpenJS.NodeJS.LTS
winget install Git.Git
```
Close and reopen PowerShell, then `node -v` and `git --version` must both print a version.
Create GitHub and Supabase accounts (free).

**Step 1: Project**
Prompt: "Create a Vite + TypeScript project in this folder named golden-dashboard with a login page and an empty dashboard page. Add .gitignore including .env. Explain how to run it."
Run: `npm install` then `npm run dev`. Expected: a page opens at http://localhost:5173.

**Step 2: Supabase project and login**
In supabase.com create a project. Then Authentication, Providers, Email: turn OFF "Allow new users to sign up". Authentication, Users, "Add user": create the shared login (email + long password, tick auto confirm).
Prompt: "Add supabase-js. Build the login page with signInWithPassword using VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY from .env. Show the dashboard only when there is a session; add a Log out button. Wrong passwords show a plain error."
Expected: right login opens the dashboard, wrong login is refused, refresh keeps you in.

**Step 3: Google read-only access (I do this by hand)**
In Google Cloud Console: new project, enable "Google Sheets API", create a Service Account, create a JSON key (download it, never share it). Open my Google Sheet, Share, add the service account's email as **Viewer**.

**Step 4: Backend function**
Run: `npx supabase login`, `npx supabase init`, `npx supabase link --project-ref <ref>`.
Set secrets (paste the JSON as one line):
```
npx supabase secrets set SHEET_ID=14f6_B4hTYv27TAF1UeGK5tP3LlzoPM9KD0K3U5NL-SU
npx supabase secrets set GOOGLE_SERVICE_ACCOUNT_JSON='<paste the whole JSON>'
```
Prompt: "Create a Supabase Edge Function get-data that reads these sheet tabs (see section 3) with the service account and read-only scope, and returns JSON {pnl, purchases, grab, dinein, settings}. Keep verify_jwt on. Parse numbers and dates by the rules in section 3. Filter to Golden Chicken Rice."
Deploy: `npx supabase functions deploy get-data`
Expected: calling it without logging in gives 401; logged in gives JSON.

**Step 5: Connect front end to backend**
Prompt: "After login, call get-data with the session token and keep the result in memory. Show a loading state and a clear error if it fails."

**Step 6: P&L section.** Prompt for features 1-4 in section 4.
Check against the test numbers in section 6.

**Step 7: Purchases section.** Features 5-6.

**Step 8: Sales report.** Feature 7. Include a "Refresh" button.
The Refresh button re-reads the sheet only (calls get-data again). It cannot start the Grab browser read: the nightly task (11 PM) writes Grab figures into the sheet, and Refresh shows them. Show "last Grab read: <time from Grab Daily column F>" next to it, and warn if older than 26 hours.

**Step 9: Full P&L table, mobile layout, polish.** Must be readable on a phone.

**Step 10: Security review**
Prompt: "Review the whole project for security: any secret in code, any route returning data without a session, sign-ups open, CORS too wide. List problems and fix them."

## 6. Test checklist (compare with my current Claude dashboard)
- November 2026 (Final): Total sales RM 39,722.95; Total costs RM 39,744.37; Net profit -RM 21.42 (-0.1%); Food cost 42.2%.
- December 2026 (month to date, 1-13 Dec): Total sales about RM 23,072.81 (dine-in 9,581.90 + Grab net 13,490.91); net profit about RM 2,978 (estimate).
- Not logged in: the page shows only the login, and the function URL returns 401.
- Wrong password 10 times: Supabase rate-limits it.

## 7. Deployment (subdomain, Cloudflare Pages)
1. `git init`, commit, create a PRIVATE GitHub repo and push.
2. Cloudflare dashboard, Workers & Pages, Create, Pages, connect the GitHub repo. Build command `npm run build`, output folder `dist`. Add env vars VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (the anon key is safe to be public; the service account key must never go here).
3. Custom domain: add e.g. `dashboard.<mydomain>`. If my domain's DNS is not on Cloudflare, add a CNAME record at my registrar pointing the subdomain to the `<project>.pages.dev` address Cloudflare shows.
4. In Supabase, Authentication, URL Configuration: set Site URL to `https://dashboard.<mydomain>`.
5. Test on a phone using mobile data.

## 8. Running it
- Change the shared password: Supabase dashboard, Authentication, Users, reset the password. Tell the people who need it.
- New month data needs no code change: the sheet's "P&L by Month" gets a new column and the app picks it up (read header row 7 dynamically; never hard-code month names).
- Back up the Google Sheet monthly (File, Make a copy).
