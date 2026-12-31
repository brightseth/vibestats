import { readFileSync } from 'node:fs';
import { originForRequest, readSession } from './_lib/auth.js';
import { PRIVATE_PROFILE_CACHE, PUBLIC_PROFILE_CACHE, sendPrivateMethodNotAllowed } from './_lib/cache.js';
import { hasDatabase, sql } from './_lib/db.js';
import '../lib/report-parser.js';

const { VibeReportParser } = globalThis;

const PORTRAIT_HTML = readFileSync(new URL('../v2-portrait.html', import.meta.url), 'utf8');

function firstParam(val) {
  return String(Array.isArray(val) ? val[0] : val || '').trim();
}

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function serializeSsrJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function serializeEditorialPortrait(row = {}) {
  const chapters = Array.isArray(row.chapters) ? row.chapters : [];
  const wins = Array.isArray(row.wins) ? row.wins : [];
  const openToConnect = row.open_to_connect !== false;
  return {
    id: row.id || null,
    slug: row.slug || '',
    issue_number: Number(row.issue_number || 1),
    gh_handle: row.gh_handle || null,
    avatar_url: row.avatar_url || null,
    headline: row.headline || '',
    subhead: row.subhead || '',
    stats_line: row.stats_line || '',
    chapters,
    wins,
    fun_moment: row.fun_moment || '',
    blind_spot: row.blind_spot || '',
    obsessed_with: row.obsessed_with || '',
    looking_for_note: row.looking_for_note || '',
    ink_accent: row.ink_accent || 'vermilion',
    contact_url: openToConnect ? (row.contact_url || null) : null,
    open_to_connect: openToConnect,
    privacy: row.privacy || 'public',
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
    url: row.gh_handle ? `/u/${encodeURIComponent(row.gh_handle)}` : `/p/${encodeURIComponent(row.slug || '')}`,
  };
}

export function buildEditorialOgUrl(portrait = {}, origin = '') {
  const cleanOrigin = String(origin || '').replace(/\/$/, '');
  const issue = String(Math.max(1, Number(portrait.issue_number) || 1)).padStart(3, '0');
  const chapters = (Array.isArray(portrait.chapters) ? portrait.chapters : [])
    .slice(0, 3)
    .map((c) => (c && c.title ? String(c.title).trim() : ''))
    .filter(Boolean)
    .join('|');

  const params = new URLSearchParams({
    n: portrait.gh_handle ? `@${portrait.gh_handle}` : 'Anonymous Builder',
    issue,
    h: String(portrait.headline || 'A Month of Building With Claude Code'),
    q: String(portrait.fun_moment || ''),
    c: chapters,
    s: String(portrait.stats_line || 'Parsed locally from Claude Code /insights'),
    ink: String(portrait.ink_accent || 'vermilion'),
  });

  const path = `/api/editorial-og?${params.toString()}`;
  return cleanOrigin ? `${cleanOrigin}${path}` : path;
}

export function renderEditorialPortraitHtml(rawPortrait = {}, origin = '') {
  const portrait = serializeEditorialPortrait(rawPortrait);
  const cleanOrigin = String(origin || '').replace(/\/$/, '');
  const issue = String(Math.max(1, Number(portrait.issue_number) || 1)).padStart(3, '0');
  const inkKey = String(portrait.ink_accent || 'vermilion').toLowerCase();
  const ink = VibeReportParser.INK_ACCENTS[inkKey] || VibeReportParser.INK_ACCENTS.vermilion;

  const title = portrait.gh_handle
    ? `@${portrait.gh_handle} — ${portrait.headline} | Vibestats`
    : `${portrait.headline} — Issue № ${issue} | Vibestats`;
  const description = portrait.subhead
    || portrait.fun_moment
    || 'A 1-of-1 editorial portrait distilled locally from Claude Code /insights.';
  const canonicalPath = portrait.gh_handle
    ? `/u/${encodeURIComponent(portrait.gh_handle)}`
    : `/p/${encodeURIComponent(portrait.slug)}`;
  const pageUrl = cleanOrigin ? `${cleanOrigin}${canonicalPath}` : canonicalPath;
  const ogImageUrl = buildEditorialOgUrl(portrait, cleanOrigin);

  const metaTags = `
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:type" content="article">
  <meta property="og:url" content="${esc(pageUrl)}">
  <meta property="og:image" content="${esc(ogImageUrl)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  <meta name="twitter:image" content="${esc(ogImageUrl)}">
  <style id="vibestats-ink-ssr">:root{--ink:${ink.hex};--ink-soft:${ink.soft};}</style>`;

  const safeJson = serializeSsrJson(portrait);
  const ssrScript = `<script id="vibestats-portrait-data" type="application/json">${safeJson}</script>`;

  let html = PORTRAIT_HTML
    .replace('<title>Vibestats Editorial Portrait</title>', `<title>${esc(title)}</title>`)
    .replace(
      '<meta name="description" content="A 1-of-1 editorial portrait distilled locally from Claude Code /insights.">',
      `<meta name="description" content="${esc(description)}">${metaTags}`,
    );

  if (html.includes('<!-- VIBESTATS_SSR_PORTRAIT -->')) {
    html = html.replace('<!-- VIBESTATS_SSR_PORTRAIT -->', ssrScript);
  } else {
    html = html.replace('</body>', `  ${ssrScript}\n</body>`);
  }

  return html;
}

