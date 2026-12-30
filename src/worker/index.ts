import { ArchiveService } from "../services/ArchiveService.ts";
import { PosterService } from "../artwork/posterService.ts";
import { parseStremioExtra } from "../stremio/protocol.ts";
import { acceptsHtmlResponse, htmlErrorResponse } from "../security/errorPage.ts";
import { apiJson, finishHead, sanitizeSecretString, stremioJson } from "../security/http.ts";
import {
  authenticatedStaticToken,
  deriveSecurityKeys,
  formatIstExpiryTimestamp,
  INSTALL_LIFETIME_SECONDS,
  mintInstallToken,
  verifyInstallToken,
  verifySignedPoster,
} from "../security/installToken.ts";

export interface WorkerEnv {
  ASSETS: Fetcher;
  PUBLIC_SETUP_KEY?: string;
  INSTALL_TOKEN?: string;
  TMDB_API_KEY?: string;
  MDBLIST_API_KEY?: string;
  PUBLIC_SETUP_LIMIT?: RateLimit;
  PUBLIC_INSTALL_LIMIT?: RateLimit;
  PUBLIC_POSTER_LIMIT?: RateLimit;
}

const archiveService = new ArchiveService();
const posterService = new PosterService();
const MAX_REQUEST_PATH_LENGTH = 8192;

function corsPreflight(): Response {
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, HEAD, OPTIONS",
      "access-control-allow-headers": "Content-Type",
      "access-control-max-age": "86400",
    },
  });
}

