import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

export default defineConfig(({ mode }) => ({
  worker: {
    name: "dupur-matinee",
    compatibilityDate: "2026-11-23",
    entrypoint,
    // Keep telemetry disabled so 1-year tokenized install paths are never retained in Worker logs.
    observability: { enabled: false },
    assets: { runWorkerFirst: ["/api/*", "/poster/*", "/manifest.json", "/catalog/*", "/meta/*"] },
    env: {
      PUBLIC_SETUP_LIMIT: bindings.rateLimit({ namespace: "24087", simple: { period: 60, limit: 20 } }),
      PUBLIC_INSTALL_LIMIT: bindings.rateLimit({ namespace: "24088", simple: { period: 60, limit: 240 } }),
      PUBLIC_POSTER_LIMIT: bindings.rateLimit({ namespace: "24090", simple: { period: 60, limit: 240 } }),
      // Configure production PUBLIC_SETUP_KEY, TMDB_API_KEY, and MDBLIST_API_KEY
      // in Cloudflare Dashboard -> Settings -> Variables & Secrets (`keepSecrets: true`).
      ...(mode === "development" && {
        PUBLIC_SETUP_KEY: bindings.secret(),
        INSTALL_TOKEN: bindings.secret(),
        TMDB_API_KEY: bindings.secret(),
        MDBLIST_API_KEY: bindings.secret(),
      }),
    },
  },
}));
