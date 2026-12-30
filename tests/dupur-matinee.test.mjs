import assert from "node:assert/strict";
import test from "node:test";
import { CANDIDATE_FILMS } from "../src/data/candidates.ts";
import { RulebookEngine } from "../src/rules/engine.ts";
import { isHitOrGoldenTier, IstDailyAntiRepeatShuffler } from "../src/catalog/shuffler.ts";
import { SINGLE_CATALOG_ID } from "../src/catalog/catalogs.ts";
import { PosterService } from "../src/artwork/posterService.ts";
import { ArchiveService } from "../src/services/ArchiveService.ts";
import { handleWorkerRequest } from "../src/worker/index.ts";
import {
  deriveSecurityKeys,
  INSTALL_LIFETIME_SECONDS,
  mintInstallToken,
  verifyInstallToken,
} from "../src/security/installToken.ts";

const TEST_SETUP_KEY = "11".repeat(32); // 64-hex test-only fixture key
const ALLOW_ALL_LIMIT = { limit: async () => ({ success: true }) };

test("RulebookEngine v2.3 enforces >= 2000 non-Ray cutoff while allowing Satyajit Ray pre-2000 and selective post-2018 detectives", () => {
  const engine = new RulebookEngine();
  const out = engine.evaluate(CANDIDATE_FILMS);

  assert.equal(out.rulebook.version, "2.3.0");
  assert.equal(out.rulebook.inclusionScoreThreshold, 65);
  assert.equal(out.totalCandidatesEvaluated, 163);
  assert.equal(out.allConsidered.length, 163);
  assert.equal(out.includedFilms.length, 138);
  assert.equal(out.excludedFilms.length, 25);

  // Strictly no non-Satyajit Ray film before 2000 may enter the included canon
  for (const film of out.includedFilms) {
    if (film.candidate.year < 2000) {
      assert.equal(
        film.candidate.director,
        "Satyajit Ray",
        `Non-Ray pre-2000 film leaked into canon: ${film.candidate.title} (${film.candidate.year})`,
      );
    }
  }

  const rayIncluded = out.includedFilms.filter((f) => f.segment === "ray-classics");
  const detectiveIncluded = out.includedFilms.filter((f) => f.segment === "detective");
  const kakababuIncluded = detectiveIncluded.filter((f) => f.candidate.franchise === "Kakababu");
  const ekenIncluded = detectiveIncluded.filter((f) => f.candidate.franchise === "Eken Babu");

  assert.equal(rayIncluded.length, 6);
  assert.equal(detectiveIncluded.length, 28);
  assert.equal(kakababuIncluded.length, 5);
  assert.equal(ekenIncluded.length, 4);

  const includedByTitle = new Map(out.includedFilms.map((f) => [f.candidate.title, f]));
  assert.equal(includedByTitle.get("Parineeta")?.segment, "late");
  assert.equal(includedByTitle.get("Gotro")?.segment, "late");
  assert.equal(includedByTitle.get("Shontaan")?.segment, "late");
  assert.equal(includedByTitle.get("Prem Amar")?.segment, "golden");
  assert.equal(includedByTitle.get("Abhimaan")?.segment, "late");
  assert.equal(includedByTitle.get("Dwitiyo Purush")?.segment, "late");
  assert.equal(includedByTitle.get("Dawshom Awbotaar")?.segment, "late");
  assert.equal(includedByTitle.get("Raktabeej")?.segment, "late");
  assert.equal(includedByTitle.get("Raktabeej 2")?.segment, "late");
  assert.equal(includedByTitle.get("Charulata")?.segment, "ray-classics");
  assert.equal(includedByTitle.get("One")?.segment, "late");
  assert.equal(includedByTitle.get("Haami")?.featured, true);
  assert.equal(includedByTitle.get("Game")?.segment, "late"); // Included under >= 65.0 threshold

  const excludedByTitle = new Map(out.excludedFilms.map((e) => [e.candidate.title, e]));
  assert.equal(excludedByTitle.get("Sabuj Dwiper Raja")?.reasonCode, "pre_2000_non_ray_cutoff");
  assert.equal(excludedByTitle.get("Kakababu Here Gelen?")?.reasonCode, "pre_2000_non_ray_cutoff");
  assert.equal(excludedByTitle.get("Sasurbari Zindabad")?.reasonCode, "pre_2002_cutoff");
  assert.equal(excludedByTitle.get("Tonic")?.reasonCode, "post_2018_cutoff");
  assert.equal(excludedByTitle.get("Priyotoma")?.reasonCode, "non_wb_industry");
  assert.equal(excludedByTitle.get("Chokher Bali")?.reasonCode, "outside_track_scope");
  assert.equal(excludedByTitle.get("Refugee")?.reasonCode, "score_below_inclusion_threshold");
  assert.equal(excludedByTitle.get("Haripada Bandwala")?.reasonCode, "score_below_inclusion_threshold");
  assert.equal(excludedByTitle.get("Amanush 2")?.reasonCode, "score_below_inclusion_threshold");
  assert.equal(excludedByTitle.get("The Hero")?.reasonCode, "ray_top_6_cap_exceeded");
});

