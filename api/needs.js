import { CRAFT_DOMAIN_IDS, CRAFT_DOMAIN_MAP, sanitizeCraftDomains } from '../lib/craft-domains.js';
import {
  ATTESTATION_ALG,
  sanitizePublicAttestation,
  verifyDerivedAttestation,
} from '../lib/crypto-attestation.js';
import {
  ENGAGEMENT_LABELS,
  ENGAGEMENT_MODES,
  buildTrialBriefPrompt,
  diagnoseComplementNeed,
  sanitizeFeatureVector,
  scoreComplementMatch,
} from '../lib/feature-vector.js';
import {
  readBearerToken,
  readSyncSession,
  requireUser,
  syncTokenIsRevoked,
} from './_lib/auth.js';
import { getUserById, sql } from './_lib/db.js';
import { publicFacetRadar } from './_lib/facets.js';
import {
  NO_STORE_HEADERS,
  json,
  methodNotAllowed,
  readJson,
  requireSameOrigin,
  safeErrorMessage,
} from './_lib/http.js';
import { cleanSeekerArchetype } from './_lib/matchmaking.js';
import { cleanContactUrl } from './_lib/profile-settings.js';
import { publicScores } from './_lib/public-profile.js';
import { ARCHETYPE_KEYS } from './_lib/signatures.js';

export const MAX_ACTIVE_BRIEFS_PER_USER = 5;
export const DEFAULT_BRIEF_EXPIRY_DAYS = 14;

const FACET_IDS = new Set([
  'shipping_velocity',
  'system_design',
  'debug_patience',
  'tool_orchestration',
  'stack_breadth',
  'deep_focus',
  'build_energy',
]);

const VALID_CHRONOTYPES = new Set(['night', 'morning', 'afternoon', 'evening', 'flexible']);

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

