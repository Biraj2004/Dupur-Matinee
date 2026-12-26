interface FilmItem {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly bengaliTitle: string | null;
  readonly track: string;
  readonly year: number;
  readonly runtimeMinutes: number;
  readonly segment: "foundation" | "golden" | "late" | "detective" | "ray-classics";
  readonly segmentLabel: string;
  readonly director: string;
  readonly leadCast: readonly string[];
  readonly genres: readonly string[];
  readonly overview: string;
  readonly posterUrl: string;
  readonly tmdbFallbackUrl: string | null;
  readonly imdbRating: number;
  readonly boxOfficeVerdict: string;
  readonly soundtrackLabel: string;
  readonly remakeOf: string | null;
  readonly milestoneNote: string | null;
  readonly totalScore: number;
  readonly featured: boolean;
  readonly featuredReason: string;
  readonly headliner: boolean;
  readonly canonRank: number;
  readonly dailyRank: number;
  readonly pillars: readonly {
    readonly pillarId: string;
    readonly pillarName: string;
    readonly maxPoints: number;
    readonly earnedPoints: number;
    readonly rationale: string;
  }[];
}

interface ShowcaseRow {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly totalCount: number;
  readonly items: readonly FilmItem[];
}

interface CollectionResponse {
  readonly istDate: string;
  readonly istTimestamp: string;
  readonly rulebookVersion: string;
  readonly totalConsidered: number;
  readonly totalIncluded: number;
  readonly totalFeatured: number;
  readonly totalExcluded: number;
  readonly showcaseRows: readonly ShowcaseRow[];
  readonly films: readonly FilmItem[];
}

const navArchiveCountEl = document.getElementById("nav-archive-count") as HTMLSpanElement;
const heroTotalPillEl = document.getElementById("hero-total-pill") as HTMLSpanElement;
const headerIstBadgeEl = document.getElementById("header-ist-badge") as HTMLSpanElement;
const manifestPreviewEl = document.getElementById("manifest-url-preview") as HTMLElement;
const copyManifestBtn = document.getElementById("copy-manifest-btn") as HTMLButtonElement;
const copyManifestLabel = document.getElementById("copy-manifest-label") as HTMLSpanElement;
const installStremioLink = document.getElementById("install-stremio-link") as HTMLAnchorElement;
const installExpiryLineEl = document.getElementById("install-expiry-line") as HTMLParagraphElement;
const rotateManifestBtn = document.getElementById("rotate-manifest-btn") as HTMLButtonElement;
const footerManifestLinkEl = document.getElementById("footer-manifest-link") as HTMLAnchorElement | null;
const installStatsLineEl = document.getElementById("install-stats-line") as HTMLSpanElement;
const showcaseRowsEl = document.getElementById("showcase-rows") as HTMLDivElement;

const collectionDateEl = document.getElementById("collection-ist-date") as HTMLSpanElement;
const collectionTotalBadgeEl = document.getElementById("collection-total-badge") as HTMLSpanElement;
const collectionCountEl = document.getElementById("collection-count") as HTMLSpanElement;
const segmentFilterBtns = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-segment-filter]"));
const searchInput = document.getElementById("collection-search") as HTMLInputElement;
const sortSelect = document.getElementById("collection-sort") as HTMLSelectElement;
const movieGridEl = document.getElementById("movie-grid") as HTMLDivElement;

const modalBackdropEl = document.getElementById("audit-modal-backdrop") as HTMLDivElement;
const modalPanelEl = document.getElementById("audit-modal-panel") as HTMLDivElement;
const mobileMenuBtn = document.getElementById("mobile-menu-btn") as HTMLButtonElement | null;
const mobileNavDrawerEl = document.getElementById("mobile-nav-drawer") as HTMLDivElement | null;
const mobileNavBackdropEl = document.getElementById("mobile-nav-backdrop") as HTMLDivElement | null;
const mobileMenuCloseBtn = document.getElementById("mobile-menu-close") as HTMLButtonElement | null;
const mobileArchiveCountEl = document.getElementById("mobile-archive-count") as HTMLSpanElement | null;
const mobileIstLabelEl = document.getElementById("mobile-ist-label") as HTMLParagraphElement | null;
const headerEl = document.getElementById("site-header") as HTMLElement | null;
const mobileNavLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>("[data-mobile-nav-link]"));

