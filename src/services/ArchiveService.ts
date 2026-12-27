import type { DailyRunReport, EvaluatedFilm } from "../domain/types.ts";
import { CANDIDATE_FILMS } from "../data/candidates.ts";
import { RulebookEngine, type RuleEvaluationOutput } from "../rules/engine.ts";
import {
  CatalogRegistry,
  SINGLE_CATALOG_ID,
  WEBSITE_SHOWCASE_ROWS,
} from "../catalog/catalogs.ts";
import {
  StremioProtocolHandler,
  type StremioManifest,
  type StremioMetaDetail,
  type StremioMetaPreview,
} from "../stremio/protocol.ts";

import { signPosterId } from "../security/installToken.ts";

/**
 * Facade coordinating deterministic rule evaluation, single-catalog IST daily shuffling,
 * Stremio/Nuvio protocol serialization, and web collection payloads.
 */
export class ArchiveService {
  private readonly evaluation: RuleEvaluationOutput;
  private readonly registry: CatalogRegistry;
  private readonly protocol: StremioProtocolHandler;
  private readonly canonById: ReadonlyMap<string, EvaluatedFilm>;
  private readonly manifestCache = new Map<string, StremioManifest>();
  private cachedCollectionKey = "";
  private cachedCollectionHmacKey: CryptoKey | undefined;
  private cachedCollectionPayload: Record<string, unknown> | undefined;

  constructor(options?: {
    engine?: RulebookEngine;
    registry?: CatalogRegistry;
    protocol?: StremioProtocolHandler;
  }) {
    const engine = options?.engine ?? new RulebookEngine();
    this.registry = options?.registry ?? new CatalogRegistry();
    this.protocol = options?.protocol ?? new StremioProtocolHandler();
    this.evaluation = engine.evaluate(CANDIDATE_FILMS);

    const byId = new Map<string, EvaluatedFilm>();
    for (const film of this.evaluation.includedFilms) {
      if (film.candidate.imdbId) {
        byId.set(film.candidate.imdbId, film);
      }
      if (film.candidate.tmdbId) {
        byId.set(`tmdb:${film.candidate.tmdbId}`, film);
      }
      byId.set(film.candidate.slug, film);
    }
    this.canonById = byId;
  }

  getEvaluation(): RuleEvaluationOutput {
    return this.evaluation;
  }

  findCanonFilmById(id: string): EvaluatedFilm | undefined {
    return this.canonById.get(id.trim());
  }

  getIstTiming(now: Date = new Date()): {
    readonly istDate: string;
    readonly istTimestamp: string;
    readonly secondsUntilMidnight: number;
  } {
    const shuffler = this.registry.getShuffler();
    const istDate = shuffler.getIstDateString(now);
    const istMs = now.getTime() + 330 * 60 * 1000;
    const istIso = new Date(istMs).toISOString().replace("T", " ").slice(0, 19);
    return {
      istDate,
      istTimestamp: `${istIso} IST`,
      secondsUntilMidnight: shuffler.getSecondsUntilIstMidnight(now),
    };
  }

  getManifest(selfOrigin: string): StremioManifest {
    const cached = this.manifestCache.get(selfOrigin);
    if (cached) return cached;
    const manifest = this.protocol.buildManifest(selfOrigin);
    if (this.manifestCache.size >= 8) this.manifestCache.clear();
    this.manifestCache.set(selfOrigin, manifest);
    return manifest;
  }

  getCatalogMetas(
    selfOrigin: string,
    catalogId: string,
    options?: { readonly genre?: string; readonly search?: string; readonly skip?: number; readonly posterBaseUrl?: string },
    now: Date = new Date(),
  ): { readonly metas: readonly StremioMetaPreview[]; readonly found: boolean } {
    if (catalogId !== SINGLE_CATALOG_ID) {
      return { metas: [], found: false };
    }
    const { istDate } = this.getIstTiming(now);
    const { items } = this.registry.getCatalogItems(this.evaluation.includedFilms, catalogId, istDate, {
      genre: options?.genre,
      search: options?.search,
      skip: options?.skip,
      limit: 21,
    });
    return {
      found: true,
      metas: items.map((film) => this.protocol.toMetaPreview(film, selfOrigin, options?.posterBaseUrl)),
    };
  }

