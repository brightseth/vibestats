import { CRAFT_DOMAIN_IDS, decorateCraftDomains } from '../lib/craft-domains.js';
import { sanitizePublicAttestation, verifyDerivedAttestation } from '../lib/crypto-attestation.js';
import {
  diagnoseComplementNeed,
  sanitizeFeatureVector,
  scoreComplementMatch,
} from '../lib/feature-vector.js';
import { sanitizePhysicsSignals } from '../lib/insights-derived.js';
import { NO_STORE_HEADERS, json, methodNotAllowed } from './_lib/http.js';
import {
  LOOKING_FOR_VALUES,
  isMissingSettingsColumnError,
  publicMatchSettings,
} from './_lib/profile-settings.js';
import { publicActivity, publicScores, uploadRecency } from './_lib/public-profile.js';
import { publicFacetRadar } from './_lib/facets.js';
import { sql } from './_lib/db.js';
import { signatureFromUpload } from './_lib/signatures.js';
import {
  ARCHETYPE_LABELS,
  GOAL_LABELS,
  cleanSeekerArchetype,
  goalFit,
  supplyModesForGoal,
} from './_lib/matchmaking.js';

const VALID_CHRONOTYPES = new Set(['night', 'morning', 'afternoon', 'evening', 'flexible']);

function getGoal(req) {
  const raw = req.query?.goal;
  const goal = String(Array.isArray(raw) ? raw[0] : raw || 'pair-coding').trim();
  if (!LOOKING_FOR_VALUES.has(goal) || goal === 'idle') {
    const err = new Error('Invalid match goal');
    err.statusCode = 400;
    throw err;
  }
  return goal;
}

export function cleanCraftFilter(rawValue) {
  const raw = Array.isArray(rawValue) ? rawValue.join(',') : String(rawValue || '');
  if (!raw.trim()) return [];
  const seen = new Set();
  const out = [];
  for (const part of raw.split(',')) {
    const id = part.trim().toLowerCase();
    if (!id) continue;
    if (!CRAFT_DOMAIN_IDS.has(id)) {
      const err = new Error('Invalid craft domain filter');
      err.statusCode = 400;
      throw err;
    }
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
    if (out.length >= 8) break;
  }
  return out;
}

export function cleanChronoFilter(rawValue) {
  const raw = Array.isArray(rawValue) ? rawValue[0] : rawValue;
  if (raw == null || raw === '' || raw === 'any') return null;
  const chrono = String(raw).trim().toLowerCase();
  if (!VALID_CHRONOTYPES.has(chrono)) {
    const err = new Error('Invalid chronotype filter');
    err.statusCode = 400;
    throw err;
  }
  return chrono;
}

function cleanIncludeAgents(rawValue) {
  const raw = Array.isArray(rawValue) ? rawValue[0] : rawValue;
  const val = String(raw || '').trim().toLowerCase();
  return val === '1' || val === 'true';
}

function engagementModeForGoal(goal) {
  if (goal === 'pair-coding') return 'pair-jam';
  if (goal === 'hire') return 'sprint-contractor';
  return goal || 'pair-jam';
}