let activeSegmentFilter = "all";
let allFilms: readonly FilmItem[] = [];
let lockedScrollY: number | null = null;
let activeScrollRaf: number | null = null;

function smoothScrollToY(targetY: number, durationMs = 320): void {
  if (activeScrollRaf !== null) {
    window.cancelAnimationFrame(activeScrollRaf);
    activeScrollRaf = null;
  }
  const clampedTarget = Math.max(0, Math.round(targetY));
  if (durationMs <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    window.scrollTo({ top: clampedTarget, left: 0, behavior: "instant" });
    return;
  }
  const startY = window.scrollY;
  const delta = clampedTarget - startY;
  if (Math.abs(delta) < 2) {
    window.scrollTo({ top: clampedTarget, left: 0, behavior: "instant" });
    return;
  }
  const startTime = performance.now();
  const step = (now: number) => {
    const progress = Math.min(1, (now - startTime) / durationMs);
    const eased = 1 - (1 - progress) ** 3;
    window.scrollTo({ top: Math.round(startY + delta * eased), left: 0, behavior: "instant" });
    if (progress < 1) {
      activeScrollRaf = window.requestAnimationFrame(step);
    } else {
      activeScrollRaf = null;
    }
  };
  activeScrollRaf = window.requestAnimationFrame(step);
}

function syncBackgroundScrollLock(): void {
  const modalOpen = !modalBackdropEl.classList.contains("hidden");
  const drawerOpen = Boolean(mobileNavDrawerEl && !mobileNavDrawerEl.classList.contains("hidden"));
  const shouldLock = modalOpen || drawerOpen;

  if (shouldLock && lockedScrollY === null) {
    lockedScrollY = window.scrollY;
    document.documentElement.style.setProperty("--scroll-lock-y", `${lockedScrollY}px`);
    document.documentElement.classList.add("scroll-locked");
    document.body.classList.add("scroll-locked");
  } else if (!shouldLock && lockedScrollY !== null) {
    const restoreY = lockedScrollY;
    lockedScrollY = null;
    document.documentElement.classList.remove("scroll-locked");
    document.body.classList.remove("scroll-locked");
    document.documentElement.style.removeProperty("--scroll-lock-y");
    window.scrollTo({ top: restoreY, left: 0, behavior: "instant" });
  }
}

function openMobileDrawer(): void {
  if (!mobileNavDrawerEl || !mobileMenuBtn) return;
  mobileNavDrawerEl.classList.remove("hidden");
  mobileMenuBtn.setAttribute("aria-expanded", "true");
  syncBackgroundScrollLock();
  mobileMenuCloseBtn?.focus({ preventScroll: true });
}

function closeMobileDrawer(restoreFocus = true): void {
  if (!mobileNavDrawerEl || !mobileMenuBtn || mobileNavDrawerEl.classList.contains("hidden")) return;
  mobileNavDrawerEl.classList.add("hidden");
  mobileMenuBtn.setAttribute("aria-expanded", "false");
  syncBackgroundScrollLock();
  if (restoreFocus) {
    mobileMenuBtn.focus({ preventScroll: true });
  }
}

