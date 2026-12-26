# Security Policy

## Architectural Security Controls

Dupur Matinee runs on Cloudflare Workers Free with zero database and strict separation between public catalog payloads and upstream credentials:

1. **Stateless 1-Year Encrypted Install URLs (`src/security/installToken.ts`):** Following UnifiedMeta's architecture, `POST /api/install` enforces same-origin validation and `PUBLIC_SETUP_LIMIT` rate limiting before minting a stateless `dm1.` token sealed via **HKDF-SHA-256 + AES-256-GCM** with a strict **1-year (`31,536,000 s`)** expiration (`404 {}` fail-closed on bare `/manifest.json`, expired, or tampered tokens, plus optional constant-time `SHA-256` `INSTALL_TOKEN` operator support). Tokenized responses emit `Cache-Control: private, no-store` so personal URLs never enter shared CDN caches.
2. **Zero Client-Side Credential Exposure:** `PUBLIC_SETUP_KEY`, `INSTALL_TOKEN`, `TMDB_API_KEY`, and `MDBLIST_API_KEY` are read exclusively inside the Worker runtime from `.dev.vars` (gitignored locally) or Cloudflare Worker Secrets and scrubbed by `sanitizeSecretString`.
3. **Signed & Allowlisted Poster Proxy (`src/artwork/posterService.ts`):** Web poster URLs carry 6-hour aligned, domain-separated HMAC-SHA-256 signatures (`?exp=...&sig=...`), while addon poster fetches require a valid 1-year `dm1.` token. `/poster/:id` accepts only movie IDs present in `RulebookEngine`'s verified canon (`404`/`403` otherwise), enforces `redirect: "manual"`, a `2.8 s` fast-failover timeout, a `4 MiB` byte cap, strict raster magic-byte validation (`image/webp`, `image/jpeg`, `image/png`, `image/avif`; SVG rejected), SHA-256 `"Unknown Title"` placeholder rejection, Cloudflare Edge Cache (`caches.default`) keyed cleanly without leaking tenant tokens, and `PUBLIC_POSTER_LIMIT` + `PUBLIC_INSTALL_LIMIT` rate limiting.
4. **Strict Content Security Policy (`public/_headers`):** Locks scripts and styles to `'self'`, disables framing (`frame-ancestors 'none'`, `X-Frame-Options: DENY`), enforces `Referrer-Policy: no-referrer`, and prevents MIME sniffing (`X-Content-Type-Options: nosniff`).
5. **Disabled Worker Telemetry:** `observability: { enabled: false }` in [`cloudflare.config.ts`](cloudflare.config.ts) ensures tokenized install paths and upstream parameters are never retained in Worker logs.

## Reporting a Vulnerability

Do not open public issues with live secrets or exploit details. Contact **Biraj Sarkar** (`@Biraj2004`) privately via GitHub Security Advisories.
