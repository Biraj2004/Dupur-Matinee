import type { ConsideredCandidateRecord, DailyRunReport, EvaluatedFilm } from "../domain/types.ts";

const versionEl = document.getElementById("sum-version") as HTMLElement;
const timestampEl = document.getElementById("sum-timestamp") as HTMLElement;
const seedEl = document.getElementById("sum-seed") as HTMLElement;
const kpisEl = document.getElementById("sum-kpis") as HTMLDivElement;
const sourcesTbody = document.getElementById("tbl-sources") as HTMLTableSectionElement;
const consideredTotalLabel = document.getElementById("considered-total-label") as HTMLSpanElement;
const consideredDispositionSelect = document.getElementById("considered-disposition-filter") as HTMLSelectElement;
const consideredSearchInput = document.getElementById("considered-search") as HTMLInputElement;
const consideredTbody = document.getElementById("tbl-considered") as HTMLTableSectionElement;
const exclusionsTbody = document.getElementById("tbl-exclusions") as HTMLTableSectionElement;
const segmentsTbody = document.getElementById("tbl-segments") as HTMLTableSectionElement;
const scorecardTbody = document.getElementById("tbl-scorecard") as HTMLTableSectionElement;
const scorecardFilter = document.getElementById("scorecard-filter") as HTMLInputElement;
const homeRowPreviewEl = document.getElementById("home-row-preview") as HTMLDivElement;
const bannerEl = document.getElementById("verification-banner") as HTMLDivElement;

let allConsideredRows: readonly ConsideredCandidateRecord[] = [];
let masterFilms: readonly EvaluatedFilm[] = [];

function createCell(text: string, className = "px-4 py-2.5"): HTMLTableCellElement {
  const td = document.createElement("td");
  td.className = className;
  td.textContent = text;
  return td;
}

function createStatusBadge(label: string, tone: "green" | "red" | "amber"): HTMLSpanElement {
  const span = document.createElement("span");
  const styles: Record<"green" | "red" | "amber", string> = {
    green: "border-emerald-700/60 bg-emerald-950/70 text-emerald-300",
    red: "border-rose-700/60 bg-rose-950/70 text-rose-300",
    amber: "border-amber-700/60 bg-amber-950/70 text-amber-300",
  };
  span.className = `font-mono-tabular inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold ${styles[tone]}`;
  span.textContent = label;
  return span;
}

function renderConsideredTable(): void {
  const disp = consideredDispositionSelect.value;
  const q = consideredSearchInput.value.trim().toLowerCase();
  const visible = allConsideredRows.filter((row) => {
    if (disp !== "all" && row.disposition !== disp) return false;
    if (!q) return true;
    return [row.title, String(row.year), row.track, row.detail, row.imdbId ?? ""]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });

  consideredTbody.replaceChildren();
  visible.forEach((row, index) => {
    const tr = document.createElement("tr");
    tr.className = "hover:bg-ledger-bg/40";

    const gateTd = document.createElement("td");
    gateTd.className = "px-3 py-2";
    gateTd.appendChild(createStatusBadge(row.gatesPassed ? "PASS" : "FAIL", row.gatesPassed ? "green" : "red"));

    const dispTd = document.createElement("td");
    dispTd.className = "px-3 py-2";
    const tone = row.disposition === "FEATURED" ? "amber" : row.disposition === "INCLUDED" ? "green" : "red";
    dispTd.appendChild(createStatusBadge(row.disposition, tone));

    tr.append(
      createCell(String(index + 1), "font-mono-tabular px-3 py-2 text-ledger-muted"),
      createCell(row.title, "px-3 py-2 font-medium text-ledger-text"),
      createCell(String(row.year), "font-mono-tabular px-3 py-2 text-ledger-muted"),
      createCell(row.track, "font-mono-tabular px-3 py-2 text-ledger-muted"),
      gateTd,
      createCell(row.score !== null ? row.score.toFixed(1) : "—", "font-mono-tabular px-3 py-2 text-right text-ledger-text"),
      dispTd,
      createCell(row.detail, "px-3 py-2 text-ledger-muted"),
    );
    consideredTbody.appendChild(tr);
  });
}

