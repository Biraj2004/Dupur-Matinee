import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { CANDIDATE_FILMS } from "../src/data/candidates.ts";
import { RulebookEngine } from "../src/rules/engine.ts";
import { isHitOrGoldenTier } from "../src/catalog/shuffler.ts";

const OUTPUT_PATH = resolve(import.meta.dirname, "..", "considered-movies.txt");
const COMPACT_OUTPUT_PATH = resolve(import.meta.dirname, "..", "movies-list.txt");

function formatIstNow() {
  const istMs = Date.now() + 330 * 60 * 1000;
  return `${new Date(istMs).toISOString().replace("T", " ").slice(0, 19)} IST`;
}

function formatNumber(n) {
  return Number.isFinite(n) ? n.toLocaleString("en-US") : "0";
}

function buildReports() {
  const engine = new RulebookEngine();
  const evaluation = engine.evaluate(CANDIDATE_FILMS);
  const includedMap = new Map(evaluation.includedFilms.map((f) => [f.candidate.slug, f]));
  const excludedMap = new Map(evaluation.excludedFilms.map((e) => [e.candidate.slug, e]));
  const featuredCount = evaluation.includedFilms.filter((f) => f.featured).length;
  const generatedAt = formatIstNow();

  const lines = [
    "================================================================================",
    "DUPUR MATINEE — COMPLETE CONSIDERED MOVIES ARCHIVE & SEARCHABLE METADATA LEDGER",
    "================================================================================",
    `Rulebook Version : ${evaluation.rulebook.version}`,
    `Generated (IST)  : ${generatedAt}`,
    `Source Module    : src/data/candidates.ts -> RulebookEngine.evaluate()`,
    `Totals           : ${evaluation.totalCandidatesEvaluated} Considered | ${evaluation.gatePassedCount} Gates Passed | ${evaluation.includedFilms.length} Included | ${featuredCount} Featured | ${evaluation.excludedFilms.length} Excluded`,
    "",
    "Segment Breakdown (Included Canon):",
  ];

  const compactLines = [
    `Dupur Matinee (v${evaluation.rulebook.version}) — ${evaluation.totalCandidatesEvaluated} Considered | ${evaluation.includedFilms.length} Included | ${featuredCount} Featured | ${evaluation.excludedFilms.length} Excluded`,
    `Generated: ${generatedAt}`,
    "",
  ];

  for (const seg of evaluation.segmentBalances) {
    lines.push(
      `  - ${seg.label.padEnd(25)} | Years ${seg.yearRange.padEnd(10)} | Included: ${String(seg.includedCount).padStart(2)} | Featured: ${String(seg.featuredCount).padStart(2)} | Mean Score: ${seg.averageScore.toFixed(1)}`,
    );
  }

  lines.push("", "Quick Search Tips: Search by title, Bengali title, year, IMDb ID (tt...), TMDB ID,", "director, actor, franchise (Kakababu, Eken Babu, Feluda), FEATURED, INCLUDED, or EXCLUDED.", "");
  lines.push("--------------------------------------------------------------------------------");

  const totalDigits = String(CANDIDATE_FILMS.length).length;

  CANDIDATE_FILMS.forEach((c, idx) => {
    const num = String(idx + 1).padStart(totalDigits, "0");
    const inc = includedMap.get(c.slug);
    const exc = excludedMap.get(c.slug);

    const disposition = inc ? (inc.featured ? "FEATURED" : "INCLUDED") : "EXCLUDED";
    const scoreText = inc
      ? `${inc.totalScore.toFixed(1)}/100 (Canon #${inc.canonRank})`
      : exc?.partialScore !== null && exc?.partialScore !== undefined
        ? `${exc.partialScore.toFixed(1)}/100 (Below cutoff)`
        : "N/A (Gate Drop)";

    const segmentText = inc ? inc.segmentLabel : `${c.track} (${c.scope})`;
    const mixBucket = inc ? (isHitOrGoldenTier(inc) ? "70% Hit/Golden" : "30% Other") : "Excluded";

    const compactScore = inc
      ? inc.totalScore.toFixed(1)
      : exc?.partialScore !== null && exc?.partialScore !== undefined
        ? exc.partialScore.toFixed(1)
        : "gate-drop";
    const compactSegment = inc ? inc.segmentLabel : exc?.reasonCode ?? c.track;
    compactLines.push(
      `${num}. ${c.title} (${c.year})${c.bengaliTitle ? ` [${c.bengaliTitle}]` : ""} — ${disposition} | ${compactScore} | ${compactSegment} | ${c.director} | ${c.imdbId ?? "none"}`,
    );

    lines.push(`[#${num}] ${c.title} (${c.year})${c.bengaliTitle ? ` | ${c.bengaliTitle}` : ""} | ${disposition} | ${scoreText}`);
    lines.push(
      `  IDs          : IMDb=${c.imdbId ?? "none"} | TMDB=${c.tmdbId ?? "none"} | Slug=${c.slug}${c.franchise ? ` | Franchise=${c.franchise}` : ""}`,
    );
    lines.push(
      `  Track/Format : Track=${c.track} | Segment=${segmentText} | HomeMix=${mixBucket} | Language=${c.language} | Industry=${c.industry}`,
    );
    lines.push(
      `  Release      : Date=${c.releaseDate} | Runtime=${c.runtimeMinutes} min | Genres=${c.genres.join(", ")}`,
    );
    lines.push(
      `  Credits      : Director=${c.director} | Cast=${c.leadCast.join(", ")}`,
    );
    lines.push(
      `  Signals      : BoxOffice=${c.signals.boxOfficeVerdict} | Soundtrack=${c.signals.soundtrackLabel} (YT ${formatNumber(c.signals.youtubeOfficialViews)}) | IMDb=${c.signals.imdbRating.toFixed(1)} (${formatNumber(c.signals.imdbVotes)} votes) | Letterboxd=${c.signals.letterboxdRating.toFixed(1)} (${formatNumber(c.signals.letterboxdWatches)} watches)`,
    );

    if (inc) {
      const pText = inc.pillars.map((p) => `${p.pillarId}=${p.earnedPoints.toFixed(1)}/${p.maxPoints}`).join(" | ");
      lines.push(`  Pillars      : ${pText}`);
      lines.push(`  Decision     : ${inc.featured ? inc.featuredReason : "Included (All gates G1-G5 passed)"}${inc.headliner ? " [Headliner]" : ""}`);
    } else if (exc) {
      lines.push(`  Decision     : Dropped at ${exc.stageDropped} (${exc.reasonCode}) — ${exc.exactReason}`);
    }

    if (c.signals.milestoneNote) {
      lines.push(`  Note         : ${c.signals.milestoneNote}`);
    }
    if (c.signals.remakeOf) {
      lines.push(`  Adaptation   : Remake / adaptation of ${c.signals.remakeOf}`);
    }
    lines.push(`  Artwork      : Poster=https://image.tmdb.org/t/p/w500${c.posterPath ?? ""} | Backdrop=https://image.tmdb.org/t/p/w1280${c.backdropPath ?? ""}`);
    lines.push(`  Sources      : ${c.sources.join(", ")}`);
    lines.push(`  Overview     : ${c.overview}`);
    lines.push("--------------------------------------------------------------------------------");
  });

  return {
    detailed: `${lines.join("\n")}\n`,
    compact: `${compactLines.join("\n")}\n`,
  };
}

const { detailed, compact } = buildReports();
await Promise.all([
  writeFile(OUTPUT_PATH, detailed, "utf8"),
  writeFile(COMPACT_OUTPUT_PATH, compact, "utf8"),
]);
console.log(`Synced considered-movies.txt & movies-list.txt (${CANDIDATE_FILMS.length} total considered movies).`);
