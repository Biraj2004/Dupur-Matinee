# Architecture & Contracts

Dupur Matinee is engineered with strict TypeScript, SOLID abstractions, and zero runtime external dependencies inside one Cloudflare Free Worker (`src/worker/index.ts`).

![Architecture Overview](../assets/diagrams/architecture-overview.svg)

## Module Responsibilities

| Layer | File | Responsibility |
|---|---|---|
| Domain | [`src/domain/types.ts`](../src/domain/types.ts) | Immutable data contracts for tracks, candidates, gates, pillars & run reports |
| Rules | [`src/rules/gates.ts`](../src/rules/gates.ts) | `IEligibilityGate` implementations (`G1–G5`) |
| Rules | [`src/rules/pillars.ts`](../src/rules/pillars.ts) | `IScoringPillar` implementations (`P1–P4`) |
| Rules | [`src/rules/featured.ts`](../src/rules/featured.ts) | `IFeaturedSelector` with multi-pillar and segment caps |
| Rules | [`src/rules/engine.ts`](../src/rules/engine.ts) | `RulebookEngine` computing canon, Top-6 Ray cap & full considered ledger |
| Catalog | [`src/catalog/shuffler.ts`](../src/catalog/shuffler.ts) | `IShuffleStrategy` + `IstDailyAntiRepeatShuffler` (`14`-day Epoch Deck Rotation, `0` skipped titles, `70/30` home cadence) |
| Catalog | [`src/catalog/catalogs.ts`](../src/catalog/catalogs.ts) | Single unified catalog (`dupur.catalog`) with `O(1)` daily base-order memo + 5-row web showcase definitions |
| Protocol | [`src/stremio/protocol.ts`](../src/stremio/protocol.ts) | `StremioProtocolHandler` for single-catalog manifest (`/icon-512.png`, `/addon-background.png`), catalog & meta JSON |
| Security | [`src/security/installToken.ts`](../src/security/installToken.ts) | Isolate-cached HKDF-SHA-256 + AES-256-GCM 1-year `dm1.` tokens, timing-safe `INSTALL_TOKEN`, and 6h-window HMAC poster signing |
| Security | [`src/security/http.ts`](../src/security/http.ts) | Security headers (`private, no-store`, `nosniff`, `DENY`), HEAD handling & secret scrubbing |
| Artwork | [`src/artwork/posterService.ts`](../src/artwork/posterService.ts) | `PosterService`, `PostersPlusProvider` (`2.8 s` failover), `CloudflareEdgeArtworkCache` |
| Facade | [`src/services/ArchiveService.ts`](../src/services/ArchiveService.ts) | Unified application facade with origin manifest cache & 6h collection payload memo |
| Worker | [`src/worker/index.ts`](../src/worker/index.ts) | HTTP router, static assets fallback, CORS, rate-limiting & sitemap |

## HTTP Endpoints

- `GET /` — Single-catalog Stremio/Nuvio 1-year encrypted install card, 5-row curated showcase, searchable full archive (`138` films), FAQ & `FAQPage`/`Dataset` JSON-LD
- `GET /summary` — Forensic transparency ledger showing all `163` considered titles (`20` Featured, `25` exclusions), gates, scoring (`>= 65.0`) & today's `70/30` front-row order
- `POST /api/install` — Same-origin + rate-limited minting of stateless HKDF-SHA-256 + AES-256-GCM `dm1.` 1-year manifest URLs (plus optional static `INSTALL_TOKEN` operator path for non-expiring personal installs)
- `GET /<token>/manifest.json` — Authenticated single-catalog Stremio/Nuvio addon manifest (`dupur.catalog` with genre filters, `private, no-store`)
- `GET /<token>/catalog/movie/dupur.catalog(/:extra)?.json` — `21`-card `70/30` daily-shuffled catalog (`genre`, `search`, `skip` parsed cleanly from both Stremio path extras and bounded query parameters for AIOMetadata / UnifiedMeta compatibility, `< 0.5 ms` p95 Worker CPU)
- `GET /<token>/meta/movie/:id.json` — Movie metadata details for canon titles
- `GET /<token>/poster/:id` & 6h-window HMAC-signed `GET /poster/:id?exp=...&sig=...` — Allowlisted, edge-cached PostersPlus proxy (`2.8 s` TMDB fallback)
- `GET /icon-512.png`, `GET /addon-background.png`, `GET /robots.txt`, `GET /sitemap.xml` & `GET /llms.txt` — Branding, SEO & AEO machine-readable endpoints
- `GET /api/health`, `GET /api/summary`, `GET /api/collection` — Structured JSON endpoints (`ETag` / `304 Not Modified` on `/api/summary` and `/api/collection`, `private, max-age=300` on collection)
