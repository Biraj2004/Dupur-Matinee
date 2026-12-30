export interface DupurErrorPageOptions {
  statusCode: number;
  title: string;
  message: string;
  path?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function acceptsHtmlResponse(request: Request): boolean {
  const url = new URL(request.url);
  const accept = request.headers.get("accept") ?? "";
  if (url.pathname.startsWith("/api/") || accept.includes("application/json")) {
    return false;
  }
  return accept.includes("text/html");
}

function resolveStatusMeta(statusCode: number): {
  label: string;
  badgeColor: string;
  badgeBg: string;
  badgeBorder: string;
} {
  if (statusCode >= 500 && statusCode !== 501) {
    return {
      label: "Server Error",
      badgeColor: "#991b1b",
      badgeBg: "rgba(185, 28, 28, 0.1)",
      badgeBorder: "rgba(185, 28, 28, 0.28)",
    };
  }
  if (statusCode === 501) {
    return {
      label: "Not Implemented",
      badgeColor: "#7f6134",
      badgeBg: "rgba(127, 97, 52, 0.12)",
      badgeBorder: "rgba(127, 97, 52, 0.3)",
    };
  }
  if (statusCode === 404) {
    return {
      label: "Not Found",
      badgeColor: "#963321",
      badgeBg: "rgba(184, 67, 46, 0.1)",
      badgeBorder: "rgba(184, 67, 46, 0.28)",
    };
  }
  return {
    label: statusCode === 403 ? "Forbidden" : "Bad Request",
    badgeColor: "#7f6134",
    badgeBg: "rgba(127, 97, 52, 0.12)",
    badgeBorder: "rgba(127, 97, 52, 0.3)",
  };
}

export function renderDupurErrorPage(options: DupurErrorPageOptions): string {
  const { statusCode, title, message, path } = options;
  const meta = resolveStatusMeta(statusCode);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>${statusCode} — ${escapeHtml(title)} | Dupur Matinee</title>
  <meta name="robots" content="noindex, nofollow" />
  <meta name="referrer" content="no-referrer" />
  <meta name="theme-color" content="#faf7f0" />
  <link rel="icon" href="/favicon.ico" sizes="48x48" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <style>
    :root {
      --paper: #faf7f0;
      --surface: #fffdf9;
      --surface-muted: #f2ece0;
      --ink: #181a1f;
      --ink-muted: #524d45;
      --rule: #ded4c2;
      --accent: #b8432e;
      --accent-hover: #993320;
    }
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      min-height: 100dvh;
      background: radial-gradient(circle at 50% -10%, rgba(184, 67, 46, 0.08), transparent 55%), var(--paper);
      color: var(--ink);
      font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    body {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px 14px;
    }
    .card {
      width: 100%;
      max-width: 520px;
      background: var(--surface);
      border: 1px solid var(--rule);
      border-top: 3px solid var(--accent);
      border-radius: 16px;
      padding: 28px 26px 24px;
      box-shadow: 0 2px 4px rgba(24, 26, 31, 0.05), 0 18px 36px -14px rgba(24, 26, 31, 0.14);
    }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 16px;
      border-bottom: 1px solid var(--rule);
      margin-bottom: 20px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      color: var(--ink);
    }
    .brand img {
      width: 30px;
      height: 30px;
      border-radius: 7px;
      display: block;
    }
    .brand-name {
      font-family: ui-monospace, "Cascadia Code", Menlo, Consolas, monospace;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
    }
    .repo-link {
      font-size: 12px;
      font-weight: 600;
      color: var(--ink-muted);
      text-decoration: none;
      padding: 6px 10px;
      border-radius: 8px;
      border: 1px solid var(--rule);
      background: var(--paper);
      transition: all 0.15s ease;
    }
    .repo-link:hover {
      color: var(--ink);
      background: var(--surface-muted);
      border-color: rgba(24, 26, 31, 0.25);
    }
    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      font-family: ui-monospace, "Cascadia Code", Menlo, Consolas, monospace;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: ${meta.badgeColor};
      background: ${meta.badgeBg};
      border: 1px solid ${meta.badgeBorder};
      margin-bottom: 14px;
    }
    h1 {
      font-family: "Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif;
      font-size: 26px;
      line-height: 1.2;
      font-weight: 700;
      margin-bottom: 8px;
    }
    .desc {
      font-size: 14px;
      line-height: 1.6;
      color: var(--ink-muted);
      margin-bottom: 16px;
    }
    .path-box {
      background: var(--surface-muted);
      border: 1px solid var(--rule);
      border-radius: 8px;
      padding: 8px 12px;
      font-family: ui-monospace, "Cascadia Code", Menlo, Consolas, monospace;
      font-size: 11.5px;
      color: var(--ink-muted);
      word-break: break-all;
      margin-bottom: 20px;
    }
    .path-box code { color: var(--ink); font-weight: 600; }
    .actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-bottom: 20px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 42px;
      padding: 10px 14px;
      border-radius: 10px;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
      transition: transform 0.14s ease, box-shadow 0.16s ease, background-color 0.15s ease, border-color 0.15s ease;
    }
    .btn:focus-visible, .repo-link:focus-visible, .footer-stack a:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    .btn-primary {
      grid-column: 1 / -1;
      background: var(--accent);
      color: var(--paper);
      border: 1px solid #963321;
      box-shadow: 0 4px 12px rgba(184, 67, 46, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.2);
    }
    .btn-primary:hover {
      background: var(--accent-hover);
      transform: translateY(-1px);
      box-shadow: 0 8px 18px rgba(184, 67, 46, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.18);
    }
    .btn-secondary {
      background: var(--surface);
      color: var(--ink);
      border: 1px solid var(--rule);
      box-shadow: 0 2px 6px rgba(24, 26, 31, 0.06);
    }
    .btn-secondary:hover {
      background: var(--surface-muted);
      border-color: rgba(24, 26, 31, 0.28);
      transform: translateY(-1px);
      box-shadow: 0 5px 12px rgba(24, 26, 31, 0.09);
    }
    .footer-stack {
      border-top: 1px solid var(--rule);
      padding-top: 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 7px;
      font-size: 11.5px;
      line-height: 1.5;
      color: var(--ink-muted);
      text-align: center;
    }
    .footer-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 5px 10px;
    }
    .footer-stack a {
      color: var(--ink);
      font-weight: 600;
      text-decoration: none;
    }
    .footer-stack a:hover {
      color: var(--accent);
      text-decoration: underline;
    }
    .sep { color: var(--rule); user-select: none; }
    @media (max-width: 440px) {
      .card { padding: 22px 16px 20px; }
      h1 { font-size: 22px; }
      .actions { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <main class="card">
    <header class="topbar">
      <a href="/" class="brand">
        <img src="/brand-mark.svg" alt="" width="30" height="30" />
        <span class="brand-name">Dupur Matinee</span>
      </a>
      <a href="https://github.com/Biraj2004/Dupur-Matinee" target="_blank" rel="noopener noreferrer" class="repo-link">GitHub &#8599;</a>
    </header>

    <div class="status-pill">${statusCode} • ${meta.label}</div>
    <h1>${escapeHtml(title)}</h1>
    <p class="desc">${escapeHtml(message)}</p>
    ${path ? `<div class="path-box">Target: <code>${escapeHtml(path)}</code></div>` : ""}

    <div class="actions">
      <a href="/" class="btn btn-primary">Return to Archive &amp; Addon</a>
      <a href="/summary" class="btn btn-secondary">Rulebook /summary</a>
      <a href="/#faq" class="btn btn-secondary">Rulebook FAQ</a>
    </div>

    <footer class="footer-stack">
      <div class="footer-row">
        <span>Maintained by <a href="https://iambiraj.vercel.app" target="_blank" rel="noopener noreferrer">Biraj Sarkar</a></span>
        <span class="sep">•</span>
        <a href="https://github.com/Biraj2004/Dupur-Matinee/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">AGPL-3.0-or-later</a>
      </div>
      <div class="footer-row">
        <span>Hosted Suite:</span>
        <a href="https://uni-metadata-sync.newkid.workers.dev/" target="_blank" rel="noopener noreferrer">UnifiedMeta</a>
        <span class="sep">•</span>
        <a href="https://torbox-library-sync-addon.vercel.app/" target="_blank" rel="noopener noreferrer">Torbox Library Sync</a>
        <span class="sep">•</span>
        <a href="https://nuvio-web-enhanced-rho.vercel.app/" target="_blank" rel="noopener noreferrer">Nuvio Web</a>
      </div>
      <div class="footer-row">
        <span>Rulebook v2.3.0 • Public Sources Only</span>
        <span class="sep">•</span>
        <a href="https://github.com/Biraj2004/Dupur-Matinee/blob/main/PRIVACY.md" target="_blank" rel="noopener noreferrer">Privacy</a>
        <span class="sep">•</span>
        <a href="https://github.com/Biraj2004/Dupur-Matinee/blob/main/SECURITY.md" target="_blank" rel="noopener noreferrer">Security</a>
      </div>
    </footer>
  </main>
</body>
</html>`;
}

export function htmlErrorResponse(options: DupurErrorPageOptions): Response {
  return new Response(renderDupurErrorPage(options), {
    status: options.statusCode,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
      "content-security-policy":
        "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    },
  });
}