export function matchEntry(row, goal, seekerArchetype, options = {}) {
  const craftFilter = Array.isArray(options.crafts) ? options.crafts : [];
  const chronoPref = options.chrono || null;
  const scores = publicScores(row.scores || {});
  const upload = {
    archetype: row.archetype,
    scores,
    metrics: row.metrics || {},
    raw_meta: row.raw_meta || {},
  };
  const signature = signatureFromUpload(upload);
  const match = publicMatchSettings(row);
  const score = scores[row.archetype] || 0;
  const candidateFacets = publicFacetRadar(scores);
  const fit = goalFit({
    goal,
    lookingFor: match.looking_for,
    availabilityModes: match.availability_modes,
    candidateArchetype: row.archetype,
    seekerArchetype,
    signal: score,
    candidateFacets,
  });

  const craftDomains = decorateCraftDomains(row.metrics?.craft_domains);
  const physicsSignals = sanitizePhysicsSignals(row.metrics?.physics_signals);
  const featureVector = sanitizeFeatureVector(row.metrics?.feature_vector);
  const subjectType = row.subject_type === 'agent' || row.raw_meta?.subject_type === 'agent'
    ? 'agent'
    : 'human';
  const rawAttestation = row.raw_meta?.attestation;
  const attested = Boolean(
    sanitizePublicAttestation(rawAttestation)
      || verifyDerivedAttestation(rawAttestation, {
        archetype: row.archetype,
        scores,
        metrics: row.metrics || {},
      }).valid,
  );

  const engagementMode = engagementModeForGoal(goal);
  const seekerDiag = seekerArchetype
    ? diagnoseComplementNeed({ archetype: seekerArchetype, engagementMode })
    : null;
  const neededCrafts = craftFilter.length
    ? craftFilter
    : (seekerDiag?.needed_craft_domains || []);

  const complement = scoreComplementMatch(
    {
      engagement_mode: engagementMode,
      seeker_archetype: seekerArchetype || null,
      target_archetypes: seekerDiag?.target_archetypes || [],
      gap_facets: seekerDiag?.gap_facets || [],
      needed_craft_domains: neededCrafts,
      chronotype_pref: chronoPref || 'flexible',
      feature_vector: null,
    },
    {
      gh_handle: row.gh_handle,
      archetype: row.archetype,
      facets: candidateFacets,
      craft_domains: craftDomains,
      physics_signals: physicsSignals || {},
      feature_vector: featureVector,
      availability_modes: match.availability_modes || [],
      looking_for: match.looking_for,
    },
  );

  const hasRichSignals = craftDomains.length > 0
    || Boolean(physicsSignals)
    || Boolean(featureVector)
    || craftFilter.length > 0
    || Boolean(chronoPref);

  const fitScore = hasRichSignals
    ? Math.max(55, Math.min(99, Math.round(fit.score * 0.45 + complement.score * 0.55)))
    : fit.score;
  const fitLevel = fitScore >= 90 ? 'strong' : fitScore >= 80 ? 'good' : 'available';
  const fitReason = hasRichSignals && (complement.matched_crafts.length > 0 || physicsSignals?.finish_rate_pct >= 70)
    ? `${complement.reason} · ${fit.reason}`
    : fit.reason;

  return {
    user: {
      gh_handle: row.gh_handle,
      avatar_url: row.avatar_url,
    },
    match,
    fit_score: fitScore,
    fit_level: fitLevel,
    fit_reason: fitReason,
    facet_focus: fit.facet_focus,
    archetype: row.archetype,
    archetype_label: ARCHETYPE_LABELS[row.archetype] || row.archetype,
    score,
    signature: signature ? {
      label: signature.label,
      combo: signature.combo,
      secondary: signature.secondary,
    } : null,
    craft_domains: craftDomains,
    matched_crafts: complement.matched_crafts,
    physics_signals: physicsSignals,
    subject_type: subjectType,
    attested,
    trial_build_prompt: complement.trial_build_prompt,
    activity: publicActivity(row.metrics || {}),
    updated: uploadRecency(row.uploaded_at),
  };
}

