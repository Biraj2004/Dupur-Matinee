export type ArchiveTrack = "commercial" | "detective" | "ray-classics";

export type CatalogSegment =
  | "foundation"
  | "golden"
  | "late"
  | "detective"
  | "ray-classics";

export type AdaptationType = "official" | "reported";

export type BoxOfficeVerdict =
  | "All-Time Blockbuster"
  | "Blockbuster"
  | "Super Hit"
  | "Hit"
  | "Semi-Hit"
  | "Average"
  | "Flop"
  | "Unverified";

export type CommercialScope =
  | "mainstream-masala"
  | "commercial-crossover"
  | "detective-mystery"
  | "ray-masterwork"
  | "arthouse-parallel"
  | "non-theatrical";

export interface CandidateSourceSignals {
  readonly boxOfficeVerdict: BoxOfficeVerdict;
  readonly youtubeOfficialViews: number;
  readonly soundtrackLabel: string;
  readonly imdbRating: number;
  readonly imdbVotes: number;
  readonly letterboxdWatches: number;
  readonly letterboxdRating: number;
  readonly streamingCatalogPresence: boolean;
  readonly wikipediaArticle: boolean;
  readonly culturalMilestone: boolean;
  readonly milestoneNote?: string;
  readonly remakeOf?: string;
  readonly adaptationType?: AdaptationType;
}

export interface CandidateFilm {
  readonly slug: string;
  readonly title: string;
  readonly bengaliTitle?: string;
  readonly track: ArchiveTrack;
  readonly franchise?: string;
  readonly year: number;
  readonly releaseDate: string;
  readonly runtimeMinutes: number;
  readonly language: string;
  readonly industry: "Tollywood-WB" | "Dhallywood-BD" | "Other";
  readonly scope: CommercialScope;
  readonly tmdbId: number | null;
  readonly imdbId: string | null;
  readonly posterPath: string | null;
  readonly backdropPath: string | null;
  readonly tmdbVoteAverage: number;
  readonly tmdbVoteCount: number;
  readonly tmdbPopularity: number;
  readonly genres: readonly string[];
  readonly director: string;
  readonly leadCast: readonly string[];
  readonly overview: string;
  readonly sources: readonly string[];
  readonly signals: CandidateSourceSignals;
}

export interface GateResult {
  readonly gateId: string;
  readonly gateName: string;
  readonly passed: boolean;
  readonly stage: string;
  readonly reasonCode: string;
  readonly detail: string;
}

export interface PillarScore {
  readonly pillarId: string;
  readonly pillarName: string;
  readonly maxPoints: number;
  readonly earnedPoints: number;
  readonly ratio: number;
  readonly rationale: string;
}

export interface EvaluatableRulebookConfig {
  readonly version: string;
  readonly minNonRayYear?: number;
  readonly startYear: number;
  readonly endYear: number;
  readonly minRuntimeMinutes: number;
  readonly inclusionScoreThreshold: number;
  readonly featuredScoreThreshold: number;
  readonly featuredMinPillarsAtHalf: number;
  readonly featuredMinCommercialPoints: number;
  readonly featuredPerSegmentCap: number;
  readonly rayTopCap: number;
  readonly headlinerFloorScore: number;
}

export interface EvaluatedFilm {
  readonly candidate: CandidateFilm;
  readonly segment: CatalogSegment;
  readonly segmentLabel: string;
  readonly gates: readonly GateResult[];
  readonly pillars: readonly PillarScore[];
  readonly totalScore: number;
  readonly featured: boolean;
  readonly featuredReason: string;
  readonly headliner: boolean;
  readonly canonRank: number;
}

export interface ExclusionRecord {
  readonly candidate: CandidateFilm;
  readonly stageDropped: string;
  readonly reasonCode: string;
  readonly exactReason: string;
  readonly partialScore: number | null;
}

export interface ConsideredCandidateRecord {
  readonly title: string;
  readonly year: number;
  readonly track: ArchiveTrack;
  readonly imdbId: string | null;
  readonly tmdbId: number | null;
  readonly gatesPassed: boolean;
  readonly score: number | null;
  readonly disposition: "FEATURED" | "INCLUDED" | "EXCLUDED";
  readonly detail: string;
}

export interface SourceTableAudit {
  readonly source: string;
  readonly tableName: string;
  readonly status: "USED" | "IGNORED";
  readonly rawRows: number;
  readonly reason: string;
}

export interface SegmentBalanceSummary {
  readonly segment: CatalogSegment;
  readonly label: string;
  readonly yearRange: string;
  readonly includedCount: number;
  readonly featuredCount: number;
  readonly averageScore: number;
}

export interface ShuffledRowSnapshot {
  readonly catalogId: string;
  readonly catalogName: string;
  readonly totalItems: number;
  readonly headlinerPoolSize: number;
  readonly pageSizeAnalyzed: number;
  readonly hitGoldenCountInPage: number;
  readonly otherCountInPage: number;
  readonly hitGoldenPercent: number;
  readonly otherPercent: number;
  readonly topPreviewTitles: readonly {
    readonly rank: number;
    readonly imdbId: string;
    readonly title: string;
    readonly year: number;
    readonly score: number;
    readonly featured: boolean;
    readonly headliner: boolean;
    readonly mixBucket: "Hit/Golden" | "Other";
    readonly segmentLabel: string;
  }[];
}

export interface DailyRunReport {
  readonly rulebook: EvaluatableRulebookConfig;
  readonly istDate: string;
  readonly istTimestamp: string;
  readonly shuffleSeed: string;
  readonly totalCandidatesEvaluated: number;
  readonly gatePassedCount: number;
  readonly includedCount: number;
  readonly featuredCount: number;
  readonly excludedCount: number;
  readonly sourceTables: readonly SourceTableAudit[];
  readonly segmentBalances: readonly SegmentBalanceSummary[];
  readonly allConsidered: readonly ConsideredCandidateRecord[];
  readonly includedFilms: readonly EvaluatedFilm[];
  readonly excludedFilms: readonly ExclusionRecord[];
  readonly homeRowSnapshot: ShuffledRowSnapshot;
  readonly verificationSummary: string;
}
