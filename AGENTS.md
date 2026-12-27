# AGENTS.md — Dupur Matinee

Read [CONTEXT.md](CONTEXT.md), [docs/RULEBOOK.md](docs/RULEBOOK.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), and [SECURITY.md](SECURITY.md) before editing this repository.

## Core Rules

1. **Archive Scope & Identity Discipline:**
   - Strictly deterministic curation via [`RulebookEngine`](src/rules/engine.ts): no arbitrary or manual overrides outside documented rulebook criteria.
   - Strict `>= 2000` non-Ray release floor (pre-2000 reserved exclusively for Satyajit Ray, capped at `rayTopCap: 6`).
   - Do not gatekeep global search: Dupur Matinee is a rule-based catalog provider; viewers searching outside the canon use Stremio, Nuvio, AIOMetadata, or UnifiedMeta directly.
   - Maintain **1 unified catalog** (`dupur.catalog` / `Dupur Bengali`) with **21-card** `70/30` daily IST Page-1 rotation (`0` missed titles across any rolling 14-day window).
2. **Ecosystem Cross-Linking:**
   - Cross-reference hosted **[UnifiedMeta](https://uni-metadata-sync.newkid.workers.dev/)** and **[MidnightIgnite AIOMetadata](https://aiometadatafortheweebs.midnightignite.me/configure/)** for single-addon bundling.
   - Do **not** add references to unhosted **UnifiedPoster** (`Unified-Poster--Addon`) in Dupur Matinee websites, docs, or manifests unless explicitly authorized after it is hosted.
3. **Dynamic UI & Cache Synchronization:**
   - Never hardcode archive counts cleanly derivable from `/api/collection` (`[data-stat]` bindings in `index.html`) without keeping both dynamic hydration and schema/doc totals in sync.
   - Keep `/api/collection` ETag keyed by `includedCount` with `no-cache, must-revalidate`, and keep `src/client/home.ts` revalidating `sessionStorage` in the background (`no early return`).
   - Keep `considered-movies.txt` and `movies-list.txt` synced via `npm run sync:catalog` (`predev`/`pretest`/`prebuild`), never committing those gitignored `.txt` files.
4. **Security & Secrets Hygiene (Non-Negotiable):**
   - Never log, hardcode, or commit `.dev.vars`, API keys (`TMDB_API_KEY`, `MDBLIST_API_KEY`), `PUBLIC_SETUP_KEY`, `INSTALL_TOKEN`, `dm1.` URLs, or `scratch/` outputs.
   - Enforce `observability: { enabled: false }` in `cloudflare.config.ts`, `private, no-store` on tokenized addon routes, `redirect: "manual"` + `4 MiB` + magic-byte checks + SHA-256 stub blocking on `/poster`, and fail-closed `404`/`403` on bare or tampered routes.
5. **Cloudflare Workers Free Budget:**
   - Keep all runtime work inside Cloudflare Workers Free (`$0`, zero DB/KV/Docker/paid APIs). Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and `npx cf deploy --dry-run` before every commit or deployment.
   - Update [CONTEXT.md](CONTEXT.md) after significant milestones.
