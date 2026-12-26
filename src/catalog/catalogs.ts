import type { EvaluatedFilm, ShuffledRowSnapshot } from "../domain/types.ts";
import { isHitOrGoldenTier, IstDailyAntiRepeatShuffler, type IShuffleStrategy } from "./shuffler.ts";

export const SINGLE_CATALOG_ID = "dupur.catalog";
export const SINGLE_CATALOG_NAME = "Dupur Matinee";

export interface WebsiteShowcaseRowSpec {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly filter: (film: EvaluatedFilm) => boolean;
}

/**
 * Maximum 5 curated rows displayed on the web collection showcase.
 */
export const WEBSITE_SHOWCASE_ROWS: readonly WebsiteShowcaseRowSpec[] = [
  {
    id: "front-row",
    title: "Today's Home-Screen Mix (70% Hits · 30% Sleuth & Ray)",
    subtitle: "Matches today's daily IST Stremio & Nuvio opening cards across Hit/Golden and Detective/Ray tiers",
    filter: () => true,
  },
  {
    id: "golden",
    title: "Golden Masala Peak (2007–2013)",
    subtitle: "Single-screen & afternoon TV juggernauts starring Dev, Jeet, and contemporaries",
    filter: (film) => film.segment === "golden",
  },
  {
    id: "detective",
    title: "Bengali Detective & Mystery",
    subtitle: "Feluda, Byomkesh Bakshi, complete Kakababu & Eken Babu franchises, Shabor, and Sonada",
    filter: (film) => film.segment === "detective",
  },
  {
    id: "ray-classics",
    title: "Satyajit Ray Classics (Top 5)",
    subtitle: "Highest-scoring Ray masterworks capped deterministically at 5 titles",
    filter: (film) => film.segment === "ray-classics",
  },
  {
    id: "foundation-late",
    title: "Foundation & Late Commercial Wave",
    subtitle: "From the 2002 Sathi reset (2002–2006) through the 2014–2018 final pre-OTT wave",
    filter: (film) => film.segment === "foundation" || film.segment === "late",
  },
];

/**
 * Manages single-catalog filtering, search, pagination, and daily IST 70/30 shuffle snapshots.
 */
export class CatalogRegistry {
  private readonly shuffler: IShuffleStrategy;
  private cachedDailyKey = "";
  private cachedDailyOrder: readonly EvaluatedFilm[] = [];

  constructor(shuffler: IShuffleStrategy = new IstDailyAntiRepeatShuffler()) {
    this.shuffler = shuffler;
  }

  getShuffler(): IShuffleStrategy {
    return this.shuffler;
  }

  getCatalogItems(
    films: readonly EvaluatedFilm[],
    catalogId: string,
    istDate: string,
    options?: { readonly genre?: string; readonly search?: string; readonly skip?: number; readonly limit?: number },
  ): { readonly items: readonly EvaluatedFilm[]; readonly total: number } {
    if (catalogId !== SINGLE_CATALOG_ID) {
      return { items: [], total: 0 };
    }

    let filtered = [...films];

    if (options?.search) {
      const q = options.search.trim().toLowerCase();
      if (q) {
        filtered = filtered.filter((f) => {
          const hay = [
            f.candidate.title,
            f.candidate.bengaliTitle ?? "",
            f.candidate.franchise ?? "",
            f.candidate.director,
            ...f.candidate.leadCast,
            ...f.candidate.genres,
            f.segmentLabel,
            String(f.candidate.year),
          ]
            .join(" ")
            .toLowerCase();
          return hay.includes(q);
        });
      }
    }

    const hasGenreFilter = Boolean(options?.genre && options.genre !== "All");
    if (hasGenreFilter && options?.genre) {
      const g = options.genre.trim().toLowerCase();
      if (g === "featured") {
        filtered = filtered.filter((f) => f.featured);
      } else {
        filtered = filtered.filter(
          (f) =>
            f.segmentLabel.toLowerCase() === g ||
            (f.candidate.franchise && f.candidate.franchise.toLowerCase() === g) ||
            f.candidate.genres.some((genre) => genre.toLowerCase() === g) ||
            f.candidate.leadCast.some((star) => star.toLowerCase() === g) ||
            f.candidate.director.toLowerCase() === g,
        );
      }
    }

    let ordered: readonly EvaluatedFilm[];
    if (options?.search) {
      ordered = [...filtered].sort((a, b) => a.canonRank - b.canonRank);
    } else if (!hasGenreFilter && films.length > 0) {
      const cacheKey = `${catalogId}:${istDate}:${films.length}`;
      if (this.cachedDailyKey === cacheKey && this.cachedDailyOrder.length === films.length) {
        ordered = this.cachedDailyOrder;
      } else {
        ordered = this.shuffler.shuffleForDay(films, catalogId, istDate, {
          antiRepeatTopCount: 6,
          prioritizeHeadliners: true,
          enforceHomeMix7030: true,
        });
        this.cachedDailyKey = cacheKey;
        this.cachedDailyOrder = ordered;
      }
    } else {
      ordered = this.shuffler.shuffleForDay(filtered, catalogId, istDate, {
        antiRepeatTopCount: 6,
        prioritizeHeadliners: !hasGenreFilter,
        enforceHomeMix7030: !hasGenreFilter,
      });
    }

    const skip = Math.max(0, options?.skip ?? 0);
    const limit = Math.min(500, Math.max(1, options?.limit ?? 21));
    return {
      items: ordered.slice(skip, skip + limit),
      total: ordered.length,
    };
  }

  buildHomeRowSnapshot(films: readonly EvaluatedFilm[], istDate: string): ShuffledRowSnapshot {
    const pageLimit = 21;
    const { items, total } = this.getCatalogItems(films, SINGLE_CATALOG_ID, istDate, { limit: pageLimit });
    const headlinerPoolSize = films.filter((f) => f.headliner).length;
    const hitGoldenCountInPage = items.filter(isHitOrGoldenTier).length;
    const otherCountInPage = items.length - hitGoldenCountInPage;
    const denom = Math.max(1, items.length);

    return {
      catalogId: SINGLE_CATALOG_ID,
      catalogName: SINGLE_CATALOG_NAME,
      totalItems: total,
      headlinerPoolSize,
      pageSizeAnalyzed: items.length,
      hitGoldenCountInPage,
      otherCountInPage,
      hitGoldenPercent: Math.round((hitGoldenCountInPage / denom) * 1000) / 10,
      otherPercent: Math.round((otherCountInPage / denom) * 1000) / 10,
      topPreviewTitles: items.slice(0, pageLimit).map((film, idx) => ({
        rank: idx + 1,
        imdbId: film.candidate.imdbId ?? `tmdb:${film.candidate.tmdbId}`,
        title: film.candidate.title,
        year: film.candidate.year,
        score: film.totalScore,
        featured: film.featured,
        headliner: film.headliner,
        mixBucket: isHitOrGoldenTier(film) ? "Hit/Golden" : "Other",
        segmentLabel: film.segmentLabel,
      })),
    };
  }
}
