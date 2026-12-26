import type { BoxOfficeVerdict, CandidateFilm, PillarScore } from "../domain/types.ts";

/**
 * Contract for a scoring pillar contributing to the 100-point Dupur Score.
 */
export interface IScoringPillar {
  readonly id: string;
  readonly name: string;
  readonly maxPoints: number;
  score(candidate: CandidateFilm): PillarScore;
}

const VERDICT_POINTS: Readonly<Record<BoxOfficeVerdict, number>> = {
  "All-Time Blockbuster": 30,
  Blockbuster: 28,
  "Super Hit": 24,
  Hit: 18,
  "Semi-Hit": 12,
  Average: 6,
  Flop: 0,
  Unverified: 0,
};

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

export class BoxOfficeVerdictPillar implements IScoringPillar {
  readonly id = "P1";
  readonly name = "Theatrical Commercial Verdict";
  readonly maxPoints = 30;

  score(candidate: CandidateFilm): PillarScore {
    const verdict = candidate.signals.boxOfficeVerdict;
    const earned = VERDICT_POINTS[verdict] ?? 0;
    return {
      pillarId: this.id,
      pillarName: this.name,
      maxPoints: this.maxPoints,
      earnedPoints: earned,
      ratio: roundOneDecimal(earned / this.maxPoints),
      rationale: `${verdict} theatrical run`,
    };
  }
}

export class SoundtrackReachPillar implements IScoringPillar {
  readonly id = "P2";
  readonly name = "Music & Soundtrack Longevity";
  readonly maxPoints = 25;

  score(candidate: CandidateFilm): PillarScore {
    const views = Math.max(0, candidate.signals.youtubeOfficialViews);
    // Log-normalized scale calibrated to Bengali label uploads: 500k -> ~19.1, 5M -> ~22.5, 25M+ -> 25.0
    const normalized = views <= 0 ? 0 : Math.min(1, Math.log10(views + 1) / Math.log10(25_000_000));
    const earned = roundOneDecimal(normalized * this.maxPoints);
    const labelStr =
      views >= 1_000_000
        ? `${(views / 1_000_000).toFixed(1)}M`
        : views >= 1_000
          ? `${Math.round(views / 1_000)}K`
          : `${views}`;
    return {
      pillarId: this.id,
      pillarName: this.name,
      maxPoints: this.maxPoints,
      earnedPoints: earned,
      ratio: roundOneDecimal(earned / this.maxPoints),
      rationale: `${labelStr} official label views (${candidate.signals.soundtrackLabel})`,
    };
  }
}

export class AudienceTractionPillar implements IScoringPillar {
  readonly id = "P3";
  readonly name = "Audience Reach & Re-evaluation";
  readonly maxPoints = 25;

  score(candidate: CandidateFilm): PillarScore {
    const { imdbVotes, imdbRating, letterboxdWatches, letterboxdRating } = candidate.signals;
    // Calibrated to verified Bengali film vote counts so mainstream classics are not crushed by raw IMDb rating snobbery.
    const imdbReach = Math.min(12, (Math.log10(Math.max(1, imdbVotes)) / Math.log10(4_000)) * 12);
    const lbReach =
      letterboxdWatches > 0
        ? Math.min(8, (Math.log10(Math.max(1, letterboxdWatches)) / Math.log10(2_500)) * 8)
        : 0;
    const effectiveLb = letterboxdRating > 0 ? letterboxdRating * 2 : imdbRating;
    const blended = (Math.min(10, Math.max(0, imdbRating)) + Math.min(10, Math.max(0, effectiveLb))) / 2;
    const qualityPts = Math.min(5, Math.max(0, (blended - 3.0) / 5.5) * 5);
    const earned = roundOneDecimal(Math.min(this.maxPoints, imdbReach + lbReach + qualityPts));

    return {
      pillarId: this.id,
      pillarName: this.name,
      maxPoints: this.maxPoints,
      earnedPoints: earned,
      ratio: roundOneDecimal(earned / this.maxPoints),
      rationale: `IMDb ${imdbRating.toFixed(1)} (${imdbVotes.toLocaleString("en-US")}), Letterboxd ${letterboxdWatches.toLocaleString("en-US")} watches`,
    };
  }
}

export class ArchivalFootprintPillar implements IScoringPillar {
  readonly id = "P4";
  readonly name = "Rerun & Archival Footprint";
  readonly maxPoints = 20;

  score(candidate: CandidateFilm): PillarScore {
    const { streamingCatalogPresence, wikipediaArticle, culturalMilestone } = candidate.signals;
    const catalogPts = streamingCatalogPresence ? 8 : 0;
    const wikiPts = wikipediaArticle ? 6 : 0;
    const milestonePts = culturalMilestone ? 6 : 0;
    const earned = catalogPts + wikiPts + milestonePts;
    const flags = [
      streamingCatalogPresence ? "TV/OTT archive" : null,
      wikipediaArticle ? "Wikipedia record" : null,
      culturalMilestone ? "Era milestone" : null,
    ].filter(Boolean);

    return {
      pillarId: this.id,
      pillarName: this.name,
      maxPoints: this.maxPoints,
      earnedPoints: earned,
      ratio: roundOneDecimal(earned / this.maxPoints),
      rationale: flags.length > 0 ? flags.join(" · ") : "Limited archival footprint",
    };
  }
}

export function createDefaultPillars(): readonly IScoringPillar[] {
  return [
    new BoxOfficeVerdictPillar(),
    new SoundtrackReachPillar(),
    new AudienceTractionPillar(),
    new ArchivalFootprintPillar(),
  ];
}
