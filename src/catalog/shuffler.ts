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
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const HOME_PAGE_SIZE = 21;
const HOME_PAGE_HITS = 15;
const HOME_PAGE_OTHERS = 6;
const HIT_HEADLINER_SLOTS = 8;
const OTHER_HEADLINER_SLOTS = 3;
const ANCHOR_HITS = 4;
const ANCHOR_OTHERS = 2;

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
 * Deterministic IST-midnight daily shuffler using continuous Epoch Deck Rotation.
 *
 * Guarantees:
 * 1. Exact 70% Hit/Golden + 30% Sleuth/Ray/Other cadence (15 Hit + 6 Other per 21-card home page).
 * 2. Zero titles missed: every single included title (Headliner & non-Headliner alike) rotates
 *    onto the 21-card home screen across a deterministic multi-day epoch cycle without skipping.
 * 3. Opening slots (cards 1-6) stay Headliners, while cards 7-21 freely weave Headliners and
 *    rotating canon gems so titles naturally move forward and backward day to day.
 * 4. Anti-repeat protection prevents consecutive-day opening repeats even across epoch seams.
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
    const prev = new Date(parsed - MS_PER_DAY);
    return prev.toISOString().slice(0, 10);
  }

  getSecondsUntilIstMidnight(now: Date = new Date()): number {
    const istMs = now.getTime() + IST_OFFSET_MS;
    const msIntoDay = istMs % MS_PER_DAY;
    const remainingSec = Math.floor((MS_PER_DAY - msIntoDay) / 1000);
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
    const dayIndex = this.getDayIndex(istDate);

    if (!enforceMix) {
      return this.shuffleFlatPoolEpoch(films, `${catalogId}:flat`, dayIndex, istDate);
    }

    const hitPool = films.filter(isHitOrGoldenTier);
    const otherPool = films.filter((f) => !isHitOrGoldenTier(f));

    if (hitPool.length === 0 || otherPool.length === 0) {
      return this.shuffleFlatPoolEpoch(films, `${catalogId}:single`, dayIndex, istDate);
    }

    // Small filtered subsets that already fit inside Page 1 keep simple daily rotation
    if (films.length <= HOME_PAGE_SIZE) {
      const hits = this.deterministicPermute(hitPool, `dupur:${istDate}:${catalogId}:small-hits`);
      const others = this.deterministicPermute(otherPool, `dupur:${istDate}:${catalogId}:small-others`);
      return this.interleave7030(hits, others, 0);
    }

    const orderedHits = this.buildPoolDayOrder(
      hitPool,
      `${catalogId}:hits`,
      dayIndex,
      istDate,
      HOME_PAGE_HITS,
      HIT_HEADLINER_SLOTS,
      ANCHOR_HITS,
      prioritizeHeadliners,
    );
    const orderedOthers = this.buildPoolDayOrder(
      otherPool,
      `${catalogId}:others`,
      dayIndex,
      istDate,
      HOME_PAGE_OTHERS,
      OTHER_HEADLINER_SLOTS,
      ANCHOR_OTHERS,
      prioritizeHeadliners,
    );

    return this.interleave7030(orderedHits, orderedOthers, 0);
  }

  private getDayIndex(istDate: string): number {
    return Math.floor(Date.parse(`${istDate}T00:00:00Z`) / MS_PER_DAY);
  }

  private buildPoolDayOrder(
    pool: readonly EvaluatedFilm[],
    seedScope: string,
    dayIndex: number,
    istDate: string,
    pageQuota: number,
    headlinerQuota: number,
    anchorQuota: number,
    prioritizeHeadliners: boolean,
  ): EvaluatedFilm[] {
    if (!prioritizeHeadliners || pool.length <= pageQuota) {
      return this.shuffleFlatPoolEpoch(pool, seedScope, dayIndex, istDate);
    }

    const headliners = pool.filter((f) => f.headliner);
    const nonHeadliners = pool.filter((f) => !f.headliner);

    if (headliners.length === 0 || nonHeadliners.length === 0) {
      return this.shuffleFlatPoolEpoch(pool, seedScope, dayIndex, istDate);
    }

    const minAnchors = Math.min(headliners.length, anchorQuota);
    const neededNonHeadlinerSlots = Math.ceil(nonHeadliners.length / 11);
    const hTake = Math.min(
      headliners.length,
      Math.max(minAnchors, Math.min(headlinerQuota, pageQuota - neededNonHeadlinerSlots)),
    );
    const nTake = Math.min(nonHeadliners.length, pageQuota - hTake);
    const effectiveHTake = Math.min(headliners.length, pageQuota - nTake);

    // 1. Rotate through all Headliners & all Non-Headliners via gapless epoch decks
    const drawnHeadliners = this.drawEpochWindow(
      headliners,
      `${seedScope}:headliner`,
      dayIndex,
      effectiveHTake,
    );
    const drawnNonHeadliners = this.drawEpochWindow(
      nonHeadliners,
      `${seedScope}:canon`,
      dayIndex,
      nTake,
    );

    // 2. Keep opening anchor slots strong with Headliners, then weave remaining Headliners +
    //    Non-Headliners together so titles move forward and backward naturally across days.
    const anchorCount = Math.min(anchorQuota, drawnHeadliners.length);
    const anchorLeads = this.deterministicPermute(
      drawnHeadliners.slice(0, anchorCount),
      `dupur:${istDate}:${seedScope}:anchor`,
    );
    const wovenHomeTail = this.deterministicPermute(
      [...drawnHeadliners.slice(anchorCount), ...drawnNonHeadliners],
      `dupur:${istDate}:${seedScope}:home-weave`,
    );

    const pageLead = [...anchorLeads, ...wovenHomeTail];
    const pickedSlugs = new Set(pageLead.map((f) => f.candidate.slug));
    const remainingPool = pool.filter((f) => !pickedSlugs.has(f.candidate.slug));
    const pageTail = this.deterministicPermute(remainingPool, `dupur:${istDate}:${seedScope}:pages2plus`);

    return [...pageLead, ...pageTail];
  }

  private shuffleFlatPoolEpoch(
    pool: readonly EvaluatedFilm[],
    seedScope: string,
    dayIndex: number,
    istDate: string,
  ): EvaluatedFilm[] {
    if (pool.length <= HOME_PAGE_SIZE) {
      return this.deterministicPermute(pool, `dupur:${istDate}:${seedScope}:all`);
    }
    const pageLead = this.drawEpochWindow(pool, `${seedScope}:page1`, dayIndex, HOME_PAGE_SIZE);
    const pickedSlugs = new Set(pageLead.map((f) => f.candidate.slug));
    const rest = this.deterministicPermute(
      pool.filter((f) => !pickedSlugs.has(f.candidate.slug)),
      `dupur:${istDate}:${seedScope}:rest`,
    );
    return [...pageLead, ...rest];
  }

  /**
   * Consumes `count` items from an endless stream of full-pool permutations.
   * Boundary de-duplication guarantees every film in `pool` appears across each epoch
   * without same-day duplicates or consecutive-day boundary collisions.
   */
  private drawEpochWindow(
    pool: readonly EvaluatedFilm[],
    seedScope: string,
    dayIndex: number,
    count: number,
  ): EvaluatedFilm[] {
    const m = pool.length;
    const take = Math.min(count, m);
    if (take <= 0) return [];

    const startPos = ((dayIndex * take) % (m * take)) >= 0 ? dayIndex * take : 0;
    const gap = Math.min(take, Math.floor(m / 2));
    const result: EvaluatedFilm[] = [];

    for (let i = 0; i < take; i++) {
      const pos = startPos + i;
      const epoch = Math.floor(pos / m);
      const offset = pos % m;
      const perm = this.getEpochPermutation(pool, seedScope, epoch, gap);
      result.push(perm[offset]);
    }

    return result;
  }

  private getEpochPermutation(
    pool: readonly EvaluatedFilm[],
    seedScope: string,
    epoch: number,
    boundaryGap: number,
  ): EvaluatedFilm[] {
    const base = this.deterministicPermute(pool, `dupur:deck:${seedScope}`);
    const radius = Math.min(Math.floor(base.length / 3), Math.max(boundaryGap, 2));
    const perm = this.boundedLocalPermute(base, `dupur:epoch-${epoch}:${seedScope}`, radius);
    if (epoch <= 0 || boundaryGap <= 0 || perm.length <= boundaryGap) {
      return perm;
    }

    const prevBase = this.boundedLocalPermute(base, `dupur:epoch-${epoch - 1}:${seedScope}`, radius);
    const prevTailSlugs = new Set(prevBase.slice(-boundaryGap).map((f) => f.candidate.slug));

    // Only keep swaps strictly within local radius so seam protection never stretches
    // an item across a full 14-day rolling cycle.
    const avoidFront = Math.min(boundaryGap, perm.length);
    for (let i = 0; i < avoidFront; i++) {
      if (prevTailSlugs.has(perm[i].candidate.slug)) {
        const searchLimit = Math.min(perm.length - 1, avoidFront + Math.max(boundaryGap * 2, 4));
        for (let j = avoidFront; j <= searchLimit; j++) {
          if (!prevTailSlugs.has(perm[j].candidate.slug)) {
            const tmp = perm[i];
            perm[i] = perm[j];
            perm[j] = tmp;
            break;
          }
        }
      }
    }

    return perm;
  }

  private boundedLocalPermute(
    base: readonly EvaluatedFilm[],
    seedString: string,
    radius: number,
  ): EvaluatedFilm[] {
    if (base.length <= 2 || radius <= 0) return [...base];
    const rand = mulberry32(fnv1a32(seedString));
    return base
      .map((film, idx) => ({
        film,
        sortKey: idx + (rand() - 0.5) * (2 * radius),
        tie: rand(),
      }))
      .sort((a, b) => a.sortKey - b.sortKey || a.tie - b.tie)
      .map((entry) => entry.film);
  }

  private interleave7030(
    hits: readonly EvaluatedFilm[],
    others: readonly EvaluatedFilm[],
    startStep: number,
  ): EvaluatedFilm[] {
    const result: EvaluatedFilm[] = [];
    let hIdx = 0;
    let oIdx = 0;
    let step = startStep;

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
