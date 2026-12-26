import type {
  CandidateFilm,
  CatalogSegment,
  EvaluatableRulebookConfig,
  EvaluatedFilm,
} from "../domain/types.ts";

export interface IFeaturedSelector {
  assignFeatured(
    films: readonly EvaluatedFilm[],
    config: EvaluatableRulebookConfig,
  ): readonly EvaluatedFilm[];
}

export function classifySegment(candidate: CandidateFilm, startYear: number, endYear: number): CatalogSegment {
  if (candidate.track === "ray-classics") return "ray-classics";
  if (candidate.track === "detective") return "detective";
  if (candidate.year < startYear || candidate.year > endYear) return "golden";
  if (candidate.year <= 2006) return "foundation";
  if (candidate.year <= 2013) return "golden";
  return "late";
}

export function segmentDisplayLabel(segment: CatalogSegment): string {
  switch (segment) {
    case "foundation":
      return "Foundation (2002-2006)";
    case "golden":
      return "Golden Peak (2007-2013)";
    case "late":
      return "Late Wave (2014-2018)";
    case "detective":
      return "Detective & Mystery";
    case "ray-classics":
      return "Satyajit Ray Classics";
  }
}

/**
 * Deterministically assigns Featured status using composite threshold,
 * balanced multi-pillar qualification, commercial floor, and per-segment caps.
 */
export class SegmentBalancedFeaturedSelector implements IFeaturedSelector {
  assignFeatured(
    films: readonly EvaluatedFilm[],
    config: EvaluatableRulebookConfig,
  ): readonly EvaluatedFilm[] {
    const segmentCounts: Record<CatalogSegment, number> = {
      foundation: 0,
      golden: 0,
      late: 0,
      detective: 0,
      "ray-classics": 0,
    };

    const ordered = [...films].sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (a.candidate.year !== b.candidate.year) return a.candidate.year - b.candidate.year;
      return a.candidate.title.localeCompare(b.candidate.title);
    });

    const featuredReasons = new Map<string, { readonly featured: boolean; readonly reason: string }>();
    for (const film of ordered) {
      const boxOfficePts = film.pillars.find((p) => p.pillarId === "P1")?.earnedPoints ?? 0;
      const pillarsAtHalf = film.pillars.filter((p) => p.earnedPoints >= p.maxPoints * 0.5).length;

      if (film.totalScore < config.featuredScoreThreshold) {
        featuredReasons.set(film.candidate.slug, {
          featured: false,
          reason: `Score ${film.totalScore.toFixed(1)} < ${config.featuredScoreThreshold}`,
        });
        continue;
      }
      if (boxOfficePts < config.featuredMinCommercialPoints) {
        featuredReasons.set(film.candidate.slug, {
          featured: false,
          reason: `Commercial pillar ${boxOfficePts} < ${config.featuredMinCommercialPoints} required`,
        });
        continue;
      }
      if (pillarsAtHalf < config.featuredMinPillarsAtHalf) {
        featuredReasons.set(film.candidate.slug, {
          featured: false,
          reason: `Only ${pillarsAtHalf}/${film.pillars.length} pillars >= 50%`,
        });
        continue;
      }
      if (segmentCounts[film.segment] >= config.featuredPerSegmentCap) {
        featuredReasons.set(film.candidate.slug, {
          featured: false,
          reason: `Segment cap (${config.featuredPerSegmentCap}) reached for ${film.segmentLabel}`,
        });
        continue;
      }

      segmentCounts[film.segment] += 1;
      featuredReasons.set(film.candidate.slug, {
        featured: true,
        reason: `Qualified (${film.totalScore.toFixed(1)} pts, ${pillarsAtHalf}/4 pillars >=50%, ${film.segmentLabel})`,
      });
    }

    return ordered.map((film, index) => {
      const entry = featuredReasons.get(film.candidate.slug);
      const isFeatured = entry?.featured ?? false;
      const isHeadliner = isFeatured || film.totalScore >= config.headlinerFloorScore;
      return {
        ...film,
        featured: isFeatured,
        featuredReason: entry?.reason ?? "Not qualified",
        headliner: isHeadliner,
        canonRank: index + 1,
      };
    });
  }
}
