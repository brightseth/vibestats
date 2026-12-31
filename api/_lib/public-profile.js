import { ARCHETYPE_KEYS, signatureFromUpload } from './signatures.js';
import { publicFacetRadar } from './facets.js';
import { publicMoments } from './moments.js';
import { sanitizeFacetSignals } from './facet-signals.js';
import { decorateCraftDomains } from '../../lib/craft-domains.js';
import { sanitizePublicAttestation } from '../../lib/crypto-attestation.js';
import { sanitizeEras2026, sanitizePhysicsSignals, sanitizeSubjectType } from '../../lib/insights-derived.js';

const OWNER_RAW_META_KEYS = [
  'dateRange',
  'source',
  'version',
];

function safeNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function copyNumber(out, source, key) {
  const value = source?.[key];
  if (value == null) return;
  const n = Number(value);
  if (Number.isFinite(n)) out[key] = n;
}

function boundedNumber(value, { min = 0, max = 100, round = true } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const bounded = Math.min(Math.max(n, min), max);
  return round ? Math.round(bounded) : bounded;
}

export function publicScores(scores = {}) {
  const out = {};
  for (const key of ARCHETYPE_KEYS) {
    const value = boundedNumber(scores?.[key]);
    if (value != null) out[key] = value;
  }

  if (scores?._percentiles && typeof scores._percentiles === 'object') {
    const percentiles = {};
    for (const key of ARCHETYPE_KEYS) {
      const value = boundedNumber(scores._percentiles[key], { min: 1, max: 100 });
      if (value != null) percentiles[key] = value;
    }
    if (Object.keys(percentiles).length) out._percentiles = percentiles;
  }

  return out;
}

function bucketDays(days) {
  if (days >= 120) return '120+ days tracked';
  if (days >= 30) return '30-119 days tracked';
  if (days >= 7) return '7-29 days tracked';
  if (days > 0) return '<7 days tracked';
  return 'fresh profile';
}

function cadenceLabel(commitsPerDay) {
  if (commitsPerDay >= 12) return 'high-velocity cadence';
  if (commitsPerDay >= 5) return 'steady cadence';
  if (commitsPerDay > 0) return 'warming up';
  return 'cadence private';
}

function depthLabel(sessions) {
  if (sessions >= 100) return 'deep history';
  if (sessions >= 25) return 'seasoned history';
  if (sessions > 0) return 'fresh history';
  return 'history private';
}

export function uploadRecency(uploadedAt, now = new Date()) {
  if (!uploadedAt) return { bucket: 'unknown', label: 'recent result' };
  const date = uploadedAt instanceof Date ? uploadedAt : new Date(uploadedAt);
  if (Number.isNaN(date.getTime())) {
    return { bucket: 'unknown', label: 'recent result' };
  }

  const ageDays = Math.max(0, Math.floor((now.getTime() - date.getTime()) / (24 * 60 * 60 * 1000)));
  if (ageDays < 7) return { bucket: 'this-week', label: 'updated this week' };
  if (ageDays < 30) return { bucket: 'this-month', label: 'updated this month' };
  if (ageDays < 90) return { bucket: 'this-quarter', label: 'updated this quarter' };
  return { bucket: 'older', label: 'updated earlier' };
}

export function metricVisibility(row = {}, { isOwner = false } = {}) {
  return {
    show_raw_counts: Boolean(isOwner || row.show_raw_counts),
    show_languages: Boolean(isOwner || row.show_languages),
  };
}

export function publicActivity(metrics = {}) {
  return {
    days: bucketDays(safeNumber(metrics.days)),
    cadence: cadenceLabel(safeNumber(metrics.commitsPerDay)),
    depth: depthLabel(safeNumber(metrics.sessions)),
  };
}

export function visibleMetrics(metrics = {}, visibility = {}) {
  const out = {};
  if (visibility.show_raw_counts) {
    copyNumber(out, metrics, 'days');
    copyNumber(out, metrics, 'commitsPerDay');
    copyNumber(out, metrics, 'sessions');
    copyNumber(out, metrics, 'msgsPerSession');
  }
  if (visibility.show_languages) {
    const languages = metrics.codeLangCount ?? metrics.languages;
    if (languages != null) copyNumber(out, { languages }, 'languages');
  }
  return out;
}

const MIN_PUBLIC_FACET_SESSIONS = 5;

