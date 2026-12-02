import { sql } from './db.js';

export const LOOKING_FOR_VALUES = new Set([
  'pair-coding',
  'pair-jam',
  'co-founder',
  'core-team',
  'sprint-contractor',
  'hire',
  'mentor',
  'mentee',
  'idle',
]);

export const AVAILABILITY_MODE_VALUES = new Set([
  'pair-coding',
  'pair-jam',
  'co-founder',
  'core-team',
  'sprint-contractor',
  'hire',
  'mentor',
  'mentee',
]);

export const SUBJECT_TYPE_VALUES = new Set(['human', 'agent']);

export const LOOKING_FOR_LABELS = {
  'pair-coding': 'Pair coding',
  'pair-jam': 'Pair jam',
  'co-founder': 'Co-founder',
  'core-team': 'Core team',
  'sprint-contractor': 'Sprint contractor',
  hire: 'Hiring',
  mentor: 'Mentor',
  mentee: 'Mentee',
  idle: 'Idle',
};

export function isMissingSettingsColumnError(err) {
  return err?.code === '42703' || /availability_modes|subject_type/i.test(String(err?.message || ''));
}

function publicContactUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export function sanitizeStoredAvailabilityModes(value) {
  if (!Array.isArray(value) || !value.length) return [];
  const seen = new Set();
  const out = [];
  for (const item of value) {
    const mode = String(item || '').trim();
    if (!AVAILABILITY_MODE_VALUES.has(mode) || seen.has(mode)) continue;
    seen.add(mode);
    out.push(mode);
    if (out.length >= 8) break;
  }
  return out;
}

export function cleanAvailabilityModes(value) {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    const err = new Error('Invalid availability_modes value');
    err.statusCode = 400;
    throw err;
  }
  const seen = new Set();
  const out = [];
  for (const item of value) {
    const mode = String(item || '').trim();
    if (!AVAILABILITY_MODE_VALUES.has(mode)) {
      const err = new Error('Invalid availability_modes value');
      err.statusCode = 400;
      throw err;
    }
    if (!seen.has(mode)) {
      seen.add(mode);
      out.push(mode);
    }
    if (out.length >= 8) break;
  }
  return out;
}

export function cleanSubjectType(value) {
  if (value == null || value === '') return 'human';
  const next = String(value).trim().toLowerCase();
  if (!SUBJECT_TYPE_VALUES.has(next)) {
    const err = new Error('Invalid subject_type value');
    err.statusCode = 400;
    throw err;
  }
  return next;
}

function safeLookingForRead(value) {
  const next = String(value || 'idle').trim();
  return LOOKING_FOR_VALUES.has(next) ? next : 'idle';
}

export function publicProfileSettings(row = {}) {
  return {
    show_raw_counts: Boolean(row.show_raw_counts),
    show_languages: Boolean(row.show_languages),
    ...publicMatchSettings(row),
    updated_at: row.updated_at || null,
  };
}

export function ownerProfileSettings(row = {}) {
  const lookingFor = safeLookingForRead(row.looking_for);
  const availabilityModes = sanitizeStoredAvailabilityModes(row.availability_modes);
  const subjectType = row.subject_type === 'agent' ? 'agent' : 'human';
  return {
    weekly_digest_opt_in: Boolean(row.weekly_digest_opt_in),
    digest_email: row.digest_email || null,
    email_consent_at: row.email_consent_at || null,
    weekly_digest_sent_at: row.weekly_digest_sent_at || null,
    sync_token_invalidated_at: row.sync_token_invalidated_at || null,
    show_raw_counts: Boolean(row.show_raw_counts),
    show_languages: Boolean(row.show_languages),
    looking_for: lookingFor,
    looking_for_label: LOOKING_FOR_LABELS[lookingFor],
    looking_for_expires_at: row.looking_for_expires_at || null,
    availability_modes: availabilityModes,
    subject_type: subjectType,
    contact_url: row.contact_url || null,
    updated_at: row.updated_at || null,
  };
}

