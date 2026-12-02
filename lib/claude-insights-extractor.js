import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { chmod, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import { aggregateFacetSignals } from '../api/_lib/facet-signals.js';
import { deriveCraftDomains } from './craft-domains.js';
import './scoring-core.js';

const { VibeScoring } = globalThis;

const TOOL_NAMES = {
  bash: 'bash',
  shell: 'bash',
  runcommand: 'bash',
  runshellcommand: 'bash',
  read: 'read',
  fileread: 'read',
  readfile: 'read',
  write: 'write',
  writefile: 'write',
  edit: 'edit',
  multiedit: 'edit',
  notebookedit: 'edit',
  editfile: 'edit',
  grep: 'grep',
  glob: 'grep',
  grepsearch: 'grep',
  findbyname: 'grep',
  agent: 'delegate',
  task: 'delegate',
  subagent: 'delegate',
  invokesubagent: 'delegate',
  sendmessage: 'delegate',
  swarm: 'delegate',
  webfetch: 'web',
  websearch: 'web',
  searchweb: 'web',
};

const EXT_TO_LANG = {
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.mts': 'typescript',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.py': 'python',
  '.rs': 'rust',
  '.go': 'go',
  '.sol': 'solidity',
  '.swift': 'swift',
  '.kt': 'kotlin',
  '.java': 'java',
  '.c': 'c',
  '.cpp': 'cpp',
  '.rb': 'ruby',
  '.php': 'php',
  '.sql': 'sql',
  '.sh': 'shell',
  '.zsh': 'shell',
  '.html': 'html',
  '.css': 'css',
  '.scss': 'css',
  '.md': 'markdown',
  '.json': 'json',
  '.yaml': 'yaml',
  '.yml': 'yaml',
  '.toml': 'toml',
};

const TEST_CMD_RE = /\b(npm\s+test|pnpm\s+test|yarn\s+test|bun\s+test|vitest|jest|pytest|cargo\s+test|go\s+test|node\s+--test|playwright)\b/i;

function number(value) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

function dateOnly(value) {
  const date = new Date(value || '');
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : '';
}

function monthPeriod(value) {
  const date = new Date(value || '');
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 7) : '';
}

function normalizeKey(value) {
  return String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();
}

function addToMap(target, key, value) {
  const safeKey = String(key || '').trim();
  if (!safeKey) return;
  target[safeKey] = number(target[safeKey]) + number(value);
}

function classifyTool(rawName) {
  const raw = String(rawName || '').trim();
  if (!raw) return { mapped: null, isMcp: false, isDelegate: false };
  if (/^mcp__/i.test(raw) || /^mcp_/i.test(raw)) {
    return { mapped: 'mcp', isMcp: true, isDelegate: false };
  }
  const normalized = normalizeKey(raw);
  const mapped = TOOL_NAMES[normalized] || null;
  return {
    mapped,
    isMcp: false,
    isDelegate: mapped === 'delegate',
  };
}

function addTools(target, counts = {}, rawMcpNamespaces = null) {
  let mcpCalls = 0;
  let delegateCalls = 0;
  for (const [name, value] of Object.entries(counts || {})) {
    const c = number(value);
    if (c <= 0) continue;
    const { mapped, isMcp, isDelegate } = classifyTool(name);
    if (mapped) addToMap(target, mapped, c);
    if (isMcp) {
      mcpCalls += c;
      if (rawMcpNamespaces) {
        // Keep only namespace prefix (`mcp__ns`) in local memory for closed craft mapping
        const parts = String(name).split('__');
        const nsKey = parts.length >= 2 ? `mcp__${parts[1]}` : 'mcp__generic';
        addToMap(rawMcpNamespaces, nsKey, c);
      }
    }
    if (isDelegate) delegateCalls += c;
  }
  return { mcpCalls, delegateCalls };
}