function renderScorecard(films: readonly EvaluatedFilm[]): void {
  const q = scorecardFilter.value.trim().toLowerCase();
  const visible = films.filter((f) => {
    if (!q) return true;
    return [f.candidate.title, String(f.candidate.year), f.segmentLabel, f.candidate.signals.boxOfficeVerdict]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });

  scorecardTbody.replaceChildren();
  for (const film of visible) {
    const tr = document.createElement("tr");
    tr.className = "hover:bg-ledger-bg/40";

    const p1 = film.pillars.find((p) => p.pillarId === "P1")?.earnedPoints ?? 0;
    const p2 = film.pillars.find((p) => p.pillarId === "P2")?.earnedPoints ?? 0;
    const p3 = film.pillars.find((p) => p.pillarId === "P3")?.earnedPoints ?? 0;
    const p4 = film.pillars.find((p) => p.pillarId === "P4")?.earnedPoints ?? 0;

    const statusTd = document.createElement("td");
    statusTd.className = "px-3 py-2";
    statusTd.appendChild(
      createStatusBadge(film.featured ? "FEATURED" : "INCLUDED", film.featured ? "amber" : "green"),
    );

    tr.append(
      createCell(String(film.canonRank), "font-mono-tabular px-3 py-2 text-ledger-muted"),
      createCell(film.candidate.title, "px-3 py-2 font-medium text-ledger-text"),
      createCell(String(film.candidate.year), "font-mono-tabular px-3 py-2 text-ledger-muted"),
      createCell(film.segmentLabel, "px-3 py-2 text-ledger-muted"),
      createCell(film.candidate.signals.boxOfficeVerdict, "px-3 py-2 text-ledger-text"),
      createCell(p1.toFixed(1), "font-mono-tabular px-3 py-2 text-right text-ledger-muted"),
      createCell(p2.toFixed(1), "font-mono-tabular px-3 py-2 text-right text-ledger-muted"),
      createCell(p3.toFixed(1), "font-mono-tabular px-3 py-2 text-right text-ledger-muted"),
      createCell(p4.toFixed(1), "font-mono-tabular px-3 py-2 text-right text-ledger-muted"),
      createCell(film.totalScore.toFixed(1), "font-mono-tabular px-3 py-2 text-right font-semibold text-ledger-text"),
      statusTd,
    );
    scorecardTbody.appendChild(tr);
  }
}