export function publicMatchSettings(row = {}, { now = new Date() } = {}) {
  const lookingFor = safeLookingForRead(row.looking_for);
  const storedModes = sanitizeStoredAvailabilityModes(row.availability_modes);
  const expiresAt = row.looking_for_expires_at ? new Date(row.looking_for_expires_at) : null;
  const active = (lookingFor !== 'idle' || storedModes.length > 0) && Boolean(expiresAt && expiresAt > now);
  const effectiveLookingFor = active
    ? (lookingFor !== 'idle' ? lookingFor : (storedModes[0] || 'idle'))
    : 'idle';
  const activeModes = active
    ? [...new Set([...(effectiveLookingFor !== 'idle' ? [effectiveLookingFor] : []), ...storedModes])]
    : [];

  return {
    looking_for: effectiveLookingFor,
    looking_for_label: active ? LOOKING_FOR_LABELS[effectiveLookingFor] : LOOKING_FOR_LABELS.idle,
    looking_for_expires_at: active ? row.looking_for_expires_at : null,
    availability_modes: activeModes,
    subject_type: row.subject_type === 'agent' ? 'agent' : 'human',
    contact_url: active ? publicContactUrl(row.contact_url) : null,
  };
}

export async function queryPublicProfileSettingsRows(userId) {
  try {
    return await sql()`
      select show_raw_counts, show_languages, looking_for, looking_for_expires_at,
        availability_modes, subject_type, contact_url
      from profile_settings
      where user_id = ${userId}
      limit 1
    `;
  } catch (err) {
    if (!isMissingSettingsColumnError(err)) throw err;
    return sql()`
      select show_raw_counts, show_languages, looking_for, looking_for_expires_at, contact_url
      from profile_settings
      where user_id = ${userId}
      limit 1
    `;
  }
}

export async function getProfileSettings(userId) {
  try {
    const rows = await sql()`
      insert into profile_settings (user_id)
      values (${userId})
      on conflict (user_id) do update set user_id = excluded.user_id
      returning weekly_digest_opt_in, digest_email, email_consent_at, weekly_digest_sent_at,
        sync_token_invalidated_at, show_raw_counts, show_languages, looking_for, looking_for_expires_at,
        availability_modes, subject_type, contact_url, updated_at
    `;
    return rows[0];
  } catch (err) {
    if (!isMissingSettingsColumnError(err)) throw err;
    const rows = await sql()`
      insert into profile_settings (user_id)
      values (${userId})
      on conflict (user_id) do update set user_id = excluded.user_id
      returning weekly_digest_opt_in, digest_email, email_consent_at, weekly_digest_sent_at,
        sync_token_invalidated_at, show_raw_counts, show_languages, looking_for, looking_for_expires_at,
        contact_url, updated_at
    `;
    return rows[0];
  }
}

export function cleanDigestEmail(value) {
  if (value == null) return null;
  const email = String(value).trim().toLowerCase();
  if (!email) return null;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const err = new Error('Valid digest email required');
    err.statusCode = 400;
    throw err;
  }
  return email;
}

export function cleanLookingFor(value) {
  const next = String(value || 'idle').trim();
  if (!LOOKING_FOR_VALUES.has(next)) {
    const err = new Error('Invalid looking_for value');
    err.statusCode = 400;
    throw err;
  }
  return next;
}

export function cleanContactUrl(value) {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  if (raw.length > 500) {
    const err = new Error('Contact URL is too long');
    err.statusCode = 400;
    throw err;
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    const err = new Error('Contact URL must be a valid URL');
    err.statusCode = 400;
    throw err;
  }
  if (url.protocol !== 'https:') {
    const err = new Error('Contact URL must use https');
    err.statusCode = 400;
    throw err;
  }
  return url.toString();
}

export function lookingForExpiry(days = 7) {
  const clamped = Math.max(1, Math.min(30, Number(days) || 7));
  return new Date(Date.now() + clamped * 24 * 60 * 60 * 1000);
}
