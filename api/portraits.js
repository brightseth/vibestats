import { randomBytes } from 'node:crypto';
import { readSession } from './_lib/auth.js';
import { getUserById, hasDatabase, sql } from './_lib/db.js';
import { NO_STORE_HEADERS, json, methodNotAllowed, readJson, requireSameOrigin, safeErrorMessage } from './_lib/http.js';
import '../lib/report-parser.js';

const { VibeReportParser } = globalThis;

function firstParam(val) {
  return String(Array.isArray(val) ? val[0] : val || '').trim();
}

function serializePortrait(row = {}) {
  return {
    id: row.id,
    slug: row.slug,
    issue_number: Number(row.issue_number || 1),
    gh_handle: row.gh_handle || null,
    avatar_url: row.avatar_url || null,
    headline: row.headline,
    subhead: row.subhead || '',
    stats_line: row.stats_line || '',
    chapters: Array.isArray(row.chapters) ? row.chapters : [],
    wins: Array.isArray(row.wins) ? row.wins : [],
    fun_moment: row.fun_moment || '',
    blind_spot: row.blind_spot || '',
    obsessed_with: row.obsessed_with || '',
    looking_for_note: row.looking_for_note || '',
    ink_accent: row.ink_accent || 'vermilion',
    contact_url: row.open_to_connect ? (row.contact_url || null) : null,
    open_to_connect: Boolean(row.open_to_connect),
    privacy: row.privacy || 'public',
    created_at: row.created_at,
    updated_at: row.updated_at,
    url: row.gh_handle ? `/u/${encodeURIComponent(row.gh_handle)}` : `/p/${encodeURIComponent(row.slug)}`,
  };
}

function missingTable(err) {
  const msg = String(err?.message || '').toLowerCase();
  return err?.statusCode === 503 || err?.code === '42P01' || msg.includes('editorial_portraits') || msg.includes('database is not configured');
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const handle = firstParam(req.query?.handle).replace(/^@/, '');
    const slug = firstParam(req.query?.slug);
    const limit = Math.max(1, Math.min(30, Number(firstParam(req.query?.limit)) || 12));

    if (!hasDatabase()) {
      return json(res, 200, { portraits: [], portrait: null, unavailable: true }, NO_STORE_HEADERS);
    }

    try {
      const db = sql();
      if (handle || slug) {
        const rows = handle
          ? await db`
              select ep.*, u.avatar_url
              from editorial_portraits ep
              left join users u on u.id = ep.user_id
              where lower(ep.gh_handle) = lower(${handle})
                and ep.privacy <> 'private'
              order by ep.updated_at desc
              limit 1
            `
          : await db`
              select ep.*, u.avatar_url
              from editorial_portraits ep
              left join users u on u.id = ep.user_id
              where ep.slug = ${slug}
                and ep.privacy <> 'private'
              limit 1
            `;
        if (!rows.length) {
          return json(res, 404, { error: 'Portrait not found', portrait: null }, NO_STORE_HEADERS);
        }
        return json(res, 200, { portrait: serializePortrait(rows[0]) }, NO_STORE_HEADERS);
      }

      const rows = await db`
        select distinct on (coalesce(lower(ep.gh_handle), ep.slug))
          ep.*, u.avatar_url
        from editorial_portraits ep
        left join users u on u.id = ep.user_id
        where ep.privacy = 'public'
        order by coalesce(lower(ep.gh_handle), ep.slug), ep.updated_at desc
      `;
      rows.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
      return json(res, 200, { portraits: rows.slice(0, limit).map(serializePortrait) }, NO_STORE_HEADERS);
    } catch (err) {
      if (missingTable(err)) {
        return json(res, 200, { portraits: [], portrait: null, unavailable: true }, NO_STORE_HEADERS);
      }
      console.error('GET /api/portraits error:', err);
      return json(res, 500, { error: 'Could not load portraits' }, NO_STORE_HEADERS);
    }
  }

  if (req.method === 'POST') {
    try {
      requireSameOrigin(req);
      const body = await readJson(req, { maxBytes: 48 * 1024 });
      const clean = VibeReportParser.sanitizeEditorialPortrait(body);

      const session = readSession(req);
      const user = session?.sub ? await getUserById(session.sub).catch(() => null) : null;
      const requestedPrivacy = String(body.privacy || 'unlisted').trim().toLowerCase();
      // Listing is opt-in: anything but an explicit choice stays unlisted. Private needs an account.
      const privacy = requestedPrivacy === 'public' || (user && requestedPrivacy === 'private')
        ? requestedPrivacy
        : 'unlisted';

      const slug = user?.gh_handle
        ? `${user.gh_handle.toLowerCase().slice(0, 28)}-${randomBytes(3).toString('hex')}`
        : randomBytes(6).toString('base64url');

      const db = sql();
      if (user) {
        const existing = await db`
          select id, slug from editorial_portraits
          where user_id = ${user.id}
          order by updated_at desc
          limit 1
        `;
        if (existing.length) {
          const updated = await db`
            update editorial_portraits
            set headline = ${clean.headline},
                subhead = ${clean.subhead},
                stats_line = ${clean.stats_line},
                chapters = ${db.json(clean.chapters)},
                wins = ${db.json(clean.wins)},
                fun_moment = ${clean.fun_moment},
                blind_spot = ${clean.blind_spot},
                obsessed_with = ${clean.obsessed_with},
                looking_for_note = ${clean.looking_for_note},
                ink_accent = ${clean.ink_accent},
                contact_url = ${clean.contact_url},
                open_to_connect = ${clean.open_to_connect},
                privacy = ${privacy},
                search_tokens = ${clean.search_tokens},
                updated_at = now()
            where id = ${existing[0].id}
            returning *
          `;
          return json(res, 200, { ok: true, portrait: serializePortrait({ ...updated[0], avatar_url: user.avatar_url }) }, NO_STORE_HEADERS);
        }
      }

      const inserted = await db`
        insert into editorial_portraits (
          slug, user_id, gh_handle, headline, subhead, stats_line,
          chapters, wins, fun_moment, blind_spot, obsessed_with,
          looking_for_note, ink_accent, contact_url, open_to_connect,
          privacy, search_tokens
        )
        values (
          ${slug},
          ${user?.id || null},
          ${user?.gh_handle || null},
          ${clean.headline},
          ${clean.subhead},
          ${clean.stats_line},
          ${db.json(clean.chapters)},
          ${db.json(clean.wins)},
          ${clean.fun_moment},
          ${clean.blind_spot},
          ${clean.obsessed_with},
          ${clean.looking_for_note},
          ${clean.ink_accent},
          ${clean.contact_url},
          ${clean.open_to_connect},
          ${privacy},
          ${clean.search_tokens}
        )
        returning *
      `;
      return json(res, 201, { ok: true, portrait: serializePortrait({ ...inserted[0], avatar_url: user?.avatar_url || null }) }, NO_STORE_HEADERS);
    } catch (err) {
      console.error('POST /api/portraits error:', err);
      return json(res, err.statusCode || 500, { error: safeErrorMessage(err, 'Could not publish portrait') }, NO_STORE_HEADERS);
    }
  }

  return methodNotAllowed(res, ['GET', 'POST'], NO_STORE_HEADERS);
}
