import { ARCHETYPE_KEYS, signatureFingerprint, topArchetype as canonicalTopArchetype } from '../api/_lib/signatures.js';
import { buildBehavioralMoments } from '../api/_lib/moments.js';
import { publicFacetRadar } from '../api/_lib/facets.js';
import { sanitizeFacetSignals } from '../api/_lib/facet-signals.js';
import { sanitizeCraftDomains } from './craft-domains.js';
import { signDerivedPayload, sanitizePublicAttestation } from './crypto-attestation.js';
import { buildBuilderFeatureVector, sanitizeFeatureVector } from './feature-vector.js';
import './scoring-core.js';

const { VibeScoring } = globalThis;

const SUB_PREFIXES = {
  orchestrator: 'parallel',
  shipper: 'high-velocity',
  architect: 'methodical',
  debugger: 'investigative',
  polyglot: 'multi-stack',
  sprinter: 'rapid-fire',
  deepdiver: 'deep-session',
  builder: 'prolific',
};

const ARCHETYPE_SHORT_NAMES = {
  orchestrator: 'Orchestrator',
  shipper: 'Shipper',
  architect: 'Architect',
  debugger: 'Debugger',
  polyglot: 'Polyglot',
  sprinter: 'Sprinter',
  deepdiver: 'Deep Diver',
  builder: 'Builder',
};

const VALID_CHRONOTYPES = new Set(['night', 'morning', 'afternoon', 'evening', 'flexible']);
const ERA_PERIOD_RE = /^202\d-(?:0[1-9]|1[0-2]|Q[1-4])$/;
const MAX_ERAS = 12;

export function parseDays(data = {}) {
  return VibeScoring.parseDays(data);
}

export function scoreArchetypes(data = {}) {
  return VibeScoring.scoreArchetypes(data);
}

export function topArchetype(scores = {}) {
  return canonicalTopArchetype(scores, 'builder');
}

export function extractInsights(data = {}) {
  const m = data.metrics || {};
  const langUsage = m.language_usage || {};
  const days = parseDays(data);
  const sessions = m.total_sessions || 0;
  const messages = m.total_messages || 0;
  const commits = m.commits || 0;
  const codeLangs = Object.keys(langUsage).filter((lang) => !VibeScoring.NON_CODE_LANGS.has(lang.toLowerCase()));

  return {
    dateRange: data.meta?.date_range || '',
    days,
    sessions,
    commits,
    commitsPerDay: Math.round(commits / days),
    msgsPerSession: sessions > 0 ? Math.round(messages / sessions) : 0,
    codeLangCount: codeLangs.length,
  };
}

function vibeSignature(scores, primary) {
  const secondary = Object.entries(scores)
    .filter(([key]) => key !== primary && ARCHETYPE_KEYS.includes(key))
    .sort((a, b) => Number(b[1]) - Number(a[1]))[0]?.[0];
  if (!secondary) return null;

  return {
    label: `${SUB_PREFIXES[secondary] || secondary} ${ARCHETYPE_SHORT_NAMES[primary] || primary}`,
    combo: `${secondary}+${primary}`,
    secondary,
    fingerprint: signatureFingerprint(scores, primary),
  };
}

