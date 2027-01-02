import type { EvaluatedFilm } from "../domain/types.ts";

export interface PosterKeys {
  readonly tmdbApiKey?: string;
  readonly mdblistApiKey?: string;
}

export interface IPosterProvider {
  buildUpstreamUrl(film: EvaluatedFilm, keys: PosterKeys): URL | undefined;
}

export interface IArtworkCache {
  match(key: Request): Promise<Response | undefined>;
  put(key: Request, response: Response): Promise<void>;
}

const POSTER_BUDGET_MS = 2_800;
const MAX_POSTER_BYTES = 4 * 1024 * 1024;
const SAFE_IMAGE_CT = /^image\/(?!svg\+xml\b)[a-z0-9.+-]+(?:\s*;|$)/i;

// Exact SHA-256 digests of PostersPlus's "Unknown Title" fallback images.
export const UNKNOWN_POSTER_PLACEHOLDER_DIGESTS: ReadonlySet<string> = new Set([
  "c0306e06c9ea97c575c4a46ad9428221cb3479fb6337a412c22d5ccfab5f94c5",
  "775e725d28bb519740beb87649cf9e605aec46e2017e9f927dde55ccf82fa8cf",
]);

/**
 * Pre-configured PostersPlus artwork provider.
 * Upstream credentials remain strictly server-side and are never emitted in client payloads.
 */
export class PostersPlusProvider implements IPosterProvider {
  private static readonly BASE_ENDPOINT = "https://postersplus.slokker.cc/poster";
  private static readonly PROFILE_PARAMS: readonly (readonly [string, string])[] = [
    ["type", "movie"],
    ["shape", "poster"],
    ["pc", "stremio_tv_nuvio"],
    ["tg", "off"],
    ["bgr", "off"],
    ["sm", "hidden"],
    ["_sm", "sash"],
    ["bp", "top_left"],
    ["fti", "1"],
    ["mw", "lb:.99,tk:.01"],
    ["tw", "tk:.8,rt:.2"],
    ["rdm", "0"],
    ["uoa", "1"],
    ["psa", "tvdb"],
    ["apa", "tvdb"],
    ["lp", "native_if_original,native,english,original"],
    ["fbs", "photoreal"],
    ["lmwr", "0.76"],
    ["lmhr", "0.22"],
    ["lbr", "0.07"],
    ["lba", "1"],
    ["lsh", "soft"],
    ["lfit", "optical"],
    ["cg", "0"],
    ["afs", "0"],
    ["ol", "en"],
    ["bdm", "0"],
  ];

  buildUpstreamUrl(film: EvaluatedFilm, keys: PosterKeys): URL | undefined {
    if (!keys.tmdbApiKey || !keys.mdblistApiKey) return undefined;
    const url = new URL(PostersPlusProvider.BASE_ENDPOINT);
    if (film.candidate.tmdbId) {
      url.searchParams.set("tmdb_id", String(film.candidate.tmdbId));
    }
    if (film.candidate.imdbId) {
      url.searchParams.set("imdb_id", film.candidate.imdbId);
    }
    const stremioId = film.candidate.imdbId ?? (film.candidate.tmdbId ? `tmdb:${film.candidate.tmdbId}` : "");
    if (!stremioId) return undefined;
    url.searchParams.set("stremio_id", stremioId);

    for (const [k, v] of PostersPlusProvider.PROFILE_PARAMS) {
      url.searchParams.set(k, v);
    }
    url.searchParams.set("tmdb_key", keys.tmdbApiKey);
    url.searchParams.set("mdblist_key", keys.mdblistApiKey);
    return url;
  }
}

export class CloudflareEdgeArtworkCache implements IArtworkCache {
  private getDefaultCache(): Cache | undefined {
    try {
      const storage = typeof caches !== "undefined" ? (caches as CacheStorage & { default?: Cache }) : undefined;
      return storage?.default;
    } catch {
      return undefined;
    }
  }

  async match(key: Request): Promise<Response | undefined> {
    const cache = this.getDefaultCache();
    if (!cache) return undefined;
    try {
      return await cache.match(key);
    } catch {
      return undefined;
    }
  }

  async put(key: Request, response: Response): Promise<void> {
    const cache = this.getDefaultCache();
    if (!cache) return;
    try {
      await cache.put(key, response);
    } catch {
      // Edge cache errors must never break artwork delivery.
    }
  }
}

function posterResponseHeaders(extra: Record<string, string>): Record<string, string> {
  return {
    "access-control-allow-origin": "*",
    "cross-origin-resource-policy": "cross-origin",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    ...extra,
  };
}

async function sha256Hex(bytes: BufferSource): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function matchesImageMagicBytes(bytes: Uint8Array, contentType: string): boolean {
  const sig = (offset: number, text: string) =>
    Array.from(text).every((ch, idx) => bytes[offset + idx] === ch.charCodeAt(0));
  switch (contentType) {
    case "image/webp":
      return sig(0, "RIFF") && sig(8, "WEBP");
    case "image/jpeg":
    case "image/jpg":
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case "image/png":
      return sig(0, "\x89PNG\r\n\x1a\n");
    case "image/avif":
      return sig(4, "ftyp");
    default:
      return false;
  }
}

async function readBoundedBytes(response: Response, maxBytes: number): Promise<Uint8Array | undefined> {
  const cl = Number(response.headers.get("content-length"));
  if (Number.isFinite(cl) && cl > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    return undefined;
  }
  if (!response.body) return undefined;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return undefined;
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => undefined);
    return undefined;
  }
  if (total === 0) return undefined;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export type UpstreamFetch = (url: URL, init: RequestInit) => Promise<Response>;

