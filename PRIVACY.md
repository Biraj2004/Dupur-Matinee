# Privacy Policy

Dupur Matinee is a **zero-database, stateless** catalog and Stremio/Nuvio addon:

- **No User Accounts, Analytics, or Watch-History Tracking:** No cookies, analytics scripts, user profiles, or viewing logs exist on `/`, `/summary`, or addon endpoints.
- **Stateless 1-Year Encrypted Install Tokens (`dm1.`):** Addon installation links seal only a random tenant UUID and 365-day expiration timestamp using HKDF-SHA-256 + AES-256-GCM. Private tokenized responses enforce `Cache-Control: private, no-store` and disabled Worker logging (`observability: { enabled: false }`).
- **Edge Caching Without Token Leakage:** Cached poster responses in Cloudflare `caches.default` are keyed solely by canonical movie slug—never by user token or IP address.