test("SegmentBalancedFeaturedSelector enforces threshold, multi-pillar balance, and segment cap", () => {
  const engine = new RulebookEngine();
  const out = engine.evaluate(CANDIDATE_FILMS);
  const featured = out.includedFilms.filter((f) => f.featured);

  assert.ok(featured.length > 0 && featured.length <= 20);
  for (const film of featured) {
    assert.ok(film.totalScore >= out.rulebook.featuredScoreThreshold);
    const boxOffice = film.pillars.find((p) => p.pillarId === "P1")?.earnedPoints ?? 0;
    assert.ok(boxOffice >= out.rulebook.featuredMinCommercialPoints);
    const halfPillars = film.pillars.filter((p) => p.earnedPoints >= p.maxPoints * 0.5).length;
    assert.ok(halfPillars >= out.rulebook.featuredMinPillarsAtHalf);
  }
  for (const seg of out.segmentBalances) {
    assert.ok(seg.featuredCount <= out.rulebook.featuredPerSegmentCap);
  }
});

test("IstDailyAntiRepeatShuffler produces exact 70% Hit/Golden and 30% Other home-row cadence and rotates daily", () => {
  const engine = new RulebookEngine();
  const { includedFilms } = engine.evaluate(CANDIDATE_FILMS);
  const shuffler = new IstDailyAntiRepeatShuffler();

  const day1A = shuffler.shuffleForDay(includedFilms, SINGLE_CATALOG_ID, "2026-12-26");
  const day1B = shuffler.shuffleForDay(includedFilms, SINGLE_CATALOG_ID, "2026-12-26");
  const day2 = shuffler.shuffleForDay(includedFilms, SINGLE_CATALOG_ID, "2026-12-27");

  assert.deepEqual(
    day1A.map((f) => f.candidate.slug),
    day1B.map((f) => f.candidate.slug),
  );
  assert.equal(day1A.length, day2.length);

  // Page 1 (21 home cards): closest 70/30 integer split (15 Hit/Golden + 6 Other), and 30-card cycle = exact 21 + 9
  const page1 = day1A.slice(0, 21);
  assert.equal(page1.filter(isHitOrGoldenTier).length, 15);
  assert.equal(page1.length - page1.filter(isHitOrGoldenTier).length, 6);

  const cycle30 = day1A.slice(0, 30);
  assert.equal(cycle30.filter(isHitOrGoldenTier).length, 21);
  assert.equal(cycle30.length - cycle30.filter(isHitOrGoldenTier).length, 9);

  for (const lead of day1A.slice(0, 6)) {
    assert.ok(lead.headliner, `Expected headliner in opening 6 anchor cards, got ${lead.candidate.title}`);
  }

  // Opening hit leads must rotate between consecutive IST days
  const day1TopHits = new Set(day1A.filter(isHitOrGoldenTier).slice(0, 6).map((f) => f.candidate.slug));
  const day2TopHits = day2.filter(isHitOrGoldenTier).slice(0, 6).map((f) => f.candidate.slug);
  for (const slug of day2TopHits) {
    assert.ok(!day1TopHits.has(slug), `Day 2 top hit ${slug} repeated Day 1 top-6 hits`);
  }

  // Full-canon 14-day cycle coverage: zero included titles have 0 Page-1 appearances,
  // zero duplicate slugs within any day, and non-Headliners weave forward naturally.
  const seenOnPage1 = new Set();
  let nonHeadlinersForward = 0;
  let headlinersBackward = 0;
  const baseMs = Date.parse("2026-12-26T00:00:00Z");
  for (let d = 0; d < 14; d++) {
    const ist = new Date(baseMs + d * 86_400_000).toISOString().slice(0, 10);
    const ordered = shuffler.shuffleForDay(includedFilms, SINGLE_CATALOG_ID, ist);
    assert.equal(new Set(ordered.map((f) => f.candidate.slug)).size, includedFilms.length);
    const p1 = ordered.slice(0, 21);
    assert.equal(p1.filter(isHitOrGoldenTier).length, 15);
    for (const film of p1) seenOnPage1.add(film.candidate.slug);
    nonHeadlinersForward += p1.slice(6, 12).filter((f) => !f.headliner).length;
    headlinersBackward += p1.slice(12, 21).filter((f) => f.headliner).length;
  }
  assert.equal(seenOnPage1.size, includedFilms.length, "Every included film must appear on Page 1 within 14 days");
  assert.ok(nonHeadlinersForward > 0, "Expected non-Headliner gems to move forward into slots 7-12");
  assert.ok(headlinersBackward > 0, "Expected Headliners to also weave backward into slots 13-21");
});

