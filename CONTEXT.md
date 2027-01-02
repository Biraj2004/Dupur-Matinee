# Dupur Matinee — Agent Handoff & Architecture Context

> **Last Updated:** 2026-12-30 (`v2.3.0`)  
> **Live Worker:** `https://dupur-matinee.newkid.workers.dev` (Cloudflare Workers Free `$0`)  
> **Repository:** `https://github.com/Biraj2004/Dupur-Matinee` (`main`)

This document captures the full product decisions, rulebook state, system architecture, security model, ecosystem integrations, and operational workflow so any developer or coding agent can resume work cold without missing context or weakening invariants.

---

## 1. Product Purpose & Companion Ecosystem

**Dupur Matinee (`দুপুর ম্যাটিনি`)** is a strictly rule-based Bengali cinema archive and single-catalog Stremio, VidHub, and Nuvio addon preserving iconic theatrical Bengali cinema — commercial West Bengal Tollywood (`2002–2018` plus selective worthy `2019–2025` standouts), Bengali detective franchises, and Top 6 Satyajit Ray masterworks — backed by a public forensic `/summary` ledger.

### Connected Companion Ecosystem (Already Hosted & Active)

| Service | Host / Repo | Role in Stack |
|---|---|---|
| **Dupur Matinee (`this repo`)** | [`dupur-matinee.newkid.workers.dev`](https://dupur-matinee.newkid.workers.dev/) · [GitHub](https://github.com/Biraj2004/Dupur-Matinee) | Standalone 1-catalog Bengali archive (`Dupur Bengali Movies`) + transparency `/summary` |
| **MidnightIgnite AIOMetadata** | [`aiometadatafortheweebs.midnightignite.me/configure/`](https://aiometadatafortheweebs.midnightignite.me/configure/) | Custom Manifest import target used to aggregate Dupur Matinee alongside other lists |
| **UnifiedMeta (`UNI-Metadata-Sync`)** | [`uni-metadata-sync.newkid.workers.dev`](https://uni-metadata-sync.newkid.workers.dev/) · [GitHub](https://github.com/Biraj2004/UNI-Metadata-Sync) | Stateless Primary/Backup AIOMetadata + AniSync gateway (`1` single addon install across devices) |
| **Torbox Library Sync Addon** | [`torbox-library-sync-addon.vercel.app`](https://torbox-library-sync-addon.vercel.app/) · [GitHub](https://github.com/Biraj2004/torbox-library-sync-addon) | Personal TorBox cloud Torrent / WebDL / Usenet stream resolver |
| **Nuvio Web Enhanced** | [`nuvio-web-enhanced-rho.vercel.app`](https://nuvio-web-enhanced-rho.vercel.app/) · [GitHub](https://github.com/Biraj2004/nuvio-web-enhanced) | Web streaming client tested with UnifiedMeta & Dupur Matinee |
| **Nuvio Google Search Ext** | [GitHub](https://github.com/Biraj2004/nuvio-google-search) | MV3 extension launching titles straight into Nuvio Web |

> **Important Ecosystem Constraint:** Do **not** add references to **`UnifiedPoster`** (`Unified-Poster--Addon`) inside Dupur Matinee or UnifiedMeta websites/docs — it is intentionally left unhosted for now while **PostersPlus** handles artwork cleanly inside Dupur Matinee.

---

## 2. Locked Rulebook & Archive State (`v2.3.0`)

The catalog is considered **complete** at its current canon (`163` candidates evaluated):

- **Counts:** **`163` Considered** → **`152` Passed Gates (`G1–G5`)** → **`138` Included** · **`20` Featured Icons** · **`25` Excluded**
- **Inclusion Threshold:** **`Dupur Score >= 65.0`** (`0–100` rubric in [`src/rules/pillars.ts`](src/rules/pillars.ts)):
  - `P1` Theatrical Box Office Verdict (`30 pts`)
  - `P2` Official Label YouTube Music Longevity (`25 pts`, `log10` vs `25M`)
  - `P3` Audience Reach on IMDb & Letterboxd (`25 pts`: IMDb votes `12`, Letterboxd watches `8`, blended rating `5`)
  - `P4` Rerun & Archival Footprint (`20 pts`: catalog presence `8`, Wikipedia `6`, milestone `6`)
- **Eligibility Gates (`G1–G5` in [`src/rules/gates.ts`](src/rules/gates.ts)):**
  - `G1` Original Bengali (`bn`) West Bengal `Tollywood-WB` release, plus explicitly approved Kolkata-linked Indo-Bangladesh co-productions (*Shikari*, *Nabab*, *Moner Manush*, *Badsha - the Don*, *Sultan: The Saviour*, *Aami Shudhu Cheyechhi Tomay*, *Romeo Vs Juliet*, *Aashiqui - True Love*). Standalone Dhallywood titles (`non_wb_industry`) stay excluded.
  - `G2` Strict **`>= 2000` floor** for all non-Ray titles (excludes e.g. *Sabuj Dwiper Raja* `1979`, *Kakababu Here Gelen?* `1995`).
    - **Commercial (`Foundation 2002–2006`, `Golden Peak 2007–2013`, `Late Wave 2014–2018`):** Plus explicitly approved post-2018 standouts & cop-universe hits locked in `SELECTIVE_POST_2018_COMMERCIAL_IMDBS`: *Parineeta* (`2019`), *Gotro* (`2019`), *Dwitiyo Purush* (`2020`), *Dawshom Awbotaar* (`2023`), *Raktabeej* (`2023`), *Shontaan* (`2024`), *Raktabeej 2* (`2025`).
    - **Detective & Mystery (`28` titles):** `>= 2000` sleuth films + Satyajit Ray Feludas (`1974`, `1979`), with complete post-2000 **Kakababu (`5`)** & **Eken Babu (`4`)** franchises extending beyond 2018 (`COMPLETE_DETECTIVE_FRANCHISES`).
    - **Satyajit Ray Masterworks (`rayTopCap: 6` in [`src/rules/engine.ts`](src/rules/engine.ts)):** Top `6` highest-scoring non-detective Ray classics (`1950–1992`) included deterministically (*Goopy Gyne Bagha Byne*, *The Kingdom of Diamonds*, *Pather Panchali*, *The World of Apu*, *Aparajito*, *Charulata*).
  - `G3` Theatrical feature `runtime >= 90 min`.
  - `G4` Commercial, Detective, or Satyajit Ray Masterworks track (`outside_track_scope` logs parallel/arthouse exclusions).
  - `G5` Verified TMDB ID, IMDb `tt` ID, and `>= 2` public sources.
- **Featured Criteria (`src/rules/featured.ts`):** `totalScore >= 82.0`, `>= 3/4` pillars `>= 50%`, `P1 >= 18`, max `4` Featured titles per segment (`20` total across 5 segments).
- **Non-Gatekeeping Search Policy:** Dupur Matinee acts strictly as a rule-based catalog provider and never restricts or gatekeeps Stremio, Nuvio, AIOMetadata, or UnifiedMeta global search for films outside this archive.
- **Film-to-Film Adaptation Audit:** `signals.remakeOf` + `signals.adaptationType` (`"official" | "reported"`) track strictly verified film-to-film remakes across the canon (excluding literary novels and ambiguous inspirations), rendered on film cards with an archival non-legal disclaimer (`61 / 138` included: `58` official + `3` reported).
- **Public Data & Non-Ownership Disclaimer:** Added consistent disclaimers across `index.html` (`#faq` callout + footer), `summary.html` (rubric card + footer), `README.md`, `docs/RULEBOOK.md`, and `public/llms.txt` clarifying that all film metadata, ratings, artwork, and adaptation records come strictly from publicly available third-party sources and are not owned, created, or claimed by the developer.

---

## 3. Stremio/Nuvio Protocol, Shuffle Engine & Web Architecture

### Single-Catalog Addon (`src/stremio/protocol.ts`, `src/catalog/catalogs.ts`)
- Advertises **1 catalog only**: `id: "dupur.catalog"`, `name: "Dupur Bengali"`, `type: "movie"`, `idPrefixes: ["tt", "tmdb:"]`, `extra: [genre, search, skip]`.
- `src/worker/index.ts` accepts both strict Stremio path extras (`/catalog/movie/dupur.catalog/genre=...json`) **and** bounded query parameters (`<= 512` chars, control-char guarded via `hasControlChars` + `safeDecodeSegment`) so AIOMetadata custom importers and addon proxies work without false `400` errors.
- Branding assets in `public/`: `/icon-512.png`, `/addon-background.png`, `/brand-mark.svg`, `/og-image.png`, `/llms.txt`, and `public/_headers` (strict CORS `*` + `Cross-Origin-Resource-Policy: cross-origin` for addon images alongside strict CSP on web documents; `stremioJson()` in `src/security/http.ts` and `posterResponseHeaders()` in `src/artwork/posterService.ts` also emit `Cross-Origin-Resource-Policy: cross-origin`).

### Continuous Bounded-Drift Epoch Deck Rotation (`src/catalog/shuffler.ts`)
- Rotates deterministically daily at **`00:00 IST`** (`18:30 UTC`) using a **70/30 tiered cadence**: **`15` Hit/Golden Hit + `6` Detective/Ray/Other** per **`21`-card** Page 1.
- Splits into 4 continuous epoch sub-pools (`hitHeadliners`, `hitNonHeadliners`, `otherHeadliners`, `otherNonHeadliners`).
- Keeps all **6 opening anchor cards** (`ANCHOR_HITS = 4`, `ANCHOR_OTHERS = 2`) in the Headliner tier without consecutive-day anchor repeats (`0` across 365 days), dynamically sizes non-Headliner take (`Math.ceil(nonHeadliners.length / 11)`), and applies `boundedLocalPermute` (`±radius` local drift) across epochs.
- **Measured invariant (`365`-day check):** `138/138` (`100%`) rolling Page-1 coverage in **every** 14-day window indefinitely, max wait `13` days, `0` adjacent anchor repeats, and stateless `O(1)`-cached daily compute (`CatalogRegistry.cachedDailyKey`).

### Web UI Hydration & Cache Discipline (`index.html`, `summary.html`, `src/client/`)
- `index.html` uses `[data-stat]` bindings hydrated dynamically by `hydrateCollection()` inside `src/client/home.ts`, eliminating static count drift in UI pills, buttons, and FAQs.
- `init()` in `src/client/home.ts` uses stale-while-revalidate over `sessionStorage` (`dupur_collection_v2`): paints cached data immediately if present, **always** revalidates `/api/collection` (`{ cache: "no-cache" }`), and updates if `totalIncluded`, `totalConsidered`, `istDate`, or `films.length` changed.
- `/api/collection` and `/api/summary` emit ETags including `includedCount` with `Cache-Control: no-cache, must-revalidate` (`304 Not Modified` when unchanged, instant refresh after deploys).
- `src/security/errorPage.ts` & `404.html` provide theme-matched warm-matinee error responses (`400`, `403`, `404`, `500`, `501 Not Implemented` for unsupported tokenized stream/subtitle routes) with structured multi-line footers for browsers while keeping Stremio/Nuvio API errors strict JSON (`501`/`404`) and bare/tampered routes fail-closed (`404 {}`).
- `scripts/sync-considered-txt.mjs` runs on `predev`, `pretest`, and `prebuild` to synchronize gitignored `considered-movies.txt` and `movies-list.txt`.

---

## 4. Security & Secrets Reference

Full controls live in [SECURITY.md](SECURITY.md) and [PRIVACY.md](PRIVACY.md):

1. **Zero Secret Leakage:** `TMDB_API_KEY`, `MDBLIST_API_KEY`, `PUBLIC_SETUP_KEY` (64-hex HKDF root key), and optional static `INSTALL_TOKEN` (`43–128` chars `[A-Za-z0-9_-]`) reside solely in gitignored `.dev.vars` locally and Cloudflare Worker Secrets in production (`keepSecrets: true`). `sanitizeSecretString()` scrubs all JSON descriptions. `observability.enabled` is `false` in `cloudflare.config.ts`. **Never commit `.dev.vars`, raw API keys, live `dm1.` install URLs, or `scratch/` files.**
2. **1-Year Public Tokens vs. Static Operator Mode (`src/security/installToken.ts`):**
   - `POST /api/install` requires same-origin + `PUBLIC_SETUP_LIMIT` (`20/60s`) before minting a stateless HKDF-SHA-256 + AES-256-GCM **`dm1.`** token valid for `365` days (`31,536,000 s`), displaying the exact IST expiry date.
   - Rotating `PUBLIC_SETUP_KEY` revokes all active `dm1.` tokens & HMAC poster links immediately.
   - Optional static `INSTALL_TOKEN` secret allows an owner/operator non-expiring URL (`/<INSTALL_TOKEN>/manifest.json`) verified timing-safely with SHA-256 (`authenticatedStaticToken`).
   - Bare `/manifest.json`, `/catalog/*`, `/meta/*` fail closed with HTTP `404` (`private, no-store`).
3. **Allowlisted Edge Poster Proxy (`src/artwork/posterService.ts`):**
   - Web UI uses 6h-aligned HMAC-SHA-256 `?exp=...&sig=...`; addon requests use `dm1.` / `INSTALL_TOKEN`.
   - Rejects IDs outside the evaluated canon (`404`), unsigned web requests (`403`), redirects (`redirect: "manual"`), SVGs, oversized responses (`> 4 MiB`), and SHA-256 `"Unknown Title"` placeholder hashes; falls back (`302`) to `image.tmdb.org/t/p/w500/...` after `2.8 s` timeout or upstream error; caches under `caches.default` (`24h + 7d SWR`, `private, max-age=86400` on tokenized responses) behind `PUBLIC_POSTER_LIMIT` (`240/60s`) and `PUBLIC_INSTALL_LIMIT` (`240/60s`).

---

## 5. Verification & Deployment Commands

Run on Node `22.23+`, `24.22+`, or `26.12+`:

```powershell
npm ci
Copy-Item .dev.vars.example .dev.vars   # Populate keys locally only; never commit

npm run typecheck    # cf workers types + tsc --noEmit + tsc --project tsconfig.browser.json
npm run lint         # vp lint src tests scripts (expect 0 warnings, 0 errors)
npm test             # syncs txt indexes + runs node --test tests/*.test.mjs (6/6 tests)
npm run build        # cf build (Worker bundle + Vite browser assets)
npx cf deploy --dry-run
npm run deploy       # Deploys to https://dupur-matinee.newkid.workers.dev (after verification)
```

Before committing: run `git status --short` and `git diff` to confirm zero secrets, zero gitignored dumps (`considered-movies.txt`, `movies-list.txt`, `.dev.vars`, `scratch/`), and zero stale `UnifiedPoster` links.