  getMetaDetail(selfOrigin: string, rawId: string, posterBaseUrl?: string): StremioMetaDetail | undefined {
    const film = this.findCanonFilmById(rawId);
    if (!film) return undefined;
    return this.protocol.toMetaDetail(film, selfOrigin, posterBaseUrl);
  }

  getDailyRunReport(now: Date = new Date()): DailyRunReport {
    const { istDate, istTimestamp } = this.getIstTiming(now);
    const homeRowSnapshot = this.registry.buildHomeRowSnapshot(this.evaluation.includedFilms, istDate);
    const featuredCount = this.evaluation.includedFilms.filter((f) => f.featured).length;

    return {
      rulebook: this.evaluation.rulebook,
      istDate,
      istTimestamp,
      shuffleSeed: `dupur:${istDate}:mix-70-30-v2`,
      totalCandidatesEvaluated: this.evaluation.totalCandidatesEvaluated,
      gatePassedCount: this.evaluation.gatePassedCount,
      includedCount: this.evaluation.includedFilms.length,
      featuredCount,
      excludedCount: this.evaluation.excludedFilms.length,
      sourceTables: this.evaluation.sourceTables,
      segmentBalances: this.evaluation.segmentBalances,
      allConsidered: this.evaluation.allConsidered,
      includedFilms: this.evaluation.includedFilms,
      excludedFilms: this.evaluation.excludedFilms,
      homeRowSnapshot,
      verificationSummary:
        `Verified 100% of Canon & Tiered Home-Row Shuffle (${this.evaluation.totalCandidatesEvaluated} Considered -> ` +
        `${this.evaluation.includedFilms.length} Included / ${featuredCount} Featured / ` +
        `${this.evaluation.excludedFilms.length} Excluded / Seed ${istDate})`,
    };
  }

