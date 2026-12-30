<div align="center">
  <img src="assets/brand/dupur-matinee-logo.svg" alt="Dupur Matinee emblem" width="88" height="88" />

  <h1>Dupur Matinee <span lang="bn">(দুপুর ম্যাটিনি)</span></h1>

  <p><strong>Rule-Based Bengali Cinema Archive &amp; Single-Catalog Stremio / Nuvio Addon</strong></p>

  <p>
    <a href="https://dupur-matinee.newkid.workers.dev/">Live Website</a> ·
    <a href="https://dupur-matinee.newkid.workers.dev/summary">Public /summary Ledger</a> ·
    <a href="#stremio-vidhub--nuvio-addon">Install Addon</a> ·
    <a href="docs/RULEBOOK.md">Rulebook (v2.3.0)</a> ·
    <a href="docs/ARCHITECTURE.md">Architecture</a> ·
    <a href="CONTEXT.md">Agent Context</a> ·
    <a href="SECURITY.md">Security</a> ·
    <a href="#credits--upstream-attributions">Credits</a>
  </p>

  <p>
    <a href="docs/RULEBOOK.md"><img src="https://img.shields.io/badge/rulebook-v2.3.0-B8432E?style=flat-square" alt="Rulebook v2.3.0" /></a>
    <a href="tsconfig.json"><img src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&amp;logo=typescript&amp;logoColor=white" alt="Strict TypeScript" /></a>
    <a href="cloudflare.config.ts"><img src="https://img.shields.io/badge/Cloudflare-Workers%20Free%20(%240)-F38020?style=flat-square&amp;logo=cloudflareworkers&amp;logoColor=white" alt="Cloudflare Workers Free" /></a>
    <a href="src/stremio/protocol.ts"><img src="https://img.shields.io/badge/clients-Stremio%20%26%20Nuvio-181A1F?style=flat-square" alt="Stremio and Nuvio" /></a>
    <a href="SECURITY.md"><img src="https://img.shields.io/badge/security-Zero--Key%20Exposure-176357?style=flat-square" alt="Zero Key Exposure" /></a>
    <a href="PRIVACY.md"><img src="https://img.shields.io/badge/privacy-Zero--DB-176357?style=flat-square" alt="Zero Database" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--or--later-8C6D3F?style=flat-square" alt="AGPL-3.0-or-later" /></a>
  </p>
</div>

---

## Overview

**Dupur Matinee** curates the defining Bengali cinema archive across three transparent, rule-verified tracks (**`163` candidates evaluated → `138` included**, strictly `>= 2000` except Satyajit Ray):

1. **Peak Commercial Tollywood (`2002–2018` + selective `2019–2025` standouts):** Single-screen & TV-era staples starring Dev, Jeet, and contemporaries (`Foundation 2002–2006`, `Golden Peak 2007–2013`, `Late Wave 2014–2018` + approved post-2018 theatrical hits).
2. **Bengali Detective & Mystery (`>= 2000` + Ray Feludas):** Feluda, Byomkesh Bakshi, Shabor, Sonada, Kakababu (`>= 2000`, extending beyond 2018), and all `4` Eken Babu theatrical films. Pre-2000 films remain strictly reserved for Satyajit Ray.
3. **Satyajit Ray Classics (Top 6 Cap):** Top 6 highest-scoring Satyajit Ray masterworks selected deterministically.

> **Rule-Based Catalog, Not Search Gatekeeping:** Every inclusion, Featured badge, exclusion reason, and daily home-screen order is computed dynamically by [`RulebookEngine`](src/rules/engine.ts) and audited publicly on `/summary`. Anyone looking for Bengali films outside this curated archive can search directly in Stremio, Nuvio, AIOMetadata, or UnifiedMeta.

> **Film-to-Film Adaptation Notes:** Confirmed film-to-film remakes from other industries (`61 / 138` included: `58` **Official adaptation** + `3` **Reported adaptation**) are labeled on card modals using public film records—never literary/novel adaptations, originals, or ambiguous inspirations—with neutral archival disclaimers (`Reported adaptation` carries no licensing or infringement claim).

### Public Data & Non-Ownership Disclaimer

- **Open-Source Tooling Only:** This repository provides deterministic rulebook code, the Stremio/Nuvio addon gateway, and web showcase pages maintained by `Biraj Sarkar` (`@Biraj2004`).
- **Public Third-Party Sources:** All film titles, release details, box-office verdicts, music reach metrics, audience scores, IDs, artwork, and adaptation records are compiled strictly from publicly available sources (**TMDB, IMDb, Letterboxd, Wikipedia, official music labels, and PostersPlus**) on an informational basis—none of this third-party data or media content is owned, created, hosted, or claimed by the developer.