export function publicFacetSignals(rawSignals, { showRaw = false } = {}) {
  const signals = sanitizeFacetSignals(rawSignals);
  if (!signals) return null;
  if (!showRaw && (Number(signals.sessions_analyzed) || 0) < MIN_PUBLIC_FACET_SESSIONS) return null;
  const mixes = ['outcome_mix', 'helpfulness_mix', 'session_type_mix', 'success_mix', 'satisfaction_mix', 'friction_taxonomy'];
  const out = { mode: showRaw ? 'counts' : 'percent' };
  let any = false;
  for (const mix of mixes) {
    const src = signals[mix];
    if (!src || typeof src !== 'object') continue;
    const total = Object.values(src).reduce((sum, v) => sum + (Number(v) || 0), 0);
    if (!total) continue;
    any = true;
    const entry = {};
    for (const [key, value] of Object.entries(src)) {
      const n = Number(value) || 0;
      entry[key] = showRaw ? n : Math.round((n / total) * 100);
    }
    out[mix] = entry;
  }
  if (!any) return null;
  if (showRaw && Number.isFinite(Number(signals.sessions_analyzed))) {
    out.sessions_analyzed = Number(signals.sessions_analyzed);
  }
  return out;
}

export function publicPhysicsSignals(rawPhysics, { showRaw = false } = {}) {
  const clean = sanitizePhysicsSignals(rawPhysics);
  if (!clean) return null;
  // Percentages & coarse chronotype bucket are derived ratios (never raw session counts).
  // Parallel peak is bucketed for visitors unless showRaw is enabled.
  const parallelPeak = clean.parallel_peak || 1;
  const parallelBucket = parallelPeak >= 5 ? '5+ parallel' : parallelPeak >= 3 ? '3-4 parallel' : parallelPeak >= 2 ? '2 parallel' : 'focused single-thread';
  return {
    ...(clean.finish_rate_pct != null ? { finish_rate_pct: clean.finish_rate_pct } : {}),
    ...(clean.recovery_rate_pct != null ? { recovery_rate_pct: clean.recovery_rate_pct } : {}),
    ...(clean.mcp_share_pct != null ? { mcp_share_pct: clean.mcp_share_pct } : {}),
    ...(clean.chronotype ? { chronotype: clean.chronotype } : {}),
    parallel_label: parallelBucket,
    ...(showRaw ? { parallel_peak: parallelPeak } : {}),
  };
}

export function publicRawMeta(rawMeta = {}, { isOwner = false, signature = null, visibility = {} } = {}) {
  const out = {};
  for (const key of isOwner ? OWNER_RAW_META_KEYS : []) {
    const value = rawMeta?.[key];
    if (typeof value === 'string' && value.trim()) out[key] = value.trim();
  }
  const subjectType = sanitizeSubjectType(rawMeta?.subject_type);
  if (subjectType === 'agent') out.subject_type = 'agent';
  if (signature?.label) out.signature = signature.label;
  if (signature?.combo) out.signatureCombo = signature.combo;
  if (ARCHETYPE_KEYS.includes(signature?.secondary)) out.secondaryArchetype = signature.secondary;
  if (isOwner && signature?.fingerprint) out.signatureFingerprint = signature.fingerprint;
  const moments = publicMoments(rawMeta?.moments, { exact: Boolean(isOwner || visibility.show_raw_counts) });
  if (moments.length) out.moments = moments;
  const attestation = sanitizePublicAttestation(rawMeta?.attestation);
  if (attestation) out.attestation = attestation;
  return out;
}

export function publicUpload(upload = {}, visibility = {}, { isOwner = false } = {}) {
  const signature = signatureFromUpload(upload);
  const scores = publicScores(upload.scores || {});
  const showRaw = Boolean(isOwner || visibility.show_raw_counts);
  const out = {
    archetype: upload.archetype,
    scores,
    facets: publicFacetRadar(scores),
    metrics: visibleMetrics(upload.metrics || {}, visibility),
    activity: publicActivity(upload.metrics || {}),
    updated: uploadRecency(upload.uploaded_at),
    raw_meta: publicRawMeta(upload.raw_meta || {}, { isOwner, signature, visibility }),
  };
  const facetSignals = publicFacetSignals(upload.metrics?.facet_signals, { showRaw });
  if (facetSignals) out.facet_signals = facetSignals;
  const physicsSignals = publicPhysicsSignals(upload.metrics?.physics_signals, { showRaw });
  if (physicsSignals) out.physics_signals = physicsSignals;
  const craftDomains = decorateCraftDomains(upload.metrics?.craft_domains);
  if (craftDomains.length) out.craft_domains = craftDomains;
  const eras2026 = sanitizeEras2026(upload.metrics?.eras_2026);
  if (eras2026) out.eras_2026 = eras2026;
  if (isOwner) out.uploaded_at = upload.uploaded_at;
  if (isOwner) out.id = upload.id;
  return out;
}
