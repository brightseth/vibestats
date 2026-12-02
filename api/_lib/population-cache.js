// In-memory 60-second stale-while-revalidate (SWR) + in-flight deduplication cache
// for expensive cohort queries (30-day signature rarity & weekly leaderboard totals)
// so viral profile/wrapped traffic spikes never stampede Postgres with full-table scans.

export const DEFAULT_COHORT_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 512;

const cohortStore = new Map();

function pruneIfNeeded() {
  while (cohortStore.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cohortStore.keys().next().value;
    if (oldestKey === undefined) break;
    cohortStore.delete(oldestKey);
  }
}

function refreshEntry(cacheKey, ttl, fn) {
  const existing = cohortStore.get(cacheKey);
  if (existing?.inflight) return existing.inflight;

  const inflight = Promise.resolve()
    .then(() => fn())
    .then((value) => {
      const finishedAt = Date.now();
      cohortStore.set(cacheKey, {
        value,
        hasValue: true,
        expiresAt: finishedAt + ttl,
        staleUntil: finishedAt + ttl * 2,
        inflight: null,
      });
      return value;
    })
    .catch((err) => {
      const current = cohortStore.get(cacheKey);
      if (current?.hasValue) {
        current.inflight = null;
      } else {
        cohortStore.delete(cacheKey);
      }
      throw err;
    });

  if (existing) {
    existing.inflight = inflight;
  } else {
    pruneIfNeeded();
    cohortStore.set(cacheKey, {
      value: undefined,
      hasValue: false,
      expiresAt: 0,
      staleUntil: 0,
      inflight,
    });
  }

  return inflight;
}

export async function cachedCohortQuery(key, ttlMs = DEFAULT_COHORT_TTL_MS, fn = undefined) {
  const compute = typeof ttlMs === 'function' ? ttlMs : fn;
  const resolvedTtl = typeof ttlMs === 'function'
    ? DEFAULT_COHORT_TTL_MS
    : (Number.isFinite(Number(ttlMs)) && Number(ttlMs) > 0 ? Number(ttlMs) : DEFAULT_COHORT_TTL_MS);

  if (typeof compute !== 'function') {
    throw new TypeError('cachedCohortQuery requires a query function');
  }

  const cacheKey = String(key || '');
  if (!cacheKey) return compute();

  const now = Date.now();
  const entry = cohortStore.get(cacheKey);

  if (entry?.hasValue && now < entry.expiresAt) {
    return entry.value;
  }

  if (entry?.hasValue && now < entry.staleUntil) {
    if (!entry.inflight) {
      refreshEntry(cacheKey, resolvedTtl, compute).catch(() => {});
    }
    return entry.value;
  }

  return refreshEntry(cacheKey, resolvedTtl, compute);
}

export function clearPopulationCache() {
  cohortStore.clear();
}