---

## Visual Architecture & Curation Pipeline

<p align="center">
  <img src="assets/diagrams/architecture-overview.svg" alt="Dupur Matinee Cloudflare Workers Architecture and PostersPlus Proxy" width="880" />
</p>

<p align="center">
  <img src="assets/diagrams/rulebook-pipeline.svg" alt="Dupur Matinee Rulebook Curation Pipeline" width="880" />
</p>

---

## Stremio, VidHub & Nuvio Addon

Install once to get **one clean catalog row** (`Dupur Bengali`, displayed as `Dupur Bengali Movies` in Stremio/Nuvio) on your home screen across **Stremio**, **VidHub**, **Nuvio**, and external addon managers, with built-in genre filters (`Featured`, `Golden Peak (2007-2013)`, `Detective & Mystery`, `Satyajit Ray Classics`, `Foundation (2002-2006)`, `Late Wave (2014-2018)`):

- **1-Year Encrypted Manifest URL:** Clicking **Install in Stremio** or copying the card URL uses a stateless HKDF-SHA-256 + AES-256-GCM token (`https://<your-worker-host>/dm1.<token>/manifest.json`) valid for **365 days** with explicit expiration date & time displayed on screen (`private, no-store` response headers, same-origin & rate-limit guards matching UnifiedMeta).
- **Addon Branding & Cross-Origin Delivery:** Emits a `512×512` raster logo (`/icon-512.png`) and dark `1920×1080` backdrop (`/addon-background.png`) with `Access-Control-Allow-Origin: *` and `Cross-Origin-Resource-Policy: cross-origin` headers ([`_headers`](public/_headers)) for crisp display across Stremio, VidHub, and addon managers.
- **70/30 Tiered Daily Shuffle:** At `00:00 IST`, the **`21`-card** home-screen page rotates deterministically using a 70/30 cadence (**`15` Hit / Golden Hit + `6` Detective, Satyajit Ray & Other** per `21`-card page). Continuous **Epoch Deck Rotation** keeps 6 opening Headliner anchors while weaving remaining Headliners and rotating canon across slots `7–21` so **100% of all `138` canon titles appear on Page 1 within every 14-day cycle** (`0` titles missed). Changes deploy live without requiring Stremio/Nuvio link reinstallation.
- **SEO, AEO & Transparency FAQ:** Full `FAQPage`, `Dataset`, `WebSite`, and `WebApplication` JSON-LD structured data paired with a collapsible FAQ guide on `/`, dynamic `/sitemap.xml`, and machine-readable [`llms.txt`](public/llms.txt).

### Pre-Built Poster Service & Fast Delivery

- **Edge-Cached Poster Proxy:** Movie posters across both the web archive and Stremio/Nuvio cards are served through `/poster/:id` backed by **PostersPlus**, Cloudflare Edge Cache (`caches.default`, `24h + 7d SWR`), SHA-256 placeholder protection, and a `2.8 s` failover timeout to verified TMDB artwork (`image.tmdb.org`). Only allowlisted canon IDs are served, and upstream API keys stay exclusively in Cloudflare Secrets.
- **Sub-Millisecond Runtime & Network Discipline:** Isolate-cached HKDF keys, `O(1)` daily catalog memoization (`< 0.5 ms` p95 Worker CPU on addon endpoints), `6h` aligned web poster HMAC URLs, `localStorage` 1-year link reuse, `304 Not Modified` ETags, and `24`-card progressive archive pagination keep both Worker CPU and API calls tightly controlled.

### Combine With Other Catalogs via AIOMetadata & UnifiedMeta (1-Addon Setup)