function buildPosterCard(film: FilmItem, compactWidth = false): HTMLButtonElement {
  const card = document.createElement("button");
  card.type = "button";
  card.className = compactWidth
    ? "poster-card focus-ring group flex w-36 shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-rule bg-surface text-left sm:w-42"
    : "poster-card focus-ring group flex flex-col overflow-hidden rounded-xl border border-rule bg-surface text-left";
  card.addEventListener("click", () => openAuditModal(film));

  const media = document.createElement("div");
  media.className = "relative aspect-2/3 w-full overflow-hidden bg-surface-muted";

  const img = document.createElement("img");
  img.src = film.posterUrl;
  img.alt = `${film.title} (${film.year}) poster`;
  img.loading = "lazy";
  img.decoding = "async";
  img.className = "h-full w-full object-cover";
  img.addEventListener("error", () => {
    if (film.tmdbFallbackUrl && img.src !== film.tmdbFallbackUrl) {
      img.src = film.tmdbFallbackUrl;
    }
  });
  media.appendChild(img);

  if (film.featured) {
    const badge = document.createElement("span");
    badge.className = "font-mono-tabular absolute top-2 left-2 rounded-md bg-accent px-2 py-0.5 text-[10px] font-semibold text-paper shadow-xs";
    badge.textContent = "FEATURED";
    media.appendChild(badge);
  }

  const scoreBadge = document.createElement("span");
  scoreBadge.className = "font-mono-tabular absolute right-2 bottom-2 rounded-md bg-ink/85 px-2 py-0.5 text-[10px] font-semibold text-paper backdrop-blur-xs";
  scoreBadge.textContent = film.totalScore.toFixed(1);
  media.appendChild(scoreBadge);

  const body = document.createElement("div");
  body.className = "flex flex-1 flex-col justify-between gap-1 p-2.5 sm:p-3";

  const title = document.createElement("h3");
  title.className = "line-clamp-1 text-xs font-semibold text-ink group-hover:text-accent sm:text-sm";
  title.textContent = film.title;

  const meta = document.createElement("p");
  meta.className = "font-mono-tabular truncate text-[11px] text-ink-muted";
  meta.textContent = `${film.year} · ${film.boxOfficeVerdict}`;

  body.append(title, meta);
  card.append(media, body);
  return card;
}

function closeAuditModal(): void {
  modalBackdropEl.classList.add("hidden");
  modalBackdropEl.classList.remove("flex");
  syncBackgroundScrollLock();
}

function openAuditModal(film: FilmItem): void {
  modalPanelEl.replaceChildren();

  const header = document.createElement("div");
  header.className = "flex items-start justify-between gap-3 border-b border-rule pb-4";

  const titleGroup = document.createElement("div");
  const title = document.createElement("h3");
  title.id = "audit-modal-title";
  title.className = "font-display text-2xl font-semibold text-ink";
  title.textContent = `${film.title} (${film.year})`;

  const sub = document.createElement("p");
  sub.className = "mt-1 text-xs text-ink-muted";
  sub.textContent = `Dir. ${film.director} · ${film.leadCast.join(", ")} · ${film.runtimeMinutes} min · ${film.segmentLabel}`;
  titleGroup.append(title, sub);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "btn-tactile btn-secondary focus-ring min-h-9 shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold";
  closeBtn.textContent = "Close";
  closeBtn.addEventListener("click", closeAuditModal);

  header.append(titleGroup, closeBtn);

  const overview = document.createElement("p");
  overview.className = "mt-4 text-sm leading-relaxed text-ink";
  overview.textContent = film.overview;

  const metaNotes = document.createElement("div");
  metaNotes.className = "mt-3 flex flex-wrap gap-2 text-xs";

  const scoreChip = document.createElement("span");
  scoreChip.className = "font-mono-tabular rounded-full bg-ink px-3 py-1 font-semibold text-paper";
  scoreChip.textContent = `Dupur Score ${film.totalScore.toFixed(1)}/100 · Home Card #${film.dailyRank}`;
  metaNotes.appendChild(scoreChip);

  if (film.featured) {
    const featChip = document.createElement("span");
    featChip.className = "rounded-full bg-accent px-3 py-1 font-semibold text-paper";
    featChip.textContent = `Featured · ${film.featuredReason}`;
    metaNotes.appendChild(featChip);
  }
  if (film.milestoneNote) {
    const noteChip = document.createElement("span");
    noteChip.className = "rounded-full border border-rule bg-surface-muted px-3 py-1 text-ink-muted";
    noteChip.textContent = film.milestoneNote;
    metaNotes.appendChild(noteChip);
  }
  if (film.remakeOf) {
    const remakeChip = document.createElement("span");
    remakeChip.className = "rounded-full border border-rule bg-surface-muted px-3 py-1 text-ink-muted";
    remakeChip.textContent = `Official adaptation of ${film.remakeOf}`;
    metaNotes.appendChild(remakeChip);
  }

  const pillarsGrid = document.createElement("div");
  pillarsGrid.className = "mt-5 grid gap-3 sm:grid-cols-2";

  for (const pillar of film.pillars) {
    const box = document.createElement("div");
    box.className = "rounded-xl border border-rule bg-surface-muted/50 p-3.5";

    const pHead = document.createElement("div");
    pHead.className = "flex items-center justify-between text-xs font-semibold text-ink";
    const pName = document.createElement("span");
    pName.textContent = pillar.pillarName;
    const pVal = document.createElement("span");
    pVal.className = "font-mono-tabular text-accent";
    pVal.textContent = `${pillar.earnedPoints.toFixed(1)}/${pillar.maxPoints}`;
    pHead.append(pName, pVal);

    const pReason = document.createElement("p");
    pReason.className = "mt-1.5 text-[11px] leading-snug text-ink-muted";
    pReason.textContent = pillar.rationale;

    box.append(pHead, pReason);
    pillarsGrid.appendChild(box);
  }

  modalPanelEl.append(header, overview, metaNotes, pillarsGrid);
  modalBackdropEl.classList.remove("hidden");
  modalBackdropEl.classList.add("flex");
  syncBackgroundScrollLock();
  closeBtn.focus();
}