  async getCollectionPayload(
    options?: { readonly posterHmacKey?: CryptoKey; readonly now?: Date },
  ): Promise<Record<string, unknown>> {
    const now = options?.now ?? new Date();
    const { istDate, istTimestamp, secondsUntilMidnight } = this.getIstTiming(now);
    const dailyOrder = this.registry.getCatalogItems(
      this.evaluation.includedFilms,
      SINGLE_CATALOG_ID,
      istDate,
      { limit: Math.max(21, this.evaluation.includedFilms.length) },
    ).items;

    const dailyRankMap = new Map(dailyOrder.map((film, idx) => [film.candidate.slug, idx + 1]));
    const nowMs = now.getTime();
    // Bucket HMAC signing to 6-hour windows so browser poster cache hits cleanly across reloads.
    const posterWindowMs = Math.floor(nowMs / 21_600_000) * 21_600_000;
    const posterHmacKey = options?.posterHmacKey;
    const cacheKey = `${istDate}:${posterWindowMs}:${Boolean(posterHmacKey)}`;
    if (
      this.cachedCollectionPayload &&
      this.cachedCollectionKey === cacheKey &&
      this.cachedCollectionHmacKey === posterHmacKey
    ) {
      return {
        ...this.cachedCollectionPayload,
        istTimestamp,
        secondsUntilMidnight,
      };
    }

    const serializedFilms = await Promise.all(
      this.evaluation.includedFilms.map(async (film) => {
        const id = film.candidate.imdbId ?? `tmdb:${film.candidate.tmdbId}`;
        const tmdbFallbackUrl = film.candidate.posterPath
          ? `https://image.tmdb.org/t/p/w500${film.candidate.posterPath}`
          : null;
        let posterUrl = tmdbFallbackUrl ?? `/poster/${encodeURIComponent(id)}`;
        if (posterHmacKey) {
          const { exp, sig } = await signPosterId(posterHmacKey, id, posterWindowMs);
          posterUrl = `/poster/${encodeURIComponent(id)}?exp=${exp}&sig=${encodeURIComponent(sig)}`;
        }
        return {
          id,
          slug: film.candidate.slug,
          title: film.candidate.title,
          bengaliTitle: film.candidate.bengaliTitle ?? null,
          track: film.candidate.track,
          year: film.candidate.year,
          releaseDate: film.candidate.releaseDate,
          runtimeMinutes: film.candidate.runtimeMinutes,
          segment: film.segment,
          segmentLabel: film.segmentLabel,
          director: film.candidate.director,
          leadCast: film.candidate.leadCast,
          genres: film.candidate.genres,
          overview: film.candidate.overview,
          posterUrl,
          tmdbFallbackUrl,
          imdbRating: film.candidate.signals.imdbRating,
          imdbVotes: film.candidate.signals.imdbVotes,
          letterboxdRating: film.candidate.signals.letterboxdRating,
          letterboxdWatches: film.candidate.signals.letterboxdWatches,
          boxOfficeVerdict: film.candidate.signals.boxOfficeVerdict,
          soundtrackLabel: film.candidate.signals.soundtrackLabel,
          youtubeOfficialViews: film.candidate.signals.youtubeOfficialViews,
          remakeOf: film.candidate.signals.remakeOf ?? null,
          adaptationType: film.candidate.signals.remakeOf
            ? (film.candidate.signals.adaptationType ?? "reported")
            : null,
          milestoneNote: film.candidate.signals.milestoneNote ?? null,
          totalScore: film.totalScore,
          featured: film.featured,
          featuredReason: film.featuredReason,
          headliner: film.headliner,
          canonRank: film.canonRank,
          dailyRank: dailyRankMap.get(film.candidate.slug) ?? film.canonRank,
          pillars: film.pillars,
        };
      }),
    );

    const filmBySlug = new Map(serializedFilms.map((f) => [f.slug, f]));
    const showcaseRows = WEBSITE_SHOWCASE_ROWS.map((spec) => {
      if (spec.id === "front-row") {
        const frontRowItems = dailyOrder.slice(0, 21);
        return {
          id: spec.id,
          title: spec.title,
          subtitle: spec.subtitle,
          totalCount: frontRowItems.length,
          items: frontRowItems.map((f) => filmBySlug.get(f.candidate.slug)).filter(Boolean),
        };
      }
      const matched = this.evaluation.includedFilms.filter(spec.filter);
      const ordered = [...matched].sort(
        (a, b) => (dailyRankMap.get(a.candidate.slug) ?? 999) - (dailyRankMap.get(b.candidate.slug) ?? 999),
      );
      return {
        id: spec.id,
        title: spec.title,
        subtitle: spec.subtitle,
        totalCount: matched.length,
        items: ordered.slice(0, 21).map((f) => filmBySlug.get(f.candidate.slug)).filter(Boolean),
      };
    });

    const payload: Record<string, unknown> = {
      istDate,
      istTimestamp,
      secondsUntilMidnight,
      rulebookVersion: this.evaluation.rulebook.version,
      totalConsidered: this.evaluation.totalCandidatesEvaluated,
      totalIncluded: this.evaluation.includedFilms.length,
      totalFeatured: this.evaluation.includedFilms.filter((f) => f.featured).length,
      totalExcluded: this.evaluation.excludedFilms.length,
      showcaseRows,
      films: [...serializedFilms].sort((a, b) => a.dailyRank - b.dailyRank),
    };
    this.cachedCollectionKey = cacheKey;
    this.cachedCollectionHmacKey = posterHmacKey;
    this.cachedCollectionPayload = payload;
    return payload;
  }
}
