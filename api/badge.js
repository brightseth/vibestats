import { readSession } from './_lib/auth.js';
import { ARCHETYPE_KEYS, ARCHETYPE_IDENTITY } from '../lib/archetype-identity.js';
import { profileShareCacheControl, sendPrivateMethodNotAllowed } from './_lib/cache.js';
import { sql } from './_lib/db.js';
import { publicScores } from './_lib/public-profile.js';
import { signatureFromUpload } from './_lib/signatures.js';

const ARCHETYPES = Object.fromEntries(ARCHETYPE_KEYS.map((key) => {
  const a = ARCHETYPE_IDENTITY[key];
  return [key, { name: a.short.toUpperCase(), color: a.color, glyph: a.glyph }];
}));

function esc(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getHandle(req) {
  const raw = req.query?.handle;
  return String(Array.isArray(raw) ? raw[0] : raw || '').trim();
}

function truncate(value, max) {
  const text = String(value || '');
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

export function badgeSvg({ handle, label = 'vibestats profile', archetype = 'vibestats', color = '#6B8FFF', glyph = 'VS', score = null }) {
  const safeHandle = esc(`@${truncate(handle, 24)}`);
  const safeLabel = esc(truncate(label, 32));
  const safeArchetype = esc(archetype);
  const safeColor = esc(color);
  const safeGlyph = esc(truncate(glyph || 'VS', 2));
  const scoreValue = Number(score);
  const safeScore = Number.isFinite(scoreValue) ? esc(`${Math.max(0, Math.min(100, Math.round(scoreValue)))}%`) : '';
  const footer = safeScore
    ? `${safeScore} GitHub-claimed, derived-only signal - ${safeArchetype}`
    : `GitHub-claimed, derived-only signature - ${safeArchetype}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="120" viewBox="0 0 520 120" role="img" aria-label="${safeHandle} ${safeLabel}">
  <defs>
    <linearGradient id="bg" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" stop-color="#0b0d17"/>
      <stop offset="1" stop-color="#141628"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" x2="1">
      <stop offset="0" stop-color="${safeColor}"/>
      <stop offset="1" stop-color="#a78bfa"/>
    </linearGradient>
  </defs>
  <rect width="520" height="120" rx="16" fill="url(#bg)"/>
  <rect x="0.5" y="0.5" width="519" height="119" rx="15.5" fill="none" stroke="rgba(255,255,255,0.08)"/>
  <rect x="0" y="0" width="520" height="3" fill="url(#accent)"/>
  <rect x="20" y="24" width="74" height="72" rx="14" fill="#101222" stroke="${safeColor}" stroke-opacity="0.35"/>
  <text x="57" y="58" text-anchor="middle" fill="${safeColor}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="24" font-weight="800">${safeGlyph}</text>
  <text x="57" y="76" text-anchor="middle" fill="#9898b0" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="9">vibestats</text>
  <text x="114" y="42" fill="#ffffff" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="20" font-weight="800">${safeHandle}</text>
  <text x="114" y="66" fill="${safeColor}" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="16" font-weight="800">${safeLabel}</text>
  ${safeScore ? `<rect x="422" y="24" width="78" height="36" rx="10" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.12)"/>
  <text x="461" y="48" text-anchor="middle" fill="#ffffff" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="18" font-weight="900">${safeScore}</text>` : ''}
  <text x="114" y="92" fill="#adadc4" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10">${footer}</text>
</svg>`;
}

function sendSvg(res, status, svg, cache = 'public, s-maxage=300, stale-while-revalidate=3600') {
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', cache);
  res.status(status).send(svg);
}

function sendBadgeNotFound(res, handle) {
  return sendSvg(res, 404, badgeSvg({
    handle,
    label: 'profile not found',
  }), profileShareCacheControl(null));
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendPrivateMethodNotAllowed(res);

  const handle = getHandle(req);
  if (!/^[a-zA-Z0-9-]{1,39}$/.test(handle)) {
    return sendBadgeNotFound(res, 'vibestats');
  }

  try {
    const users = await sql()`
      select id, gh_handle, privacy
      from users
      where lower(gh_handle) = lower(${handle})
      limit 1
    `;
    const user = users[0];
    if (!user) return sendBadgeNotFound(res, handle);

    const session = readSession(req);
    const isOwner = session?.sub === user.id;
    if (user.privacy === 'private' && !isOwner) {
      return sendBadgeNotFound(res, handle);
    }

    const uploads = await sql()`
      select archetype, scores, raw_meta
      from uploads
      where user_id = ${user.id}
      order by uploaded_at desc
      limit 1
    `;
    const latest = uploads[0];
    const arch = ARCHETYPES[latest?.archetype] || null;
    const label = signatureFromUpload(latest)?.label || (arch ? arch.name : 'vibestats profile');
    const score = latest?.archetype ? publicScores(latest.scores || {})[latest.archetype] : null;

    return sendSvg(res, 200, badgeSvg({
      handle: user.gh_handle,
      label,
      archetype: arch?.name || 'vibestats',
      color: arch?.color || '#6B8FFF',
      glyph: arch?.glyph || 'VS',
      score,
    }), profileShareCacheControl(user));
  } catch (err) {
    console.error('GET /api/badge error:', err);
    return sendSvg(res, 200, badgeSvg({ handle }), profileShareCacheControl(null));
  }
}