test("Install tokens enforce HKDF-SHA-256 + AES-256-GCM 1-year validity, reject tampering and post-1-year expiry", async () => {
  const keys = await deriveSecurityKeys(TEST_SETUP_KEY);
  assert.ok(keys);

  const nowMs = Date.UTC(2026, 11, 26, 17, 25, 0);
  const { token, install } = await mintInstallToken(keys, nowMs);
  assert.ok(token.startsWith("dm1."));
  assert.equal(install.expires - install.issuedAt, INSTALL_LIFETIME_SECONDS);

  const verifiedNow = await verifyInstallToken(token, keys, nowMs + 1_000);
  assert.ok(verifiedNow);
  assert.equal(verifiedNow.tenant, install.tenant);

  // Tampered token fails closed
  const tampered = token.slice(0, -1) + (token.endsWith("A") ? "B" : "A");
  assert.equal(await verifyInstallToken(tampered, keys, nowMs + 1_000), undefined);

  // Token past 1-year expiry fails closed
  const afterOneYearMs = nowMs + (INSTALL_LIFETIME_SECONDS + 5) * 1000;
  assert.equal(await verifyInstallToken(token, keys, afterOneYearMs), undefined);
});

test("PosterService allowlists canon IDs, blocks SVG/placeholders, respects private cache control, and never leaks keys", async () => {
  const archive = new ArchiveService();
  const sathi = archive.findCanonFilmById("tt1390851");
  assert.ok(sathi);

  let capturedUpstreamUrl = "";
  const validWebp = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00,
    0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
  ]);
  const service = new PosterService({
    fetchFn: async (url) => {
      capturedUpstreamUrl = url.href;
      return new Response(validWebp, { status: 200, headers: { "content-type": "image/webp" } });
    },
  });

  const missRes = await service.servePoster(
    new Request("https://dupur.example/poster/tt99999999"),
    archive.findCanonFilmById("tt99999999"),
    { tmdbApiKey: "secret_tmdb_123", mdblistApiKey: "secret_mdb_456" },
  );
  assert.equal(missRes.status, 404);
  assert.equal(capturedUpstreamUrl, "");

  const privateHitRes = await service.servePoster(
    new Request("https://dupur.example/dm1.token/poster/tt1390851"),
    sathi,
    { tmdbApiKey: "secret_tmdb_123", mdblistApiKey: "secret_mdb_456" },
    { isPrivateToken: true },
  );
  assert.equal(privateHitRes.status, 200);
  assert.equal(privateHitRes.headers.get("content-type"), "image/webp");
  assert.equal(privateHitRes.headers.get("cache-control"), "private, max-age=86400");
  assert.ok(capturedUpstreamUrl.includes("tmdb_key=secret_tmdb_123"));

  const svgService = new PosterService({
    fetchFn: async () => new Response("<svg></svg>", { status: 200, headers: { "content-type": "image/svg+xml" } }),
  });
  const fallbackRes = await svgService.servePoster(
    new Request("https://dupur.example/poster/tt1390851"),
    sathi,
    { tmdbApiKey: "secret_tmdb_123", mdblistApiKey: "secret_mdb_456" },
  );
  assert.equal(fallbackRes.status, 302);
  const location = fallbackRes.headers.get("location") ?? "";
  assert.ok(location.startsWith("https://image.tmdb.org/t/p/w500/"));
  assert.ok(!location.includes("secret_tmdb_123"));
});

