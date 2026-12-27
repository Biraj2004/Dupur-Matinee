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
  readonly adaptationType: "official" | "reported" | null;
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
const collectionPaginationEl = document.getElementById("collection-pagination") as HTMLDivElement | null;

const INSTALL_STORAGE_KEY = "dupur_install_token_v1";
const COLLECTION_SESSION_KEY = "dupur_collection_v2";
const ARCHIVE_PAGE_STEP = 24;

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
let visibleArchiveLimit = ARCHIVE_PAGE_STEP;
let allFilms: readonly FilmItem[] = [];
let lockedScrollY: number | null = null;
let activeScrollRaf: number | null = null;
let searchDebounceTimer: number | null = null;

function cancelActiveScroll(): void {
  if (activeScrollRaf !== null) {
    window.cancelAnimationFrame(activeScrollRaf);
    activeScrollRaf = null;
  }
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function smoothScrollToY(targetY: number, durationMs?: number): void {
  cancelActiveScroll();
  const clampedTarget = Math.max(0, Math.round(targetY));
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    window.scrollTo(0, clampedTarget);
    return;
  }
  const startY = window.scrollY;
  const delta = clampedTarget - startY;
  if (Math.abs(delta) < 2) {
    window.scrollTo(0, clampedTarget);
    return;
  }
  const duration = durationMs ?? Math.round(Math.min(820, Math.max(460, Math.abs(delta) * 0.28)));
  const startTime = performance.now();
  const step = (now: number) => {
    const progress = Math.min(1, (now - startTime) / duration);
    const eased = easeInOutCubic(progress);
    window.scrollTo(0, Math.round(startY + delta * eased));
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
    remakeChip.textContent = film.adaptationType === "official"
      ? `Official adaptation of ${film.remakeOf}`
      : `Reported adaptation of ${film.remakeOf}`;
    metaNotes.appendChild(remakeChip);
  }

  let adaptationDisclaimer: HTMLParagraphElement | null = null;
  if (film.remakeOf) {
    adaptationDisclaimer = document.createElement("p");
    adaptationDisclaimer.className = "mt-2 text-[11px] leading-snug text-ink-muted";
    adaptationDisclaimer.textContent =
      "Adaptation note: Film-to-film adaptations only, compiled from public film records. \"Official adaptation\" reflects credited or licensed remake rights; \"Reported adaptation\" reflects publicly cited plot similarities without verified licensing or legal claim.";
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

  modalPanelEl.append(header, overview, metaNotes);
  if (adaptationDisclaimer) {
    modalPanelEl.appendChild(adaptationDisclaimer);
  }
  modalPanelEl.appendChild(pillarsGrid);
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
  collectionPaginationEl?.replaceChildren();

  const sliceEnd = Math.min(filtered.length, visibleArchiveLimit);
  const shownFilms = filtered.slice(0, sliceEnd);
  collectionCountEl.textContent = filtered.length === shownFilms.length
    ? String(filtered.length)
    : `${shownFilms.length} of ${filtered.length}`;

  if (filtered.length === 0) {
    const empty = document.createElement("p");
    empty.className = "col-span-full py-10 text-center text-sm text-ink-muted";
    empty.textContent = "No films matched your current filter.";
    movieGridEl.appendChild(empty);
    return;
  }

  for (const film of shownFilms) {
    movieGridEl.appendChild(buildPosterCard(film, false));
  }

  if (collectionPaginationEl && filtered.length > shownFilms.length) {
    const remaining = filtered.length - shownFilms.length;
    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "btn-tactile btn-secondary focus-ring min-h-10 rounded-full px-5 py-2 text-xs font-semibold";
    moreBtn.textContent = `Show ${Math.min(ARCHIVE_PAGE_STEP, remaining)} More (${remaining} left)`;
    moreBtn.addEventListener("click", () => {
      visibleArchiveLimit += ARCHIVE_PAGE_STEP;
      renderCollection();
    });

    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "btn-tactile btn-secondary focus-ring min-h-10 rounded-full px-4 py-2 text-xs font-semibold text-ink-muted";
    allBtn.textContent = `Show All ${filtered.length}`;
    allBtn.addEventListener("click", () => {
      visibleArchiveLimit = filtered.length;
      renderCollection();
    });

    collectionPaginationEl.append(moreBtn, allBtn);
  }
}

let activeManifestUrl = "";
let mintInFlight = false;

interface StoredInstallPayload {
  readonly origin: string;
  readonly manifestPath: string;
  readonly expires: number;
  readonly istExpiresAt: string;
}

function applyMintedToken(data: { manifestPath: string; expires: number; istExpiresAt: string }): void {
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
}

function readCachedInstallLink(): StoredInstallPayload | null {
  try {
    const raw = window.localStorage.getItem(INSTALL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredInstallPayload>;
    const minValidUntil = Math.floor(Date.now() / 1000) + 30 * 86_400;
    if (
      parsed.origin === window.location.origin &&
      typeof parsed.manifestPath === "string" &&
      /^\/dm1\.[A-Za-z0-9_-]+\/manifest\.json$/.test(parsed.manifestPath) &&
      typeof parsed.expires === "number" &&
      parsed.expires > minValidUntil &&
      typeof parsed.istExpiresAt === "string"
    ) {
      return parsed as StoredInstallPayload;
    }
  } catch {
    // Storage access may be disabled in private contexts
  }
  return null;
}

function saveCachedInstallLink(payload: StoredInstallPayload): void {
  try {
    window.localStorage.setItem(INSTALL_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota/storage errors
  }
}

function formatLocalDateTime(expiresUnix: number): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(expiresUnix * 1000));
}

async function mintOneYearLink(forceRefresh = false): Promise<void> {
  if (!forceRefresh) {
    const cached = readCachedInstallLink();
    if (cached) {
      applyMintedToken(cached);
      return;
    }
  }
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

    saveCachedInstallLink({
      origin: window.location.origin,
      manifestPath: data.manifestPath,
      expires: data.expires,
      istExpiresAt: data.istExpiresAt,
    });
    applyMintedToken(data);
  } catch {
    installExpiryLineEl.textContent = "Could not mint 1-year encrypted link. Click New 1-Year Link to retry.";
  } finally {
    mintInFlight = false;
    rotateManifestBtn.disabled = false;
    copyManifestBtn.disabled = false;
  }
}