function cleanPublicHttpsUrl(value) {
  if (!value) return null;
  try {
    const parsed = new URL(String(value));
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function cleanCsvCraftIds(rawValue) {
  const raw = Array.isArray(rawValue) ? rawValue.join(',') : String(rawValue || '');
  if (!raw.trim()) return [];
  const seen = new Set();
  const out = [];
  for (const token of raw.split(',')) {
    const id = token.trim().toLowerCase();
    if (!id) continue;
    if (!CRAFT_DOMAIN_IDS.has(id)) throw badRequest('Invalid craft domain');
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
    if (out.length >= 8) break;
  }
  return out;
}

function cleanChronoParam(rawValue, { allowAny = false } = {}) {
  const raw = Array.isArray(rawValue) ? rawValue[0] : rawValue;
  if (raw == null || raw === '') return null;
  const chrono = String(raw).trim().toLowerCase();
  if (allowAny && chrono === 'any') return null;
  if (!VALID_CHRONOTYPES.has(chrono)) throw badRequest('Invalid chronotype');
  return chrono;
}

function cleanModeFilter(rawValue) {
  const raw = Array.isArray(rawValue) ? rawValue[0] : rawValue;
  if (raw == null || raw === '' || raw === 'any') return null;
  const trimmed = String(raw).trim().toLowerCase();
  if (trimmed === 'pair-coding') return 'pair-jam';
  if (trimmed === 'hire') return 'sprint-contractor';
  if (!ENGAGEMENT_MODES.includes(trimmed)) throw badRequest('Invalid engagement mode');
  return trimmed;
}

function cleanEnumArray(input, allowedSet, fieldName, maxLen) {
  if (input == null) return null;
  if (!Array.isArray(input)) throw badRequest(`Invalid ${fieldName}`);
  const seen = new Set();
  const out = [];
  for (const rawItem of input) {
    const val = String(rawItem || '').trim().toLowerCase();
    if (!allowedSet.has(val)) throw badRequest(`Invalid ${fieldName}`);
    if (!seen.has(val)) {
      seen.add(val);
      out.push(val);
    }
    if (out.length >= maxLen) break;
  }
  return out;
}

export function clampExpiryDays(days = DEFAULT_BRIEF_EXPIRY_DAYS) {
  if (days == null || days === '') return DEFAULT_BRIEF_EXPIRY_DAYS;
  const num = Number(days);
  if (!Number.isFinite(num)) throw badRequest('Invalid expires_days');
  return Math.max(1, Math.min(30, Math.round(num)));
}

/**
 * Validates and deterministically constructs a Complement Brief strictly from closed allowlists.
 * NEVER accepts or persists user-supplied free text (`summary` and `trial_build_prompt` are
 * always generated server-side from canonical enums + GitHub handle).
 */
export function cleanComplementBriefInput(
  body = {},
  {
    latestUpload = null,
    ownerHandle = '',
    fallbackContactUrl = null,
  } = {},
) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Invalid brief payload');
  }

  const rawMode = body.engagement_mode == null || body.engagement_mode === ''
    ? 'sprint-contractor'
    : String(body.engagement_mode).trim().toLowerCase();
  if (!ENGAGEMENT_MODES.includes(rawMode)) {
    throw badRequest('Invalid engagement_mode');
  }

  let seekerArchetype;
  if (body.seeker_archetype != null && body.seeker_archetype !== '') {
    const cleaned = String(body.seeker_archetype).trim().toLowerCase();
    if (!ARCHETYPE_KEYS.includes(cleaned)) throw badRequest('Invalid seeker_archetype');
    seekerArchetype = cleaned;
  } else if (latestUpload?.archetype && ARCHETYPE_KEYS.includes(latestUpload.archetype)) {
    seekerArchetype = latestUpload.archetype;
  } else {
    seekerArchetype = 'builder';
  }

  const archetypeSet = new Set(ARCHETYPE_KEYS);
  const explicitTargets = cleanEnumArray(body.target_archetypes, archetypeSet, 'target_archetypes', 3);
  const explicitGapFacets = cleanEnumArray(body.gap_facets, FACET_IDS, 'gap_facets', 3);
  const explicitNeededCrafts = cleanEnumArray(body.needed_craft_domains, CRAFT_DOMAIN_IDS, 'needed_craft_domains', 4);

  const chronotypePref = body.chronotype_pref != null && body.chronotype_pref !== ''
    ? cleanChronoParam(body.chronotype_pref)
    : (VALID_CHRONOTYPES.has(latestUpload?.metrics?.physics_signals?.chronotype)
      ? latestUpload.metrics.physics_signals.chronotype
      : 'flexible');

  const claimScores = body.scores && typeof body.scores === 'object'
    ? publicScores(body.scores)
    : publicScores(latestUpload?.scores || { [seekerArchetype]: 85 });
  const claimSessions = Number.isFinite(Number(body.sessions))
    ? Math.max(0, Math.round(Number(body.sessions)))
    : Math.max(0, Math.round(Number(latestUpload?.metrics?.sessions || 0)));

  const ownCraftDomains = sanitizeCraftDomains(body.craft_domains)
    || sanitizeCraftDomains(latestUpload?.metrics?.craft_domains)
    || [];
  const facets = publicFacetRadar(claimScores);

  let featureVector = null;
  if (body.feature_vector !== undefined && body.feature_vector !== null) {
    featureVector = sanitizeFeatureVector(body.feature_vector);
    if (!featureVector) throw badRequest('Invalid feature_vector');
  } else if (latestUpload?.metrics?.feature_vector) {
    featureVector = sanitizeFeatureVector(latestUpload.metrics.feature_vector);
  }

  let publicAttestation = null;
  if (body.attestation !== undefined && body.attestation !== null) {
    const verified = verifyDerivedAttestation(body.attestation, {
      archetype: seekerArchetype,
      scores: claimScores,
      metrics: { sessions: claimSessions },
    });
    if (!verified.valid) {
      throw badRequest('Invalid brief attestation');
    }
    publicAttestation = sanitizePublicAttestation({
      alg: ATTESTATION_ALG,
      verified: true,
      key_fingerprint: verified.key_fingerprint,
      signed_day: verified.signed_day,
      payload_sha256: verified.payload_sha256,
    });
  } else if (latestUpload?.raw_meta?.attestation) {
    publicAttestation = sanitizePublicAttestation(latestUpload.raw_meta.attestation);
  }

  const contactUrl = Object.hasOwn(body, 'contact_url')
    ? cleanContactUrl(body.contact_url)
    : cleanPublicHttpsUrl(fallbackContactUrl);
  const expiryDays = clampExpiryDays(body.expires_days);
  const expiresAt = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000);

  const diagnosis = diagnoseComplementNeed({
    archetype: seekerArchetype,
    scores: claimScores,
    facets,
    craftDomains: ownCraftDomains,
    facetSignals: latestUpload?.metrics?.facet_signals || null,
    physicsSignals: { chronotype: chronotypePref },
    engagementMode: rawMode,
  });

  const targetArchetypes = explicitTargets?.length ? explicitTargets : diagnosis.target_archetypes;
  const gapFacets = explicitGapFacets?.length ? explicitGapFacets : diagnosis.gap_facets;
  const neededCraftDomains = explicitNeededCrafts?.length ? explicitNeededCrafts : diagnosis.needed_craft_domains;

  const primaryTarget = targetArchetypes[0] || 'shipper';
  const craftShortLabels = neededCraftDomains
    .map((id) => CRAFT_DOMAIN_MAP[id]?.short || id)
    .slice(0, 2);
  const craftPhrase = craftShortLabels.length ? craftShortLabels.join(' + ') : 'end-to-end delivery';
  const targetTitle = primaryTarget.charAt(0).toUpperCase() + primaryTarget.slice(1);
  const modeLabel = ENGAGEMENT_LABELS[rawMode] || rawMode;

  // Deterministic server-generated copy ONLY — zero user-written prose ever stored.
  const summary = `Seeking a ${targetTitle} (${modeLabel.toLowerCase()}) with verified ${craftPhrase} sessions to balance ${seekerArchetype} strengths.`.slice(0, 280);
  const trialBuildPrompt = buildTrialBriefPrompt({
    seekerArchetype,
    targetArchetype: primaryTarget,
    neededCraftDomains,
    engagementMode: rawMode,
    seekerHandle: ownerHandle || '',
  }).slice(0, 320);

  return {
    engagement_mode: rawMode,
    seeker_archetype: seekerArchetype,
    target_archetypes: targetArchetypes,
    gap_facets: gapFacets,
    needed_craft_domains: neededCraftDomains,
    chronotype_pref: chronotypePref,
    summary,
    trial_build_prompt: trialBuildPrompt,
    feature_vector: featureVector,
    contact_url: contactUrl,
    attestation: publicAttestation,
    expires_at: expiresAt,
    make_public: body.make_public === true,
  };
}