Prefer keeping all discovery rows inside **one single addon** in Stremio, VidHub, or Nuvio? **Dupur Matinee** (`dupur.catalog`) is engineered to compose cleanly with **AIOMetadata** and **[UnifiedMeta](https://uni-metadata-sync.newkid.workers.dev/)**:

1. **Copy your 1-year `dm1.` manifest URL** from the Dupur Matinee home card (`https://<host>/dm1.<token>/manifest.json`).
2. **Import into AIOMetadata:** Paste it into [MidnightIgnite AIOMetadata](https://aiometadatafortheweebs.midnightignite.me/configure/) under **Custom Manifests / Custom Catalogs** alongside your TMDB, Trakt, or Letterboxd lists (and mirror it into your Backup AIOMetadata profile).
3. **Unify inside UnifiedMeta:** Connect Primary AIOMetadata, Backup AIOMetadata, and AniSync at [uni-metadata-sync.newkid.workers.dev](https://uni-metadata-sync.newkid.workers.dev/). `Dupur Bengali Movies` (`genre`, `search`, `skip`, `tt*` / `tmdb:*` IDs, plus query/path extra compatibility) forwards first among your movie catalogs inside **one unified addon**, preserving the daily `00:00 IST` shuffle and configured poster behavior.

| Companion Project | Role in Stack | Link |
| --- | --- | --- |
| **Dupur Matinee (`this repository`)** | Single-catalog rule-based Bengali cinema archive (`2002–2018` + Detectives + Ray) | [dupur-matinee.newkid.workers.dev](https://dupur-matinee.newkid.workers.dev/) |
| **UnifiedMeta (`UNI-Metadata-Sync`)** | Hosted Primary/Backup AIOMetadata + AniSync gateway (`1` addon install for all catalogs) | [uni-metadata-sync.newkid.workers.dev](https://uni-metadata-sync.newkid.workers.dev/) · [GitHub](https://github.com/Biraj2004/UNI-Metadata-Sync) |
| **Torbox Library Sync Addon** | Personal TorBox Torrent / WebDL / Usenet cloud stream resolver for Stremio & Nuvio | [torbox-library-sync-addon.vercel.app](https://torbox-library-sync-addon.vercel.app/) · [GitHub](https://github.com/Biraj2004/torbox-library-sync-addon) |
| **Nuvio Web Enhanced** | Web streaming client compatible with Dupur Matinee & UnifiedMeta catalogs | [nuvio-web-enhanced-rho.vercel.app](https://nuvio-web-enhanced-rho.vercel.app/) |
| **Nuvio for Google Search** | One-click **Watch on Nuvio** shortcut across Google, DuckDuckGo & Brave Search | [GitHub](https://github.com/Biraj2004/nuvio-google-search) |

---

## Local Development & Deployment

Use Node.js `22.23+`, `24.22+`, or `26.12+` (see [package.json](package.json)).

```powershell
npm ci
Copy-Item .dev.vars.example .dev.vars
# Add TMDB_API_KEY, MDBLIST_API_KEY, and 64-hex PUBLIC_SETUP_KEY inside ignored .dev.vars
npm run typecheck
npm run lint
npm test
npm run dev
```

To build and verify Cloudflare Workers packaging:

```powershell
npm run build
npm run deploy:dry-run
```

For production on **Cloudflare Workers Free (`$0`)**:

1. Generate a 64-character hex signing secret (`PUBLIC_SETUP_KEY`):
   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Either sign in via CLI (`npx cf auth login`) and deploy with secrets (`npx cf deploy --secrets-file .dev.vars`), **or** connect the GitHub repository in **Cloudflare Workers & Pages** (Build command: `npm run build`, Deploy command: `npx cf deploy`) and add these **Secrets** under **Settings → Variables and Secrets**:
   - `PUBLIC_SETUP_KEY` *(required)* — 64-hex HKDF/AES-GCM key for 1-year `dm1.` install URLs & HMAC web posters
   - `TMDB_API_KEY` *(required for PostersPlus)* — TMDB v3 API key
   - `MDBLIST_API_KEY` *(required for PostersPlus)* — MDBList API key
   - `INSTALL_TOKEN` *(optional)* — 43–128 char static operator token (`[A-Za-z0-9_-]`)

---

## Credits & Upstream Attributions

- **Author & Maintainer:** **Biraj Sarkar** ([iambiraj.vercel.app](https://iambiraj.vercel.app) · [@Biraj2004](https://github.com/Biraj2004))
- **Data & Verification Sources:** [The Movie Database (TMDB)](https://www.themoviedb.org/), [IMDb](https://www.imdb.com/), [Letterboxd](https://letterboxd.com/), [Wikipedia Bengali Film Lists](https://en.wikipedia.org/wiki/List_of_Bengali_films), and official Bengali music label archives (SVF Music, Surinder Films, Eskay Movies, Windows Production, Jaaz Multimedia, Saregama Bengali).
- **Artwork & Ecosystem Upstreams:** [UmbraProjects/PostersPlus](https://github.com/UmbraProjects/PostersPlus), [Stremio Addon SDK](https://github.com/Stremio/stremio-addon-sdk), [Nuvio](https://github.com/NuvioMedia/NuvioMobile), and [Biraj2004/UNI-Metadata-Sync](https://github.com/Biraj2004/UNI-Metadata-Sync).
- **License:** [GNU AGPL-3.0-or-later](LICENSE).
