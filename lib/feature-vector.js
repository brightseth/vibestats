// Deterministic 32-dimensional L2-normalized Builder Feature Vector & Complement Router.
//
// Bridges vibestats-zero's cosine + gap-coverage math with Latent Craft Domains,
// Closing/Recovery physics, Chronotype alignment, and asymmetric Supply/Demand routing
// (`co-founder`, `core-team`, `sprint-contractor`, `pair-jam`, `mentor`, `mentee`).

import { CRAFT_DOMAIN_IDS, CRAFT_DOMAIN_MAP, sanitizeCraftDomains } from './craft-domains.js';

export const VECTOR_DIM = 32;

export const ENGAGEMENT_MODES = Object.freeze([
  'co-founder',
  'core-team',
  'sprint-contractor',
  'pair-jam',
  'mentor',
  'mentee',
]);

export const ENGAGEMENT_LABELS = Object.freeze({
  'co-founder': 'Co-founder',
  'core-team': 'Core team',
  'sprint-contractor': 'Sprint contractor',
  'pair-jam': 'Pair jam',
  'pair-coding': 'Pair coding',
  hire: 'Hiring / Team',
  mentor: 'Mentor',
  mentee: 'Mentee',
});

const FACET_ORDER = [
  'shipping_velocity',
  'system_design',
  'debug_patience',
  'tool_orchestration',
  'stack_breadth',
  'deep_focus',
  'build_energy',
];

const CRAFT_AXIS_ORDER = [
  'agent-orchestration',
  'mcp-and-tooling',
  'realtime-voice-media',
  'frontend-ui-craft',
  'backend-apis-data',
  'systems-and-infra',
  'mobile-and-desktop',
  'ai-evals-and-ml',
  'protocols-and-crypto',
  'testing-and-verification',
  'security-and-privacy',
  'zero-to-one-shipping',
  'architecture-and-refactoring',
  'growth-and-viral-loops',
];

const ARCHETYPE_COMPLEMENTS = {
  orchestrator: ['shipper', 'debugger', 'builder'],
  shipper: ['architect', 'debugger', 'orchestrator'],
  architect: ['shipper', 'builder', 'sprinter'],
  debugger: ['shipper', 'builder', 'orchestrator'],
  polyglot: ['architect', 'shipper', 'deepdiver'],
  sprinter: ['architect', 'debugger', 'deepdiver'],
  deepdiver: ['orchestrator', 'shipper', 'sprinter'],
  builder: ['architect', 'debugger', 'orchestrator'],
};

const ARCHETYPE_DISPLAY = {
  orchestrator: 'Orchestrator',
  shipper: 'Shipper',
  architect: 'Architect',
  debugger: 'Debugger',
  polyglot: 'Polyglot',
  sprinter: 'Sprinter',
  deepdiver: 'Deep Diver',
  builder: 'Builder',
};

function displayArchetype(key) {
  return ARCHETYPE_DISPLAY[key] || (key ? `${key.charAt(0).toUpperCase()}${key.slice(1)}` : 'Builder');
}

function withArticle(word) {
  return `${/^[aeiou]/i.test(String(word || '').trim()) ? 'an' : 'a'} ${word}`;
}

const CHRONO_INDEX = { night: 0, morning: 1, afternoon: 2, evening: 3 };

