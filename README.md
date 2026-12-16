# Golden Chicken Rice: private dashboard

Reads the Google Sheet (read only) and shows P&L, purchases and sales. See `PLAN.md` for the full plan.

## Run it on this computer
```powershell
npm install        # first time only
npm run dev        # then open http://localhost:5173
```
Stop it with `Ctrl + C`.

**Local test mode.** While `.env` has no Supabase settings, the login page shows
"Open with local test data". This uses `local-data/snapshot.json`, a copy of the sheet taken on
16 Dec 2026. It is only on this computer and is never uploaded (it is in `.gitignore`).
It switches off automatically once you fill in `.env`.

Check the numbers against the PLAN.md test list:
```powershell
npm run check-numbers
```

## Switch to the real login and live sheet (plan steps 2-4)
1. Supabase: create the project, turn OFF sign-ups, and add the shared user.
2. Copy `.env.example` to `.env` and paste in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Google: service account + JSON key, and share the sheet with it as **Viewer**.
4. Backend (`supabase init` is not needed, `supabase/config.toml` already exists):
   ```powershell
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase secrets set SHEET_ID=14f6_B4hTYv27TAF1UeGK5tP3LlzoPM9KD0K3U5NL-SU
   npx supabase secrets set GOOGLE_SERVICE_ACCOUNT_JSON='<paste the whole JSON on one line>'
   npx supabase secrets set ALLOWED_ORIGINS=http://localhost:5173,https://dashboard.<yourdomain>
   npx supabase functions deploy get-data
   ```
5. Restart `npm run dev`. You will now see the email + password login.

## Where things are
| Path | What it is |
|---|---|
| `src/` | The website (plain TypeScript) |
| `supabase/functions/get-data/` | The backend: logs in to Google read-only, returns JSON, refuses anyone not logged in |
| `supabase/functions/_shared/parse.ts` | Parsing rules (brackets, "-", %, dates, RM), shared by the backend and local test mode |
| `scripts/check-numbers.ts` | Test checklist from PLAN.md section 6 |