test("Worker enforces UnifiedMeta token security, 1-year minting, signed posters, and serves single catalog + summary", async () => {
  const testEnv = {
    PUBLIC_SETUP_KEY: TEST_SETUP_KEY,
    INSTALL_TOKEN: "StaticOperatorTokenWithAtLeast43CharactersSafeForSha256_001",
    PUBLIC_SETUP_LIMIT: ALLOW_ALL_LIMIT,
    PUBLIC_INSTALL_LIMIT: ALLOW_ALL_LIMIT,
    PUBLIC_POSTER_LIMIT: ALLOW_ALL_LIMIT,
  };

  // Bare anonymous Stremio routes & unsigned posters fail closed
  const bareManifestRes = await handleWorkerRequest(new Request("https://dupur.example/manifest.json"), testEnv);
  assert.equal(bareManifestRes.status, 404);
  assert.equal(bareManifestRes.headers.get("cache-control"), "private, no-store");

  const unsignedPosterRes = await handleWorkerRequest(new Request("https://dupur.example/poster/tt1390851"), testEnv);
  assert.equal(unsignedPosterRes.status, 403);

  // Cross-origin POST /api/install rejected
  const badOriginRes = await handleWorkerRequest(
    new Request("https://dupur.example/api/install", {
      method: "POST",
      headers: { origin: "https://evil.example" },
    }),
    testEnv,
  );
  assert.equal(badOriginRes.status, 403);

  // Same-origin POST /api/install mints 1-year encrypted dm1. URL
  const mintRes = await handleWorkerRequest(
    new Request("https://dupur.example/api/install", {
      method: "POST",
      headers: { origin: "https://dupur.example" },
    }),
    testEnv,
  );
  assert.equal(mintRes.status, 201);
  assert.equal(mintRes.headers.get("cache-control"), "private, no-store");
  const mintJson = await mintRes.json();
  assert.match(mintJson.manifestPath, /^\/dm1\.[A-Za-z0-9_-]+\/manifest\.json$/);
  assert.equal(mintJson.lifetimeSeconds, INSTALL_LIFETIME_SECONDS);
  assert.ok(typeof mintJson.istExpiresAt === "string" && mintJson.istExpiresAt.endsWith("IST"));

  const token = mintJson.manifestPath.split("/")[1];

  // Tokenized manifest, catalog, genre filtering, and meta
  const manifestRes = await handleWorkerRequest(new Request(`https://dupur.example/${token}/manifest.json`), testEnv);
  assert.equal(manifestRes.status, 200);
  assert.equal(manifestRes.headers.get("cache-control"), "private, no-store");
  const manifest = await manifestRes.json();
  assert.equal(manifest.id, "com.dupurmatinee.tollywood");
  assert.equal(manifest.version, "2.3.0");
  assert.equal(manifest.logo, "https://dupur.example/icon-512.png");
  assert.equal(manifest.background, "https://dupur.example/addon-background.png");
  assert.equal(manifest.catalogs.length, 1);
  assert.equal(manifest.catalogs[0].id, SINGLE_CATALOG_ID);
  assert.equal(manifest.catalogs[0].name, "Dupur Bengali");

  const catRes = await handleWorkerRequest(
    new Request(`https://dupur.example/${token}/catalog/movie/dupur.catalog.json`),
    testEnv,
  );
  assert.equal(catRes.status, 200);
  assert.equal(catRes.headers.get("cache-control"), "private, no-store");
  const catJson = await catRes.json();
  assert.equal(catJson.metas.length, 21);
  assert.ok(catJson.metas[0].poster.startsWith(`https://dupur.example/${token}/poster/`));
  assert.ok(!JSON.stringify(catJson).includes("tmdb_key"));

  const rayCatRes = await handleWorkerRequest(
    new Request(`https://dupur.example/${token}/catalog/movie/dupur.catalog/genre=Satyajit%20Ray%20Classics.json`),
    testEnv,
  );
  assert.equal(rayCatRes.status, 200);
  const rayCat = await rayCatRes.json();
  assert.equal(rayCat.metas.length, 6);

  const metaRes = await handleWorkerRequest(
    new Request(`https://dupur.example/${token}/meta/movie/tt0048473.json`),
    testEnv,
  );
  assert.equal(metaRes.status, 200);
  const metaJson = await metaRes.json();
  assert.equal(metaJson.meta.name, "Pather Panchali");

  // AIOMetadata / custom-importer compatibility: benign query cache-busters & query-string extras work cleanly
  const aioManifestRes = await handleWorkerRequest(
    new Request(`https://dupur.example/${token}/manifest.json?v=aiometa`),
    testEnv,
  );
  assert.equal(aioManifestRes.status, 200);
  const aioQueryCatRes = await handleWorkerRequest(
    new Request(`https://dupur.example/${token}/catalog/movie/dupur.catalog.json?genre=Satyajit%20Ray%20Classics&skip=1`),
    testEnv,
  );
  assert.equal(aioQueryCatRes.status, 200);
  const aioQueryCat = await aioQueryCatRes.json();
  assert.equal(aioQueryCat.metas.length, 5);
  assert.ok(aioQueryCat.metas.every((m) => m.id.startsWith("tt")));

  // Static timing-safe INSTALL_TOKEN works too
  const staticManifestRes = await handleWorkerRequest(
    new Request(`https://dupur.example/${testEnv.INSTALL_TOKEN}/manifest.json`),
    testEnv,
  );
  assert.equal(staticManifestRes.status, 200);

  // Tampered token fails closed
  const badTokenRes = await handleWorkerRequest(
    new Request("https://dupur.example/dm1.invalidtokenvalue00000000000000000000000000000/manifest.json"),
    testEnv,
  );
  assert.equal(badTokenRes.status, 404);

  // /api/collection emits all 138 films with unique dailyRank 1..138, HMAC poster URLs, and 304 ETag
  const colRes = await handleWorkerRequest(new Request("https://dupur.example/api/collection"), testEnv);
  assert.equal(colRes.status, 200);
  const colJson = await colRes.json();
  assert.equal(colJson.totalIncluded, 138);
  assert.equal(colJson.films.length, 138);
  assert.equal(new Set(colJson.films.map((f) => f.dailyRank)).size, 138);
  assert.match(colJson.films[0].posterUrl, /^\/poster\/.+\?exp=\d+&sig=[A-Za-z0-9_-]+$/);

  const colEtag = colRes.headers.get("etag");
  assert.ok(colEtag);
  const col304Res = await handleWorkerRequest(
    new Request("https://dupur.example/api/collection", { headers: { "if-none-match": colEtag } }),
    testEnv,
  );
  assert.equal(col304Res.status, 304);

  const sumRes = await handleWorkerRequest(new Request("https://dupur.example/api/summary"), testEnv);
  assert.equal(sumRes.status, 200);
  const sumJson = await sumRes.json();
  assert.equal(sumJson.totalCandidatesEvaluated, 163);
  assert.equal(sumJson.includedCount, 138);
  assert.equal(sumJson.excludedCount, 25);
  assert.equal(sumJson.allConsidered.length, 163);
  assert.equal(sumJson.homeRowSnapshot.pageSizeAnalyzed, 21);
  assert.equal(sumJson.homeRowSnapshot.topPreviewTitles.length, 21);
  assert.equal(sumJson.homeRowSnapshot.hitGoldenCountInPage, 15);
  assert.equal(sumJson.homeRowSnapshot.otherCountInPage, 6);
  assert.ok(sumJson.verificationSummary.includes("163 Considered -> 138 Included"));

  const sumEtag = sumRes.headers.get("etag");
  assert.ok(sumEtag);
  const sum304Res = await handleWorkerRequest(
    new Request("https://dupur.example/api/summary", { headers: { "if-none-match": sumEtag } }),
    testEnv,
  );
  assert.equal(sum304Res.status, 304);

  const headRes = await handleWorkerRequest(new Request("https://dupur.example/api/health", { method: "HEAD" }), testEnv);
  assert.equal(headRes.status, 200);
  assert.equal(await headRes.text(), "");
});