function renderShowcaseRows(rows: readonly ShowcaseRow[]): void {
  showcaseRowsEl.replaceChildren();
  for (const row of rows) {
    const section = document.createElement("div");
    section.className = "space-y-3";

    const head = document.createElement("div");
    head.className = "flex items-end justify-between gap-3";

    const titleWrap = document.createElement("div");
    const h3 = document.createElement("h3");
    h3.className = "text-base font-semibold text-ink sm:text-lg";
    h3.textContent = row.title;
    const sub = document.createElement("p");
    sub.className = "text-xs text-ink-muted";
    sub.textContent = row.subtitle;
    titleWrap.append(h3, sub);

    const countPill = document.createElement("span");
    countPill.className = "font-mono-tabular shrink-0 rounded-full border border-rule bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-muted";
    countPill.textContent = `${row.totalCount} films`;

    head.append(titleWrap, countPill);

    const scroller = document.createElement("div");
    scroller.className = "row-scroller flex snap-x snap-mandatory gap-3.5 overflow-x-auto pb-2";
    for (const item of row.items) {
      scroller.appendChild(buildPosterCard(item, true));
    }

    section.append(head, scroller);
    showcaseRowsEl.appendChild(section);
  }
}

function renderCollection(): void {
  const query = searchInput.value.trim().toLowerCase();
  const sortMode = sortSelect.value;

  let filtered = allFilms.filter((film) => {
    if (activeSegmentFilter === "featured" && !film.featured) return false;
    if (
      (activeSegmentFilter === "foundation" ||
        activeSegmentFilter === "golden" ||
        activeSegmentFilter === "late" ||
        activeSegmentFilter === "detective" ||
        activeSegmentFilter === "ray-classics") &&
      film.segment !== activeSegmentFilter
    ) {
      return false;
    }
    if (!query) return true;
    const hay = [film.title, film.director, film.segmentLabel, ...film.leadCast, ...film.genres, String(film.year)]
      .join(" ")
      .toLowerCase();
    return hay.includes(query);
  });

  filtered = [...filtered].sort((a, b) => {
    if (sortMode === "score") return b.totalScore - a.totalScore || a.canonRank - b.canonRank;
    if (sortMode === "year-asc") return a.year - b.year || b.totalScore - a.totalScore;
    if (sortMode === "year-desc") return b.year - a.year || b.totalScore - a.totalScore;
    return a.dailyRank - b.dailyRank;
  });

  movieGridEl.replaceChildren();
  collectionCountEl.textContent = String(filtered.length);

  if (filtered.length === 0) {
    const empty = document.createElement("p");
    empty.className = "col-span-full py-10 text-center text-sm text-ink-muted";
    empty.textContent = "No films matched your current filter.";
    movieGridEl.appendChild(empty);
    return;
  }

  for (const film of filtered) {
    movieGridEl.appendChild(buildPosterCard(film, false));
  }
}