function buildSitemapXml(origin: string): string {
  const { istDate } = archiveService.getIstTiming();
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${origin}/</loc>
    <lastmod>${istDate}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${origin}/summary</loc>
    <lastmod>${istDate}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>
</urlset>
`;
}

function clientIpKey(request: Request): string {
  return request.headers.get("cf-connecting-ip")?.trim() || "local";
}

function safeDecodeSegment(value: string): string | undefined {
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

async function handleStremioProtocol(
  request: Request,
  url: URL,
  env: Partial<WorkerEnv>,
  ctx: ExecutionContext | undefined,
  tokenSegment: string,
  segments: readonly string[],
  rateLimitKey: string,
  secretList: readonly (string | undefined)[],
): Promise<Response> {
  if (request.method === "OPTIONS") {
    return corsPreflight();
  }
  if (url.pathname.length > MAX_REQUEST_PATH_LENGTH) {
    return stremioJson({}, 400);
  }

  // Poster delivery inside a valid 1-year tokenized addon URL
  if (segments.length === 2 && segments[0] === "poster") {
    const rawId = decodeURIComponent(segments[1]);
    const film = archiveService.findCanonFilmById(rawId);
    const posterLimiter = env.PUBLIC_POSTER_LIMIT;
    const keys = {
      tmdbApiKey: env.TMDB_API_KEY?.trim() || undefined,
      mdblistApiKey: env.MDBLIST_API_KEY?.trim() || undefined,
    };
    return posterService.servePoster(request, film, keys, {
      ctx,
      isPrivateToken: true,
      allowUpstream: posterLimiter
        ? async () => (await posterLimiter.limit({ key: rateLimitKey })).success
        : undefined,
    });
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return stremioJson({ error: "method_not_allowed" }, 405, { allow: "GET, HEAD, OPTIONS" });
  }

  // Unsupported Stremio addon resources on valid tokenized routes (catalog-only addon)
  if (segments[0] === "stream" || segments[0] === "subtitles") {
    if (acceptsHtmlResponse(request)) {
      return finishHead(
        htmlErrorResponse({
          statusCode: 501,
          title: "Resource Not Implemented",
          message:
            "Dupur Matinee provides rule-based Bengali cinema catalogs and metadata only. Stream playback and subtitles are handled by dedicated stream addons such as Torbox Library Sync or external providers.",
          path: url.pathname,
        }),
        request.method,
      );
    }
    return finishHead(
      stremioJson(
        {
          error: "not_implemented",
          message: "Dupur Matinee provides catalog and meta resources only.",
        },
        501,
      ),
      request.method,
    );
  }

  if (
    !url.pathname.endsWith(".json") ||
    url.search.length > 512 ||
    hasControlChars(url.search)
  ) {
    if (acceptsHtmlResponse(request)) {
      return finishHead(
        htmlErrorResponse({
          statusCode: 400,
          title: "Invalid Addon Route",
          message:
            "This addon endpoint expects a valid manifest, catalog, or meta request. Return to the main site to copy or install your 1-year link.",
          path: url.pathname,
        }),
        request.method,
      );
    }
    return finishHead(stremioJson({}, 400), request.method);
  }

  if (env.PUBLIC_INSTALL_LIMIT) {
    try {
      const { success } = await env.PUBLIC_INSTALL_LIMIT.limit({ key: rateLimitKey });
      if (!success) {
        return finishHead(stremioJson({}, 429, { "retry-after": "60" }), request.method);
      }
    } catch {
      return finishHead(stremioJson({}, 503), request.method);
    }
  }

  const tokenPosterBase = `${url.origin}/${encodeURIComponent(tokenSegment)}/poster`;
  const scrub = (value: string) => sanitizeSecretString(value, secretList);

  if (segments.length === 1 && segments[0] === "manifest.json") {
    const manifest = archiveService.getManifest(url.origin);
    return finishHead(
      stremioJson(
        {
          ...manifest,
          description: scrub(manifest.description),
        },
        200,
        { "cache-control": "private, no-store" },
      ),
      request.method,
    );
  }

  const subPath = `/${segments.join("/")}`;
  const catalogMatch = subPath.match(/^\/catalog\/movie\/([^/]+?)(?:\/([^/]+))?\.json$/i);
  if (catalogMatch) {
    const catalogId = safeDecodeSegment(catalogMatch[1]);
    const rawPathExtra = catalogMatch[2] ? safeDecodeSegment(catalogMatch[2]) : undefined;
    if (catalogId === undefined || (catalogMatch[2] && rawPathExtra === undefined)) {
      return finishHead(stremioJson({}, 400), request.method);
    }
    const pathExtra = parseStremioExtra(rawPathExtra);
    const queryExtra = parseStremioExtra(url.search ? url.search.slice(1) : undefined);
    const extra = {
      genre: pathExtra.genre ?? queryExtra.genre,
      search: pathExtra.search ?? queryExtra.search,
      skip: pathExtra.skip ?? queryExtra.skip,
    };
    const { metas, found } = archiveService.getCatalogMetas(url.origin, catalogId, {
      ...extra,
      posterBaseUrl: tokenPosterBase,
    });
    if (!found) {
      return finishHead(stremioJson({ metas: [] }, 404), request.method);
    }
    return finishHead(
      stremioJson(
        {
          metas: metas.map((m) => ({ ...m, description: scrub(m.description) })),
        },
        200,
        { "cache-control": "private, no-store" },
      ),
      request.method,
    );
  }

  const metaMatch = subPath.match(/^\/meta\/movie\/([^/]+)\.json$/i);
  if (metaMatch) {
    const rawId = safeDecodeSegment(metaMatch[1]);
    if (rawId === undefined) {
      return finishHead(stremioJson({}, 400), request.method);
    }
    const meta = archiveService.getMetaDetail(url.origin, rawId, tokenPosterBase);
    if (!meta) {
      return finishHead(stremioJson({ meta: {} }, 404), request.method);
    }
    return finishHead(
      stremioJson(
        {
          meta: { ...meta, description: scrub(meta.description) },
        },
        200,
        { "cache-control": "private, no-store" },
      ),
      request.method,
    );
  }

  return finishHead(stremioJson({}, 404), request.method);
}

export async function handleWorkerRequest(
  request: Request,
  env: Partial<WorkerEnv>,
  ctx?: ExecutionContext,
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (url.pathname.length > MAX_REQUEST_PATH_LENGTH) {
    if (acceptsHtmlResponse(request)) {
      return htmlErrorResponse({
        statusCode: 400,
        title: "Invalid Request Path",
        message: "The requested URL exceeded the maximum supported path length.",
      });
    }
    return apiJson({ error: "uri_too_long" }, 400);
  }

  const securityKeys = await deriveSecurityKeys(env.PUBLIC_SETUP_KEY);

  if (path === "/api/health") {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return finishHead(apiJson({ error: "method_not_allowed" }, 405, { allow: "GET, HEAD" }), request.method);
    }
    const rawSetupKey = env.PUBLIC_SETUP_KEY?.trim();
    const setupStatus = securityKeys ? "ready" : rawSetupKey ? "invalid_format" : "missing";
    const posterKeysReady = Boolean(env.TMDB_API_KEY?.trim() && env.MDBLIST_API_KEY?.trim());
    const report = archiveService.getDailyRunReport();
    return finishHead(
      apiJson(
        {
          ok: true,
          setupReady: Boolean(securityKeys),
          setupStatus,
          posterKeysReady,
          service: "dupur-matinee",
          version: report.rulebook.version,
          istDate: report.istDate,
          installLifetimeDays: 365,
          totalConsidered: report.totalCandidatesEvaluated,
          includedCount: report.includedCount,
          featuredCount: report.featuredCount,
          excludedCount: report.excludedCount,
        },
        200,
        { "cache-control": "no-store" },
      ),
      request.method,
    );
  }

  if (path === "/api/install") {
    if (request.method !== "POST") {
      return apiJson({ error: "method_not_allowed" }, 405, { allow: "POST" });
    }
    if (request.headers.get("origin") !== url.origin || url.search) {
      return apiJson({ error: "invalid_origin" }, 403);
    }
    if (!securityKeys || !env.PUBLIC_SETUP_LIMIT) {
      return apiJson({ error: "setup_unavailable" }, 503);
    }
    try {
      const { success } = await env.PUBLIC_SETUP_LIMIT.limit({ key: clientIpKey(request) });
      if (!success) {
        return apiJson({ error: "setup_rate_limited" }, 429, { "retry-after": "60" });
      }
    } catch {
      return apiJson({ error: "setup_unavailable" }, 503);
    }

    const { token, install } = await mintInstallToken(securityKeys);
    const report = archiveService.getDailyRunReport();
    return apiJson(
      {
        manifestPath: `/${token}/manifest.json`,
        issuedAt: install.issuedAt,
        expires: install.expires,
        lifetimeSeconds: INSTALL_LIFETIME_SECONDS,
        istExpiresAt: formatIstExpiryTimestamp(install.expires),
        version: report.rulebook.version,
      },
      201,
      { "cache-control": "private, no-store" },
    );
  }

  if (path === "/api/summary") {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return finishHead(apiJson({ error: "method_not_allowed" }, 405, { allow: "GET, HEAD" }), request.method);
    }
    const report = archiveService.getDailyRunReport();
    const etag = `"${report.rulebook.version}-${report.istDate}-${report.includedCount}"`;
    if (request.headers.get("if-none-match") === etag) {
      return new Response(null, {
        status: 304,
        headers: {
          "cache-control": "no-cache, must-revalidate",
          etag,
        },
      });
    }
    return finishHead(
      apiJson(report, 200, {
        "cache-control": "no-cache, must-revalidate",
        etag,
      }),
      request.method,
    );
  }

  if (path === "/api/collection") {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return finishHead(apiJson({ error: "method_not_allowed" }, 405, { allow: "GET, HEAD" }), request.method);
    }
    const { istDate } = archiveService.getIstTiming();
    const report = archiveService.getDailyRunReport();
    const windowBucket = Math.floor(Date.now() / 21_600_000);
    const etag = `"col-${report.rulebook.version}-${istDate}-${report.includedCount}-${windowBucket}"`;
    if (request.headers.get("if-none-match") === etag) {
      return new Response(null, {
        status: 304,
        headers: {
          "cache-control": "no-cache, must-revalidate",
          etag,
        },
      });
    }
    const payload = await archiveService.getCollectionPayload({
      posterHmacKey: securityKeys?.posterHmacKey,
    });
    return finishHead(
      apiJson(payload, 200, {
        "cache-control": "no-cache, must-revalidate",
        etag,
      }),
      request.method,
    );
  }

  if (path === "/sitemap.xml") {
    return finishHead(
      new Response(buildSitemapXml(url.origin), {
        status: 200,
        headers: {
          "content-type": "application/xml; charset=utf-8",
          "cache-control": "public, max-age=3600",
        },
      }),
      request.method,
    );
  }

  // Signed web poster endpoint (HMAC-SHA-256 required; fails closed if unsigned/tampered/expired).
  const posterMatch = path.match(/^\/poster\/([^/]+)$/);
  if (posterMatch) {
    if (request.method === "OPTIONS") {
      return corsPreflight();
    }
    if (!securityKeys) {
      return finishHead(apiJson({ error: "poster_unavailable" }, 503), request.method);
    }
    const rawId = decodeURIComponent(posterMatch[1]);
    const sigValid = await verifySignedPoster(
      securityKeys.posterHmacKey,
      rawId,
      url.searchParams.get("exp"),
      url.searchParams.get("sig"),
    );
    if (!sigValid) {
      return finishHead(new Response(null, { status: 403, headers: { "cache-control": "private, no-store" } }), request.method);
    }
    const film = archiveService.findCanonFilmById(rawId);
    const posterLimiter = env.PUBLIC_POSTER_LIMIT;
    const keys = {
      tmdbApiKey: env.TMDB_API_KEY?.trim() || undefined,
      mdblistApiKey: env.MDBLIST_API_KEY?.trim() || undefined,
    };
    return posterService.servePoster(request, film, keys, {
      ctx,
      isPrivateToken: false,
      allowUpstream: posterLimiter
        ? async () => (await posterLimiter.limit({ key: `${clientIpKey(request)}:${rawId}` })).success
        : undefined,
    });
  }

  // Fail closed on anonymous bare Stremio addon routes (matches UnifiedMeta's token-only policy).
  if (path === "/manifest.json" || path.startsWith("/catalog/") || path.startsWith("/meta/")) {
    return finishHead(stremioJson({}, 404), request.method);
  }

  // Tokenized 1-year Stremio / Nuvio routes: /<token>/manifest.json, /<token>/catalog/..., /<token>/meta/..., /<token>/poster/...
  const [tokenSegment, ...restSegments] = path.slice(1).split("/");
  if (
    tokenSegment &&
    restSegments.length > 0 &&
    (tokenSegment.startsWith("dm1.") || Boolean(env.INSTALL_TOKEN))
  ) {
    const install = tokenSegment.startsWith("dm1.") && securityKeys
      ? await verifyInstallToken(tokenSegment, securityKeys)
      : undefined;
    const isStaticOperator = !install && (await authenticatedStaticToken(tokenSegment, env.INSTALL_TOKEN));

    if (install || isStaticOperator) {
      const secretList = [
        tokenSegment,
        env.PUBLIC_SETUP_KEY,
        env.INSTALL_TOKEN,
        env.TMDB_API_KEY,
        env.MDBLIST_API_KEY,
      ];
      return handleStremioProtocol(
        request,
        url,
        env,
        ctx,
        tokenSegment,
        restSegments,
        install ? install.tenant : "static-operator",
        secretList,
      );
    }

    // Expired or tampered token attempting addon endpoints -> fail closed 404 {}
    if (
      restSegments[0] === "manifest.json" ||
      restSegments[0] === "catalog" ||
      restSegments[0] === "meta" ||
      restSegments[0] === "poster"
    ) {
      return finishHead(stremioJson({}, 404), request.method);
    }
  }

  if (env.ASSETS) {
    if (path === "/summary" || path === "/summary/") {
      const summaryUrl = new URL("/summary.html", url.origin);
      return env.ASSETS.fetch(new Request(summaryUrl.toString(), request));
    }
    const assetRes = await env.ASSETS.fetch(request);
    if (assetRes.status === 404 && acceptsHtmlResponse(request)) {
      return finishHead(
        htmlErrorResponse({
          statusCode: 404,
          title: "Page Not Found",
          message:
            "The requested route does not exist on this archive. Return to the main Bengali cinema catalog or inspect the Rulebook ledger below.",
          path,
        }),
        request.method,
      );
    }
    return assetRes;
  }

  if (acceptsHtmlResponse(request)) {
    return finishHead(
      htmlErrorResponse({
        statusCode: 404,
        title: "Page Not Found",
        message:
          "The requested route does not exist on this archive. Return to the main Bengali cinema catalog or inspect the Rulebook ledger below.",
        path,
      }),
      request.method,
    );
  }

  return new Response("Not Found", { status: 404 });
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
    try {
      return await handleWorkerRequest(request, env, ctx);
    } catch {
      if (acceptsHtmlResponse(request)) {
        return finishHead(
          htmlErrorResponse({
            statusCode: 500,
            title: "Internal Server Error",
            message:
              "An unexpected error occurred while serving this request. Return to the home page or Rulebook ledger and try again.",
          }),
          request.method,
        );
      }
      return apiJson({ error: "internal_error" }, 500, { "cache-control": "private, no-store" });
    }
  },
};