test("Film-to-film adaptation metadata distinguishes official vs reported adaptations and excludes literary/ambiguous entries", async () => {
  const bySlug = new Map(CANDIDATE_FILMS.map((c) => [c.slug, c]));
  for (const film of CANDIDATE_FILMS) {
    if (film.signals.remakeOf) {
      assert.ok(
        film.signals.adaptationType === "official" || film.signals.adaptationType === "reported",
        `Missing explicit adaptationType on ${film.slug}`,
      );
    } else {
      assert.equal(film.signals.adaptationType, undefined, `Unexpected adaptationType without remakeOf on ${film.slug}`);
    }
  }

  assert.equal(bySlug.get("one-2017")?.signals.remakeOf, "Thani Oruvan (2015)");
  assert.equal(bySlug.get("one-2017")?.signals.adaptationType, "official");
  assert.equal(bySlug.get("sultan-the-saviour-2018")?.signals.remakeOf, "Vedalam (2015)");
  assert.equal(bySlug.get("shatru-2011")?.signals.remakeOf, "Singam (2010)");
  assert.equal(bySlug.get("paran-jai-jaliya-re-2009")?.signals.adaptationType, "reported");
  assert.equal(bySlug.get("khokababu-2012")?.signals.adaptationType, "reported");
  assert.equal(bySlug.get("mon-mane-na-2008")?.signals.adaptationType, "reported");

  // Literary classics and loose/ambiguous inspirations must remain untagged
  assert.equal(bySlug.get("pather-panchali-1955")?.signals.remakeOf, undefined);
  assert.equal(bySlug.get("mountains-of-the-moon-2013")?.signals.remakeOf, undefined);
  assert.equal(bySlug.get("mla-fatakesto-2006")?.signals.remakeOf, undefined);

  const testEnv = { PUBLIC_SETUP_KEY: TEST_SETUP_KEY, PUBLIC_SETUP_LIMIT: ALLOW_ALL_LIMIT };
  const colRes = await handleWorkerRequest(new Request("https://dupur.example/api/collection"), testEnv);
  const colJson = await colRes.json();
  const includedAdaptations = colJson.films.filter((f) => f.remakeOf);
  assert.equal(includedAdaptations.length, 61);
  assert.equal(includedAdaptations.filter((f) => f.adaptationType === "official").length, 58);
  assert.equal(includedAdaptations.filter((f) => f.adaptationType === "reported").length, 3);
});