function clamp(v, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

/**
 * Builds a deterministic 32-dim L2-normalized vector:
 *  [0..6]   7 facet radar dimensions centered to [-1, 1]
 *  [7..10]  4 chronotype affinities (night, morning, afternoon, evening)
 *  [11..24] 14 canonical craft domain strengths centered to [-1, 1]
 *  [25..31] 7 behavioral physics ratios (finish rate, recovery rate, parallel peak,
 *           mcp share, cadence, session depth, stack breadth)
 */
export function buildBuilderFeatureVector({
  facets = [],
  craftDomains = [],
  physicsSignals = {},
  metrics = {},
} = {}) {
  const vec = new Array(VECTOR_DIM).fill(0);
  const facetMap = Object.fromEntries(
    (Array.isArray(facets) ? facets : []).map((f) => [f?.id, clamp(f?.value, 0, 100)]),
  );

  for (let i = 0; i < FACET_ORDER.length; i++) {
    const val = facetMap[FACET_ORDER[i]] ?? 50;
    vec[i] = val / 50 - 1;
  }

  const chrono = String(physicsSignals?.chronotype || 'flexible');
  if (Object.hasOwn(CHRONO_INDEX, chrono)) {
    for (let c = 0; c < 4; c++) vec[7 + c] = c === CHRONO_INDEX[chrono] ? 0.85 : -0.25;
  }

  const craftMap = Object.fromEntries(
    (sanitizeCraftDomains(craftDomains) || []).map((d) => [d.id, clamp(d.score, 0, 100)]),
  );
  for (let i = 0; i < CRAFT_AXIS_ORDER.length; i++) {
    const score = craftMap[CRAFT_AXIS_ORDER[i]] || 0;
    vec[11 + i] = score > 0 ? (score / 50) - 0.5 : -0.4;
  }

  const finishRate = clamp(physicsSignals?.finish_rate_pct ?? 65, 0, 100) / 50 - 1;
  const recoveryRate = clamp(physicsSignals?.recovery_rate_pct ?? 55, 0, 100) / 50 - 1;
  const parallelPeak = Math.min(1, clamp(physicsSignals?.parallel_peak ?? 1, 1, 12) / 4 - 0.5);
  const mcpShare = clamp(physicsSignals?.mcp_share_pct ?? 0, 0, 100) / 50 - 1;
  const cadence = Math.min(1, clamp(metrics?.commitsPerDay ?? 3, 0, 20) / 8 - 0.6);
  const depth = Math.min(1, clamp(metrics?.msgsPerSession ?? 12, 0, 60) / 24 - 0.6);
  const langs = Math.min(1, clamp(metrics?.languages ?? 3, 0, 10) / 5 - 0.6);

  vec[25] = finishRate;
  vec[26] = recoveryRate;
  vec[27] = parallelPeak;
  vec[28] = mcpShare;
  vec[29] = cadence;
  vec[30] = depth;
  vec[31] = langs;

  let normSq = 0;
  for (const v of vec) normSq += v * v;
  const norm = Math.sqrt(normSq);
  if (norm === 0) {
    vec[0] = 1;
    return vec;
  }
  return vec.map((v) => Number((v / norm).toFixed(5)));
}

export function sanitizeFeatureVector(input) {
  if (!Array.isArray(input) || input.length !== VECTOR_DIM) return null;
  const out = [];
  let normSq = 0;
  for (const item of input) {
    const n = Number(item);
    if (!Number.isFinite(n)) return null;
    const clamped = Math.max(-1, Math.min(1, n));
    out.push(clamped);
    normSq += clamped * clamped;
  }
  if (normSq < 1e-6) return null;
  const norm = Math.sqrt(normSq);
  return out.map((v) => Number((v / norm).toFixed(5)));
}

export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return Math.max(-1, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
}

/**
 * Local bottleneck & missing-complement analyzer (`vibestats need`).
 * Inspects a builder/repo's archetype, facet gaps, friction taxonomy, and craft profile
 * to recommend the highest-leverage complement brief — zero raw text leaked.
 */
export function diagnoseComplementNeed({
  archetype = 'builder',
  scores = {},
  facets = [],
  craftDomains = [],
  facetSignals = null,
  physicsSignals = {},
  engagementMode = 'sprint-contractor',
} = {}) {
  const mode = ENGAGEMENT_MODES.includes(engagementMode) ? engagementMode : 'sprint-contractor';
  const recommendedArchetypes = ARCHETYPE_COMPLEMENTS[archetype] || ['shipper', 'debugger'];

  // Identify lowest 2 facets to cover
  const sortedFacets = [...(Array.isArray(facets) ? facets : [])]
    .filter((f) => f && typeof f.id === 'string')
    .sort((a, b) => Number(a.value || 0) - Number(b.value || 0));
  const gapFacets = sortedFacets.slice(0, 2).map((f) => f.id);
  const strongFacets = sortedFacets.slice(-2).reverse().map((f) => f.id);

  // Map friction signals + missing stack coverage into needed craft domains
  const friction = facetSignals?.friction_taxonomy || {};
  const myCrafts = new Set((sanitizeCraftDomains(craftDomains) || []).slice(0, 3).map((d) => d.id));
  const neededSet = new Set();

  if ((Number(friction.code) || 0) >= 3 || gapFacets.includes('debug_patience')) {
    neededSet.add('testing-and-verification');
  }
  if ((Number(friction.tooling) || 0) >= 2) {
    neededSet.add('systems-and-infra');
  }
  if (myCrafts.has('agent-orchestration') || myCrafts.has('protocols-and-crypto') || archetype === 'orchestrator' || archetype === 'architect') {
    if (!myCrafts.has('frontend-ui-craft')) neededSet.add('frontend-ui-craft');
    neededSet.add('testing-and-verification');
    neededSet.add('zero-to-one-shipping');
  }
  if (myCrafts.has('frontend-ui-craft') && !myCrafts.has('backend-apis-data')) {
    neededSet.add('backend-apis-data');
    neededSet.add('systems-and-infra');
  }
  if (neededSet.size < 2) {
    for (const fallback of ['zero-to-one-shipping', 'testing-and-verification', 'frontend-ui-craft', 'backend-apis-data']) {
      if (!myCrafts.has(fallback)) neededSet.add(fallback);
      if (neededSet.size >= 3) break;
    }
  }

  const neededCraftDomains = [...neededSet].filter((id) => CRAFT_DOMAIN_IDS.has(id)).slice(0, 4);
  const primaryTarget = recommendedArchetypes[0];
  const craftLabels = neededCraftDomains.map((id) => CRAFT_DOMAIN_MAP[id]?.label || id);
  const craftPhrase = craftLabels.length ? craftLabels.slice(0, 2).join(' + ') : 'end-to-end shipping';

  const summary = `Looking for ${withArticle(displayArchetype(primaryTarget))} who loves ${craftPhrase} to pair with ${withArticle(displayArchetype(archetype))}.`;
  const trialPrompt = buildTrialBriefPrompt({
    seekerArchetype: archetype,
    targetArchetype: primaryTarget,
    neededCraftDomains,
    engagementMode: mode,
  });

  return {
    engagement_mode: mode,
    engagement_label: ENGAGEMENT_LABELS[mode],
    seeker_archetype: archetype,
    target_archetypes: recommendedArchetypes.slice(0, 2),
    gap_facets: gapFacets.length ? gapFacets : ['shipping_velocity', 'debug_patience'],
    strong_facets: strongFacets,
    needed_craft_domains: neededCraftDomains,
    chronotype_pref: physicsSignals?.chronotype || 'flexible',
    summary,
    trial_build_prompt: trialPrompt,
  };
}

export function buildTrialBriefPrompt({
  seekerArchetype = 'orchestrator',
  targetArchetype = 'shipper',
  neededCraftDomains = [],
  engagementMode = 'sprint-contractor',
  seekerHandle = '',
  targetHandle = '',
} = {}) {
  const domainLabels = neededCraftDomains
    .filter((id) => CRAFT_DOMAIN_MAP[id])
    .slice(0, 2)
    .map((id) => CRAFT_DOMAIN_MAP[id].label);
  const craftPhrase = domainLabels.length ? domainLabels.join(' + ') : 'one clean slice';
  const whoA = seekerHandle ? `@${seekerHandle}` : `the ${displayArchetype(seekerArchetype)}`;
  const whoB = targetHandle
    ? `@${targetHandle}`
    : seekerHandle
      ? 'you'
      : `the ${displayArchetype(targetArchetype)}`;
  const mapsVerb = whoA === 'you' ? 'map' : 'maps';
  const shipsVerb = whoB === 'you' ? 'ship' : 'ships';
  const modeNote = engagementMode === 'co-founder'
    ? '45-min co-founder test build'
    : engagementMode === 'core-team'
      ? '45-min teammate test build'
      : engagementMode === 'sprint-contractor'
        ? '45-min sprint test build'
        : '45-min test build';

  return `${modeNote}: ${whoA} ${mapsVerb} the goal while ${whoB} ${shipsVerb} ${craftPhrase} end-to-end.`;
}

function asymmetricModeAlignment(requestedMode, candidateModes = [], legacyLookingFor = 'idle') {
  const modes = new Set(Array.isArray(candidateModes) ? candidateModes : []);
  if (legacyLookingFor && legacyLookingFor !== 'idle') {
    if (legacyLookingFor === 'pair-coding') modes.add('pair-jam');
    else if (legacyLookingFor === 'hire') modes.add('core-team');
    else modes.add(legacyLookingFor);
  }
  if (!modes.size) return 0;

  // Asymmetric mentor <-> mentee pairing
  if (requestedMode === 'mentor' && modes.has('mentee')) return 20;
  if (requestedMode === 'mentee' && modes.has('mentor')) return 20;
  if (modes.has(requestedMode)) return 20;
  if (requestedMode === 'pair-coding' && modes.has('pair-jam')) return 20;
  if (requestedMode === 'hire' && (modes.has('sprint-contractor') || modes.has('core-team'))) return 20;
  return 6;
}

/**
 * Empirical multi-axis Complement Fit scorer (55..99):
 *  - Physics Gap-Coverage & Archetype Complementarity (35 pts)
 *  - Verified Latent Craft Overlap weighted by recency/score (30 pts)
 *  - Closing & Friction-Recovery Reliability (20 pts)
 *  - Asymmetric Intent + Chronotype Sync (15 pts)
 */
export function scoreComplementMatch(brief = {}, candidate = {}) {
  const targetArchetypes = Array.isArray(brief.target_archetypes) ? brief.target_archetypes : [];
  const gapFacets = Array.isArray(brief.gap_facets) ? brief.gap_facets : [];
  const neededCrafts = Array.isArray(brief.needed_craft_domains) ? brief.needed_craft_domains : [];
  const candArchetype = candidate.archetype || 'builder';

  // 1. Physics Gap-Coverage (0..35)
  let physicsPts = 16;
  if (targetArchetypes[0] === candArchetype) physicsPts += 11;
  else if (targetArchetypes.includes(candArchetype)) physicsPts += 8;
  else if (brief.seeker_archetype && brief.seeker_archetype !== candArchetype) physicsPts += 5;

  const candFacetMap = Object.fromEntries(
    (Array.isArray(candidate.facets) ? candidate.facets : []).map((f) => [f?.id, clamp(f?.value, 0, 100)]),
  );
  let coveredFacet = null;
  if (gapFacets.length && Object.keys(candFacetMap).length) {
    let gapSum = 0;
    for (const fid of gapFacets) {
      const val = candFacetMap[fid] || 50;
      gapSum += val;
      if (!coveredFacet || val > coveredFacet.value) {
        coveredFacet = { id: fid, value: val };
      }
    }
    physicsPts += Math.round(((gapSum / gapFacets.length) / 100) * 10);
  } else if (Array.isArray(brief.feature_vector) && Array.isArray(candidate.feature_vector)) {
    const cos = cosineSimilarity(brief.feature_vector, candidate.feature_vector);
    // Moderate cosine (~0.2..0.65) = shared stack + complementary style
    const sweetSpot = 1 - Math.min(1, Math.abs(cos - 0.42) / 0.8);
    physicsPts += Math.round(sweetSpot * 8);
  }
  physicsPts = clamp(physicsPts, 0, 35);

  // 2. Verified Latent Craft Overlap (0..30)
  const candCrafts = sanitizeCraftDomains(candidate.craft_domains) || [];
  const candCraftMap = Object.fromEntries(candCrafts.map((d) => [d.id, d]));
  const matchedCrafts = [];
  let craftPts = neededCrafts.length ? 4 : 16;
  if (neededCrafts.length) {
    let hitWeight = 0;
    for (const cid of neededCrafts) {
      const hit = candCraftMap[cid];
      if (hit) {
        matchedCrafts.push({
          id: cid,
          label: CRAFT_DOMAIN_MAP[cid]?.short || cid,
          score: hit.score,
        });
        hitWeight += (hit.score / 100) * (0.7 + (hit.recent_weight / 100) * 0.3);
      }
    }
    const coverageRatio = hitWeight / Math.max(1, Math.min(neededCrafts.length, 2.5));
    craftPts = clamp(Math.round(6 + coverageRatio * 24), 4, 30);
  }

  // 3. Closing & Recovery Reliability (0..20)
  const phys = candidate.physics_signals || {};
  const finishPct = clamp(phys.finish_rate_pct ?? 68, 20, 100);
  const recPct = clamp(phys.recovery_rate_pct ?? 60, 20, 100);
  const reliabilityPts = clamp(Math.round((finishPct * 0.6 + recPct * 0.4) * 0.2), 6, 20);

  // 4. Intent + Chronotype Sync (0..15)
  const modePts = Math.min(
    10,
    Math.round(
      asymmetricModeAlignment(
        brief.engagement_mode || 'pair-jam',
        candidate.availability_modes,
        candidate.looking_for,
      ) * 0.5,
    ),
  );
  const briefChrono = brief.chronotype_pref || 'flexible';
  const candChrono = phys.chronotype || 'flexible';
  const chronoPts = (briefChrono === 'flexible' || candChrono === 'flexible' || briefChrono === candChrono) ? 5 : 2;

  const rawScore = physicsPts + craftPts + reliabilityPts + modePts + chronoPts;
  const score = clamp(Math.round(rawScore), 55, 99);
  const level = score >= 86 ? 'high' : score >= 74 ? 'strong' : 'good';

  const reasonParts = [];
  if (matchedCrafts.length) {
    reasonParts.push(`Ships ${matchedCrafts.slice(0, 2).map((c) => c.label).join(' + ')}`);
  }
  if (phys.finish_rate_pct >= 70) {
    reasonParts.push(`finishes ${phys.finish_rate_pct}% of builds`);
  } else if (coveredFacet && coveredFacet.value >= 70) {
    reasonParts.push(`strong on ${coveredFacet.id.replace(/_/g, ' ')} (${coveredFacet.value}%)`);
  }

  return {
    score,
    level,
    matched_crafts: matchedCrafts,
    covered_facet: coveredFacet,
    reason: reasonParts.length
      ? reasonParts.join(' · ')
      : `Balances ${displayArchetype(candArchetype)} strengths`,
    trial_build_prompt: buildTrialBriefPrompt({
      seekerArchetype: brief.seeker_archetype || 'builder',
      targetArchetype: candArchetype,
      neededCraftDomains: matchedCrafts.length ? matchedCrafts.map((c) => c.id) : neededCrafts,
      engagementMode: brief.engagement_mode || 'pair-jam',
      seekerHandle: brief.seeker_handle || '',
      targetHandle: candidate.gh_handle || '',
    }),
  };
}
