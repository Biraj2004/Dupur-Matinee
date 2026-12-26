import type { EvaluatedFilm } from "../domain/types.ts";

export interface IShuffleStrategy {
  getIstDateString(now?: Date): string;
  getPreviousIstDateString(istDate: string): string;
  getSecondsUntilIstMidnight(now?: Date): number;
  shuffleForDay(
    films: readonly EvaluatedFilm[],
    catalogId: string,
    istDate: string,
    options?: {
      readonly antiRepeatTopCount?: number;
      readonly prioritizeHeadliners?: boolean;
      readonly enforceHomeMix7030?: boolean;
    },
  ): readonly EvaluatedFilm[];
}

const IST_OFFSET_MS = 330 * 60 * 1000;
const HIT_VERDICTS: ReadonlySet<string> = new Set([
  "All-Time Blockbuster",
  "Blockbuster",
  "Super Hit",
]);

/**
 * Classifies whether a canon film belongs to the 70% Hit / Golden Hit home-row pool
 * vs the 30% Detective / Satyajit Ray / Other archive pool.
 */
export function isHitOrGoldenTier(film: EvaluatedFilm): boolean {
  if (film.segment === "golden") return true;
  return (
    film.candidate.track === "commercial" &&
    HIT_VERDICTS.has(film.candidate.signals.boxOfficeVerdict)
  );
}

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic IST-midnight daily shuffler.
 * Applies a 70% Hit/Golden Hit + 30% Others (Detective, Ray, Other) cadence
 * on the home catalog while keeping opening cards in the Headliner tier.
 */
export class IstDailyAntiRepeatShuffler implements IShuffleStrategy {
  // Repeating 10-card cadence: 7 Hit/Golden + 3 Others (70% / 30%)
  private static readonly HOME_CADENCE_10: readonly ("hit" | "other")[] = [
    "hit",
    "hit",
    "other",
    "hit",
    "hit",
    "other",
    "hit",
    "hit",
    "hit",
    "other",
  ];

  getIstDateString(now: Date = new Date()): string {
    const ist = new Date(now.getTime() + IST_OFFSET_MS);
    return ist.toISOString().slice(0, 10);
  }

  getPreviousIstDateString(istDate: string): string {
    const parsed = Date.parse(`${istDate}T00:00:00Z`);
    const prev = new Date(parsed - 24 * 60 * 60 * 1000);
    return prev.toISOString().slice(0, 10);
  }

  getSecondsUntilIstMidnight(now: Date = new Date()): number {
    const istMs = now.getTime() + IST_OFFSET_MS;
    const msIntoDay = istMs % (24 * 60 * 60 * 1000);
    const remainingSec = Math.floor((24 * 60 * 60 * 1000 - msIntoDay) / 1000);
    return Math.max(60, remainingSec);
  }

  shuffleForDay(
    films: readonly EvaluatedFilm[],
    catalogId: string,
    istDate: string,
    options?: {
      readonly antiRepeatTopCount?: number;
      readonly prioritizeHeadliners?: boolean;
      readonly enforceHomeMix7030?: boolean;
    },
  ): readonly EvaluatedFilm[] {
    if (films.length <= 1) return [...films];

    const prioritizeHeadliners = options?.prioritizeHeadliners ?? true;
    const enforceMix = options?.enforceHomeMix7030 ?? true;
    const antiRepeatCount = options?.antiRepeatTopCount ?? 6;

    if (!enforceMix) {
      return this.shuffleSinglePool(films, `${catalogId}:flat`, istDate, antiRepeatCount, prioritizeHeadliners);
    }

    const hitPool = films.filter(isHitOrGoldenTier);
    const otherPool = films.filter((f) => !isHitOrGoldenTier(f));

    if (hitPool.length === 0 || otherPool.length === 0) {
      return this.shuffleSinglePool(films, `${catalogId}:single`, istDate, antiRepeatCount, prioritizeHeadliners);
    }

    const orderedHits = this.shuffleSinglePool(
      hitPool,
      `${catalogId}:hits`,
      istDate,
      antiRepeatCount,
      prioritizeHeadliners,
    );
    const orderedOthers = this.shuffleSinglePool(
      otherPool,
      `${catalogId}:others`,
      istDate,
      Math.max(3, Math.floor(antiRepeatCount / 2)),
      prioritizeHeadliners,
    );

    return this.interleave7030(orderedHits, orderedOthers);
  }

  private interleave7030(
    hits: readonly EvaluatedFilm[],
    others: readonly EvaluatedFilm[],
  ): EvaluatedFilm[] {
    const result: EvaluatedFilm[] = [];
    let hIdx = 0;
    let oIdx = 0;
    let step = 0;

    while (hIdx < hits.length && oIdx < others.length) {
      const slot = IstDailyAntiRepeatShuffler.HOME_CADENCE_10[step % 10];
      if (slot === "hit") {
        result.push(hits[hIdx++]);
      } else {
        result.push(others[oIdx++]);
      }
      step += 1;
    }

    while (hIdx < hits.length) result.push(hits[hIdx++]);
    while (oIdx < others.length) result.push(others[oIdx++]);
    return result;
  }

  private shuffleSinglePool(
    pool: readonly EvaluatedFilm[],
    seedScope: string,
    istDate: string,
    antiRepeatTopCount: number,
    prioritizeHeadliners: boolean,
  ): EvaluatedFilm[] {
    const headliners = prioritizeHeadliners ? pool.filter((f) => f.headliner) : [...pool];
    const remaining = prioritizeHeadliners ? pool.filter((f) => !f.headliner) : [];
    const leadPool = headliners.length > 0 ? headliners : [...pool];

    const shuffledLead = this.permuteWithAntiRepeat(leadPool, seedScope, istDate, antiRepeatTopCount);
    if (remaining.length === 0) return shuffledLead;
    const shuffledTail = this.deterministicPermute(remaining, `dupur:${istDate}:${seedScope}:tail`);
    return [...shuffledLead, ...shuffledTail];
  }

  private permuteWithAntiRepeat(
    pool: readonly EvaluatedFilm[],
    seedScope: string,
    istDate: string,
    requestedTopWindow: number,
  ): EvaluatedFilm[] {
    const baseShuffled = this.deterministicPermute(pool, `dupur:${istDate}:${seedScope}:head`);
    const topWindow = Math.min(requestedTopWindow, Math.floor(pool.length / 2));
    if (topWindow <= 0) return baseShuffled;

    const prevDate = this.getPreviousIstDateString(istDate);
    const prevShuffled = this.deterministicPermute(pool, `dupur:${prevDate}:${seedScope}:head`);
    const prevTopIds = new Set(prevShuffled.slice(0, topWindow).map((f) => f.candidate.slug));

    const freshLead: EvaluatedFilm[] = [];
    const rotatedPool: EvaluatedFilm[] = [];

    for (const film of baseShuffled) {
      if (freshLead.length < topWindow && !prevTopIds.has(film.candidate.slug)) {
        freshLead.push(film);
      } else {
        rotatedPool.push(film);
      }
    }

    return [...freshLead, ...rotatedPool];
  }

  private deterministicPermute(
    films: readonly EvaluatedFilm[],
    seedString: string,
  ): EvaluatedFilm[] {
    const items = [...films].sort((a, b) => a.candidate.slug.localeCompare(b.candidate.slug));
    const rand = mulberry32(fnv1a32(seedString));
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = items[i];
      items[i] = items[j];
      items[j] = tmp;
    }
    return items;
  }
}
