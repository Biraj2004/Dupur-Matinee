# Credits & Attributions

## Author & Maintainer

- **Biraj Sarkar** — Architecture, rulebook engineering, frontend design, and Cloudflare Workers runtime ([iambiraj.vercel.app](https://iambiraj.vercel.app) · [@Biraj2004](https://github.com/Biraj2004))

## Public Data Sources

- **The Movie Database (TMDB):** Canonical movie IDs, release dates, runtimes, credits, and native poster fallback (`image.tmdb.org`). This project uses TMDB data and is not endorsed or certified by TMDB.
- **IMDb & Letterboxd (via MDBList metadata snapshots):** Public vote counts, ratings, and member watch metrics used for normalized audience traction scoring.
- **Wikipedia:** Annual Bengali film lists (`2000–2026`) and documented theatrical box-office verdicts.
- **Official Bengali Music Label Archives:** SVF Music, Surinder Films, Eskay Movies, Grassroot Entertainment, Windows Production, Dev Entertainment Ventures, Jaaz Multimedia, and Saregama Bengali.

## Upstream & Companion Projects

- [UmbraProjects/PostersPlus](https://github.com/UmbraProjects/PostersPlus) — Artwork enhancement service used behind Dupur Matinee's secured `/poster/:id` proxy.
- [Stremio/stremio-addon-sdk](https://github.com/Stremio/stremio-addon-sdk) — Addon manifest, catalog, and meta response contract.
- [NuvioMedia/NuvioMobile](https://github.com/NuvioMedia/NuvioMobile) — Compatible media client target.
- [Biraj2004/UNI-Metadata-Sync](https://github.com/Biraj2004/UNI-Metadata-Sync) ([uni-metadata-sync.newkid.workers.dev](https://uni-metadata-sync.newkid.workers.dev/)) — Companion Cloudflare Workers Free AIOMetadata + AniSync gateway; import Dupur Matinee into AIOMetadata to bundle it with all other catalogs inside one UnifiedMeta addon.
- [Biraj2004/torbox-library-sync-addon](https://github.com/Biraj2004/torbox-library-sync-addon) ([torbox-library-sync-addon.vercel.app](https://torbox-library-sync-addon.vercel.app/)) — Personal TorBox Torrent / WebDL / Usenet cloud stream resolver pairing seamlessly with Dupur Matinee titles.
- [Biraj2004/nuvio-web-enhanced](https://github.com/Biraj2004/nuvio-web-enhanced) ([Live](https://nuvio-web-enhanced-rho.vercel.app/)) & [Biraj2004/nuvio-google-search](https://github.com/Biraj2004/nuvio-google-search) — Companion Nuvio Web client and search-to-Nuvio browser extension.