const LANGUAGE_ALIASES = Object.freeze({
  typescript: 'typescript',
  ts: 'typescript',
  tsx: 'typescript',
  javascript: 'javascript',
  js: 'javascript',
  jsx: 'javascript',
  python: 'python',
  py: 'python',
  rust: 'rust',
  rs: 'rust',
  go: 'go',
  golang: 'go',
  solidity: 'solidity',
  sol: 'solidity',
  swift: 'swift',
  kotlin: 'kotlin',
  kt: 'kotlin',
  java: 'java',
  c: 'c',
  cpp: 'cpp',
  cplusplus: 'cpp',
  cxx: 'cpp',
  csharp: 'csharp',
  cs: 'csharp',
  objc: 'objc',
  objectivec: 'objc',
  ruby: 'ruby',
  rb: 'ruby',
  php: 'php',
  sql: 'sql',
  postgresql: 'sql',
  sqlite: 'sql',
  shell: 'shell',
  bash: 'shell',
  zsh: 'shell',
  sh: 'shell',
  fish: 'shell',
  powershell: 'shell',
  html: 'html',
  css: 'css',
  scss: 'css',
  sass: 'css',
  less: 'css',
  vue: 'vue',
  svelte: 'svelte',
  astro: 'astro',
  lua: 'lua',
  elixir: 'elixir',
  ex: 'elixir',
  erlang: 'erlang',
  haskell: 'haskell',
  ocaml: 'ocaml',
  scala: 'scala',
  clojure: 'clojure',
  dart: 'dart',
  zig: 'zig',
  nim: 'nim',
  julia: 'julia',
  r: 'r',
  matlab: 'matlab',
  perl: 'perl',
  groovy: 'groovy',
  graphql: 'graphql',
  gql: 'graphql',
  prisma: 'prisma',
  proto: 'proto',
  protobuf: 'proto',
  terraform: 'terraform',
  hcl: 'terraform',
  dockerfile: 'dockerfile',
  docker: 'dockerfile',
  nix: 'nix',
  makefile: 'makefile',
  make: 'makefile',
  cmake: 'makefile',
  markdown: 'markdown',
  md: 'markdown',
  mdx: 'markdown',
  json: 'json',
  jsonc: 'json',
  jsonl: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  xml: 'xml',
  csv: 'csv',
  txt: 'txt',
  ini: 'ini',
  conf: 'conf',
  env: 'env',
});

export function normalizeLanguageKey(rawName) {
  const normalized = normalizeKey(rawName);
  return LANGUAGE_ALIASES[normalized] || null;
}

function addLanguages(target, counts = {}) {
  for (const [name, value] of Object.entries(counts || {})) {
    const mapped = normalizeLanguageKey(name);
    if (mapped) addToMap(target, mapped, value);
  }
}

function hashIdentifier(raw) {
  if (!raw) return '';
  return createHash('sha256').update(String(raw)).digest('hex').slice(0, 12);
}

async function readJsonFile(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

async function readJsonDirectory(path) {
  let entries = [];
  try {
    entries = await readdir(path, { withFileTypes: true });
  } catch (err) {
    if (err?.code === 'ENOENT') return [];
    throw err;
  }

  const out = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    try {
      out.push(await readJsonFile(join(path, entry.name)));
    } catch {
      // Ignore malformed per-session files; one broken session should not block a local sync.
    }
  }
  return out;
}

