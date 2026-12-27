import type {
  CandidateFilm,
  CatalogSegment,
  ConsideredCandidateRecord,
  EvaluatableRulebookConfig,
  EvaluatedFilm,
  ExclusionRecord,
  SegmentBalanceSummary,
  SourceTableAudit,
} from "../domain/types.ts";
import { COMPLETE_DETECTIVE_FRANCHISES, createDefaultGates, type IEligibilityGate } from "./gates.ts";
import { createDefaultPillars, type IScoringPillar } from "./pillars.ts";
import {
  classifySegment,
  SegmentBalancedFeaturedSelector,
  segmentDisplayLabel,
  type IFeaturedSelector,
} from "./featured.ts";

export const DEFAULT_RULEBOOK_CONFIG: EvaluatableRulebookConfig = {
  version: "2.3.0",
  minNonRayYear: 2000,
  startYear: 2002,
  endYear: 2018,
  minRuntimeMinutes: 90,
  inclusionScoreThreshold: 65,
  featuredScoreThreshold: 82,
  featuredMinPillarsAtHalf: 3,
  featuredMinCommercialPoints: 18,
  featuredPerSegmentCap: 4,
  rayTopCap: 6,
  headlinerFloorScore: 84,
};

export interface RuleEvaluationOutput {
  readonly rulebook: EvaluatableRulebookConfig;
  readonly totalCandidatesEvaluated: number;
  readonly gatePassedCount: number;
  readonly includedFilms: readonly EvaluatedFilm[];
  readonly excludedFilms: readonly ExclusionRecord[];
  readonly allConsidered: readonly ConsideredCandidateRecord[];
  readonly segmentBalances: readonly SegmentBalanceSummary[];
  readonly sourceTables: readonly SourceTableAudit[];
}

/**
 * Deterministic rule engine transforming raw candidate snapshots into
 * an auditable single-catalog canon, Top-6 Ray cap, featured icons, and exclusion log.
 */
export class RulebookEngine {
  private readonly gates: readonly IEligibilityGate[];
  private readonly pillars: readonly IScoringPillar[];
  private readonly featuredSelector: IFeaturedSelector;
  private readonly config: EvaluatableRulebookConfig;

  constructor(options?: {
    gates?: readonly IEligibilityGate[];
    pillars?: readonly IScoringPillar[];
    featuredSelector?: IFeaturedSelector;
    config?: EvaluatableRulebookConfig;
  }) {
    this.gates = options?.gates ?? createDefaultGates();
    this.pillars = options?.pillars ?? createDefaultPillars();
    this.featuredSelector = options?.featuredSelector ?? new SegmentBalancedFeaturedSelector();
    this.config = options?.config ?? DEFAULT_RULEBOOK_CONFIG;
  }

  getConfig(): EvaluatableRulebookConfig {
    return this.config;
  }

