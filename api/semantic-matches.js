import { hasDatabase, sql } from './_lib/db.js';
import { NO_STORE_HEADERS, json, methodNotAllowed } from './_lib/http.js';
import '../lib/report-parser.js';

const { VibeReportParser } = globalThis;

function firstParam(val) {
  return String(Array.isArray(val) ? val[0] : val || '').trim();
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET'], NO_STORE_HEADERS);

  const handle = firstParam(req.query?.handle).replace(/^@/, '');
  const obsessed = firstParam(req.query?.obsessed).slice(0, 220);
  const looking = firstParam(req.query?.looking).slice(0, 260);
  const blindSpot = firstParam(req.query?.blindSpot).slice(0, 260);

  if (!hasDatabase()) {
    return json(res, 200, { matches: [], unavailable: true }, NO_STORE_HEADERS);
  }

  try {
    const db = sql();
    const rows = await db`
      select distinct on (coalesce(lower(ep.gh_handle), ep.slug))
        ep.*, u.avatar_url
      from editorial_portraits ep
      left join users u on u.id = ep.user_id
      where ep.privacy = 'public'
        and ep.open_to_connect = true
      order by coalesce(lower(ep.gh_handle), ep.slug), ep.updated_at desc
    `;

    let seeker = {
      gh_handle: handle || null,
      obsessed_with: obsessed,
      looking_for_note: looking,
      blind_spot: blindSpot,
      chapters: [],
      wins: [],
    };

    if (handle) {
      const own = rows.find((r) => r.gh_handle && r.gh_handle.toLowerCase() === handle.toLowerCase());
      if (own) seeker = own;
    }

    const candidates = rows.filter((r) => !handle || !r.gh_handle || r.gh_handle.toLowerCase() !== handle.toLowerCase());
    const matches = candidates
      .map((cand) => {
        const fit = VibeReportParser.scoreSemanticObsessionMatch(seeker, cand);
        return {
          slug: cand.slug,
          issue_number: Number(cand.issue_number || 1),
          gh_handle: cand.gh_handle || null,
          avatar_url: cand.avatar_url || null,
          headline: cand.headline,
          subhead: cand.subhead || '',
          fun_moment: cand.fun_moment || '',
          obsessed_with: cand.obsessed_with || '',
          looking_for_note: cand.looking_for_note || '',
          ink_accent: cand.ink_accent || 'vermilion',
          contact_url: cand.contact_url || null,
          url: cand.gh_handle ? `/u/${encodeURIComponent(cand.gh_handle)}` : `/p/${encodeURIComponent(cand.slug)}`,
          score: fit.score,
          why: fit.why,
          shared_topics: fit.shared_topics,
          complementary_topics: fit.complementary_topics,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);

    return json(res, 200, { matches }, NO_STORE_HEADERS);
  } catch (err) {
    if (err?.code === '42P01' || err?.statusCode === 503) {
      return json(res, 200, { matches: [], unavailable: true }, NO_STORE_HEADERS);
    }
    console.error('GET /api/semantic-matches error:', err);
    return json(res, 500, { error: 'Could not compute matches', matches: [] }, NO_STORE_HEADERS);
  }
}
