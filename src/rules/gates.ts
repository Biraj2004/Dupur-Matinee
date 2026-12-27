import type { CandidateFilm, EvaluatableRulebookConfig, GateResult } from "../domain/types.ts";

/**
 * Contract for hard pass/fail eligibility rules.
 */
export interface IEligibilityGate {
  readonly id: string;
  readonly name: string;
  readonly stage: string;
  evaluate(candidate: CandidateFilm, config: EvaluatableRulebookConfig): GateResult;
}

export class LanguageIndustryGate implements IEligibilityGate {
  readonly id = "G1";
  readonly name = "Language & Tollywood Industry";
  readonly stage = "G1 Language/Industry";

  evaluate(candidate: CandidateFilm): GateResult {
    const isBengali = candidate.language.toLowerCase() === "bn";
    const isTollywood = candidate.industry === "Tollywood-WB";
    const passed = isBengali && isTollywood;
    return {
      gateId: this.id,
      gateName: this.name,
      passed,
      stage: this.stage,
      reasonCode: passed ? "pass" : isBengali ? "non_wb_industry" : "non_bengali_language",
      detail: passed
        ? "Bengali (bn) theatrical production in West Bengal Tollywood"
        : `Excluded (${candidate.language}, ${candidate.industry})`,
    };
  }
}

export const COMPLETE_DETECTIVE_FRANCHISES: ReadonlySet<string> = new Set([
  "Kakababu",
  "Eken Babu",
]);

export const SELECTIVE_POST_2018_COMMERCIAL_IMDBS: ReadonlySet<string> = new Set([
  "tt10592082", // Parineeta (2019)
  "tt10541028", // Gotro (2019)
  "tt10778840", // Dwitiyo Purush (2020)
  "tt27561990", // Dawshom Awbotaar (2023)
  "tt28513338", // Raktabeej (2023)
  "tt34386263", // Shontaan (2024)
  "tt36132462", // Raktabeej 2 (2025)
]);

export class ReleaseWindowGate implements IEligibilityGate {
  readonly id = "G2";
  readonly name = "Track Era Window";
  readonly stage = "G2 Release Window";

  evaluate(candidate: CandidateFilm, config: EvaluatableRulebookConfig): GateResult {
    const nonRayFloor = config.minNonRayYear ?? 2000;
    const isRay = candidate.director === "Satyajit Ray";

    // Strictly no non-Satyajit Ray film before 2000 across any track or franchise.
    if (!isRay && candidate.year < nonRayFloor) {
      return {
        gateId: this.id,
        gateName: this.name,
        passed: false,
        stage: this.stage,
        reasonCode: `pre_${nonRayFloor}_non_ray_cutoff`,
        detail: `Year ${candidate.year} predates ${nonRayFloor} cutoff (pre-${nonRayFloor} reserved exclusively for Satyajit Ray)`,
      };
    }

    if (candidate.track === "ray-classics") {
      const passed = isRay && candidate.year >= 1950 && candidate.year <= 1992;
      return {
        gateId: this.id,
        gateName: this.name,
        passed,
        stage: this.stage,
        reasonCode: passed ? "pass" : "outside_ray_filmography",
        detail: passed
          ? `Ray Masterworks track (${candidate.year})`
          : `Year ${candidate.year} outside Satyajit Ray theatrical window`,
      };
    }

    if (candidate.track === "detective") {
      if (candidate.franchise && COMPLETE_DETECTIVE_FRANCHISES.has(candidate.franchise)) {
        const passed = candidate.year >= nonRayFloor;
        return {
          gateId: this.id,
          gateName: this.name,
          passed,
          stage: this.stage,
          reasonCode: passed ? "pass" : `pre_${nonRayFloor}_non_ray_cutoff`,
          detail: passed
            ? `${candidate.franchise} franchise (>= ${nonRayFloor}, selective post-${config.endYear} extension: ${candidate.year})`
            : `Year ${candidate.year} predates ${nonRayFloor} cutoff`,
        };
      }
      const passed = isRay ? candidate.year <= config.endYear : candidate.year >= nonRayFloor && candidate.year <= config.endYear;
      return {
        gateId: this.id,
        gateName: this.name,
        passed,
        stage: this.stage,
        reasonCode: passed ? "pass" : candidate.year < nonRayFloor ? `pre_${nonRayFloor}_non_ray_cutoff` : `post_${config.endYear}_cutoff`,
        detail: passed
          ? `Bengali Detective Canon (${candidate.year}${isRay ? ", Satyajit Ray" : ` >= ${nonRayFloor}`} <= ${config.endYear})`
          : `Year ${candidate.year} exceeds ${config.endYear} cutoff`,
      };
    }

    const isExtendedCommercial = Boolean(
      candidate.imdbId &&
        SELECTIVE_POST_2018_COMMERCIAL_IMDBS.has(candidate.imdbId) &&
        candidate.year >= nonRayFloor,
    );
    const passed = (candidate.year >= config.startYear && candidate.year <= config.endYear) || isExtendedCommercial;
    const reasonCode = passed
      ? "pass"
      : candidate.year < config.startYear
        ? `pre_${config.startYear}_cutoff`
        : `post_${config.endYear}_cutoff`;
    return {
      gateId: this.id,
      gateName: this.name,
      passed,
      stage: this.stage,
      reasonCode,
      detail: passed
        ? isExtendedCommercial
          ? `Released ${candidate.releaseDate} in curated Bengali commercial wave`
          : `Released ${candidate.releaseDate} inside ${config.startYear}-${config.endYear}`
        : `Year ${candidate.year} falls outside ${config.startYear}-${config.endYear} cutoff`,
    };
  }
}

