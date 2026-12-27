import type { EvaluatedFilm } from "../domain/types.ts";
import { SINGLE_CATALOG_ID, SINGLE_CATALOG_NAME } from "../catalog/catalogs.ts";

export interface StremioCatalogDescriptor {
  readonly type: "movie";
  readonly id: string;
  readonly name: string;
  readonly extra: readonly { readonly name: string; readonly isRequired?: boolean; readonly options?: readonly string[] }[];
}

export interface StremioManifest {
  readonly id: string;
  readonly version: string;
  readonly name: string;
  readonly description: string;
  readonly logo: string;
  readonly background: string;
  readonly types: readonly ["movie"];
  readonly resources: readonly (
    | "catalog"
    | { readonly name: "meta"; readonly types: readonly ["movie"]; readonly idPrefixes: readonly string[] }
  )[];
  readonly idPrefixes: readonly string[];
  readonly catalogs: readonly StremioCatalogDescriptor[];
  readonly behaviorHints: {
    readonly configurable: boolean;
    readonly configurationRequired: boolean;
  };
}

export interface StremioMetaPreview {
  readonly id: string;
  readonly type: "movie";
  readonly name: string;
  readonly poster: string;
  readonly posterShape: "poster";
  readonly releaseInfo: string;
  readonly imdbRating?: string;
  readonly genres: readonly string[];
  readonly description: string;
}

export interface StremioMetaDetail extends StremioMetaPreview {
  readonly background?: string;
  readonly runtime: string;
  readonly director: readonly string[];
  readonly cast: readonly string[];
  readonly country: string;
  readonly language: string;
}

const GENRE_OPTIONS: readonly string[] = [
  "All",
  "Featured",
  "Golden Peak (2007-2013)",
  "Foundation (2002-2006)",
  "Late Wave (2014-2018)",
  "Detective & Mystery",
  "Satyajit Ray Classics",
  "Action",
  "Comedy",
  "Drama",
  "Mystery",
  "Romance",
  "Thriller",
  "Dev",
  "Jeet",
  "Satyajit Ray",
];

/**
 * Generates a clean single-catalog Stremio & Nuvio manifest, catalog, and meta responses.
 */
export class StremioProtocolHandler {
  buildManifest(selfOrigin: string): StremioManifest {
    return {
      id: "com.dupurmatinee.tollywood",
      version: "2.3.0",
      name: "Dupur Matinee",
      description:
        "Rule-based Bengali cinema archive in one daily-shuffled catalog (70% Hit/Golden Peak Tollywood, 30% Bengali Detectives including Kakababu & Eken Babu + Top 6 Satyajit Ray).",
      logo: `${selfOrigin}/icon-512.png`,
      background: `${selfOrigin}/addon-background.png`,
      types: ["movie"],
      resources: [
        "catalog",
        {
          name: "meta",
          types: ["movie"],
          idPrefixes: ["tt", "tmdb:"],
        },
      ],
      idPrefixes: ["tt", "tmdb:"],
      catalogs: [
        {
          type: "movie",
          id: SINGLE_CATALOG_ID,
          name: SINGLE_CATALOG_NAME,
          extra: [
            { name: "genre", isRequired: false, options: GENRE_OPTIONS },
            { name: "search", isRequired: false },
            { name: "skip", isRequired: false },
          ],
        },
      ],
      behaviorHints: {
        configurable: false,
        configurationRequired: false,
      },
    };
  }

  toMetaPreview(film: EvaluatedFilm, selfOrigin: string, posterBaseUrl?: string): StremioMetaPreview {
    const id = film.candidate.imdbId ?? `tmdb:${film.candidate.tmdbId}`;
    const posterBase = posterBaseUrl ?? `${selfOrigin}/poster`;
    return {
      id,
      type: "movie",
      name: film.candidate.title,
      poster: `${posterBase}/${encodeURIComponent(id)}`,
      posterShape: "poster",
      releaseInfo: String(film.candidate.year),
      imdbRating: film.candidate.signals.imdbRating > 0 ? film.candidate.signals.imdbRating.toFixed(1) : undefined,
      genres: film.candidate.genres,
      description: `${film.candidate.overview} [${film.segmentLabel} · Dupur Score ${film.totalScore.toFixed(1)}/100 · ${film.candidate.signals.boxOfficeVerdict}]`,
    };
  }

  toMetaDetail(film: EvaluatedFilm, selfOrigin: string, posterBaseUrl?: string): StremioMetaDetail {
    const preview = this.toMetaPreview(film, selfOrigin, posterBaseUrl);
    const background = film.candidate.backdropPath
      ? `https://image.tmdb.org/t/p/w1280${film.candidate.backdropPath}`
      : undefined;

    return {
      ...preview,
      background,
      runtime: `${film.candidate.runtimeMinutes} min`,
      director: [film.candidate.director],
      cast: [...film.candidate.leadCast],
      country: "India",
      language: "Bengali",
    };
  }
}

export function parseStremioExtra(rawExtra: string | undefined): {
  readonly search?: string;
  readonly genre?: string;
  readonly skip?: number;
} {
  if (!rawExtra) return {};
  const params = new URLSearchParams(rawExtra);
  const search = params.get("search") ?? undefined;
  const genre = params.get("genre") ?? undefined;
  const skipRaw = params.get("skip");
  const skipParsed = skipRaw ? Number.parseInt(skipRaw, 10) : Number.NaN;
  const skip = Number.isFinite(skipParsed) && skipParsed >= 0 ? skipParsed : undefined;
  return { search, genre, skip };
}