function buildBriefCompareUrl(row, callerArchetype = null) {
  const handle = row.gh_handle || '';
  const crafts = (Array.isArray(row.needed_craft_domains) ? row.needed_craft_domains : [])
    .filter((id) => CRAFT_DOMAIN_IDS.has(id))
    .slice(0, 3)
    .join(',');
  const params = new URLSearchParams();
  if (callerArchetype && ARCHETYPE_KEYS.includes(callerArchetype)) {
    params.set('a', callerArchetype);
    params.set('b', handle);
  } else {
    params.set('me', handle);
  }
  if (row.engagement_mode) params.set('mode', row.engagement_mode);
  if (crafts) params.set('crafts', crafts);
  return `/compare?${params.toString()}`;
}

export function publicComplementBrief(row, { callerArchetype = null, callerCandidate = null } = {}) {
  const targetArchetypes = (Array.isArray(row.target_archetypes) ? row.target_archetypes : [])
    .filter((a) => ARCHETYPE_KEYS.includes(a));
  const gapFacets = (Array.isArray(row.gap_facets) ? row.gap_facets : [])
    .filter((f) => FACET_IDS.has(f));
  const rawNeededIds = (Array.isArray(row.needed_craft_domains) ? row.needed_craft_domains : [])
    .filter((id) => CRAFT_DOMAIN_IDS.has(id));
  const neededDecorated = rawNeededIds.map((id) => ({
    id,
    label: CRAFT_DOMAIN_MAP[id].label,
    short: CRAFT_DOMAIN_MAP[id].short,
  }));

  const candidate = callerCandidate || {
    archetype: callerArchetype || targetArchetypes[0] || 'builder',
    facets: callerArchetype ? publicFacetRadar({ [callerArchetype]: 85 }) : [],
    craft_domains: [],
    physics_signals: { chronotype: 'flexible', finish_rate_pct: 72, recovery_rate_pct: 64 },
    availability_modes: [row.engagement_mode],
  };

  const fit = scoreComplementMatch(
    {
      engagement_mode: row.engagement_mode,
      seeker_archetype: row.seeker_archetype,
      seeker_handle: row.gh_handle || '',
      target_archetypes: targetArchetypes,
      gap_facets: gapFacets,
      needed_craft_domains: rawNeededIds,
      chronotype_pref: row.chronotype_pref || 'flexible',
      feature_vector: sanitizeFeatureVector(row.feature_vector),
    },
    candidate,
  );

  return {
    id: row.id,
    owner: {
      gh_handle: row.gh_handle,
      avatar_url: row.avatar_url || null,
    },
    engagement_mode: row.engagement_mode,
    engagement_label: ENGAGEMENT_LABELS[row.engagement_mode] || row.engagement_mode,
    seeker_archetype: row.seeker_archetype,
    target_archetypes: targetArchetypes,
    needed_craft_domains: neededDecorated,
    chronotype_pref: row.chronotype_pref || 'flexible',
    summary: row.summary,
    trial_build_prompt: row.trial_build_prompt,
    fit_score: fit.score,
    fit_level: fit.level,
    fit_reason: fit.reason,
    matched_crafts: fit.matched_crafts,
    contact_url: cleanPublicHttpsUrl(row.contact_url),
    compare_url: buildBriefCompareUrl(row, callerArchetype),
    attested: Boolean(sanitizePublicAttestation(row.attestation)),
    expires_at: row.expires_at || null,
    created_at: row.created_at || null,
  };
}