async function fetchCandidateRows({ targetModes, craftFilter, includeAgents }) {
  const hasCrafts = craftFilter.length > 0;
  const safeCrafts = hasCrafts ? craftFilter : ['__none__'];

  try {
    return await sql()`
      with latest_uploads as (
        select distinct on (u.id)
          u.gh_handle,
          u.avatar_url,
          ps.looking_for,
          ps.looking_for_expires_at,
          ps.availability_modes,
          ps.subject_type,
          ps.contact_url,
          up.archetype,
          up.scores,
          up.metrics,
          up.raw_meta,
          up.uploaded_at
        from users u
        join profile_settings ps on ps.user_id = u.id
        join uploads up on up.user_id = u.id
        where u.privacy = 'public'
          and (ps.looking_for <> 'idle' or coalesce(cardinality(ps.availability_modes), 0) > 0)
          and ps.looking_for_expires_at > now()
          and (${includeAgents}::boolean = true or (
            coalesce(ps.subject_type, 'human') = 'human'
            and coalesce(up.raw_meta->>'subject_type', 'human') = 'human'
          ))
          and (${!hasCrafts}::boolean = true or exists (
            select 1
            from jsonb_array_elements(
              case
                when jsonb_typeof(up.metrics->'craft_domains') = 'array' then up.metrics->'craft_domains'
                else '[]'::jsonb
              end
            ) elem
            where elem->>'id' = any(${safeCrafts}::text[])
          ))
        order by u.id, up.uploaded_at desc
      )
      select *
      from latest_uploads
      order by
        case
          when looking_for = any(${targetModes}::text[]) or availability_modes && ${targetModes}::text[] then 0
          else 1
        end,
        looking_for_expires_at desc,
        uploaded_at desc
      limit 200
    `;
  } catch (err) {
    if (!isMissingSettingsColumnError(err)) throw err;
    return sql()`
      with latest_uploads as (
        select distinct on (u.id)
          u.gh_handle,
          u.avatar_url,
          ps.looking_for,
          ps.looking_for_expires_at,
          ps.contact_url,
          up.archetype,
          up.scores,
          up.metrics,
          up.raw_meta,
          up.uploaded_at
        from users u
        join profile_settings ps on ps.user_id = u.id
        join uploads up on up.user_id = u.id
        where u.privacy = 'public'
          and ps.looking_for <> 'idle'
          and ps.looking_for_expires_at > now()
          and (${includeAgents}::boolean = true or coalesce(up.raw_meta->>'subject_type', 'human') = 'human')
          and (${!hasCrafts}::boolean = true or exists (
            select 1
            from jsonb_array_elements(
              case
                when jsonb_typeof(up.metrics->'craft_domains') = 'array' then up.metrics->'craft_domains'
                else '[]'::jsonb
              end
            ) elem
            where elem->>'id' = any(${safeCrafts}::text[])
          ))
        order by u.id, up.uploaded_at desc
      )
      select *
      from latest_uploads
      order by
        case when looking_for = any(${targetModes}::text[]) then 0 else 1 end,
        looking_for_expires_at desc,
        uploaded_at desc
      limit 200
    `;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET'], NO_STORE_HEADERS);

  let goal = null;
  let seekerArchetype = null;
  let craftFilter = [];
  let chronoPref = null;
  let includeAgents = false;
  try {
    goal = getGoal(req);
    seekerArchetype = cleanSeekerArchetype(req.query?.archetype);
    craftFilter = cleanCraftFilter(req.query?.crafts);
    chronoPref = cleanChronoFilter(req.query?.chrono);
    includeAgents = cleanIncludeAgents(req.query?.includeAgents);

    const targetModes = supplyModesForGoal(goal);
    const rows = await fetchCandidateRows({ targetModes, craftFilter, includeAgents });

    const entries = rows
      .map((row) => ({
        value: matchEntry(row, goal, seekerArchetype, { crafts: craftFilter, chrono: chronoPref }),
        uploadedAt: row.uploaded_at,
      }))
      .sort((a, b) => b.value.fit_score - a.value.fit_score || new Date(b.uploadedAt) - new Date(a.uploadedAt))
      .slice(0, 50)
      .map(({ value }) => value);

    return json(res, 200, {
      goal,
      goal_label: GOAL_LABELS[goal],
      seeker_archetype: seekerArchetype,
      seeker_archetype_label: seekerArchetype ? ARCHETYPE_LABELS[seekerArchetype] : null,
      crafts: craftFilter,
      chrono: chronoPref,
      include_agents: includeAgents,
      entries,
    }, NO_STORE_HEADERS);
  } catch (err) {
    console.error('GET /api/match error:', err);
    const status = err.statusCode || 500;
    const fallbackGoal = status === 400 ? null : goal;
    return json(res, status === 400 ? 400 : 200, {
      goal: fallbackGoal,
      goal_label: fallbackGoal ? GOAL_LABELS[fallbackGoal] : null,
      seeker_archetype: status === 400 ? null : seekerArchetype,
      seeker_archetype_label: status !== 400 && seekerArchetype ? ARCHETYPE_LABELS[seekerArchetype] : null,
      entries: [],
      unavailable: status !== 400,
      error: status === 400 ? (err.message || 'Match failed') : 'Match unavailable',
    }, NO_STORE_HEADERS);
  }
}