test("Error pages return theme-matched multi-line HTML for browsers (404 & 501) and JSON for addon clients", async () => {
  const testEnv = {
    PUBLIC_SETUP_KEY: TEST_SETUP_KEY,
    PUBLIC_SETUP_LIMIT: ALLOW_ALL_LIMIT,
    PUBLIC_INSTALL_LIMIT: ALLOW_ALL_LIMIT,
    PUBLIC_POSTER_LIMIT: ALLOW_ALL_LIMIT,
  };

  const keys = await deriveSecurityKeys(TEST_SETUP_KEY);
  assert.ok(keys);
  const { token } = await mintInstallToken(keys);

  const html404Res = await handleWorkerRequest(
    new Request("https://dupur.example/non-existent-route", { headers: { accept: "text/html" } }),
    testEnv,
  );
  assert.equal(html404Res.status, 404);
  const html404 = await html404Res.text();
  assert.ok(html404.includes("404 • Not Found"));
  assert.ok(html404.includes("footer-stack"));
  assert.ok(html404.includes("Torbox Library Sync"));

  const html501Res = await handleWorkerRequest(
    new Request(`https://dupur.example/${token}/stream/movie/tt1390851`, { headers: { accept: "text/html" } }),
    testEnv,
  );
  assert.equal(html501Res.status, 501);
  const html501 = await html501Res.text();
  assert.ok(html501.includes("501 • Not Implemented"));
  assert.ok(html501.includes("UnifiedMeta"));

  const json501Res = await handleWorkerRequest(
    new Request(`https://dupur.example/${token}/stream/movie/tt1390851.json`, { headers: { accept: "application/json" } }),
    testEnv,
  );
  assert.equal(json501Res.status, 501);
  const json501 = await json501Res.json();
  assert.equal(json501.error, "not_implemented");
});