async function authenticateNeedPoster(req) {
  const bearer = readBearerToken(req);
  if (bearer) {
    const syncSession = readSyncSession(req);
    const user = syncSession?.sub ? await getUserById(syncSession.sub) : null;
    if (!user) {
      const err = new Error('Invalid sync token');
      err.statusCode = 401;
      throw err;
    }
    const settingsRows = await sql()`
      select sync_token_invalidated_at, contact_url
      from profile_settings
      where user_id = ${user.id}
      limit 1
    `;
    if (syncTokenIsRevoked(syncSession, settingsRows[0]?.sync_token_invalidated_at)) {
      const err = new Error('Sync token revoked. Generate a new token from Settings.');
      err.statusCode = 401;
      throw err;
    }
    return { user, fallbackContactUrl: settingsRows[0]?.contact_url || null };
  }

  requireSameOrigin(req);
  const user = await requireUser(req);
  if (!user) {
    const err = new Error('Not authenticated');
    err.statusCode = 401;
    throw err;
  }
  const settingsRows = await sql()`
    select contact_url
    from profile_settings
    where user_id = ${user.id}
    limit 1
  `;
  return { user, fallbackContactUrl: settingsRows[0]?.contact_url || null };
}

export default async function handler(req, res) {
  if (!['GET', 'POST'].includes(req.method)) {
    return methodNotAllowed(res, ['GET', 'POST'], NO_STORE_HEADERS);
  }

  if (req.method === 'GET') {
    let callerArchetype = null;
    let craftFilter = [];
    let chronoPref = null;
    let modeFilter = null;
    try {
      callerArchetype = cleanSeekerArchetype(req.query?.archetype);
      craftFilter = cleanCsvCraftIds(req.query?.crafts);
      chronoPref = cleanChronoParam(req.query?.chrono, { allowAny: true });
      modeFilter = cleanModeFilter(req.query?.mode);

      const rows = modeFilter
        ? await sql()`
            select
              cb.id,
              cb.engagement_mode,
              cb.seeker_archetype,
              cb.target_archetypes,
              cb.gap_facets,
              cb.needed_craft_domains,
              cb.chronotype_pref,
              cb.summary,
              cb.trial_build_prompt,
              cb.feature_vector,
              cb.contact_url,
              cb.attestation,
              cb.expires_at,
              cb.created_at,
              u.gh_handle,
              u.avatar_url
            from complement_briefs cb
            join users u on u.id = cb.owner_user_id
            where cb.expires_at > now()
              and u.privacy = 'public'
              and cb.engagement_mode = ${modeFilter}
            order by cb.created_at desc
            limit 100
          `
        : await sql()`
            select
              cb.id,
              cb.engagement_mode,
              cb.seeker_archetype,
              cb.target_archetypes,
              cb.gap_facets,
              cb.needed_craft_domains,
              cb.chronotype_pref,
              cb.summary,
              cb.trial_build_prompt,
              cb.feature_vector,
              cb.contact_url,
              cb.attestation,
              cb.expires_at,
              cb.created_at,
              u.gh_handle,
              u.avatar_url
            from complement_briefs cb
            join users u on u.id = cb.owner_user_id
            where cb.expires_at > now()
              and u.privacy = 'public'
            order by cb.created_at desc
            limit 100
          `;

      const callerCandidate = {
        archetype: callerArchetype || 'builder',
        facets: callerArchetype ? publicFacetRadar({ [callerArchetype]: 88 }) : [],
        craft_domains: craftFilter.map((id) => ({ id, score: 86, recent_weight: 85 })),
        physics_signals: {
          chronotype: chronoPref || 'flexible',
          finish_rate_pct: 75,
          recovery_rate_pct: 68,
        },
        availability_modes: modeFilter ? [modeFilter] : [...ENGAGEMENT_MODES],
      };

      const personalized = Boolean(callerArchetype || craftFilter.length || chronoPref);
      const briefs = rows
        .map((row) => publicComplementBrief(row, {
          callerArchetype,
          callerCandidate: personalized ? callerCandidate : null,
        }))
        .sort((a, b) => (
          personalized
            ? (b.fit_score - a.fit_score || new Date(b.created_at) - new Date(a.created_at))
            : (new Date(b.created_at) - new Date(a.created_at) || b.fit_score - a.fit_score)
        ))
        .slice(0, 50);

      return json(res, 200, {
        briefs,
        mode: modeFilter,
        archetype: callerArchetype,
        crafts: craftFilter,
        chrono: chronoPref,
      }, NO_STORE_HEADERS);
    } catch (err) {
      console.error('GET /api/needs error:', err);
      if (err?.statusCode === 400) {
        return json(res, 400, { error: safeErrorMessage(err, 'Invalid brief filter') }, NO_STORE_HEADERS);
      }
      return json(res, 200, { briefs: [], unavailable: true }, NO_STORE_HEADERS);
    }
  }

  try {
    const { user, fallbackContactUrl } = await authenticateNeedPoster(req);
    const body = await readJson(req, { maxBytes: 16 * 1024 });

    const uploadRows = await sql()`
      select archetype, scores, metrics, raw_meta
      from uploads
      where user_id = ${user.id}
      order by uploaded_at desc
      limit 1
    `;
    const latestUpload = uploadRows[0] || null;
    const cleaned = cleanComplementBriefInput(body, {
      latestUpload,
      ownerHandle: user.gh_handle,
      fallbackContactUrl,
    });

    await sql()`
      delete from complement_briefs
      where owner_user_id = ${user.id}
        and expires_at <= now()
    `;

    const activeRows = await sql()`
      select count(*)::int as active_count
      from complement_briefs
      where owner_user_id = ${user.id}
        and expires_at > now()
    `;
    const activeCount = Number(activeRows[0]?.active_count || 0);
    if (activeCount >= MAX_ACTIVE_BRIEFS_PER_USER) {
      return json(res, 429, {
        error: `Maximum of ${MAX_ACTIVE_BRIEFS_PER_USER} active complement briefs reached`,
      }, NO_STORE_HEADERS);
    }

    let nextUser = user;
    if (cleaned.make_public && user.privacy !== 'public') {
      const userRows = await sql()`
        update users
        set privacy = 'public', last_seen_at = now()
        where id = ${user.id}
        returning id, gh_id, gh_handle, avatar_url, privacy
      `;
      nextUser = userRows[0] || user;
    }

    const inserted = await sql()`
      insert into complement_briefs (
        owner_user_id,
        engagement_mode,
        seeker_archetype,
        target_archetypes,
        gap_facets,
        needed_craft_domains,
        chronotype_pref,
        summary,
        trial_build_prompt,
        feature_vector,
        contact_url,
        attestation,
        expires_at
      )
      values (
        ${user.id},
        ${cleaned.engagement_mode},
        ${cleaned.seeker_archetype},
        ${cleaned.target_archetypes},
        ${cleaned.gap_facets},
        ${cleaned.needed_craft_domains},
        ${cleaned.chronotype_pref},
        ${cleaned.summary},
        ${cleaned.trial_build_prompt},
        ${cleaned.feature_vector},
        ${cleaned.contact_url},
        ${cleaned.attestation ? sql().json(cleaned.attestation) : null},
        ${cleaned.expires_at}
      )
      returning *
    `;

    const savedRow = {
      ...inserted[0],
      gh_handle: nextUser.gh_handle,
      avatar_url: nextUser.avatar_url,
    };

    return json(res, 201, {
      ok: true,
      listed: nextUser.privacy === 'public',
      match_url: `/match?goal=${encodeURIComponent(cleaned.engagement_mode)}&archetype=${encodeURIComponent(cleaned.seeker_archetype)}`,
      brief: publicComplementBrief(savedRow),
    }, NO_STORE_HEADERS);
  } catch (err) {
    console.error('POST /api/needs error:', err);
    return json(res, err.statusCode || 500, { error: safeErrorMessage(err, 'Complement brief failed') }, NO_STORE_HEADERS);
  }
}