function getCurrentIstDateClient(): string {
  return new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

function readCachedCollection(): Partial<CollectionResponse> | null {
  try {
    const raw = window.sessionStorage.getItem(COLLECTION_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      istDate?: string;
      windowBucket?: number;
      data?: Partial<CollectionResponse>;
    };
    const currentBucket = Math.floor(Date.now() / 21_600_000);
    if (
      parsed.istDate === getCurrentIstDateClient() &&
      parsed.windowBucket === currentBucket &&
      parsed.data &&
      Array.isArray(parsed.data.showcaseRows) &&
      Array.isArray(parsed.data.films)
    ) {
      return parsed.data;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function saveCachedCollection(data: Partial<CollectionResponse>): void {
  try {
    window.sessionStorage.setItem(
      COLLECTION_SESSION_KEY,
      JSON.stringify({
        istDate: data.istDate ?? getCurrentIstDateClient(),
        windowBucket: Math.floor(Date.now() / 21_600_000),
        data,
      }),
    );
  } catch {
    // Ignore storage errors
  }
}

function hydrateCollection(data: Partial<CollectionResponse>): void {
  if (!Array.isArray(data.showcaseRows) || !Array.isArray(data.films)) {
    throw new Error("Unexpected collection schema");
  }
  allFilms = data.films;
  const totalIncluded = data.totalIncluded ?? data.films.length;
  const totalConsidered = data.totalConsidered ?? data.films.length;
  const totalFeatured = data.totalFeatured ?? data.films.filter((f) => f.featured).length;
  const totalExcluded = data.totalExcluded ?? Math.max(0, totalConsidered - totalIncluded);
  const detectiveCount = data.films.filter((f) => f.segment === "detective").length;
  const rayCount = data.films.filter((f) => f.segment === "ray-classics").length;

  navArchiveCountEl.textContent = String(totalIncluded);
  if (mobileArchiveCountEl) mobileArchiveCountEl.textContent = String(totalIncluded);
  heroTotalPillEl.textContent = `${totalIncluded} Films in Canon · ${totalConsidered} Considered`;
  headerIstBadgeEl.textContent = `IST ${data.istDate ?? "Daily"}`;
  if (mobileIstLabelEl) mobileIstLabelEl.textContent = `IST ${data.istDate ?? "Daily Rotation"}`;
  collectionDateEl.textContent = `IST ${data.istDate ?? "Daily"}`;
  collectionTotalBadgeEl.textContent = String(totalIncluded);
  installStatsLineEl.textContent =
    `${totalIncluded} verified films (${totalFeatured} Featured · Top ${rayCount} Ray · Kakababu & Eken Babu >= 2000 · ${totalExcluded} excluded from ${totalConsidered} considered).`;

  const statValues: Record<string, string> = {
    included: String(totalIncluded),
    considered: String(totalConsidered),
    featured: String(totalFeatured),
    excluded: String(totalExcluded),
    detective: String(detectiveCount),
    ray: String(rayCount),
  };
  for (const el of Array.from(document.querySelectorAll<HTMLElement>("[data-stat]"))) {
    const key = el.dataset.stat;
    if (key && statValues[key] !== undefined) {
      el.textContent = statValues[key];
    }
  }

  renderShowcaseRows(data.showcaseRows);
  renderCollection();
}

async function init(): Promise<void> {
  void mintOneYearLink(false);

  const cachedCollection = readCachedCollection();
  if (cachedCollection) {
    hydrateCollection(cachedCollection);
  }

  try {
    const response = await fetch("/api/collection", { cache: "no-cache" });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as Partial<CollectionResponse>;
    const changed =
      !cachedCollection ||
      cachedCollection.totalIncluded !== data.totalIncluded ||
      cachedCollection.totalConsidered !== data.totalConsidered ||
      cachedCollection.istDate !== data.istDate ||
      (cachedCollection.films?.length ?? 0) !== (data.films?.length ?? 0);
    if (changed) {
      hydrateCollection(data);
    }
    saveCachedCollection(data);
  } catch {
    if (!cachedCollection) {
      installStatsLineEl.textContent = "Unable to load live archive data. Refresh to retry.";
      collectionTotalBadgeEl.textContent = "0";
      navArchiveCountEl.textContent = "0";
    }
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
  void mintOneYearLink(true);
});

for (const btn of segmentFilterBtns) {
  btn.addEventListener("click", () => {
    activeSegmentFilter = btn.dataset.segmentFilter ?? "all";
    visibleArchiveLimit = ARCHIVE_PAGE_STEP;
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

// Smooth, distance-adaptive sticky-header-aligned scrolling for section & back-to-top links
window.addEventListener("wheel", cancelActiveScroll, { passive: true });
window.addEventListener("touchstart", cancelActiveScroll, { passive: true });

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
      smoothScrollToY(0);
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
    smoothScrollToY(destinationY);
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

searchInput.addEventListener("input", () => {
  if (searchDebounceTimer !== null) window.clearTimeout(searchDebounceTimer);
  searchDebounceTimer = window.setTimeout(() => {
    visibleArchiveLimit = ARCHIVE_PAGE_STEP;
    renderCollection();
  }, 160);
});
sortSelect.addEventListener("change", () => {
  visibleArchiveLimit = ARCHIVE_PAGE_STEP;
  renderCollection();
});

void init();
