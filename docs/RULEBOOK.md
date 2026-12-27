# Dupur Matinee Rulebook (`v2.3.0`)

## 1. Archive Tracks (`163` Considered -> `138` Included)

1. **Peak Commercial Tollywood (`2002–2018` + selective post-2018 standouts):** West Bengal (`bn`) commercial masala & mainstream crossovers from *Sathi* (2002) through 2018 (`Foundation 2002–2006`, `Golden Peak 2007–2013`, `Late Wave 2014–2018`), plus worthy selective post-2018 releases (`Parineeta`, `Gotro`, `Dwitiyo Purush`, `Dawshom Awbotaar`, `Raktabeej`, `Shontaan`, `Raktabeej 2`).
2. **Bengali Detective & Mystery (`>= 2000`, Satyajit Ray Feluda + Kakababu & Eken Babu Series):** Theatrical Bengali sleuth cinema strictly from `>= 2000` (Byomkesh Bakshi, Shabor, Sonada, post-2000 Feluda, all `>= 2000` Kakababu entries extending selectively beyond 2018 through *Vijaynagar'er Hirey* 2026, and all `4` Eken Babu films 2022–2026), plus Satyajit Ray's pre-2000 Feluda classics (`1974`, `1979`). Nothing non-Satyajit Ray before `2000` is eligible.
3. **Satyajit Ray Masterworks (Deterministic Top 6 Cap):** Non-detective Satyajit Ray classics (`1950–1992`) scored on the same 100-point rubric and capped strictly at the **top 6** (`rayTopCap: 6`).

> Dupur Matinee acts strictly as a rule-based catalog provider and never gatekeeps search—titles outside this canon can be searched directly in Stremio, Nuvio, AIOMetadata, or UnifiedMeta.

> **Adaptation Tag Policy & Disclaimer:** `remakeOf` + `adaptationType` (`"official"` vs `"reported"`) track strictly confirmed film-to-film adaptations from other language industries—never literary/novel adaptations, originals, or loosely inspired titles. `"official"` reflects credited or licensed remake rights; `"reported"` indicates publicly documented film-database similarities without verified licensing or legal assertions.

> **Public Data & Non-Ownership Disclaimer:** All film metadata, titles, verdicts, soundtrack counts, audience ratings, IDs, artwork, and adaptation records are compiled solely from publicly available third-party sources (TMDB, IMDb, Letterboxd, Wikipedia, official music labels, and PostersPlus) and are not owned, created, hosted, or claimed by the developer (`Biraj Sarkar` / `@Biraj2004`).

## 2. Hard Eligibility Gates (`G1–G5`)

| Gate | Rule | Reason Codes on Fail |
|---|---|---|
| `G1` | Original Bengali (`bn`) West Bengal (`Tollywood-WB`) production, plus explicitly approved Kolkata-linked Indo-Bangladesh co-productions (*Shikari*, *Nabab*, *Moner Manush*, *Badsha - the Don*, *Sultan: The Saviour*, *Aami Shudhu Cheyechhi Tomay*, *Romeo Vs Juliet*, *Aashiqui - True Love*) | `non_bengali_language`, `non_wb_industry` |
| `G2` | Strict `>= 2000` non-Ray floor (`2002–2018` commercial, `>= 2000` Kakababu/Eken Babu beyond 2018; pre-2000 Ray only) | `pre_2000_non_ray_cutoff`, `pre_2002_cutoff`, `post_2018_cutoff`, `outside_ray_filmography` |
| `G3` | Theatrical feature (`runtime >= 90 min`) | `non_theatrical_release`, `runtime_below_threshold` |
| `G4` | Belongs to Commercial, Detective, or Satyajit Ray Masterworks track | `outside_track_scope` |
| `G5` | Verified TMDB ID, IMDb `tt` ID, and `>= 2` public sources | `missing_tmdb_id`, `missing_imdb_id`, `insufficient_sources` |

## 3. 100-Point Scoring Rubric (`P1–P4`)

Inclusion requires **`Dupur Score >= 65.0`** ([`src/rules/pillars.ts`](../src/rules/pillars.ts)):

1. **`P1` Theatrical Commercial Verdict (`30 pts`):** `All-Time Blockbuster=30`, `Blockbuster=28`, `Super Hit=24`, `Hit=18`, `Semi-Hit=12`, `Average=6`, `Flop=0`.
2. **`P2` Music & Soundtrack Longevity (`25 pts`):** Log10-scaled official label YouTube reach normalized against `25M`.
3. **`P3` Audience Reach & Re-evaluation (`25 pts`):** IMDb vote volume (`12 pts` log10 to `4,000`), Letterboxd watches (`8 pts` log10 to `2,500`), and normalized blended score (`5 pts`).
4. **`P4` Rerun & Archival Footprint (`20 pts`):** Official TV/OTT catalog presence (`8`), Wikipedia record (`6`), and documented era milestone (`6`).

## 4. Featured Icons, Top-6 Ray Cap & 70/30 Tiered Home-Row Shuffle

- **Featured (`src/rules/featured.ts`):** `totalScore >= 82.0`, `>= 3/4` pillars `>= 50%`, `P1 >= 18`, max `4` per segment.
- **70/30 Tiered Daily Shuffle (`src/catalog/shuffler.ts`):** Single Stremio/Nuvio catalog (`dupur.catalog`) composes every 10-card home cycle with **70% Hit / Golden Hit titles** (`7` per `10`: `golden` peak or `All-Time Blockbuster` / `Blockbuster` / `Super Hit`) and **30% Detective, Satyajit Ray & Other canon** (`3` per `10`, yielding **`15` Hit/Golden + `6` Other across each `21`-card home page**). Continuous **Epoch Deck Rotation** keeps the opening 6 anchor slots in the Headliner tier while weaving remaining Headliners and rotating canon across slots `7–21` so **100% of all `138` included titles appear on Page 1 within every 14-day IST cycle** (`0` titles missed).

## 5. Runtime Performance, Links & Ecosystem Composition

- **Sub-Millisecond Addon CPU:** Isolate-level `KEY_CACHE` HKDF memoization (`src/security/installToken.ts`), `O(1)` daily catalog memoization (`src/catalog/catalogs.ts`), and origin-cached manifests keep addon endpoints under `0.5 ms` p95 Worker CPU.
- **Controlled Network & Poster Delivery:** Web archive renders `24` cards upfront with debounced search (`160 ms`), `localStorage` 1-year token reuse, `sessionStorage` + `304 Not Modified` ETag caching, `6h` aligned poster HMAC windows, `2.8 s` PostersPlus failover, and `caches.default` (`24h + 7d SWR`).
- **1-Year Public Links vs. Operator Mode:** Web-minted `dm1.` tokens enforce a `365`-day (`31,536,000` s) expiry sealed with HKDF-SHA-256 + AES-256-GCM. When needed for personal non-expiring use, an optional static `INSTALL_TOKEN` secret (`43–128` chars) works without expiration unless rotated.
- **Single-Addon Bundling:** Import your manifest URL into [MidnightIgnite AIOMetadata](https://aiometadatafortheweebs.midnightignite.me/configure/) under Custom Catalogs (Primary & Backup) and merge everything inside [UnifiedMeta](https://uni-metadata-sync.newkid.workers.dev/) as one Stremio/Nuvio addon.
