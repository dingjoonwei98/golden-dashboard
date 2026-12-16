import { defineConfig, loadEnv, type Plugin } from "vite";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildData } from "./supabase/functions/_shared/parse.ts";

/**
 * LOCAL TEST MODE (development only).
 * Serves /local-api/get-data from local-data/snapshot.json using the SAME parsing
 * rules as the real backend. It only exists while `npm run dev` runs, only on this
 * computer (localhost), and is switched off as soon as Supabase is configured in .env.
 * It is never part of the built website.
 */
function localSnapshot(): Plugin {
  return {
    name: "local-sheet-snapshot",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/local-api/get-data", (_req, res) => {
        const file = resolve(__dirname, "local-data/snapshot.json");
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        if (!existsSync(file)) {
          res.statusCode = 404;
          res.end(JSON.stringify({ error: "No local copy of the sheet found (local-data/snapshot.json)." }));
          return;
        }
        try {
          const raw = JSON.parse(readFileSync(file, "utf8"));
          res.end(JSON.stringify(buildData(raw)));
        } catch (e) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: `Local copy could not be read: ${(e as Error).message}` }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const supabaseConfigured = Boolean(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY);
  return {
    plugins: supabaseConfigured ? [] : [localSnapshot()],
    server: { host: "localhost", port: 5173 },
  };
});