async function latestReportDateRange(path) {
  let entries = [];
  try {
    entries = await readdir(path, { withFileTypes: true });
  } catch {
    return '';
  }

  const reports = entries
    .filter((entry) => entry.isFile() && /^report.*\.html$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort()
    .reverse();

  for (const report of reports) {
    const html = await readFile(join(path, report), 'utf8').catch(() => '');
    const match = html.match(/(\d{4}-\d{2}-\d{2})\s+to\s+(\d{4}-\d{2}-\d{2})/);
    if (match) return `${match[1]} to ${match[2]}`;
  }
  return '';
}

function sessionDateRange(sessions = [], reportDateRange = '') {
  const dates = sessions.map((session) => dateOnly(session.start_time)).filter(Boolean).sort();
  if (dates.length) return `${dates[0]} to ${dates[dates.length - 1]}`;
  return reportDateRange;
}

function defaultExtractCachePath() {
  if (process.env.VIBESTATS_CACHE_PATH) return process.env.VIBESTATS_CACHE_PATH;
  const xdg = process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
  return join(xdg, 'vibestats', 'session-index-v4.json');
}

async function loadExtractCache(cachePath) {
  try {
    const parsed = JSON.parse(await readFile(cachePath, 'utf8'));
    if (parsed?.version === 4 && parsed?.dirs && typeof parsed.dirs === 'object') {
      return parsed;
    }
  } catch {
    // Cache miss or corrupt; rebuild cleanly
  }
  return { version: 4, dirs: {}, files: {} };
}

async function saveExtractCache(cachePath, cacheObj) {
  try {
    await mkdir(dirname(cachePath), { recursive: true, mode: 0o700 });
    await writeFile(cachePath, JSON.stringify(cacheObj), { mode: 0o600 });
    await chmod(cachePath, 0o600).catch(() => {});
  } catch {
    // Non-fatal in read-only environments
  }
}

/**
 * Bounded-memory streaming NDJSON scanner for a single `.jsonl` session transcript.
 * Extracts strictly derived per-session numeric metadata — never retains prompt text or paths.
 */
async function streamTranscriptMeta(filePath, projectSlugHash, sessionIdFallback) {
  return new Promise((resolve) => {
    let userMessages = 0;
    let assistantMessages = 0;
    let minTs = Infinity;
    let maxTs = -Infinity;
    let usesTaskAgent = false;
    let usesMcp = false;
    let testRuns = 0;
    let toolErrors = 0;
    const toolCounts = {};
    const languages = {};
    const hourSet = new Set();

    const stream = createReadStream(filePath, { encoding: 'utf8', highWaterMark: 64 * 1024 });
    let leftover = '';

    const processLine = (line) => {
      if (!line || line.length < 2) return;
      let obj;
      try {
        obj = JSON.parse(line);
      } catch {
        return;
      }
      if (!obj || typeof obj !== 'object') return;

      const rawTs = obj.timestamp ?? obj.ts;
      if (rawTs) {
        const ms = new Date(rawTs).getTime();
        if (Number.isFinite(ms)) {
          if (ms < minTs) minTs = ms;
          if (ms > maxTs) maxTs = ms;
          hourSet.add(new Date(ms).getHours());
        }
      }

      if (obj.type === 'user' || obj.role === 'user') {
        userMessages += 1;
      }

      const msg = obj.message || obj;
      if (msg?.role === 'assistant' || obj.type === 'assistant') {
        assistantMessages += 1;
        const blocks = Array.isArray(msg.content) ? msg.content : [];
        for (const block of blocks) {
          if (block?.type === 'tool_use' && typeof block.name === 'string') {
            const name = block.name;
            if (/^mcp__/i.test(name)) {
              usesMcp = true;
              const parts = name.split('__');
              const nsKey = parts.length >= 2 ? `mcp__${parts[1]}` : 'mcp__generic';
              addToMap(toolCounts, nsKey, 1);
            } else {
              addToMap(toolCounts, name, 1);
            }
            const { isDelegate } = classifyTool(name);
            if (isDelegate) usesTaskAgent = true;

            const input = block.input;
            if (input && typeof input === 'object') {
              const fp = input.file_path || input.path || input.notebook_path;
              if (typeof fp === 'string') {
                const lang = EXT_TO_LANG[extname(fp).toLowerCase()];
                if (lang) addToMap(languages, lang, 1);
              }
              if (typeof input.command === 'string' && TEST_CMD_RE.test(input.command)) {
                testRuns += 1;
              }
            }
          }
        }
      }

      if (obj.is_error === true || obj.type === 'error') {
        toolErrors += 1;
      }
    };

    stream.on('data', (chunk) => {
      const combined = leftover + chunk;
      const lines = combined.split('\n');
      leftover = lines.pop() || '';
      for (const line of lines) processLine(line);
    });

    stream.on('end', () => {
      if (leftover) processLine(leftover);
      const totalToolUses = Object.values(toolCounts).reduce((a, b) => a + number(b), 0);
      // Filter out trivial automated 1-turn headless cron/hook pings with zero tool calls
      // so daemon ticks do not masquerade as interactive human coding sessions.
      if (userMessages === 0 && assistantMessages === 0) {
        resolve(null);
        return;
      }
      if (userMessages <= 1 && assistantMessages <= 1 && totalToolUses === 0) {
        resolve(null);
        return;
      }
      const durationMinutes = Number.isFinite(minTs) && Number.isFinite(maxTs)
        ? Math.min(1440, Math.max(1, Math.round((maxTs - minTs) / 60000)))
        : 1;
      resolve({
        session_id: sessionIdFallback,
        project_hash: projectSlugHash,
        start_time: Number.isFinite(minTs) ? new Date(minTs).toISOString() : '',
        duration_minutes: durationMinutes,
        user_message_count: userMessages,
        assistant_message_count: assistantMessages,
        tool_counts: toolCounts,
        languages,
        git_commits: 0,
        git_pushes: 0,
        uses_task_agent: usesTaskAgent,
        uses_mcp: usesMcp,
        tool_errors: toolErrors,
        test_runs: testRuns,
        message_hours: [...hourSet],
        from_transcript_supplement: true,
      });
    });

    stream.on('error', () => resolve(null));
  });
}

/**
 * Scans `~/.claude/projects/<project-slug>/<session-id>.jsonl` for sessions missing from
 * `usage-data/session-meta`, backed by an incremental mtime+size derived cache.
 */
export async function scanSupplementalTranscripts(projectsDir, existingSessionIds = new Set(), { useCache = true } = {}) {
  let projectDirs = [];
  try {
    projectDirs = await readdir(projectsDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const cachePath = defaultExtractCachePath();
  const loaded = useCache ? await loadExtractCache(cachePath) : { version: 4, dirs: {}, files: {} };
  const nextDirs = {};
  const nextFiles = { ...(loaded.files || {}) };
  let cacheDirty = false;
  const supplemented = [];

  for (const proj of projectDirs) {
    if (!proj.isDirectory()) continue;
    // Skip ephemeral OS temp-dir slugs (e.g. automated test harnesses or cron daemons in /var/folders or /tmp)
    if (/^(?:-private)?-(?:var-folders|tmp)-/i.test(proj.name)) continue;
    const projPath = join(projectsDir, proj.name);
    const projHash = hashIdentifier(proj.name);

    let projStat;
    try {
      projStat = await stat(projPath);
    } catch {
      continue;
    }

    const dirSig = `${Math.round(projStat.mtimeMs)}`;
    const cachedDir = loaded.dirs?.[projHash];
    if (useCache && cachedDir && cachedDir.sig === dirSig && Array.isArray(cachedDir.metas)) {
      nextDirs[projHash] = cachedDir;
      for (const m of cachedDir.metas) {
        if (!existingSessionIds.has(m.session_id)) supplemented.push(m);
      }
      continue;
    }

    cacheDirty = true;
    let files = [];
    try {
      files = await readdir(projPath, { withFileTypes: true });
    } catch {
      continue;
    }

    const dirMetas = [];
    for (const entry of files) {
      if (!entry.isFile() || !entry.name.endsWith('.jsonl')) continue;
      const sessionId = entry.name.slice(0, -'.jsonl'.length);

      const fullPath = join(projPath, entry.name);
      let fileStat;
      try {
        fileStat = await stat(fullPath);
      } catch {
        continue;
      }
      // Skip empty or tiny (<1.8KB) automated 1-line headless stub files without opening a stream
      if (fileStat.size < 1800) continue;

      const cacheKey = hashIdentifier(`${proj.name}/${entry.name}`);
      const fileSig = `${Math.round(fileStat.mtimeMs)}:${fileStat.size}`;
      const cachedFile = loaded.files?.[cacheKey];
      if (useCache && cachedFile && cachedFile.sig === fileSig) {
        if (cachedFile.meta) {
          dirMetas.push(cachedFile.meta);
          if (!existingSessionIds.has(sessionId)) supplemented.push(cachedFile.meta);
        }
        nextFiles[cacheKey] = cachedFile;
        continue;
      }

      const parsed = await streamTranscriptMeta(fullPath, projHash, sessionId);
      nextFiles[cacheKey] = { sig: fileSig, meta: parsed };
      if (parsed) {
        dirMetas.push(parsed);
        if (!existingSessionIds.has(sessionId)) supplemented.push(parsed);
      }
    }

    nextDirs[projHash] = { sig: dirSig, metas: dirMetas };
  }

  if (useCache && cacheDirty) {
    const fileKeys = Object.keys(nextFiles);
    if (fileKeys.length > 8000) {
      for (const dropKey of fileKeys.slice(0, fileKeys.length - 8000)) delete nextFiles[dropKey];
    }
    await saveExtractCache(cachePath, { version: 4, dirs: nextDirs, files: nextFiles });
  }

  return supplemented;
}

/**
 * Computes real wall-clock overlapping session concurrency in O(N log N) sweep-line time.
 */
function computeConcurrencyStats(sessions = []) {
  const events = [];
  const intervals = [];

  for (const s of sessions) {
    const startMs = new Date(s.start_time || '').getTime();
    if (!Number.isFinite(startMs)) continue;
    const durMin = Math.max(2, Math.min(480, number(s.duration_minutes) || 5));
    const endMs = startMs + durMin * 60000;
    intervals.push([startMs, endMs]);
    events.push([startMs, 1], [endMs, -1]);
  }

  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let active = 0;
  let maxConcurrent = 1;
  for (const [, delta] of events) {
    active += delta;
    if (active > maxConcurrent) maxConcurrent = active;
  }

  // O(N log N) overlap count: track index of interval with furthest end time seen so far
  intervals.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  let maxEndSoFar = -Infinity;
  let maxEndIdx = -1;
  const overlappedIdx = new Set();
  for (let i = 0; i < intervals.length; i++) {
    const [start, end] = intervals[i];
    if (start < maxEndSoFar && maxEndIdx >= 0) {
      overlappedIdx.add(maxEndIdx);
      overlappedIdx.add(i);
    }
    if (end > maxEndSoFar) {
      maxEndSoFar = end;
      maxEndIdx = i;
    }
  }

  return {
    maxConcurrent: Math.min(16, Math.max(1, maxConcurrent)),
    parallelRate: sessions.length > 0 ? overlappedIdx.size / sessions.length : 0,
  };
}

function computeRetroactiveEras2026(sessions = []) {
  const byMonth = new Map();
  for (const s of sessions) {
    const period = monthPeriod(s.start_time);
    if (!period || !/^\d{4}-\d{2}$/.test(period)) continue;
    if (!byMonth.has(period)) byMonth.set(period, []);
    byMonth.get(period).push(s);
  }

  const sortedPeriods = [...byMonth.keys()].sort();
  if (!sortedPeriods.length) return [];

  const totalSessions = sessions.length || 1;
  return sortedPeriods.slice(-12).map((period) => {
    const bucket = byMonth.get(period);
    const miniTools = {};
    const miniLangs = {};
    let msgs = 0;
    let commits = 0;
    let taskSessions = 0;
    let mcpCalls = 0;
    let delegateCalls = 0;
    let mcpSessions = 0;

    for (const s of bucket) {
      msgs += number(s.user_message_count) + number(s.assistant_message_count);
      commits += number(s.git_commits);
      if (s.uses_task_agent) taskSessions += 1;
      if (s.uses_mcp) mcpSessions += 1;
      const t = addTools(miniTools, s.tool_counts);
      mcpCalls += t.mcpCalls;
      delegateCalls += t.delegateCalls;
      addLanguages(miniLangs, s.languages);
    }

    const conc = computeConcurrencyStats(bucket);
    const miniData = {
      meta: { date_range: `${period}-01 to ${period}-28` },
      metrics: {
        total_sessions: bucket.length,
        total_messages: msgs,
        commits,
        multi_clauding_rate: bucket.length ? taskSessions / bucket.length : 0,
        parallel_session_rate: conc.parallelRate,
        mcp_session_rate: bucket.length ? mcpSessions / bucket.length : 0,
        mcp_tool_calls: mcpCalls,
        delegate_tool_calls: delegateCalls,
        tool_usage: miniTools,
        language_usage: miniLangs,
      },
    };
    const scores = VibeScoring.scoreArchetypes(miniData);
    const topArch = VibeScoring.ARCHETYPE_KEYS
      .slice()
      .sort((a, b) => (scores[b] || 0) - (scores[a] || 0))[0] || 'builder';

    return {
      period,
      archetype: topArch,
      sessions: bucket.length,
      share_pct: Math.max(1, Math.round((bucket.length / totalSessions) * 100)),
    };
  });
}

function buildLocalPrivateMirror({
  joinedSessions,
  facetSignals,
  concurrency,
  distinctProjects,
  hourHistogram,
  eras2026,
  supplementedCount,
  totalInterruptions,
  totalInputTokens,
  totalOutputTokens,
  userMessages,
}) {
  // 1. Closing & Recovery Physics (joined on session_id!)
  let judgedCount = 0;
  let landedCount = 0;
  let frictionSessionCount = 0;
  let recoveredCount = 0;
  const windowStats = {
    night: { judged: 0, landed: 0, label: '12am–6am' },
    morning: { judged: 0, landed: 0, label: '6am–12pm' },
    afternoon: { judged: 0, landed: 0, label: '12pm–6pm' },
    evening: { judged: 0, landed: 0, label: '6pm–12am' },
  };

  for (const s of joinedSessions) {
    const f = s.facet;
    if (!f || !f.outcome) continue;
    if (f.outcome === 'unclear_from_transcript') continue;
    judgedCount += 1;
    const landed = f.outcome === 'fully_achieved' || f.outcome === 'mostly_achieved';
    if (landed) landedCount += 1;

    const fCounts = f.friction_counts || {};
    const hadFriction = Object.values(fCounts).some((v) => number(v) > 0);
    if (hadFriction) {
      frictionSessionCount += 1;
      if (landed) recoveredCount += 1;
    }

    const startDt = new Date(s.start_time || '');
    const hr = Number.isFinite(startDt.getTime())
      ? startDt.getHours()
      : (Array.isArray(s.message_hours) && s.message_hours.length ? number(s.message_hours[0]) : null);
    if (hr != null && hr >= 0 && hr <= 23) {
      const win = hr < 6 ? 'night' : hr < 12 ? 'morning' : hr < 18 ? 'afternoon' : 'evening';
      windowStats[win].judged += 1;
      if (landed) windowStats[win].landed += 1;
    }
  }

  const finishRatePct = judgedCount > 0 ? Math.round((landedCount / judgedCount) * 100) : null;
  const recoveryRatePct = frictionSessionCount > 0 ? Math.round((recoveredCount / frictionSessionCount) * 100) : null;

  // 2. Circadian Flow vs. Fatigue Cliff
  const windowsWithSample = Object.entries(windowStats)
    .filter(([, w]) => w.judged >= 2)
    .map(([id, w]) => ({
      id,
      label: w.label,
      judged: w.judged,
      land_rate_pct: Math.round((w.landed / w.judged) * 100),
    }))
    .sort((a, b) => b.land_rate_pct - a.land_rate_pct);

  const peakWindow = windowsWithSample[0] || null;
  const dangerWindow = windowsWithSample.length >= 2 ? windowsWithSample[windowsWithSample.length - 1] : null;
  const totalHourActivity = hourHistogram.reduce((a, b) => a + b, 0) || 1;
  const nightSharePct = Math.round(
    (hourHistogram.slice(0, 6).reduce((a, b) => a + b, 0) / totalHourActivity) * 100,
  );

  // 3. Shadow Friction Breakdown (Granola Crunched style narrative)
  const ft = facetSignals?.friction_taxonomy || {};
  const totalFriction = Object.values(ft).reduce((a, b) => a + number(b), 0);
  const collabShare = totalFriction > 0 ? Math.round((number(ft.collaboration) / totalFriction) * 100) : 0;
  const codeShare = totalFriction > 0 ? Math.round((number(ft.code) / totalFriction) * 100) : 0;
  let shadowLine = 'Clean run — too few friction events to form a shadow pattern yet.';
  if (totalFriction >= 3) {
    if (collabShare >= codeShare + 12) {
      shadowLine = `${collabShare}% of your friction is human-AI alignment (scope pivots & misunderstood context), not code bugs (${codeShare}%). Tightening opening specs is your highest-leverage unlock.`;
    } else if (codeShare > collabShare + 12) {
      shadowLine = `${codeShare}% of your friction comes from code defects rather than prompt alignment (${collabShare}%). Automated verification gates before edits will compound your velocity.`;
    } else {
      shadowLine = `Balanced tension: ${collabShare}% spec/alignment friction vs ${codeShare}% code defects across ${judgedCount} judged sessions.`;
    }
  }

  // 4. Editorial Taste / Steering Style
  const sessCount = Math.max(1, joinedSessions.length);
  const interruptsPerSession = Number((totalInterruptions / sessCount).toFixed(2));
  const outputPerPrompt = userMessages > 0 ? Math.round(totalOutputTokens / userMessages) : 0;
  let steeringStyle = 'Steady Collaborator';
  if (interruptsPerSession >= 0.6) steeringStyle = 'High-Taste Editor (cuts drifting agent paths early)';
  else if (outputPerPrompt >= 1200) steeringStyle = 'High-Leverage Delegator (long autonomous runs per prompt)';
  else if (concurrency.maxConcurrent >= 3) steeringStyle = `Multi-Session Conductor (${concurrency.maxConcurrent}x parallel peak)`;

  return {
    local_only: true,
    closing_physics: {
      judged_sessions: judgedCount,
      landed_sessions: landedCount,
      finish_rate_pct: finishRatePct,
      friction_sessions: frictionSessionCount,
      recovered_sessions: recoveredCount,
      recovery_rate_pct: recoveryRatePct,
    },
    circadian_cliff: {
      chronotype: VibeScoring.chronotypeFromHistogram(hourHistogram),
      hour_histogram: hourHistogram,
      night_share_pct: nightSharePct,
      peak_window: peakWindow,
      danger_window: dangerWindow && peakWindow && dangerWindow.id !== peakWindow.id ? dangerWindow : null,
    },
    shadow_friction: {
      total_events: totalFriction,
      collaboration_share_pct: collabShare,
      code_share_pct: codeShare,
      diagnosis_line: shadowLine,
    },
    editorial_taste: {
      interruptions_per_session: interruptsPerSession,
      output_tokens_per_prompt: outputPerPrompt,
      total_input_tokens: totalInputTokens,
      total_output_tokens: totalOutputTokens,
      style_label: steeringStyle,
    },
    concurrency: {
      max_parallel_sessions: concurrency.maxConcurrent,
      parallel_session_pct: Math.round(concurrency.parallelRate * 100),
      distinct_projects: distinctProjects,
    },
    eras_2026: eras2026,
    supplemented_transcript_sessions: supplementedCount,
  };
}

export function insightsFromClaudeUsage({
  sessions = [],
  facets = [],
  supplementedSessions = [],
  reportDateRange = '',
} = {}) {
  const allSessions = [...sessions, ...supplementedSessions];
  const facetBySessionId = new Map();
  for (const facet of facets) {
    if (facet?.session_id) facetBySessionId.set(String(facet.session_id), facet);
  }

  const toolUsage = {};
  const rawMcpNamespaces = {};
  const languageUsage = {};
  const hourHistogram = new Array(24).fill(0);
  const activeDates = new Set();
  const projectHashes = new Set();

  let messages = 0;
  let userMessages = 0;
  let commits = 0;
  let taskAgentSessions = 0;
  let mcpSessions = 0;
  let mcpToolCalls = 0;
  let delegateToolCalls = 0;
  let longestSessionMinutes = 0;
  let filesModified = 0;
  let linesChanged = 0;
  let totalInterruptions = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalTestRuns = 0;

  const joinedSessions = [];

  for (const session of allSessions) {
    const uMsgs = number(session.user_message_count);
    const aMsgs = number(session.assistant_message_count);
    userMessages += uMsgs;
    messages += uMsgs + aMsgs;
    commits += number(session.git_commits);
    longestSessionMinutes = Math.max(longestSessionMinutes, number(session.duration_minutes));
    filesModified += number(session.files_modified);
    linesChanged += number(session.lines_added) + number(session.lines_removed);
    totalInterruptions += number(session.user_interruptions);
    totalInputTokens += number(session.input_tokens);
    totalOutputTokens += number(session.output_tokens);
    totalTestRuns += number(session.test_runs);

    const day = dateOnly(session.start_time);
    if (day) activeDates.add(day);

    const projHash = session.project_hash || (session.project_path ? hashIdentifier(session.project_path) : '');
    if (projHash) projectHashes.add(projHash);

    const { mcpCalls, delegateCalls } = addTools(toolUsage, session.tool_counts, rawMcpNamespaces);
    mcpToolCalls += mcpCalls;
    delegateToolCalls += delegateCalls;

    if (session.uses_task_agent === true || delegateCalls > 0) taskAgentSessions += 1;
    if (session.uses_mcp === true || mcpCalls > 0) mcpSessions += 1;

    addLanguages(languageUsage, session.languages);

    if (Array.isArray(session.message_hours) && session.message_hours.length) {
      for (const h of session.message_hours) {
        const hr = Math.floor(number(h));
        if (hr >= 0 && hr <= 23) hourHistogram[hr] += 1;
      }
    } else if (session.start_time) {
      const dt = new Date(session.start_time);
      if (Number.isFinite(dt.getTime())) hourHistogram[dt.getHours()] += 1;
    }

    const joinedFacet = session.session_id ? (facetBySessionId.get(String(session.session_id)) || null) : null;
    joinedSessions.push({
      session_id: session.session_id || '',
      start_time: session.start_time || '',
      duration_minutes: number(session.duration_minutes),
      git_commits: number(session.git_commits),
      uses_task_agent: Boolean(session.uses_task_agent || delegateCalls > 0),
      uses_mcp: Boolean(session.uses_mcp || mcpCalls > 0),
      mcp_calls: mcpCalls,
      delegate_calls: delegateCalls,
      test_runs: number(session.test_runs),
      tool_counts: session.tool_counts || {},
      message_hours: session.message_hours || [],
      facet: joinedFacet,
    });
  }

  const buggyCodeEvents = facets.reduce((sum, facet) => (
    sum + number(facet?.friction_counts?.buggy_code)
  ), 0);

  const totalSessions = allSessions.length;
  const facetSignals = aggregateFacetSignals(facets);
  const concurrency = computeConcurrencyStats(allSessions);
  const eras2026 = computeRetroactiveEras2026(allSessions);
  const craftDomains = deriveCraftDomains({
    joinedSessions,
    rawToolNames: rawMcpNamespaces,
    languages: languageUsage,
  });

  const localMirror = buildLocalPrivateMirror({
    joinedSessions,
    facetSignals,
    concurrency,
    distinctProjects: projectHashes.size,
    hourHistogram,
    eras2026,
    supplementedCount: supplementedSessions.length,
    totalInterruptions,
    totalInputTokens,
    totalOutputTokens,
    userMessages,
  });

  const finishPct = localMirror.closing_physics.finish_rate_pct;
  const recoveryPct = localMirror.closing_physics.recovery_rate_pct;
  const recoveryDecimal = recoveryPct != null ? recoveryPct / 100 : null;
  const mcpSessionRate = totalSessions > 0 ? mcpSessions / totalSessions : 0;

  return {
    meta: {
      date_range: sessionDateRange(allSessions, reportDateRange),
      supplemented_sessions: supplementedSessions.length,
    },
    metrics: {
      total_sessions: totalSessions,
      active_days: activeDates.size || undefined,
      total_messages: messages,
      commits,
      buggy_code_events: buggyCodeEvents,
      multi_clauding_rate: totalSessions > 0 ? taskAgentSessions / totalSessions : 0,
      parallel_session_rate: concurrency.parallelRate,
      mcp_session_rate: mcpSessionRate,
      mcp_tool_calls: mcpToolCalls,
      delegate_tool_calls: delegateToolCalls,
      distinct_projects: projectHashes.size,
      test_runs: totalTestRuns,
      ...(recoveryDecimal != null ? { recovery_rate: recoveryDecimal } : {}),
      task_agent_sessions: taskAgentSessions,
      longest_session_minutes: longestSessionMinutes,
      files_modified: filesModified,
      lines_changed: linesChanged,
      tool_usage: toolUsage,
      language_usage: languageUsage,
      ...(facetSignals ? { facet_signals: facetSignals } : {}),
      physics_signals: {
        ...(finishPct != null ? { finish_rate_pct: finishPct } : {}),
        ...(recoveryPct != null ? { recovery_rate_pct: recoveryPct } : {}),
        parallel_peak: concurrency.maxConcurrent,
        mcp_share_pct: Math.round(mcpSessionRate * 100),
        chronotype: localMirror.circadian_cliff.chronotype,
      },
      ...(craftDomains.length ? { craft_domains: craftDomains } : {}),
      ...(eras2026.length ? { eras_2026: eras2026.map(({ period, archetype, share_pct }) => ({ period, archetype, share_pct })) } : {}),
    },
    // Strictly local-only mirror — never copied into derivedUploadPayloadFromInsights!
    local_mirror: localMirror,
  };
}

export async function insightsFromClaudeUsageDirectory(path, { supplementTranscripts = true } = {}) {
  // Support passing either `~/.claude/usage-data` OR `~/.claude` directly
  const hasDirectSessionMeta = await stat(join(path, 'session-meta')).then((s) => s.isDirectory()).catch(() => false);
  const hasNestedUsageData = !hasDirectSessionMeta
    && await stat(join(path, 'usage-data')).then((s) => s.isDirectory()).catch(() => false);
  const hasProjectsDir = await stat(join(path, 'projects')).then((s) => s.isDirectory()).catch(() => false);

  const usageDir = hasDirectSessionMeta
    ? path
    : (hasNestedUsageData || hasProjectsDir ? join(path, 'usage-data') : path);
  const claudeRoot = hasDirectSessionMeta ? dirname(path) : path;

  const [sessions, facets, reportDateRange] = await Promise.all([
    readJsonDirectory(join(usageDir, 'session-meta')),
    readJsonDirectory(join(usageDir, 'facets')),
    latestReportDateRange(usageDir),
  ]);

  let supplementedSessions = [];
  if (supplementTranscripts) {
    const projectsPath = join(claudeRoot, 'projects');
    const hasSiblingProjects = await stat(projectsPath).then((s) => s.isDirectory()).catch(() => false);
    if (hasSiblingProjects) {
      const existingIds = new Set(sessions.map((s) => s?.session_id).filter(Boolean).map(String));
      supplementedSessions = await scanSupplementalTranscripts(projectsPath, existingIds);
    }
  }

  if (!sessions.length && !supplementedSessions.length) {
    throw new Error(`No Claude Code /insights session metadata found in ${path}. Run /insights first, or pass --file to an exported JSON file.`);
  }

  return insightsFromClaudeUsage({ sessions, facets, supplementedSessions, reportDateRange });
}

export async function readInsightsInput(path, options = {}) {
  const info = await stat(path);
  if (info.isDirectory()) return insightsFromClaudeUsageDirectory(path, options);

  if (info.isFile() && basename(path).toLowerCase().endsWith('.html')) {
    return insightsFromClaudeUsageDirectory(dirname(path), options);
  }

  return readJsonFile(path);
}