  evaluate(candidates: readonly CandidateFilm[]): RuleEvaluationOutput {
    const scoredPassed: EvaluatedFilm[] = [];
    const excludedFilms: ExclusionRecord[] = [];
    let gatePassedCount = 0;

    for (const candidate of candidates) {
      const gateResults = this.gates.map((gate) => gate.evaluate(candidate, this.config));
      const firstFailed = gateResults.find((result) => !result.passed);

      if (firstFailed) {
        excludedFilms.push({
          candidate,
          stageDropped: firstFailed.stage,
          reasonCode: firstFailed.reasonCode,
          exactReason: firstFailed.detail,
          partialScore: null,
        });
        continue;
      }

      gatePassedCount += 1;
      const pillarScores = this.pillars.map((pillar) => pillar.score(candidate));
      const totalScore = Math.round(pillarScores.reduce((sum, p) => sum + p.earnedPoints, 0) * 10) / 10;

      const isCompleteDetectiveFranchise =
        candidate.track === "detective" &&
        Boolean(candidate.franchise && COMPLETE_DETECTIVE_FRANCHISES.has(candidate.franchise));
      if (!isCompleteDetectiveFranchise && totalScore < this.config.inclusionScoreThreshold) {
        excludedFilms.push({
          candidate,
          stageDropped: "Scoring Threshold",
          reasonCode: "score_below_inclusion_threshold",
          exactReason: `Dupur Score ${totalScore.toFixed(1)} < ${this.config.inclusionScoreThreshold} threshold`,
          partialScore: totalScore,
        });
        continue;
      }

      const segment = classifySegment(candidate, this.config.startYear, this.config.endYear);
      scoredPassed.push({
        candidate,
        segment,
        segmentLabel: segmentDisplayLabel(segment),
        gates: gateResults,
        pillars: pillarScores,
        totalScore,
        featured: false,
        featuredReason: "Pending featured selection",
        headliner: false,
        canonRank: 0,
      });
    }

    // Apply deterministic cap on Satyajit Ray Masterworks track.
    const rayCandidates = scoredPassed
      .filter((f) => f.segment === "ray-classics")
      .sort((a, b) => b.totalScore - a.totalScore || a.candidate.year - b.candidate.year);
    const keptRaySlugs = new Set(rayCandidates.slice(0, this.config.rayTopCap).map((f) => f.candidate.slug));

    const canonEligible: EvaluatedFilm[] = [];
    for (const film of scoredPassed) {
      if (film.segment === "ray-classics" && !keptRaySlugs.has(film.candidate.slug)) {
        excludedFilms.push({
          candidate: film.candidate,
          stageDropped: `Ray Top-${this.config.rayTopCap} Cap`,
          reasonCode: `ray_top_${this.config.rayTopCap}_cap_exceeded`,
          exactReason: `Ranked outside top ${this.config.rayTopCap} Satyajit Ray classics (${film.totalScore.toFixed(1)} pts)`,
          partialScore: film.totalScore,
        });
        continue;
      }
      canonEligible.push(film);
    }

    const includedFilms = this.featuredSelector.assignFeatured(canonEligible, this.config);
    const includedBySlug = new Map(includedFilms.map((f) => [f.candidate.slug, f]));
    const excludedBySlug = new Map(excludedFilms.map((e) => [e.candidate.slug, e]));

    const allConsidered: ConsideredCandidateRecord[] = candidates.map((c) => {
      const inc = includedBySlug.get(c.slug);
      if (inc) {
        return {
          title: c.title,
          year: c.year,
          track: c.track,
          imdbId: c.imdbId,
          tmdbId: c.tmdbId,
          gatesPassed: true,
          score: inc.totalScore,
          disposition: inc.featured ? "FEATURED" : "INCLUDED",
          detail: inc.featured ? inc.featuredReason : `${inc.segmentLabel} · ${inc.candidate.signals.boxOfficeVerdict}`,
        };
      }
      const exc = excludedBySlug.get(c.slug);
      return {
        title: c.title,
        year: c.year,
        track: c.track,
        imdbId: c.imdbId,
        tmdbId: c.tmdbId,
        gatesPassed: exc?.partialScore !== null,
        score: exc?.partialScore ?? null,
        disposition: "EXCLUDED",
        detail: exc ? `${exc.stageDropped}: ${exc.exactReason}` : "Excluded",
      };
    });

    const segmentBalances = this.computeSegmentBalances(includedFilms);
    const sourceTables = this.buildSourceTableAudit(candidates, includedFilms);

    return {
      rulebook: this.config,
      totalCandidatesEvaluated: candidates.length,
      gatePassedCount,
      includedFilms,
      excludedFilms: excludedFilms.sort((a, b) => b.candidate.year - a.candidate.year || a.candidate.title.localeCompare(b.candidate.title)),
      allConsidered: allConsidered.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.year - a.year),
      segmentBalances,
      sourceTables,
    };
  }

  private computeSegmentBalances(films: readonly EvaluatedFilm[]): readonly SegmentBalanceSummary[] {
    const definitions: readonly { segment: CatalogSegment; label: string; yearRange: string }[] = [
      { segment: "foundation", label: "Foundation", yearRange: "2002-2006" },
      { segment: "golden", label: "Golden Peak", yearRange: "2007-2013" },
      { segment: "late", label: "Late Wave", yearRange: "2014-2018" },
      { segment: "detective", label: "Detective & Mystery", yearRange: "1974-2026" },
      { segment: "ray-classics", label: "Satyajit Ray Classics (Top 6)", yearRange: "1955-1980" },
    ];

    return definitions.map((def) => {
      const subset = films.filter((f) => f.segment === def.segment);
      const avg =
        subset.length === 0
          ? 0
          : Math.round((subset.reduce((acc, f) => acc + f.totalScore, 0) / subset.length) * 10) / 10;
      return {
        segment: def.segment,
        label: def.label,
        yearRange: def.yearRange,
        includedCount: subset.length,
        featuredCount: subset.filter((f) => f.featured).length,
        averageScore: avg,
      };
    });
  }

  private buildSourceTableAudit(
    candidates: readonly CandidateFilm[],
    included: readonly EvaluatedFilm[],
  ): readonly SourceTableAudit[] {
    const tmdbResolved = candidates.filter((c) => typeof c.tmdbId === "number" && c.tmdbId > 0).length;
    const imdbResolved = candidates.filter((c) => typeof c.imdbId === "string" && /^tt\d+/.test(c.imdbId)).length;
    const commercialConsidered = candidates.filter((c) => c.track === "commercial").length;
    const detectiveConsidered = candidates.filter((c) => c.track === "detective").length;
    const rayConsidered = candidates.filter((c) => c.track === "ray-classics").length;

    return [
      {
        source: "Wikipedia",
        tableName: "Bengali Commercial Films (2002-2018 + Cutoff Audits)",
        status: "USED",
        rawRows: commercialConsidered,
        reason: "Primary theatrical candidate discovery & verdict citations",
      },
      {
        source: "Wikipedia + TMDB",
        tableName: "Bengali Detective Canon (Feluda, Byomkesh, Kakababu, Shabor, Sonada)",
        status: "USED",
        rawRows: detectiveConsidered,
        reason: `Theatrical sleuth mystery track evaluated at >= ${this.config.inclusionScoreThreshold.toFixed(1)} score floor`,
      },
      {
        source: "TMDB + Criterion/IMDb",
        tableName: `Satyajit Ray Masterworks Pool (Top ${this.config.rayTopCap} Deterministic Cap)`,
        status: "USED",
        rawRows: rayConsidered,
        reason: `Top ${this.config.rayTopCap} highest-scoring Ray features included; others logged`,
      },
      {
        source: "TMDB",
        tableName: "Canonical IDs, Runtimes, Credits & Fallback Artwork",
        status: "USED",
        rawRows: tmdbResolved,
        reason: "Verified metadata and image.tmdb.org fallback URLs",
      },
      {
        source: "IMDb + Letterboxd",
        tableName: "Public Vote Counts, Ratings & Member Watches",
        status: "USED",
        rawRows: imdbResolved,
        reason: "Normalized audience reach & nostalgic reappraisal metrics",
      },
      {
        source: "PostersPlus",
        tableName: "Pre-Built Edge-Cached Artwork Proxy",
        status: "USED",
        rawRows: included.length,
        reason: "Server-proxied artwork for Stremio, Nuvio & Web archive cards",
      },
    ];
  }
}