/**
 * Serves curated-catalog-allowlisted posters via PostersPlus with Edge Cache,
 * bounded validation, placeholder detection, and TMDB native fallback.
 */
export class PosterService {
  private readonly provider: IPosterProvider;
  private readonly cache: IArtworkCache;
  private readonly fetchFn: UpstreamFetch;

  constructor(options?: {
    provider?: IPosterProvider;
    cache?: IArtworkCache;
    fetchFn?: UpstreamFetch;
  }) {
    this.provider = options?.provider ?? new PostersPlusProvider();
    this.cache = options?.cache ?? new CloudflareEdgeArtworkCache();
    this.fetchFn = options?.fetchFn ?? ((url, init) => fetch(url, init));
  }

  async servePoster(
    request: Request,
    film: EvaluatedFilm | undefined,
    keys: PosterKeys,
    options?: {
      readonly ctx?: ExecutionContext;
      readonly allowUpstream?: () => Promise<boolean>;
      readonly isPrivateToken?: boolean;
    },
  ): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: posterResponseHeaders({
          "access-control-allow-methods": "GET, HEAD, OPTIONS",
          "cache-control": "public, max-age=86400",
        }),
      });
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, {
        status: 405,
        headers: posterResponseHeaders({ allow: "GET, HEAD, OPTIONS", "cache-control": "no-store" }),
      });
    }
    // Strictly allowlist curated canon IDs only (prevents open-proxy abuse).
    if (!film) {
      return new Response(null, {
        status: 404,
        headers: posterResponseHeaders({ "cache-control": "public, max-age=300" }),
      });
    }

    const fallbackUrl = film.candidate.posterPath
      ? `https://image.tmdb.org/t/p/w500${film.candidate.posterPath}`
      : undefined;

    const finishRedirect = (cacheControl: string): Response => {
      if (!fallbackUrl) {
        return new Response(null, {
          status: 404,
          headers: posterResponseHeaders({ "cache-control": "no-store" }),
        });
      }
      return new Response(null, {
        status: 302,
        headers: posterResponseHeaders({
          location: fallbackUrl,
          "cache-control": cacheControl,
        }),
      });
    };

    const isPrivate = Boolean(options?.isPrivateToken);
    const cacheScope = isPrivate ? "private" : "public";
    const clientHitCacheControl = isPrivate
      ? "private, max-age=86400"
      : "public, max-age=21600, stale-while-revalidate=86400";
    const upstreamUrl = this.provider.buildUpstreamUrl(film, keys);
    if (!upstreamUrl) {
      return finishRedirect(`${cacheScope}, max-age=3600`);
    }

    const cacheKey = new Request(
      `https://cache.dupurmatinee.internal/poster/v1/${encodeURIComponent(film.candidate.slug)}`,
    );
    const cached = await this.cache.match(cacheKey);
    if (cached) {
      const ct = cached.headers.get("content-type") ?? "image/webp";
      const headers = posterResponseHeaders({
        "content-type": ct,
        "cache-control": clientHitCacheControl,
      });
      if (request.method === "HEAD") {
        await cached.body?.cancel().catch(() => undefined);
        return new Response(null, { status: 200, headers });
      }
      return new Response(cached.body, { status: 200, headers });
    }

    if (options?.allowUpstream && !(await options.allowUpstream())) {
      return finishRedirect("no-store");
    }

    let upstreamRes: Response;
    try {
      upstreamRes = await this.fetchFn(upstreamUrl, {
        method: "GET",
        redirect: "manual",
        headers: { accept: "image/webp,image/*;q=0.8" },
        signal: AbortSignal.timeout(POSTER_BUDGET_MS),
      });
    } catch {
      return finishRedirect("no-store");
    }

    if (!upstreamRes.ok) {
      await upstreamRes.body?.cancel().catch(() => undefined);
      const isPermanent = upstreamRes.status >= 400 && upstreamRes.status < 500 && upstreamRes.status !== 429;
      return finishRedirect(isPermanent ? `${cacheScope}, max-age=3600` : "no-store");
    }

    const contentType = upstreamRes.headers.get("content-type")?.trim() ?? "";
    if (!SAFE_IMAGE_CT.test(contentType)) {
      await upstreamRes.body?.cancel().catch(() => undefined);
      return finishRedirect(`${cacheScope}, max-age=3600`);
    }

    const bytes = await readBoundedBytes(upstreamRes, MAX_POSTER_BYTES);
    if (!bytes) {
      return finishRedirect("no-store");
    }

    const normalizedCt = contentType.split(";")[0].trim().toLowerCase();
    if (!matchesImageMagicBytes(bytes, normalizedCt)) {
      return finishRedirect(`${cacheScope}, max-age=3600`);
    }

    const digest = await sha256Hex(bytes);
    if (UNKNOWN_POSTER_PLACEHOLDER_DIGESTS.has(digest)) {
      return finishRedirect(`${cacheScope}, max-age=3600`);
    }

    const edgeStoreHeaders = posterResponseHeaders({
      "content-type": normalizedCt,
      "cache-control": "public, max-age=86400, stale-while-revalidate=604800",
    });

    if (options?.ctx) {
      const toCache = new Response(bytes, { status: 200, headers: edgeStoreHeaders });
      options.ctx.waitUntil(this.cache.put(cacheKey, toCache));
    }

    return new Response(request.method === "HEAD" ? null : bytes, {
      status: 200,
      headers: posterResponseHeaders({
        "content-type": normalizedCt,
        "cache-control": clientHitCacheControl,
      }),
    });
  }
}