let activeManifestUrl = "";
let mintInFlight = false;

function formatLocalDateTime(expiresUnix: number): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(expiresUnix * 1000));
}

async function mintOneYearLink(): Promise<void> {
  if (mintInFlight) return;
  mintInFlight = true;
  rotateManifestBtn.disabled = true;
  copyManifestBtn.disabled = true;
  try {
    const res = await fetch("/api/install", {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      manifestPreviewEl.textContent = "Install link unavailable right now";
      installExpiryLineEl.textContent =
        errData.error === "setup_unavailable"
          ? "Security signing key (PUBLIC_SETUP_KEY) is not configured on this worker."
          : errData.error === "setup_rate_limited"
            ? "Rate limit reached. Wait 60 seconds and click New 1-Year Link."
            : "Unable to mint encrypted 1-year manifest link.";
      activeManifestUrl = "";
      installStremioLink.href = "#install-heading";
      installStremioLink.setAttribute("aria-disabled", "true");
      return;
    }

    const data = (await res.json()) as {
      manifestPath: string;
      expires: number;
      istExpiresAt: string;
      lifetimeSeconds: number;
    };
    if (!/^\/dm1\.[A-Za-z0-9_-]+\/manifest\.json$/.test(data.manifestPath) || typeof data.expires !== "number") {
      throw new Error("Invalid install token payload");
    }

    activeManifestUrl = `${window.location.origin}${data.manifestPath}`;
    manifestPreviewEl.textContent = activeManifestUrl;
    installStremioLink.href = `stremio://${activeManifestUrl.replace(/^https?:\/\//, "")}`;
    installStremioLink.removeAttribute("aria-disabled");
    if (footerManifestLinkEl) {
      footerManifestLinkEl.href = activeManifestUrl;
      footerManifestLinkEl.target = "_blank";
      footerManifestLinkEl.rel = "noopener noreferrer";
      footerManifestLinkEl.textContent = "1-Year Manifest Link ↗";
    }

    const localExpiry = formatLocalDateTime(data.expires);
    installExpiryLineEl.textContent = `Valid 1 year (365 days) · Expires ${localExpiry} (${data.istExpiresAt})`;
  } catch {
    installExpiryLineEl.textContent = "Could not mint 1-year encrypted link. Click New 1-Year Link to retry.";
  } finally {
    mintInFlight = false;
    rotateManifestBtn.disabled = false;
    copyManifestBtn.disabled = false;
  }
}

async function init(): Promise<void> {
  void mintOneYearLink();

  try {
    const response = await fetch("/api/collection?v=2.3.0", { cache: "no-cache" });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as Partial<CollectionResponse>;
    if (!Array.isArray(data.showcaseRows) || !Array.isArray(data.films)) {
      throw new Error("Unexpected collection schema");
    }

    allFilms = data.films;
    const totalIncluded = data.totalIncluded ?? data.films.length;
    const totalConsidered = data.totalConsidered ?? data.films.length;
    const totalFeatured = data.totalFeatured ?? data.films.filter((f) => f.featured).length;
    const totalExcluded = data.totalExcluded ?? Math.max(0, totalConsidered - totalIncluded);

    navArchiveCountEl.textContent = String(totalIncluded);
    if (mobileArchiveCountEl) mobileArchiveCountEl.textContent = String(totalIncluded);
    heroTotalPillEl.textContent = `${totalIncluded} Films in Canon · ${totalConsidered} Considered`;
    headerIstBadgeEl.textContent = `IST ${data.istDate ?? "Daily"}`;
    if (mobileIstLabelEl) mobileIstLabelEl.textContent = `IST ${data.istDate ?? "Daily Rotation"}`;
    collectionDateEl.textContent = `IST ${data.istDate ?? "Daily"}`;
    collectionTotalBadgeEl.textContent = String(totalIncluded);
    installStatsLineEl.textContent =
      `${totalIncluded} verified films (${totalFeatured} Featured · Top 5 Ray · Kakababu & Eken Babu >= 2000 · ${totalExcluded} excluded from ${totalConsidered} considered).`;

    renderShowcaseRows(data.showcaseRows);
    renderCollection();
  } catch {
    installStatsLineEl.textContent = "Unable to load live archive data. Refresh to retry.";
    collectionTotalBadgeEl.textContent = "0";
    navArchiveCountEl.textContent = "0";
  }
}

copyManifestBtn.addEventListener("click", async () => {
  if (!activeManifestUrl) return;
  try {
    await navigator.clipboard.writeText(activeManifestUrl);
    copyManifestLabel.textContent = "Copied 1-Yr URL";
    window.setTimeout(() => {
      copyManifestLabel.textContent = "Copy Manifest URL";
    }, 1800);
  } catch {
    manifestPreviewEl.textContent = activeManifestUrl;
  }
});

rotateManifestBtn.addEventListener("click", () => {
  void mintOneYearLink();
});

for (const btn of segmentFilterBtns) {
  btn.addEventListener("click", () => {
    activeSegmentFilter = btn.dataset.segmentFilter ?? "all";
    for (const other of segmentFilterBtns) {
      const isSelected = other === btn;
      other.className = isSelected
        ? "btn-tactile focus-ring min-h-10 rounded-full border border-ink bg-ink px-4 py-1.5 text-xs font-semibold text-paper shadow-xs"
        : "btn-tactile btn-secondary focus-ring min-h-10 rounded-full px-4 py-1.5 text-xs font-semibold";
    }
    renderCollection();
  });
}

modalBackdropEl.addEventListener("click", (event) => {
  if (event.target === modalBackdropEl) closeAuditModal();
});

mobileMenuBtn?.addEventListener("click", () => {
  if (mobileNavDrawerEl?.classList.contains("hidden")) {
    openMobileDrawer();
  } else {
    closeMobileDrawer();
  }
});

mobileMenuCloseBtn?.addEventListener("click", () => closeMobileDrawer());
mobileNavBackdropEl?.addEventListener("click", () => closeMobileDrawer());

for (const link of mobileNavLinks) {
  link.addEventListener("click", () => closeMobileDrawer(false));
}

// Fast, exact sticky-header-aligned scrolling for section & back-to-top links
for (const anchor of Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'))) {
  const hash = anchor.getAttribute("href");
  if (!hash || hash.length < 2) continue;
  anchor.addEventListener("click", (event) => {
    if (hash === "#top") {
      event.preventDefault();
      closeMobileDrawer(false);
      if (window.location.hash) {
        history.replaceState(null, "", window.location.pathname + window.location.search);
      }
      smoothScrollToY(0, 300);
      return;
    }
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    event.preventDefault();
    closeMobileDrawer(false);
    const headerHeight = headerEl ? Math.ceil(headerEl.getBoundingClientRect().height) : 61;
    const extraOffset = hash === "#addon" ? 16 : 0;
    const destinationY = target.getBoundingClientRect().top + window.scrollY - headerHeight - extraOffset;
    if (window.location.hash !== hash) {
      history.replaceState(null, "", hash);
    }
    smoothScrollToY(destinationY, 340);
  });
}

window.matchMedia("(min-width: 768px)").addEventListener("change", (event) => {
  if (event.matches) closeMobileDrawer(false);
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!modalBackdropEl.classList.contains("hidden")) {
      closeAuditModal();
    } else if (mobileNavDrawerEl && !mobileNavDrawerEl.classList.contains("hidden")) {
      closeMobileDrawer();
    }
  }
});

searchInput.addEventListener("input", renderCollection);
sortSelect.addEventListener("change", renderCollection);

void init();