function renderNotFoundEditorialHtml(message = 'This editorial issue could not be found or is marked private.') {
  const safeMsg = esc(message);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>Issue Not Found | Vibestats</title>
  <meta name="robots" content="noindex">
  <link rel="stylesheet" href="/fonts/fonts.css">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      background: #F6F3EC;
      color: #141413;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      padding: 28px 20px 64px;
    }
    .wrap { max-width: 680px; margin: 0 auto; }
    .topbar {
      display: flex; align-items: center; justify-content: space-between;
      margin-bottom: 28px;
    }
    .brand {
      font-family: 'JetBrains Mono', monospace; font-size: 12px; font-weight: 700;
      letter-spacing: 0.16em; text-decoration: none; color: #141413;
    }
    .card {
      background: #FDFBF7; border: 1px solid #DED7C8; border-radius: 4px;
      overflow: hidden; box-shadow: 0 18px 46px rgba(20,20,19,0.05);
    }
    .bar { height: 6px; background: #C84324; }
    .body { padding: 48px 40px; text-align: center; }
    .kicker {
      font-family: 'JetBrains Mono', monospace; font-size: 11px;
      letter-spacing: 0.14em; color: #8C867B; margin-bottom: 14px;
    }
    h1 {
      font-family: 'Instrument Serif', Georgia, serif; font-weight: 400;
      font-size: 46px; line-height: 1.05; margin-bottom: 12px;
    }
    p { color: #5C5850; font-size: 15.5px; line-height: 1.6; margin-bottom: 24px; }
    .cta {
      display: inline-block; background: #C84324; color: #FDFBF7;
      text-decoration: none; font-size: 14px; font-weight: 600;
      padding: 11px 20px; border-radius: 4px;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="topbar">
      <a class="brand" href="/">VIBESTATS</a>
      <a class="brand" href="/connect" style="font-weight:500;color:#5C5850;">CONNECT</a>
    </div>
    <div class="card">
      <div class="bar"></div>
      <div class="body">
        <div class="kicker">ARCHIVE · 404</div>
        <h1>Issue Not Found</h1>
        <p>${safeMsg}</p>
        <a class="cta" href="/">Drop Your report.html →</a>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function sendNotFound(res, message) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', PRIVATE_PROFILE_CACHE);
  return res.status(404).send(renderNotFoundEditorialHtml(message));
}

function missingTable(err) {
  const msg = String(err?.message || '').toLowerCase();
  return err?.statusCode === 503 || err?.code === '42P01' || msg.includes('editorial_portraits') || msg.includes('database is not configured');
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendPrivateMethodNotAllowed(res);

  const slug = firstParam(req.query?.slug);
  if (!/^[A-Za-z0-9_-]{4,48}$/.test(slug)) {
    return sendNotFound(res, 'This editorial issue link is invalid.');
  }

  if (!hasDatabase()) {
    return sendNotFound(res, 'Editorial portraits are temporarily unavailable.');
  }

  try {
    const rows = await sql()`
      select ep.*, u.avatar_url
      from editorial_portraits ep
      left join users u on u.id = ep.user_id
      where ep.slug = ${slug}
      limit 1
    `;

    const row = rows[0];
    if (!row) {
      return sendNotFound(res);
    }

    if (row.privacy === 'private') {
      let session = null;
      try {
        session = readSession(req);
      } catch {
        session = null;
      }
      if (!row.user_id || session?.sub !== row.user_id) {
        return sendNotFound(res);
      }
    }

    const origin = originForRequest(req);
    const html = renderEditorialPortraitHtml(row, origin);
    const cacheControl = row.privacy === 'public' ? PUBLIC_PROFILE_CACHE : PRIVATE_PROFILE_CACHE;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', cacheControl);
    return res.status(200).send(html);
  } catch (err) {
    if (missingTable(err)) {
      return sendNotFound(res, 'Editorial portraits are not available yet.');
    }
    console.error('GET /api/portrait-page error:', err);
    return sendNotFound(res, 'Could not load this editorial portrait.');
  }
}