export class RuntimeFeatureGate implements IEligibilityGate {
  readonly id = "G3";
  readonly name = "Theatrical Feature Format";
  readonly stage = "G3 Feature Runtime";

  evaluate(candidate: CandidateFilm, config: EvaluatableRulebookConfig): GateResult {
    const isTheatrical = candidate.scope !== "non-theatrical";
    const minMinutes = candidate.franchise === "Kakababu" ? 75 : config.minRuntimeMinutes;
    const hasLength = candidate.runtimeMinutes >= minMinutes;
    const passed = isTheatrical && hasLength;
    return {
      gateId: this.id,
      gateName: this.name,
      passed,
      stage: this.stage,
      reasonCode: passed ? "pass" : !isTheatrical ? "non_theatrical_release" : "runtime_below_threshold",
      detail: passed
        ? `Theatrical feature (${candidate.runtimeMinutes} min >= ${minMinutes} min)`
        : !isTheatrical
          ? "Direct-to-TV/OTT release outside theatrical canon"
          : `Runtime ${candidate.runtimeMinutes} min < ${minMinutes} min minimum`,
    };
  }
}

export class ArchiveScopeGate implements IEligibilityGate {
  readonly id = "G4";
  readonly name = "Archive Track Scope";
  readonly stage = "G4 Track Scope";

  evaluate(candidate: CandidateFilm): GateResult {
    const validForCommercial =
      candidate.track === "commercial" &&
      (candidate.scope === "mainstream-masala" || candidate.scope === "commercial-crossover");
    const validForDetective =
      candidate.track === "detective" && candidate.scope === "detective-mystery";
    const validForRay =
      candidate.track === "ray-classics" &&
      candidate.scope === "ray-masterwork" &&
      candidate.director === "Satyajit Ray";

    const passed = validForCommercial || validForDetective || validForRay;
    return {
      gateId: this.id,
      gateName: this.name,
      passed,
      stage: this.stage,
      reasonCode: passed ? "pass" : "outside_track_scope",
      detail: passed
        ? `Verified ${candidate.track} track (${candidate.scope})`
        : "Parallel/arthouse release outside commercial, detective, and Top-6 Ray tracks",
    };
  }
}

export class PublicRecordGate implements IEligibilityGate {
  readonly id = "G5";
  readonly name = "Verifiable Public Identifiers";
  readonly stage = "G5 Public Record";

  evaluate(candidate: CandidateFilm): GateResult {
    const validTmdb = typeof candidate.tmdbId === "number" && candidate.tmdbId > 0;
    const validImdb = typeof candidate.imdbId === "string" && /^tt\d{5,10}$/.test(candidate.imdbId);
    const hasSources = candidate.sources.length >= 2;
    const passed = validTmdb && validImdb && hasSources;
    return {
      gateId: this.id,
      gateName: this.name,
      passed,
      stage: this.stage,
      reasonCode: passed ? "pass" : !validImdb ? "missing_imdb_id" : !validTmdb ? "missing_tmdb_id" : "insufficient_sources",
      detail: passed
        ? `Verified TMDB #${candidate.tmdbId} & ${candidate.imdbId}`
        : "Missing verifiable TMDB/IMDb mapping or independent public sources",
    };
  }
}

export function createDefaultGates(): readonly IEligibilityGate[] {
  return [
    new LanguageIndustryGate(),
    new ReleaseWindowGate(),
    new RuntimeFeatureGate(),
    new ArchiveScopeGate(),
    new PublicRecordGate(),
  ];
}