async function init(): Promise<void> {
  const res = await fetch("/api/summary?v=2.3.0", { cache: "no-cache" });
  if (!res.ok) return;
  const report = (await res.json()) as DailyRunReport;

  versionEl.textContent = `v${report.rulebook.version}`;
  timestampEl.textContent = report.istTimestamp;
  seedEl.textContent = report.shuffleSeed;
  consideredTotalLabel.textContent = String(report.totalCandidatesEvaluated);

  const kpis: readonly { label: string; value: number }[] = [
    { label: "Total Titles Considered", value: report.totalCandidatesEvaluated },
    { label: "Gates Passed (G1-G5)", value: report.gatePassedCount },
    { label: "Total Archive Included", value: report.includedCount },
    { label: "Featured Icons", value: report.featuredCount },
    { label: "Excluded Logged", value: report.excludedCount },
  ];
  kpisEl.replaceChildren();
  for (const kpi of kpis) {
    const card = document.createElement("div");
    card.className = "rounded-xl border border-ledger-border bg-ledger-surface px-4 py-3";
    const lbl = document.createElement("p");
    lbl.className = "text-[11px] text-ledger-muted";
    lbl.textContent = kpi.label;
    const val = document.createElement("p");
    val.className = "font-mono-tabular mt-1 text-xl font-semibold text-ledger-text";
    val.textContent = String(kpi.value);
    card.append(lbl, val);
    kpisEl.appendChild(card);
  }

  sourcesTbody.replaceChildren();
  for (const row of report.sourceTables) {
    const tr = document.createElement("tr");
    const statusTd = document.createElement("td");
    statusTd.className = "px-4 py-2.5";
    statusTd.appendChild(createStatusBadge(row.status, row.status === "USED" ? "green" : "red"));
    tr.append(
      createCell(row.source, "px-4 py-2.5 font-medium text-ledger-text"),
      createCell(row.tableName, "px-4 py-2.5 text-ledger-muted"),
      statusTd,
      createCell(String(row.rawRows), "font-mono-tabular px-4 py-2.5 text-right text-ledger-text"),
      createCell(row.reason, "px-4 py-2.5 text-ledger-muted"),
    );
    sourcesTbody.appendChild(tr);
  }

  allConsideredRows = report.allConsidered;
  renderConsideredTable();

  exclusionsTbody.replaceChildren();
  for (const ex of report.excludedFilms) {
    const tr = document.createElement("tr");
    const stageTd = document.createElement("td");
    stageTd.className = "px-4 py-2.5";
    stageTd.appendChild(createStatusBadge(ex.stageDropped, "red"));
    tr.append(
      createCell(String(ex.candidate.year), "font-mono-tabular px-4 py-2.5 text-ledger-muted"),
      createCell(ex.candidate.title, "px-4 py-2.5 font-medium text-ledger-text"),
      createCell(`${ex.candidate.track} · ${ex.candidate.scope}`, "px-4 py-2.5 text-ledger-muted"),
      stageTd,
      createCell(ex.exactReason, "px-4 py-2.5 text-ledger-muted"),
    );
    exclusionsTbody.appendChild(tr);
  }

  segmentsTbody.replaceChildren();
  for (const seg of report.segmentBalances) {
    const tr = document.createElement("tr");
    tr.append(
      createCell(seg.label, "px-4 py-2.5 font-medium text-ledger-text"),
      createCell(seg.yearRange, "font-mono-tabular px-4 py-2.5 text-ledger-muted"),
      createCell(String(seg.includedCount), "font-mono-tabular px-4 py-2.5 text-right text-ledger-text"),
      createCell(String(seg.featuredCount), "font-mono-tabular px-4 py-2.5 text-right text-amber-300"),
      createCell(seg.averageScore.toFixed(1), "font-mono-tabular px-4 py-2.5 text-right text-ledger-text"),
    );
    segmentsTbody.appendChild(tr);
  }

  masterFilms = report.includedFilms;
  renderScorecard(masterFilms);

  homeRowPreviewEl.replaceChildren();
  const snap = report.homeRowSnapshot;
  const snapHeader = document.createElement("div");
  snapHeader.className = "mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-ledger-border pb-2.5";
  const snapTitle = document.createElement("span");
  snapTitle.className = "font-semibold text-ledger-text";
  snapTitle.textContent = `${snap.catalogName} (${snap.catalogId}) — ${snap.totalItems} Total · Page 1 (${snap.pageSizeAnalyzed} cards): ${snap.hitGoldenCountInPage} Hit/Golden (${snap.hitGoldenPercent}%) + ${snap.otherCountInPage} Detective/Ray/Other (${snap.otherPercent}%)`;
  snapHeader.appendChild(snapTitle);

  const ol = document.createElement("ol");
  ol.className = "grid gap-2 sm:grid-cols-2 lg:grid-cols-3";
  for (const item of snap.topPreviewTitles) {
    const li = document.createElement("li");
    li.className = "flex items-center justify-between gap-2 rounded-lg border border-ledger-border/70 bg-ledger-bg/50 px-3 py-2";
    const left = document.createElement("span");
    left.className = "truncate text-ledger-text";
    left.textContent = `${item.rank}. ${item.title} (${item.year})`;
    const right = document.createElement("span");
    right.className = `font-mono-tabular shrink-0 text-[11px] ${item.mixBucket === "Hit/Golden" ? "text-amber-300" : "text-emerald-300"}`;
    right.textContent = `${item.mixBucket} · ${item.score.toFixed(1)}`;
    li.append(left, right);
    ol.appendChild(li);
  }
  homeRowPreviewEl.append(snapHeader, ol);

  bannerEl.textContent = report.verificationSummary;
}

let consideredTimer: number | null = null;
let scorecardTimer: number | null = null;
consideredDispositionSelect.addEventListener("change", renderConsideredTable);
consideredSearchInput.addEventListener("input", () => {
  if (consideredTimer !== null) window.clearTimeout(consideredTimer);
  consideredTimer = window.setTimeout(renderConsideredTable, 140);
});
scorecardFilter.addEventListener("input", () => {
  if (scorecardTimer !== null) window.clearTimeout(scorecardTimer);
  scorecardTimer = window.setTimeout(() => renderScorecard(masterFilms), 140);
});
void init();