function clampBoundedInt(val, min, max) {
  if (val == null || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function sanitizePhysicsSignals(input) {
  if (!input || typeof input !== 'object') return null;
  const out = {};
  const finishPct = clampBoundedInt(input.finish_rate_pct, 0, 100);
  if (finishPct != null) out.finish_rate_pct = finishPct;
  const recPct = clampBoundedInt(input.recovery_rate_pct, 0, 100);
  if (recPct != null) out.recovery_rate_pct = recPct;
  const parallelPeak = clampBoundedInt(input.parallel_peak, 1, 16);
  if (parallelPeak != null) out.parallel_peak = parallelPeak;
  const mcpSharePct = clampBoundedInt(input.mcp_share_pct, 0, 100);
  if (mcpSharePct != null) out.mcp_share_pct = mcpSharePct;
  const chrono = typeof input.chronotype === 'string' ? input.chronotype.trim().toLowerCase() : '';
  if (VALID_CHRONOTYPES.has(chrono)) out.chronotype = chrono;
  return Object.keys(out).length ? out : null;
}

export function sanitizeEras2026(input) {
  if (!Array.isArray(input) || !input.length) return null;
  const seen = new Set();
  const out = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const period = typeof item.period === 'string' ? item.period.trim() : '';
    const arch = typeof item.archetype === 'string' ? item.archetype.trim().toLowerCase() : '';
    if (!ERA_PERIOD_RE.test(period) || !ARCHETYPE_KEYS.includes(arch) || seen.has(period)) continue;
    const sharePct = clampBoundedInt(item.share_pct, 1, 100) || 1;
    seen.add(period);
    out.push({ period, archetype: arch, share_pct: sharePct });
    if (out.length >= MAX_ERAS) break;
  }
  return out.length ? out : null;
}

export function sanitizeSubjectType(value) {
  return value === 'agent' ? 'agent' : 'human';
}

export function derivedUploadPayloadFromInsights(
  data = {},
  {
    source = 'cli',
    publishOptions = {},
    sign = false,
    keyPath = undefined,
    subjectType = 'human',
  } = {},
) {
  const scores = scoreArchetypes(data);
  const archetype = topArchetype(scores);
  const insights = extractInsights(data);
  const signature = vibeSignature(scores, archetype);
  const moments = buildBehavioralMoments(data);
  const facetSignals = sanitizeFacetSignals(data.metrics?.facet_signals);

  const includePhysics = publishOptions.includePhysics !== false;
  const includeCraftDomains = publishOptions.includeCraftDomains !== false;
  const includeEras = publishOptions.includeEras !== false;
  const allowedCraftIds = Array.isArray(publishOptions.allowedCraftDomainIds)
    ? new Set(publishOptions.allowedCraftDomainIds)
    : null;

  const physicsSignals = includePhysics ? sanitizePhysicsSignals(data.metrics?.physics_signals) : null;
  const craftDomains = includeCraftDomains
    ? sanitizeCraftDomains(data.metrics?.craft_domains, { allowedIds: allowedCraftIds })
    : null;
  const eras2026 = includeEras ? sanitizeEras2026(data.metrics?.eras_2026) : null;

  const baseMetrics = {
    commitsPerDay: insights.commitsPerDay,
    sessions: insights.sessions,
    languages: insights.codeLangCount,
    msgsPerSession: insights.msgsPerSession,
    days: insights.days,
    ...(facetSignals ? { facet_signals: facetSignals } : {}),
    ...(physicsSignals ? { physics_signals: physicsSignals } : {}),
    ...(craftDomains ? { craft_domains: craftDomains } : {}),
    ...(eras2026 ? { eras_2026: eras2026 } : {}),
  };

  const facets = publicFacetRadar(scores);
  const featureVector = sanitizeFeatureVector(
    buildBuilderFeatureVector({
      facets,
      craftDomains: craftDomains || [],
      physicsSignals: physicsSignals || {},
      metrics: baseMetrics,
    }),
  );
  if (featureVector) baseMetrics.feature_vector = featureVector;

  let attestation = null;
  if (sign && source === 'cli') {
    attestation = signDerivedPayload({ archetype, scores, metrics: baseMetrics }, { keyPath });
  } else if (data.raw_meta?.attestation) {
    attestation = sanitizePublicAttestation(data.raw_meta.attestation);
  }

  const cleanSubjectType = sanitizeSubjectType(subjectType || data.raw_meta?.subject_type);

  return {
    archetype,
    scores,
    metrics: baseMetrics,
    raw_meta: {
      dateRange: insights.dateRange,
      source,
      version: 'wave-2',
      ...(cleanSubjectType === 'agent' ? { subject_type: 'agent' } : {}),
      ...(signature ? {
        signature: signature.label,
        signatureCombo: signature.combo,
        secondaryArchetype: signature.secondary,
        signatureFingerprint: signature.fingerprint,
      } : {}),
      ...(moments.length ? { moments } : {}),
      ...(attestation ? { attestation } : {}),
    },
  };
}
