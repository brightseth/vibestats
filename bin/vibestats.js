#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { access, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sanitizeFacetSignals } from '../api/_lib/facet-signals.js';
import { publicFacetRadar } from '../api/_lib/facets.js';
import { publicMoments } from '../api/_lib/moments.js';
import { archetypeMap } from '../lib/archetype-identity.js';
import { normalizeLanguageKey, readInsightsInput } from '../lib/claude-insights-extractor.js';
import { CRAFT_DOMAIN_IDS, decorateCraftDomains, sanitizeCraftDomains } from '../lib/craft-domains.js';
import { ENGAGEMENT_LABELS, ENGAGEMENT_MODES, diagnoseComplementNeed } from '../lib/feature-vector.js';
import {
  derivedUploadPayloadFromInsights,
  sanitizeEras2026,
  sanitizePhysicsSignals,
  sanitizeSubjectType,
} from '../lib/insights-derived.js';
import '../lib/scoring-core.js';
import { buildShareKit, fetchProfile, shareKitText } from '../lib/share-kit.js';

const { VibeScoring } = globalThis;

const DEFAULT_INSIGHTS_PATH = join(homedir(), '.claude', 'usage-data');
export const DEFAULT_CLAUDE_COMMAND_PATH = join(homedir(), '.claude', 'commands', 'vibestats.md');
const DEFAULT_HOST = 'https://vibestats.io';
const DEFAULT_AUTH_TIMEOUT_MS = 5 * 60 * 1000;
const DEFAULT_BROWSER_CLAIM_WAIT_MS = 2 * 60 * 1000;
const FALLBACK_CLI_PACKAGE = 'github:brightseth/vibestats#v0.1.0';
const DEFAULT_CLI_PACKAGE = process.env.VIBESTATS_CLI_PACKAGE || FALLBACK_CLI_PACKAGE;
export const DEFAULT_NPX_SYNC_COMMAND = `npx --yes ${DEFAULT_CLI_PACKAGE}`;
export const DEFAULT_NPX_REVEAL_COMMAND = `${DEFAULT_NPX_SYNC_COMMAND} reveal`;
export const DEFAULT_NPX_STATUS_COMMAND = `${DEFAULT_NPX_SYNC_COMMAND} status`;
export const DEFAULT_NPX_JOIN_COMMAND = `${DEFAULT_NPX_SYNC_COMMAND} join`;
export const DEFAULT_INSTALL_COMMAND = `${DEFAULT_NPX_SYNC_COMMAND} install-claude-command`;
export function localHelperCommand(command = '', { host = DEFAULT_HOST } = {}) {
  const suffix = String(command || '').trim();
  return `curl -fsSL ${normalizeHost(host)}/cli.sh | sh -s --${suffix ? ` ${suffix}` : ''}`;
}
export const DEFAULT_LOCAL_SYNC_COMMAND = localHelperCommand();
export const DEFAULT_LOCAL_REVEAL_COMMAND = localHelperCommand('reveal');
export const DEFAULT_LOCAL_STATUS_COMMAND = localHelperCommand('status');
export const DEFAULT_LOCAL_NEED_COMMAND = localHelperCommand('need');
export const DEFAULT_LOCAL_INSTALL_COMMAND = localHelperCommand('install-claude-command');
const CLAUDE_COMMAND_SOURCE = new URL('../.claude/commands/vibestats.md', import.meta.url);
const ARCHETYPE_IDENTITIES = archetypeMap(['short', 'glyph']);
const ARCHETYPE_LABELS = Object.fromEntries(Object.entries(ARCHETYPE_IDENTITIES).map(([key, value]) => [key, value.short]));
const ARCHETYPE_GLYPHS = Object.fromEntries(Object.entries(ARCHETYPE_IDENTITIES).map(([key, value]) => [key, value.glyph || 'VS']));
const COMPLEMENTARY_ARCHETYPES = {
  orchestrator: 'deepdiver',
  shipper: 'debugger',
  architect: 'builder',
  debugger: 'shipper',
  polyglot: 'builder',
  sprinter: 'architect',
  deepdiver: 'orchestrator',
  builder: 'architect',
};
const VALID_INTENT_VALUES = new Set([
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

function usage() {
  return `Usage:
  vibestats                 reveal locally, open the web preview, then choose anonymous share or optional claim
  vibestats reveal          local reveal + Private Mirror only; no sign-in and no publish
  vibestats need [mode]     diagnose missing complement & 45-min trial brief locally (--post to publish 14d brief)
  vibestats status          troubleshoot /insights readiness
  vibestats install-claude-command [--force] [--path PATH]

Advanced:
  vibestats claim CODE [--file PATH] [--dir PATH] [--host URL] [--token TOKEN] [--device|--browser] [--no-open] [--yes]
  vibestats share --handle HANDLE [--host URL] [--json]
  vibestats intent <pair-coding|co-founder|hire|mentor|mentee|idle> [--contact-url URL] [--public] [--host URL] [--token TOKEN] [--device|--browser] [--no-open]
    (also accepts: core-team, sprint-contractor, pair-jam)
  vibestats need [sprint-contractor|co-founder|core-team|pair-jam|mentor|mentee] [--file PATH] [--dir PATH] [--json] [--post] [--public] [--contact-url URL] [--host URL] [--token TOKEN]
  vibestats [sync|join|onboard] [--file PATH] [--dir PATH] [--host URL] [--token TOKEN] [--claim CODE] [--agent] [--no-eras] [--no-crafts] [--crafts id1,id2] [--device|--browser] [--no-open] [--dry-run] [--yes]
  vibestats [sync|join|onboard] --dry-run --json

Environment:
  VIBESTATS_SYNC_TOKEN  optional signed sync token from vibestats settings
  VIBESTATS_URL         alternate host, defaults to ${DEFAULT_HOST}
  VIBESTATS_CLI_PACKAGE alternate npx package spec for printed follow-up commands

The CLI reads Claude Code /insights output locally and sends only derived metrics.
By default it parses ${DEFAULT_INSIGHTS_PATH}/session-meta and ${DEFAULT_INSIGHTS_PATH}/facets.
Use status to check local /insights readiness without reading raw session JSON.
It reveals your archetype locally before any optional GitHub claim.
Run without a subcommand for the main flow: local reveal, browser preview, anonymous /r link, then GitHub-backed claim if you opt in.
Use reveal for a local result with no sign-in and no network publish; run the bare command to open the shareable browser reveal.
Use need to diagnose your missing half and generate a deterministic 45-min trial build prompt; pass --post to publish a 14-day Complement Brief.
Use share to fetch a public profile and print its compare link, badge, embed, and privacy proof.
Use intent to set or clear your short-lived matchmaker availability from the terminal (supports core-team, sprint-contractor, pair-jam).
Use claim CODE from an SSH/TUI claim session to publish locally derived metrics back to that waiting session.
Use join/onboard as explicit aliases for the same terminal-first flow; they use a GitHub device code by default.
Use --yes with join/onboard to claim after reveal without prompting. Use sync for explicit profile automation.
Without --token, sync opens a browser approval flow against your GitHub-backed vibestats session.
Use --device to force terminal device-code auth, or --browser to force local browser callback auth.
Current no-npm claim command: ${DEFAULT_LOCAL_SYNC_COMMAND}
Current no-npm reveal command: ${DEFAULT_LOCAL_REVEAL_COMMAND}
Current no-npm status command: ${DEFAULT_LOCAL_STATUS_COMMAND}
Current no-npm need command: ${DEFAULT_LOCAL_NEED_COMMAND}
Current npx fallback command: ${DEFAULT_NPX_SYNC_COMMAND}
Install the Claude Code /vibestats command: ${DEFAULT_LOCAL_INSTALL_COMMAND}
Use --dry-run as a legacy alias for reveal.
Use reveal --json to print the exact derived payload for debugging.`;
}

function parseCraftAllowlistFlag(raw) {
  const value = String(raw || '').trim();
  if (!value) return [];
  const seen = new Set();
  const out = [];
  for (const part of value.split(',')) {
    const id = part.trim().toLowerCase();
    if (!id) continue;
    if (!CRAFT_DOMAIN_IDS.has(id)) {
      throw new Error(`Unknown craft domain: ${id}. Allowed IDs: ${[...CRAFT_DOMAIN_IDS].join(', ')}`);
    }
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function parseArgs(argv) {
  const args = argv.slice(2);
  const command = args[0] && !args[0].startsWith('-') ? args.shift() : 'onboard';
  const options = {
    file: DEFAULT_INSIGHTS_PATH,
    host: process.env.VIBESTATS_URL || DEFAULT_HOST,
    token: process.env.VIBESTATS_SYNC_TOKEN || '',
    dryRun: false,
    json: false,
    force: false,
    path: DEFAULT_CLAUDE_COMMAND_PATH,
    handle: '',
    intent: '',
    engagementMode: 'sprint-contractor',
    post: false,
    expiresDays: 14,
    contactUrl: '',
    makePublic: false,
    openBrowser: true,
    wrappedPreview: false,
    subjectType: 'human',
    includeEras: true,
    includeCraftDomains: true,
    allowedCraftDomainIds: null,
    authTimeoutMs: DEFAULT_AUTH_TIMEOUT_MS,
    authMode: process.env.VIBESTATS_AUTH_MODE || '',
    assumeYes: process.env.VIBESTATS_YES === '1' || process.env.VIBESTATS_ASSUME_YES === '1',
    promptToPublish: false,
    claimCode: '',
  };

  if (command === 'intent' && args[0] && !args[0].startsWith('-')) {
    options.intent = args.shift();
  }
  if (command === 'claim' && args[0] && !args[0].startsWith('-')) {
    options.claimCode = args.shift();
  }
  if (command === 'need' && args[0] && !args[0].startsWith('-')) {
    options.engagementMode = args.shift();
  }

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') return { command: 'help', options };
    if (arg === '--file') options.file = args[++i] || '';
    else if (arg.startsWith('--file=')) options.file = arg.slice('--file='.length);
    else if (arg === '--dir') options.file = args[++i] || '';
    else if (arg.startsWith('--dir=')) options.file = arg.slice('--dir='.length);
    else if (arg === '--path') options.path = args[++i] || '';
    else if (arg.startsWith('--path=')) options.path = arg.slice('--path='.length);
    else if (arg === '--host') options.host = args[++i] || '';
    else if (arg.startsWith('--host=')) options.host = arg.slice('--host='.length);
    else if (arg === '--origin') options.host = args[++i] || '';
    else if (arg.startsWith('--origin=')) options.host = arg.slice('--origin='.length);
    else if (arg === '--handle') options.handle = args[++i] || '';
    else if (arg.startsWith('--handle=')) options.handle = arg.slice('--handle='.length);
    else if (arg === '--intent') options.intent = args[++i] || '';
    else if (arg.startsWith('--intent=')) options.intent = arg.slice('--intent='.length);
    else if (arg === '--mode') options.engagementMode = args[++i] || '';
    else if (arg.startsWith('--mode=')) options.engagementMode = arg.slice('--mode='.length);
    else if (arg === '--contact-url') options.contactUrl = args[++i] || '';
    else if (arg.startsWith('--contact-url=')) options.contactUrl = arg.slice('--contact-url='.length);
    else if (arg === '--public') options.makePublic = true;
    else if (arg === '--post') options.post = true;
    else if (arg === '--expires-days') options.expiresDays = Number(args[++i] || 14);
    else if (arg.startsWith('--expires-days=')) options.expiresDays = Number(arg.slice('--expires-days='.length) || 14);
    else if (arg === '--agent') options.subjectType = 'agent';
    else if (arg === '--no-eras') options.includeEras = false;
    else if (arg === '--no-crafts') options.includeCraftDomains = false;
    else if (arg === '--crafts') options.allowedCraftDomainIds = parseCraftAllowlistFlag(args[++i] || '');
    else if (arg.startsWith('--crafts=')) options.allowedCraftDomainIds = parseCraftAllowlistFlag(arg.slice('--crafts='.length));
    else if (arg === '--wrapped') options.wrappedPreview = true;
    else if (arg === '--token') options.token = args[++i] || '';
    else if (arg.startsWith('--token=')) options.token = arg.slice('--token='.length);
    else if (arg === '--claim') options.claimCode = args[++i] || '';
    else if (arg.startsWith('--claim=')) options.claimCode = arg.slice('--claim='.length);
    else if (arg === '--no-open') options.openBrowser = false;
    else if (arg === '--device') options.authMode = 'device';
    else if (arg === '--browser') options.authMode = 'browser';
    else if (arg === '--auth-timeout-ms') options.authTimeoutMs = Number(args[++i] || 0);
    else if (arg === '--dry-run' || arg === '--dryRun') options.dryRun = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--force') options.force = true;
    else if (arg === '--yes' || arg === '-y' || arg === '--publish') options.assumeYes = true;
    else throw new Error(`Unknown option: ${arg}`);
  }

  if (!['', 'browser', 'device'].includes(options.authMode)) {
    throw new Error('Auth mode must be browser or device.');
  }
  options.handle = String(options.handle || '').trim().replace(/^@/, '');
  options.intent = String(options.intent || '').trim() || 'idle';
  options.engagementMode = String(options.engagementMode || 'sprint-contractor').trim().toLowerCase();
  if (command === 'need' && !ENGAGEMENT_MODES.includes(options.engagementMode)) {
    throw new Error(`Invalid engagement mode: ${options.engagementMode}. Expected one of: ${ENGAGEMENT_MODES.join(', ')}`);
  }
  options.contactUrl = String(options.contactUrl || '').trim();
  options.claimCode = String(options.claimCode || '').trim();
  options.subjectType = sanitizeSubjectType(options.subjectType);
  if (command === 'reveal') options.dryRun = true;
  if (!options.authMode) {
    options.authMode = ['join', 'onboard', 'claim', 'intent', 'need'].includes(command) ? 'device' : 'browser';
  }
  options.promptToPublish = ['join', 'onboard', 'claim'].includes(command) && !options.dryRun;
  if (command === 'claim' && !options.claimCode && !options.dryRun) {
    throw new Error('Missing SSH claim code.');
  }

  return { command, options };
}

export function isSyncCommand(command) {
  return ['reveal', 'sync', 'join', 'onboard', 'claim'].includes(command);
}

function buildPublishOptions(options = {}) {
  return {
    includeEras: options.includeEras !== false,
    includeCraftDomains: options.includeCraftDomains !== false,
    ...(Array.isArray(options.allowedCraftDomainIds)
      ? { allowedCraftDomainIds: options.allowedCraftDomainIds }
      : {}),
  };
}

function missingInsightsAdvice() {
  return [
    'Terminal onboarding:',
    '1. Open Claude Code and run /insights.',
    `2. Check terminal readiness: ${DEFAULT_LOCAL_STATUS_COMMAND}`,
    `3. Preview locally: ${DEFAULT_LOCAL_REVEAL_COMMAND}`,
    `4. Publish when ready: ${DEFAULT_LOCAL_SYNC_COMMAND}`,
    'No raw Claude Code session data leaves your machine; publishing sends derived metrics only.',
  ].join('\n');
}

export function cliErrorMessage(err) {
  const message = String(err?.message || err || 'vibestats failed');
  const missingInsights = err?.code === 'ENOENT'
    || message.includes('No Claude Code /insights session metadata found')
    || message.includes(`${join('.claude', 'usage-data')}`);
  if (!missingInsights) return message;
  if (message.includes('Terminal onboarding:')) return message;
  return `${message}\n\n${missingInsightsAdvice()}`;
}

export function normalizeHost(host) {
  const url = new URL(host || DEFAULT_HOST);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Host must be an http(s) URL.');
  url.pathname = '';
  url.hash = '';
  url.search = '';
  return url.toString().replace(/\/+$/, '');
}

function apiUrl(host, value, fallbackPath = '') {
  const target = value || fallbackPath || '/';
  return new URL(target, `${normalizeHost(host)}/`).toString();
}

function profileHandle(profileUrl) {
  try {
    const parts = new URL(profileUrl).pathname.split('/').filter(Boolean);
    return parts[0] === 'u' && parts[1] ? decodeURIComponent(parts[1]) : '';
  } catch {
    return '';
  }
}

function randomNonce() {
  return randomBytes(24)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function htmlEsc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

function successHtml(handle) {
  const label = handle ? `@${htmlEsc(handle)}` : 'your profile';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>vibestats CLI authorized</title></head><body><h1>vibestats CLI authorized</h1><p>You can return to the terminal. Sync will continue as ${label}.</p></body></html>`;
}

function formatInt(value) {
  return Number(value || 0).toLocaleString('en-US');
}

function primaryScore(payload) {
  const score = Number(payload?.scores?.[payload?.archetype] || 0);
  return Number.isFinite(score) ? Math.round(score) : 0;
}

function revealLabel(payload) {
  return payload?.raw_meta?.signature || ARCHETYPE_LABELS[payload?.archetype] || payload?.archetype || 'vibecoder';
}

function compactShareLabel(value) {
  return String(value || 'Claude Code profile').replace(/\s+/g, ' ').trim();
}

function localRevealLinks(payload = {}, host = DEFAULT_HOST) {
  const archetype = payload?.archetype;
  if (!ARCHETYPE_LABELS[archetype]) return null;
  let origin = DEFAULT_HOST;
  try {
    origin = normalizeHost(host || DEFAULT_HOST);
  } catch {
    origin = DEFAULT_HOST;
  }
  const complement = COMPLEMENTARY_ARCHETYPES[archetype] || 'builder';
  return {
    compare: `${origin}/?compareArchetype=${encodeURIComponent(archetype)}`,
    pairing: `${origin}/compare?a=${encodeURIComponent(archetype)}&b=${encodeURIComponent(complement)}`,
    complement: ARCHETYPE_LABELS[complement] || complement,
  };
}

function heading(title) {
  const value = String(title || '').trim();
  return [value, '='.repeat(value.length)];
}

function section(title, lines = []) {
  return [
    '',
    title,
    ...lines.filter(Boolean).map((line) => `  ${line}`),
  ];
}

function boundedNumber(value, max = 1000000) {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return 0;
  return Math.min(Math.max(Math.round(n), 0), max);
}

const PREVIEW_ALLOWED_TOOLS = new Set(['bash', 'read', 'write', 'edit', 'grep', 'delegate', 'web', 'mcp']);

function boundedMap(source = {}, maxEntries = 20, maxValue = 1000000, keyNormalizer = null) {
  const merged = {};
  for (const [rawKey, rawValue] of Object.entries(source || {})) {
    const key = keyNormalizer
      ? keyNormalizer(rawKey)
      : String(rawKey || '').trim().replace(/[^a-zA-Z0-9_+-]/g, '').slice(0, 32).toLowerCase();
    const val = boundedNumber(rawValue, maxValue);
    if (!key || val <= 0) continue;
    merged[key] = Math.min(maxValue, (merged[key] || 0) + val);
  }
  return Object.fromEntries(
    Object.entries(merged)
      .sort((a, b) => b[1] - a[1])
      .slice(0, maxEntries),
  );
}

function cleanPreviewClaimCode(value) {
  const code = String(value || '').trim().toUpperCase();
  return /^VIBE-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code) ? code : '';
}

function sanitizeLocalMirrorPreview(mirror) {
  if (!mirror || typeof mirror !== 'object') return null;
  const closing = mirror.closing_physics || {};
  const circadian = mirror.circadian_cliff || {};
  const shadow = mirror.shadow_friction || {};
  const taste = mirror.editorial_taste || {};
  const conc = mirror.concurrency || {};
  const cleanWindow = (win) => (win && typeof win === 'object' ? {
    id: String(win.id || '').slice(0, 16),
    label: String(win.label || '').slice(0, 24),
    judged: boundedNumber(win.judged, 100000),
    land_rate_pct: boundedNumber(win.land_rate_pct, 100),
  } : null);

  return {
    local_only: true,
    closing_physics: {
      judged_sessions: boundedNumber(closing.judged_sessions, 100000),
      landed_sessions: boundedNumber(closing.landed_sessions, 100000),
      finish_rate_pct: closing.finish_rate_pct != null ? boundedNumber(closing.finish_rate_pct, 100) : null,
      friction_sessions: boundedNumber(closing.friction_sessions, 100000),
      recovered_sessions: boundedNumber(closing.recovered_sessions, 100000),
      recovery_rate_pct: closing.recovery_rate_pct != null ? boundedNumber(closing.recovery_rate_pct, 100) : null,
    },
    circadian_cliff: {
      chronotype: String(circadian.chronotype || 'flexible').slice(0, 16),
      hour_histogram: Array.isArray(circadian.hour_histogram)
        ? circadian.hour_histogram.slice(0, 24).map((v) => boundedNumber(v, 100000))
        : new Array(24).fill(0),
      night_share_pct: boundedNumber(circadian.night_share_pct, 100),
      peak_window: cleanWindow(circadian.peak_window),
      danger_window: cleanWindow(circadian.danger_window),
    },
    shadow_friction: {
      total_events: boundedNumber(shadow.total_events, 100000),
      collaboration_share_pct: boundedNumber(shadow.collaboration_share_pct, 100),
      code_share_pct: boundedNumber(shadow.code_share_pct, 100),
      diagnosis_line: String(shadow.diagnosis_line || '').slice(0, 260),
    },
    editorial_taste: {
      interruptions_per_session: Number(Number(taste.interruptions_per_session || 0).toFixed(2)),
      output_tokens_per_prompt: boundedNumber(taste.output_tokens_per_prompt, 1000000),
      style_label: String(taste.style_label || '').slice(0, 120),
    },
    concurrency: {
      max_parallel_sessions: boundedNumber(conc.max_parallel_sessions || 1, 16),
      parallel_session_pct: boundedNumber(conc.parallel_session_pct, 100),
      distinct_projects: boundedNumber(conc.distinct_projects, 10000),
    },
    eras_2026: sanitizeEras2026(mirror.eras_2026) || [],
  };
}

function localWebPreviewData(insights = {}, { claimCode = '', publishOptions = {}, subjectType = 'human' } = {}) {
  const metrics = insights.metrics || {};
  const user = String(insights.meta?.user || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const dateRange = String(insights.meta?.date_range || '').replace(/[^\d to-]/g, '').slice(0, 32);
  const meta = {};
  if (user) meta.user = user;
  if (dateRange) meta.date_range = dateRange;

  const allowedCraftSet = Array.isArray(publishOptions.allowedCraftDomainIds)
    ? new Set(publishOptions.allowedCraftDomainIds)
    : null;
  const physicsSignals = publishOptions.includePhysics !== false
    ? sanitizePhysicsSignals(metrics.physics_signals)
    : null;
  const craftDomains = publishOptions.includeCraftDomains !== false
    ? sanitizeCraftDomains(metrics.craft_domains, { allowedIds: allowedCraftSet })
    : null;
  const eras2026 = publishOptions.includeEras !== false
    ? sanitizeEras2026(metrics.eras_2026)
    : null;

  const preview = {
    version: 'vibestats.local_preview.v1',
    source: 'cli',
    ...(subjectType === 'agent' ? { subject_type: 'agent' } : {}),
    insights: {
      meta,
      metrics: {
        total_sessions: boundedNumber(metrics.total_sessions, 100000),
        total_messages: boundedNumber(metrics.total_messages, 5000000),
        commits: boundedNumber(metrics.commits, 1000000),
        satisfaction_rate: Number.isFinite(Number(metrics.satisfaction_rate)) ? Math.min(Math.max(Number(metrics.satisfaction_rate), 0), 1) : undefined,
        multi_clauding_rate: Number.isFinite(Number(metrics.multi_clauding_rate)) ? Math.min(Math.max(Number(metrics.multi_clauding_rate), 0), 1) : undefined,
        parallel_session_rate: Number.isFinite(Number(metrics.parallel_session_rate)) ? Math.min(Math.max(Number(metrics.parallel_session_rate), 0), 1) : undefined,
        mcp_session_rate: Number.isFinite(Number(metrics.mcp_session_rate)) ? Math.min(Math.max(Number(metrics.mcp_session_rate), 0), 1) : undefined,
        mcp_tool_calls: metrics.mcp_tool_calls != null ? boundedNumber(metrics.mcp_tool_calls, 1000000) : undefined,
        delegate_tool_calls: metrics.delegate_tool_calls != null ? boundedNumber(metrics.delegate_tool_calls, 1000000) : undefined,
        distinct_projects: metrics.distinct_projects != null ? boundedNumber(metrics.distinct_projects, 10000) : undefined,
        buggy_code_events: boundedNumber(metrics.buggy_code_events, 100000),
        task_agent_sessions: boundedNumber(metrics.task_agent_sessions, 100000),
        longest_session_minutes: boundedNumber(metrics.longest_session_minutes, 60 * 72),
        files_modified: boundedNumber(metrics.files_modified, 100000),
        lines_changed: boundedNumber(metrics.lines_changed, 5000000),
        tool_usage: boundedMap(metrics.tool_usage, 12, 5000000, (k) => {
          const clean = String(k || '').trim().toLowerCase();
          return PREVIEW_ALLOWED_TOOLS.has(clean) ? clean : null;
        }),
        language_usage: boundedMap(metrics.language_usage, 20, 5000000, normalizeLanguageKey),
      },
    },
  };
  const facetSignals = sanitizeFacetSignals(metrics.facet_signals);
  if (facetSignals) preview.insights.metrics.facet_signals = facetSignals;
  if (physicsSignals) preview.insights.metrics.physics_signals = physicsSignals;
  if (craftDomains) preview.insights.metrics.craft_domains = craftDomains;
  if (eras2026) preview.insights.metrics.eras_2026 = eras2026;

  // Strictly fragment-only Private Mirror — never posted to any server API.
  const localMirror = sanitizeLocalMirrorPreview(insights.local_mirror);
  if (localMirror) {
    preview.local_mirror = localMirror;
    preview.insights.local_mirror = localMirror;
  }

  const cleanClaimCode = cleanPreviewClaimCode(claimCode);
  if (cleanClaimCode) preview.claim_code = cleanClaimCode;
  return preview;
}

export function localWebPreviewUrl(insights = {}, {
  host = DEFAULT_HOST,
  claimCode = '',
  publishOptions = {},
  subjectType = 'human',
} = {}) {
  const encoded = Buffer.from(
    JSON.stringify(localWebPreviewData(insights, { claimCode, publishOptions, subjectType })),
    'utf8',
  ).toString('base64url');
  return `${normalizeHost(host)}/#vibestatsPreview=${encoded}`;
}

export function localWrappedPreviewUrl(insights = {}, {
  host = DEFAULT_HOST,
  claimCode = '',
  publishOptions = {},
  subjectType = 'human',
} = {}) {
  const preview = localWebPreviewData(insights, { claimCode, publishOptions, subjectType });
  const payload = derivedUploadPayloadFromInsights(insights, {
    source: 'cli',
    sign: false,
    publishOptions,
    subjectType,
  });
  const bundle = {
    ...preview,
    archetype: payload.archetype,
    scores: payload.scores,
    metrics: payload.metrics,
    raw_meta: payload.raw_meta,
  };
  const encoded = Buffer.from(JSON.stringify(bundle), 'utf8').toString('base64url');
  return `${normalizeHost(host)}/wrapped#preview=${encoded}`;
}

export function cliShareText({ label, compareUrl } = {}) {
  const shareLabel = compactShareLabel(label);
  return `I just claimed my Claude Code build profile: ${shareLabel}. Raw /insights stayed local. What are you? See how you'd pair with me: ${compareUrl}`;
}

export function cliXShareUrl({ label, compareUrl } = {}) {
  const shareLabel = compactShareLabel(label);
  const params = new URLSearchParams({
    text: `I just claimed my Claude Code build profile: ${shareLabel}. Raw /insights stayed local. What are you? See how you'd pair with me.`,
    url: compareUrl || DEFAULT_HOST,
  });
  return `https://twitter.com/intent/tweet?${params.toString()}`;
}

export function cliRevealShareText({ label, compareUrl } = {}) {
  const shareLabel = compactShareLabel(label);
  return `I just revealed my Claude Code build profile locally: ${shareLabel}. Raw /insights stayed on my machine. What are you? Compare with my archetype: ${compareUrl}`;
}

export function cliRevealXShareUrl({ label, compareUrl } = {}) {
  const shareLabel = compactShareLabel(label);
  const params = new URLSearchParams({
    text: `I just revealed my Claude Code build profile locally: ${shareLabel}. Raw /insights stayed on my machine. What are you?`,
    url: compareUrl || DEFAULT_HOST,
  });
  return `https://twitter.com/intent/tweet?${params.toString()}`;
}

export function cliRevealTerminalCard(payload = {}, { host = DEFAULT_HOST } = {}) {
  const archetype = ARCHETYPE_LABELS[payload.archetype] || payload.archetype || 'Unknown';
  const glyph = ARCHETYPE_GLYPHS[payload.archetype] || 'VS';
  const label = revealLabel(payload);
  const score = primaryScore(payload);
  const metrics = payload.metrics || {};
  const links = localRevealLinks(payload, host);
  const moments = publicMoments(payload.raw_meta?.moments || [], { exact: true }).slice(0, 2);
  const facets = publicFacetRadar(payload.scores || {});
  const sparkline = VibeScoring.wordleSparkline(facets, {
    archetype: payload.archetype,
    signature: payload.raw_meta?.signature || '',
  });
  const pattern = [
    `${formatInt(metrics.sessions)} sessions`,
    `${formatInt(metrics.days)} days`,
    `${formatInt(metrics.commitsPerDay)} commits/day`,
    `${formatInt(metrics.msgsPerSession)} messages/session`,
  ].join(' | ');
  const lines = [
    '[vibestats]',
    `[${glyph}] ${label}${score ? ` (${score}% ${archetype})` : ''}${payload.raw_meta?.subject_type === 'agent' ? ' [AGENT]' : ''}`,
    sparkline,
    pattern,
  ];

  if (moments.length) {
    lines.push(`Moments: ${moments.map((moment) => `${moment.label}: ${moment.value}`).join(' | ')}`);
  }

  lines.push('Raw /insights stayed local. What are you?');
  if (links?.compare) lines.push(links.compare);
  return lines.join('\n');
}

function privateMirrorLines(payload = {}, localMirror = null) {
  const mirror = sanitizeLocalMirrorPreview(localMirror);
  const phys = payload.metrics?.physics_signals || null;
  if (!mirror && !phys) return [];

  const out = [];
  const finishPct = mirror?.closing_physics?.finish_rate_pct ?? phys?.finish_rate_pct ?? null;
  const recoveryPct = mirror?.closing_physics?.recovery_rate_pct ?? phys?.recovery_rate_pct ?? null;
  if (finishPct != null || recoveryPct != null) {
    const parts = [];
    if (finishPct != null) parts.push(`${finishPct}% session finish rate`);
    if (recoveryPct != null) parts.push(`${recoveryPct}% friction recovery`);
    out.push(`Closing & Recovery: ${parts.join(' · ')}`);
  } else if (mirror) {
    out.push('Closing & Recovery: run /insights across more sessions to unlock judged finish rate');
  }

  if (mirror?.shadow_friction?.diagnosis_line) {
    out.push(`Shadow Friction: ${mirror.shadow_friction.diagnosis_line}`);
  }

  const chrono = mirror?.circadian_cliff?.chronotype || phys?.chronotype || null;
  if (chrono) {
    const peak = mirror?.circadian_cliff?.peak_window;
    const cliff = mirror?.circadian_cliff?.danger_window;
    const circadianParts = [`${chrono} chronotype`];
    if (peak?.label) circadianParts.push(`peak ${peak.label} (${peak.land_rate_pct}% landed)`);
    if (cliff?.label) circadianParts.push(`cliff ${cliff.label} (${cliff.land_rate_pct}% landed)`);
    out.push(`Circadian Flow: ${circadianParts.join(' · ')}`);
  }

  if (mirror?.editorial_taste?.style_label) {
    out.push(`Steering Style: ${mirror.editorial_taste.style_label}`);
  }

  return out;
}

export function dryRunRevealText(payload = {}, { host = DEFAULT_HOST, localMirror = null } = {}) {
  const archetype = ARCHETYPE_LABELS[payload.archetype] || payload.archetype || 'Unknown';
  const label = revealLabel(payload);
  const score = primaryScore(payload);
  const metrics = payload.metrics || {};
  const moments = publicMoments(payload.raw_meta?.moments || [], { exact: true });
  const facets = publicFacetRadar(payload.scores || {});
  const sparkline = VibeScoring.wordleSparkline(facets, {
    archetype: payload.archetype,
    signature: payload.raw_meta?.signature || '',
  });
  const crafts = decorateCraftDomains(metrics.craft_domains || []);
  const eras = sanitizeEras2026(metrics.eras_2026 || localMirror?.eras_2026 || []) || [];
  const mirrorSectionLines = privateMirrorLines(payload, localMirror);
  const links = localRevealLinks(payload, host);
  const shareCommand = localHelperCommand('', { host });
  const installCommand = localHelperCommand('install-claude-command', { host });
  const statusCommand = localHelperCommand('status', { host });
  const revealCommand = localHelperCommand('reveal', { host });
  const needCommand = localHelperCommand('need', { host });
  const subjectSuffix = payload.raw_meta?.subject_type === 'agent' ? ' [AGENT]' : '';
  const metricLine = [
    `${formatInt(metrics.sessions)} sessions`,
    `${formatInt(metrics.days)} days`,
    `${formatInt(metrics.commitsPerDay)} commits/day`,
    `${formatInt(metrics.languages)} code languages`,
    `${formatInt(metrics.msgsPerSession)} messages/session`,
  ].join(' · ');
  const profileLines = [
    `Revealed: ${label}${score ? ` (${score}% ${archetype})` : ''}${subjectSuffix}.`,
    `Sparkline: ${sparkline}`,
    `Pattern: ${metricLine}.`,
  ];
  if (payload.raw_meta?.attestation?.key_fingerprint) {
    profileLines.push(`Attestation: ${payload.raw_meta.attestation.key_fingerprint} (Ed25519)`);
  }

  const lines = [
    ...heading('vibestats local reveal'),
    ...section('Profile', profileLines),
  ];

  if (mirrorSectionLines.length) {
    lines.push(...section('Private Mirror (local-only)', mirrorSectionLines));
  }

  if (crafts.length) {
    lines.push(
      '',
      'Detected Craft Domains',
      `  ${crafts.slice(0, 6).map((c) => `${c.label} (${c.score}%)`).join(' · ')}`,
    );
  }

  if (eras.length) {
    lines.push(
      '',
      '2026 Monthly Eras',
      `  ${eras.map((e) => `${e.period} ${ARCHETYPE_LABELS[e.archetype] || e.archetype} (${e.share_pct}%)`).join(' -> ')}`,
    );
  }

  if (moments.length) {
    lines.push('', 'Behavioral moments');
    for (const moment of moments) {
      lines.push(`  - ${moment.label}: ${moment.value}`);
    }
  }

  if (links) {
    lines.push(
      '',
      'Share',
      `  Best share: run ${shareCommand}, then click "Create anonymous share link" in the web reveal.`,
      '  Hosted /r links are public unlisted, derived-only, and expire in 30 days.',
      '  Pasteable terminal card:',
      cliRevealTerminalCard(payload, { host }),
      `  Pairing preview: ${links.pairing}`,
    );
  }

  lines.push(
    '',
    'Next',
    '  Raw Claude Code /insights data stayed local. No profile was published.',
    '  No website upload required.',
    `  1. Share anonymously: ${shareCommand}`,
    '     Then choose "Create anonymous share link" in the browser reveal.',
    '  2. Optional GitHub profile: use "Claim with GitHub" in the browser reveal, or approve the terminal fallback.',
    `  3. Install /vibestats for future reveals: ${installCommand}`,
    `  4. Refresh later: run /insights, then ${statusCommand}, then ${revealCommand}`,
    `  5. Diagnose your missing complement: ${needCommand}`,
    '  Audit mode: add --json to print the machine-readable derived payload.',
  );

  return `${lines.join('\n')}\n`;
}

export function complementNeedText(
  diagnosis,
  payload = {},
  {
    host = DEFAULT_HOST,
    publishedBrief = null,
    listed = false,
    matchUrl = '',
  } = {},
) {
  const seekerLabel = revealLabel(payload);
  const targetLabels = (diagnosis.target_archetypes || [])
    .map((key) => ARCHETYPE_LABELS[key] || key)
    .join(', ');
  const craftItems = (diagnosis.needed_craft_domains || []).map((id) => {
    const dec = decorateCraftDomains([{ id, score: 80, recent_weight: 80 }])[0];
    return dec ? `${dec.label} (${dec.short})` : id;
  });
  const postCommand = localHelperCommand(`need ${diagnosis.engagement_mode} --post --public`, { host });
  const lines = [
    ...heading('vibestats complement diagnosis'),
    ...section('Seeker', [
      `Profile: ${seekerLabel} (${ARCHETYPE_LABELS[payload.archetype] || payload.archetype || 'Builder'})`,
      `Engagement mode: ${diagnosis.engagement_label || ENGAGEMENT_LABELS[diagnosis.engagement_mode] || diagnosis.engagement_mode}`,
      `Target complements: ${targetLabels || 'Shipper, Debugger'}`,
      `Gap facets to cover: ${(diagnosis.gap_facets || []).map((f) => f.replace(/_/g, ' ')).join(', ')}`,
      `Needed Craft Domains: ${craftItems.join(' · ') || 'End-to-end delivery'}`,
    ]),
    ...section('Complement Brief', [
      diagnosis.summary,
    ]),
    ...section('45-Minute Trial Build Prompt', [
      diagnosis.trial_build_prompt,
    ]),
  ];

  if (publishedBrief) {
    lines.push(
      ...section('Published (14 days)', [
        `Brief ID: ${publishedBrief.id || 'saved'}`,
        listed
          ? `Live on Talent Router: ${matchUrl || `${normalizeHost(host)}/match`}`
          : 'Saved, but your profile is still unlisted. Re-run with --public or update Settings -> Public to list on /match.',
        publishedBrief.compare_url
          ? `Handshake link: ${apiUrl(host, publishedBrief.compare_url, '/compare')}`
          : '',
      ]),
    );
  } else {
    lines.push(
      ...section('Next', [
        `Publish a 14-day Complement Brief: ${postCommand}`,
        `Browse active complements: ${normalizeHost(host)}/match?goal=${encodeURIComponent(diagnosis.engagement_mode)}&archetype=${encodeURIComponent(payload.archetype || 'builder')}`,
      ]),
    );
  }

  lines.push('', 'Privacy', '  Raw Claude Code /insights data stayed local; Complement Briefs use deterministic allowlist copy only.');
  return `${lines.join('\n')}\n`;
}

export async function runComplementNeed(options = {}, {
  stdout = process.stdout,
  fetchImpl = fetch,
} = {}) {
  if (!options.file) throw new Error('Missing insights file path.');
  const insights = await readInsightsInput(options.file);
  const publishOptions = buildPublishOptions(options);
  const payload = derivedUploadPayloadFromInsights(insights, {
    source: 'cli',
    sign: true,
    publishOptions,
    subjectType: options.subjectType,
  });
  const facets = publicFacetRadar(payload.scores || {});
  const diagnosis = diagnoseComplementNeed({
    archetype: payload.archetype,
    scores: payload.scores,
    facets,
    craftDomains: payload.metrics?.craft_domains || [],
    facetSignals: payload.metrics?.facet_signals || null,
    physicsSignals: payload.metrics?.physics_signals || {},
    engagementMode: options.engagementMode || 'sprint-contractor',
  });

  if (!options.post) {
    const localOut = {
      published: false,
      seeker_archetype: payload.archetype,
      diagnosis,
      craft_domains: decorateCraftDomains(payload.metrics?.craft_domains || []),
      feature_vector: payload.metrics?.feature_vector || null,
      attestation: payload.raw_meta?.attestation || null,
    };
    if (options.json) stdout.write(`${JSON.stringify(localOut, null, 2)}\n`);
    else stdout.write(complementNeedText(diagnosis, payload, { host: options.host }));
    return localOut;
  }

  let host = normalizeHost(options.host || DEFAULT_HOST);
  let token = options.token || '';
  if (!token) {
    const requestToken = options.requestToken || (options.authMode === 'browser' ? requestSyncToken : requestDeviceSyncToken);
    const auth = await requestToken({
      host,
      openBrowser: options.openBrowser !== false,
      timeoutMs: options.authTimeoutMs,
      stdout,
    });
    token = auth.token;
    if (auth.host) host = normalizeHost(auth.host);
    if (auth.handle && !options.json) stdout.write(`Authorized CLI brief publish as @${auth.handle}.\n`);
  }

  const response = await fetchImpl(`${host}/api/needs`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'vibestats-cli',
    },
    body: JSON.stringify({
      engagement_mode: diagnosis.engagement_mode,
      seeker_archetype: payload.archetype,
      target_archetypes: diagnosis.target_archetypes,
      gap_facets: diagnosis.gap_facets,
      needed_craft_domains: diagnosis.needed_craft_domains,
      craft_domains: payload.metrics?.craft_domains || [],
      chronotype_pref: diagnosis.chronotype_pref,
      feature_vector: payload.metrics?.feature_vector || null,
      scores: payload.scores,
      sessions: payload.metrics?.sessions || 0,
      contact_url: options.contactUrl || '',
      make_public: options.makePublic === true,
      expires_days: options.expiresDays || 14,
      attestation: payload.raw_meta?.attestation || null,
    }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Complement brief publish failed with HTTP ${response.status}`);

  const matchUrl = apiUrl(host, body.match_url, `/match?goal=${encodeURIComponent(diagnosis.engagement_mode)}&archetype=${encodeURIComponent(payload.archetype)}`);
  const postedResult = {
    published: true,
    listed: Boolean(body.listed),
    match_url: matchUrl,
    diagnosis,
    brief: body.brief || null,
  };

  if (options.json) {
    stdout.write(`${JSON.stringify(postedResult, null, 2)}\n`);
  } else {
    stdout.write(complementNeedText(diagnosis, payload, {
      host,
      publishedBrief: body.brief || { id: 'saved' },
      listed: Boolean(body.listed),
      matchUrl,
    }));
  }
  return postedResult;
}

export async function confirmPublish({
  assumeYes = false,
  host = DEFAULT_HOST,
  input = process.stdin,
  output = process.stdout,
  stdout = process.stdout,
} = {}) {
  if (assumeYes) return true;

  if (!input?.isTTY) {
    stdout.write(`GitHub profile not claimed because this terminal is non-interactive. Share anonymously from the web reveal first: ${localHelperCommand('', { host })}\n`);
    return false;
  }

  const rl = createInterface({ input, output });
  try {
    const answer = await rl.question([
      '',
      'Optional: claim a GitHub-backed profile on vibestats?',
      '  The browser reveal can create an anonymous /r link first.',
      '  Claiming saves only derived metrics to your GitHub handle.',
      'Claim with GitHub from terminal now? [y/N] ',
    ].join('\n'));
    return /^(y|yes)$/i.test(answer.trim());
  } finally {
    rl.close();
  }
}

async function pathExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function statPath(path) {
  try {
    return await stat(path);
  } catch (err) {
    if (err?.code === 'ENOENT') return null;
    throw err;
  }
}

function displayPath(path) {
  const value = String(path || DEFAULT_INSIGHTS_PATH);
  const home = homedir();
  return value === home ? '~' : value.startsWith(`${home}/`) ? `~/${value.slice(home.length + 1)}` : value;
}

async function jsonFileCount(path) {
  try {
    const entries = await readdir(path, { withFileTypes: true });
    return entries.filter((entry) => entry.isFile() && entry.name.endsWith('.json')).length;
  } catch (err) {
    if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') return 0;
    throw err;
  }
}

async function hasReportHtml(path) {
  try {
    const entries = await readdir(path, { withFileTypes: true });
    return entries.some((entry) => entry.isFile() && /^report.*\.html$/i.test(entry.name));
  } catch (err) {
    if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') return false;
    throw err;
  }
}

function onboardingNextSteps(ready) {
  if (ready) {
    return [
      `Reveal locally: ${DEFAULT_LOCAL_REVEAL_COMMAND}`,
      `Claim a GitHub-backed profile: ${DEFAULT_LOCAL_SYNC_COMMAND}`,
      `Install /vibestats in Claude Code: ${DEFAULT_LOCAL_INSTALL_COMMAND}`,
    ];
  }
  return [
    'In Claude Code, run /insights.',
    `Recheck terminal readiness: ${DEFAULT_LOCAL_STATUS_COMMAND}`,
    `Reveal locally after /insights: ${DEFAULT_LOCAL_REVEAL_COMMAND}`,
  ];
}

export async function onboardingStatus({ file = DEFAULT_INSIGHTS_PATH } = {}) {
  const target = file || DEFAULT_INSIGHTS_PATH;
  const info = await statPath(target);
  const base = {
    path: target,
    display_path: displayPath(target),
    reveal_command: DEFAULT_LOCAL_REVEAL_COMMAND,
    claim_command: DEFAULT_LOCAL_SYNC_COMMAND,
    status_command: DEFAULT_LOCAL_STATUS_COMMAND,
    install_command: DEFAULT_LOCAL_INSTALL_COMMAND,
    privacy: 'Status reads file names and counts only. Reveal and sync derive locally; publishing sends derived metrics only.',
  };

  if (!info) {
    return {
      ...base,
      input_kind: 'missing',
      ready: false,
      status: 'missing',
      session_meta_files: 0,
      facet_files: 0,
      report_html: false,
      next_steps: onboardingNextSteps(false),
    };
  }

  if (info.isFile()) {
    const lower = target.toLowerCase();
    const ready = lower.endsWith('.json') || lower.endsWith('.html');
    const inputKind = lower.endsWith('.html') ? 'report-html' : lower.endsWith('.json') ? 'legacy-json' : 'unsupported-file';
    return {
      ...base,
      input_kind: inputKind,
      ready,
      status: ready ? 'ready' : 'unsupported_file',
      session_meta_files: 0,
      facet_files: 0,
      report_html: lower.endsWith('.html'),
      next_steps: onboardingNextSteps(ready),
    };
  }

  if (!info.isDirectory()) {
    return {
      ...base,
      input_kind: 'unsupported',
      ready: false,
      status: 'unsupported_path',
      session_meta_files: 0,
      facet_files: 0,
      report_html: false,
      next_steps: onboardingNextSteps(false),
    };
  }

  const [sessionMetaFiles, facetFiles, reportHtml] = await Promise.all([
    jsonFileCount(join(target, 'session-meta')),
    jsonFileCount(join(target, 'facets')),
    hasReportHtml(target),
  ]);
  const ready = sessionMetaFiles > 0;
  return {
    ...base,
    input_kind: 'claude-usage-directory',
    ready,
    status: ready ? 'ready' : 'missing_session_meta',
    session_meta_files: sessionMetaFiles,
    facet_files: facetFiles,
    report_html: reportHtml,
    next_steps: onboardingNextSteps(ready),
  };
}

export function onboardingStatusText(status = {}) {
  const ready = status.ready === true;
  const lines = [
    ...heading('vibestats terminal onboarding check'),
    ...section('Input', [
      `Insights input: ${status.display_path || displayPath(status.path)}`,
      `Status: ${ready ? 'ready for reveal' : 'waiting for Claude Code /insights output'}`,
    ]),
  ];

  if (status.input_kind === 'claude-usage-directory') {
    const sessionCount = Number(status.session_meta_files || 0);
    const facetCount = Number(status.facet_files || 0);
    lines.push(
      '',
      'Found',
      `  ${formatInt(sessionCount)} session-meta JSON ${sessionCount === 1 ? 'file' : 'files'}`,
      `  ${formatInt(facetCount)} facet JSON ${facetCount === 1 ? 'file' : 'files'}`,
      `  report.html ${status.report_html ? 'present' : 'missing'}`,
    );
  } else if (status.input_kind === 'legacy-json') {
    lines.push('', 'Found', '  legacy JSON export file. Prefer the real /insights directory when available.');
  } else if (status.input_kind === 'report-html') {
    lines.push('', 'Found', '  /insights report HTML. The CLI will read the sibling session-meta and facets directories.');
  } else if (status.input_kind === 'unsupported-file') {
    lines.push('', 'Found', '  unsupported file type. Use the /insights directory or a legacy JSON export.');
  }

  lines.push('', 'Next');
  for (const [index, step] of (status.next_steps || onboardingNextSteps(ready)).entries()) {
    lines.push(`  ${index + 1}. ${step}`);
  }
  lines.push('', 'Privacy', `  ${status.privacy || 'Raw Claude Code data stays local; publishing sends derived metrics only.'}`);
  return `${lines.join('\n')}\n`;
}

export async function printOnboardingStatus(options = {}, { stdout = process.stdout } = {}) {
  const status = await onboardingStatus(options);
  if (options.json) stdout.write(`${JSON.stringify(status, null, 2)}\n`);
  else stdout.write(onboardingStatusText(status));
  return status;
}

function shareKitCommands(host = DEFAULT_HOST) {
  return {
    insights: '/insights',
    status: localHelperCommand('status', { host }),
    reveal: localHelperCommand('reveal', { host }),
    claim: localHelperCommand('', { host }),
    install: localHelperCommand('install-claude-command', { host }),
  };
}

export async function printProfileShareKit(options = {}, {
  stdout = process.stdout,
  fetchImpl = fetch,
} = {}) {
  const handle = String(options.handle || '').trim().replace(/^@/, '');
  if (!/^[a-zA-Z0-9-]{1,39}$/.test(handle)) {
    throw new Error('Missing --handle. Use: vibestats share --handle <gh-handle>');
  }

  const origin = normalizeHost(options.host || DEFAULT_HOST);
  const profile = await fetchProfile({ origin, handle, fetchImpl });
  const kit = buildShareKit(profile, {
    origin,
    handle,
    terminalCommands: shareKitCommands(origin),
  });
  if (options.json) stdout.write(`${JSON.stringify(kit, null, 2)}\n`);
  else stdout.write(`${shareKitText(kit)}\n`);
  return kit;
}

function matchIntentLabel(value) {
  return {
    'pair-coding': 'Pair coding',
    'pair-jam': 'Pair jam',
    'co-founder': 'Co-founder',
    'core-team': 'Core team',
    'sprint-contractor': 'Sprint contractor',
    hire: 'Hiring',
    mentor: 'Mentor',
    mentee: 'Mentee',
    idle: 'Idle',
  }[value] || value || 'Idle';
}

export async function setMatchIntent(options = {}, {
  stdout = process.stdout,
  fetchImpl = fetch,
} = {}) {
  const lookingFor = String(options.intent || 'idle').trim() || 'idle';
  if (!VALID_INTENT_VALUES.has(lookingFor)) {
    throw new Error(`Invalid intent: ${lookingFor}. Expected one of: ${[...VALID_INTENT_VALUES].join(', ')}`);
  }
  let host = normalizeHost(options.host || DEFAULT_HOST);
  let token = options.token || '';
  if (!token) {
    const requestToken = options.requestToken || (options.authMode === 'browser' ? requestSyncToken : requestDeviceSyncToken);
    const auth = await requestToken({
      host,
      openBrowser: options.openBrowser !== false,
      timeoutMs: options.authTimeoutMs,
      stdout,
    });
    token = auth.token;
    if (auth.host) host = normalizeHost(auth.host);
    if (auth.handle) stdout.write(`Authorized CLI intent as @${auth.handle}.\n`);
  }

  const response = await fetchImpl(`${host}/api/sync-settings`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'vibestats-cli',
    },
    body: JSON.stringify({
      looking_for: lookingFor,
      contact_url: options.contactUrl || '',
      make_public: options.makePublic === true,
    }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Match intent failed with HTTP ${response.status}`);

  const settings = body.settings || {};
  const user = body.user || {};
  const links = body.links || {};
  const active = settings.looking_for && settings.looking_for !== 'idle';
  if (active) {
    stdout.write(`Match intent active for 7 days: ${matchIntentLabel(settings.looking_for)}.\n`);
    if (settings.contact_url) stdout.write(`Contact link: ${settings.contact_url}\n`);
    if (settings.looking_for_expires_at) stdout.write(`Expires: ${settings.looking_for_expires_at}\n`);
    if (user.privacy === 'public') {
      stdout.write(`Discoverable in matchmaker: ${apiUrl(host, links.match_url, '/match')}\n`);
      stdout.write(`Browse active profiles: ${apiUrl(host, links.browse_url, '/browse?intent=active')}\n`);
    } else {
      stdout.write('Profile is still unlisted. Re-run with --public to appear in browse and /match.\n');
      stdout.write(`Settings: ${apiUrl(host, links.settings_url, '/settings#match-settings')}\n`);
    }
  } else {
    stdout.write('Match intent cleared.\n');
  }
  stdout.write('Raw Claude Code /insights data was not read or uploaded.\n');
  return body;
}

export async function installClaudeCommand({ path = DEFAULT_CLAUDE_COMMAND_PATH, force = false, stdout = process.stdout } = {}) {
  if (!path) throw new Error('Missing Claude command install path.');
  const commandMarkdown = await readFile(CLAUDE_COMMAND_SOURCE, 'utf8');
  const exists = await pathExists(path);
  if (exists && !force) {
    throw new Error(`Claude Code /vibestats command already exists at ${path}. Re-run with --force to replace it.`);
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, commandMarkdown, 'utf8');
  stdout.write(`Installed Claude Code /vibestats command at ${path}\n`);
  stdout.write('In Claude Code, run /vibestats to reveal locally before publishing.\n');
  stdout.write('Raw Claude Code /insights data stays on disk; the command delegates extraction to the vibestats CLI.\n');
  return { path, replaced: exists };
}

export function authUrlForLocalCallback(host, callback, nonce) {
  const params = new URLSearchParams({ callback, nonce });
  return `${normalizeHost(host)}/api/cli/local-token?${params.toString()}`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readJsonResponse(res, fallback) {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || fallback || `HTTP ${res.status}`);
  return body;
}

function isDeviceFlowDisabled(err) {
  return String(err?.message || '').includes('Device Flow must be explicitly enabled');
}

export function openBrowser(url) {
  const commands = {
    darwin: ['open', [url]],
    win32: ['cmd', ['/c', 'start', '', url]],
    linux: ['xdg-open', [url]],
  };
  const [command, args] = commands[process.platform] || commands.linux;
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

export async function requestSyncToken({
  host = DEFAULT_HOST,
  open = openBrowser,
  openBrowser: shouldOpenBrowser = true,
  timeoutMs = DEFAULT_AUTH_TIMEOUT_MS,
  stdout = process.stdout,
} = {}) {
  const nonce = randomNonce();
  const normalizedHost = normalizeHost(host);

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;
    const server = createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (url.pathname !== '/callback') {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Not found');
        return;
      }
      if (url.searchParams.get('nonce') !== nonce) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Invalid vibestats CLI authorization response.');
        return;
      }
      if (url.searchParams.get('error')) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('vibestats CLI authorization failed.');
        finish(new Error(url.searchParams.get('error') || 'CLI authorization failed'));
        return;
      }

      const token = url.searchParams.get('token') || '';
      if (!token) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Missing vibestats sync token.');
        finish(new Error('CLI authorization failed: missing sync token'));
        return;
      }

      const responseHost = url.searchParams.get('host') || normalizedHost;
      const expiresAt = url.searchParams.get('expires_at') || '';
      const handle = url.searchParams.get('handle') || '';
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(successHtml(handle));
      finish(null, { token, host: responseHost, expires_at: expiresAt, handle });
    });

    function finish(err, value) {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      try {
        server.close();
      } catch {
        // The listen error path can reach cleanup before the server is fully open.
      }
      if (err) reject(err);
      else resolve(value);
    }

    server.on('error', (err) => finish(err));
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const callback = `http://127.0.0.1:${address.port}/callback`;
      const url = authUrlForLocalCallback(normalizedHost, callback, nonce);
      if (shouldOpenBrowser) {
        stdout.write('Opening browser to authorize vibestats CLI sync.\n');
        const opened = open(url);
        if (!opened) stdout.write('Browser did not open automatically.\n');
      } else {
        stdout.write('Browser opening skipped.\n');
      }
      stdout.write(`Authorize here: ${url}\n`);
    });

    timer = setTimeout(() => {
      finish(new Error('Timed out waiting for browser authorization. Run again with --no-open to copy the URL manually.'));
    }, Number(timeoutMs) > 0 ? Number(timeoutMs) : DEFAULT_AUTH_TIMEOUT_MS);
    timer.unref?.();
  });
}

export async function requestDeviceSyncToken({
  host = DEFAULT_HOST,
  open = openBrowser,
  openBrowser: shouldOpenBrowser = true,
  timeoutMs = DEFAULT_AUTH_TIMEOUT_MS,
  stdout = process.stdout,
  fetchImpl = fetch,
  sleepImpl = sleep,
} = {}) {
  const normalizedHost = normalizeHost(host);
  let start;
  try {
    start = await readJsonResponse(await fetchImpl(`${normalizedHost}/api/cli/device-start`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'vibestats-cli',
      },
      body: '{}',
    }), 'CLI device authorization failed');
  } catch (err) {
    if (!isDeviceFlowDisabled(err)) throw err;
    stdout.write('GitHub device login is not enabled for vibestats yet. Falling back to browser approval.\n');
    return requestSyncToken({
      host: normalizedHost,
      open,
      openBrowser: shouldOpenBrowser,
      timeoutMs,
      stdout,
    });
  }

  if (!start.device_code || !start.user_code || !start.verification_uri) {
    throw new Error('CLI device authorization failed: missing GitHub device code');
  }

  stdout.write('Authorize vibestats with GitHub device login.\n');
  stdout.write(`Open: ${start.verification_uri}\n`);
  stdout.write(`Enter code: ${start.user_code}\n`);
  stdout.write('Waiting for approval...\n');

  const expiresInMs = Number(start.expires_in || 900) * 1000;
  const timeout = Number(timeoutMs) > 0 ? Number(timeoutMs) : DEFAULT_AUTH_TIMEOUT_MS;
  const deadline = Date.now() + Math.min(timeout, expiresInMs);
  let intervalMs = Math.max(1000, Number(start.interval || 5) * 1000);

  while (Date.now() < deadline) {
    await sleepImpl(intervalMs);
    const res = await fetchImpl(`${normalizedHost}/api/cli/device-poll`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'vibestats-cli',
      },
      body: JSON.stringify({ device_code: start.device_code }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 202) {
      if (body.status === 'slow_down') intervalMs += 5000;
      continue;
    }
    if (!res.ok) throw new Error(body.error || `CLI device authorization failed with HTTP ${res.status}`);
    if (!body.token) throw new Error('CLI device authorization failed: missing sync token');
    return {
      token: body.token,
      host: body.host || normalizedHost,
      expires_at: body.expires_at || '',
      handle: body.handle || '',
    };
  }

  throw new Error('Timed out waiting for GitHub device authorization. Run again and enter the code before it expires.');
}

export async function startBrowserClaimSession({
  host = DEFAULT_HOST,
  fetchImpl = fetch,
} = {}) {
  const normalizedHost = normalizeHost(host);
  const body = await readJsonResponse(await fetchImpl(`${normalizedHost}/api/ssh/claim-start`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'vibestats-cli',
    },
    body: '{}',
  }), 'Browser claim session failed');
  const code = cleanPreviewClaimCode(body.code);
  if (!code) throw new Error('Browser claim session failed: missing claim code');
  return {
    code,
    status_url: body.status_url || `${normalizedHost}/api/ssh/claim-status?code=${encodeURIComponent(code)}`,
    expires_at: body.expires_at || '',
    expires_in_seconds: Number(body.expires_in_seconds || 0),
  };
}

export async function pollBrowserClaimSession({
  host = DEFAULT_HOST,
  code = '',
  timeoutMs = DEFAULT_BROWSER_CLAIM_WAIT_MS,
  intervalMs = 2500,
  fetchImpl = fetch,
  sleepImpl = sleep,
} = {}) {
  const cleanCode = cleanPreviewClaimCode(code);
  if (!cleanCode) throw new Error('Missing browser claim code');

  const normalizedHost = normalizeHost(host);
  const deadline = Date.now() + Math.max(0, Number(timeoutMs) || 0);
  const interval = Math.max(750, Number(intervalMs) || 2500);

  while (Date.now() < deadline) {
    await sleepImpl(interval);
    const res = await fetchImpl(`${normalizedHost}/api/ssh/claim-status?code=${encodeURIComponent(cleanCode)}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'vibestats-cli',
      },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      if ([404, 410].includes(res.status)) return { state: 'expired', error: body.error || 'Claim session unavailable' };
      throw new Error(body.error || `Browser claim status failed with HTTP ${res.status}`);
    }
    if (body.state && body.state !== 'pending') return body;
  }

  return { state: 'pending' };
}

function browserClaimResult(session = {}, { host = DEFAULT_HOST } = {}) {
  const profileUrl = apiUrl(host, session.profile_url, '/');
  const profilePath = new URL(profileUrl).pathname;
  const recapUrl = apiUrl(host, session.recap_url, `${profilePath}/recap`);
  return {
    published: true,
    via: 'browser',
    handle: session.gh_handle || profileHandle(profileUrl) || '',
    profile_url: profileUrl,
    compare_url: apiUrl(host, session.compare_url, '/'),
    recap_url: recapUrl,
    credential_url: apiUrl(host, session.credential_url, `${profilePath}/credential.json`),
    claim_session: session,
  };
}

export async function sync(options) {
  if (!options.file) throw new Error('Missing insights file path.');

  const insights = await readInsightsInput(options.file);
  const publishOptions = buildPublishOptions(options);
  const payload = derivedUploadPayloadFromInsights(insights, {
    source: 'cli',
    sign: true,
    publishOptions,
    subjectType: options.subjectType,
  });

  if (options.dryRun) {
    if (options.json) {
      process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    } else {
      process.stdout.write(dryRunRevealText(payload, {
        host: options.host,
        localMirror: insights.local_mirror || null,
      }));
      if (options.wrappedPreview && options.openBrowser !== false) {
        const wrappedUrl = localWrappedPreviewUrl(insights, {
          host: options.host,
          publishOptions,
          subjectType: options.subjectType,
        });
        process.stdout.write('Opening 2026 Wrapped Private Mirror preview in your browser.\n');
        (options.open || openBrowser)(wrappedUrl);
      }
    }
    return { dry_run: true, payload };
  }

  const label = payload.raw_meta?.signature || ARCHETYPE_LABELS[payload.archetype] || payload.archetype;
  const score = Math.round(Number(payload.scores?.[payload.archetype] || 0));
  if (options.promptToPublish) {
    process.stdout.write(dryRunRevealText(payload, {
      host: options.host,
      localMirror: insights.local_mirror || null,
    }));
    let browserClaimSession = null;
    let browserPreviewOpened = false;
    if (options.openBrowser !== false) {
      if (!options.assumeYes) {
        try {
          const startClaim = options.startBrowserClaimSession || startBrowserClaimSession;
          browserClaimSession = await startClaim({ host: options.host });
        } catch (err) {
          process.stdout.write(`Browser claim handoff unavailable; terminal fallback is still available. ${err.message}\n`);
        }
      }
      const previewUrl = options.wrappedPreview
        ? localWrappedPreviewUrl(insights, {
          host: options.host,
          claimCode: browserClaimSession?.code,
          publishOptions,
          subjectType: options.subjectType,
        })
        : localWebPreviewUrl(insights, {
          host: options.host,
          claimCode: browserClaimSession?.code,
          publishOptions,
          subjectType: options.subjectType,
        });
      process.stdout.write('Opening web reveal preview in your browser. Create an anonymous share link there; GitHub claim is optional.\n');
      const opened = (options.open || openBrowser)(previewUrl);
      browserPreviewOpened = opened === true;
      if (!opened) process.stdout.write(`Browser did not open automatically. Open your reveal preview: ${previewUrl}\n`);
    }
    if (browserPreviewOpened && browserClaimSession?.code && !options.assumeYes) {
      const waitMs = Math.min(
        Number(options.authTimeoutMs) > 0 ? Number(options.authTimeoutMs) : DEFAULT_BROWSER_CLAIM_WAIT_MS,
        DEFAULT_BROWSER_CLAIM_WAIT_MS,
      );
      process.stdout.write('Waiting for browser claim to finish if you choose GitHub. Anonymous share is already available in the browser.\n');
      try {
        const pollClaim = options.pollBrowserClaimSession || pollBrowserClaimSession;
        const session = await pollClaim({
          host: options.host,
          code: browserClaimSession.code,
          timeoutMs: waitMs,
        });
        if (session?.state === 'synced') {
          const claimed = browserClaimResult(session, { host: options.host });
          process.stdout.write(`${heading('vibestats profile claimed in browser').join('\n')}\n\n`);
          process.stdout.write(`Profile: ${claimed.profile_url}\n`);
          if (claimed.handle) process.stdout.write(`GitHub: @${claimed.handle}\n`);
          process.stdout.write(`Wrapped recap: ${claimed.recap_url}\n`);
          process.stdout.write(`Compare invite: ${claimed.compare_url}\n`);
          process.stdout.write(`Privacy proof: ${claimed.credential_url}\n`);
          process.stdout.write('Raw Claude Code /insights data stayed local. The browser published only derived metrics.\n');
          return { ...claimed, payload };
        }
        process.stdout.write('Browser claim not finished yet; offering terminal fallback.\n');
      } catch (err) {
        process.stdout.write(`Browser claim status check failed; offering terminal fallback. ${err.message}\n`);
      }
    }
    const publish = await confirmPublish({
      assumeYes: options.assumeYes,
      input: options.input || process.stdin,
      output: options.output || process.stdout,
      stdout: process.stdout,
      host: options.host,
    });
    if (!publish) return { published: false, payload };
    process.stdout.write('Publishing the derived profile now. Raw Claude Code /insights data stays local.\n');
  } else {
    process.stdout.write(`Revealed: ${label}${score ? ` (${score}% ${ARCHETYPE_LABELS[payload.archetype] || payload.archetype})` : ''}.\n`);
    process.stdout.write('Raw Claude Code /insights data stayed local. Publishing only derived metrics.\n');
  }

  let host = normalizeHost(options.host || DEFAULT_HOST);
  let token = options.token || '';
  if (!token) {
    const requestToken = options.requestToken || (options.authMode === 'device' ? requestDeviceSyncToken : requestSyncToken);
    const auth = await requestToken({
      host,
      openBrowser: options.openBrowser !== false,
      timeoutMs: options.authTimeoutMs,
    });
    token = auth.token;
    if (auth.host) host = normalizeHost(auth.host);
    if (auth.handle) process.stdout.write(`Authorized CLI sync as @${auth.handle}.\n`);
  }

  const syncPayload = options.claimCode ? { ...payload, claim_code: options.claimCode } : payload;
  const res = await fetch(`${host}/api/sync`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'vibestats-cli',
    },
    body: JSON.stringify(syncPayload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Sync failed with HTTP ${res.status}`);

  const profileUrl = apiUrl(host, body.profile_url, '/');
  const profilePath = new URL(profileUrl).pathname;
  const compareUrl = apiUrl(host, body.compare_url, `/?compareArchetype=${encodeURIComponent(payload.archetype)}`);
  const recapUrl = apiUrl(host, body.recap_url, `${profilePath}/recap`);
  const credentialUrl = apiUrl(host, body.credential_url, `${profilePath}/credential.json`);
  const privacyUrl = apiUrl(host, body.privacy_url, '/settings#privacy-settings');
  const matchSettingsUrl = apiUrl(host, body.match_settings_url, '/settings#match-settings');
  const leaderboardUrl = apiUrl(host, body.leaderboard_url, `/leaderboard/${encodeURIComponent(payload.archetype)}`);
  const matchUrl = apiUrl(host, body.match_url, `/match?goal=pair-coding&archetype=${encodeURIComponent(payload.archetype)}`);
  const digestUrl = apiUrl(host, body.weekly_digest_url, '/settings#weekly-digest-row');
  const handle = profileHandle(profileUrl) || 'me';
  const shareText = cliShareText({ label: payload.raw_meta.signature || payload.archetype, compareUrl });
  const xShare = cliXShareUrl({ label: payload.raw_meta.signature || payload.archetype, compareUrl });
  process.stdout.write(`${heading('vibestats profile claimed').join('\n')}\n\n`);
  process.stdout.write('Profile\n');
  process.stdout.write(`  Claimed: ${payload.raw_meta.signature || payload.archetype}\n`);
  process.stdout.write(`  Profile: ${profileUrl}\n`);
  process.stdout.write('  Minted GitHub-claimed, derived-only profile. Raw /insights stayed local.\n');
  if (body.claim_session?.state === 'synced') {
    process.stdout.write(`  Updated SSH claim session for @${body.claim_session.gh_handle || handle}.\n`);
  }
  process.stdout.write(`  Wrapped recap: ${recapUrl}\n`);
  if (options.openBrowser !== false) {
    process.stdout.write(`  Opening wrapped recap: ${recapUrl}\n`);
    const opened = (options.open || openBrowser)(recapUrl);
    if (!opened) process.stdout.write(`  Browser did not open automatically. Open your wrapped recap: ${recapUrl}\n`);
  }
  process.stdout.write(`  Privacy proof: ${credentialUrl}\n`);

  process.stdout.write('\nShare\n');
  process.stdout.write(`  Compare invite: ${compareUrl}\n`);
  process.stdout.write(`  Copy/paste: ${shareText}\n`);
  process.stdout.write(`  Share on X: ${xShare}\n`);
  process.stdout.write(`  Full launch kit: ${localHelperCommand(`share --handle ${handle}`, { host })}\n`);

  process.stdout.write('\nNext\n');
  process.stdout.write(`  Public discovery: ${privacyUrl}\n`);
  process.stdout.write(`  Match intent: ${matchSettingsUrl}\n`);
  process.stdout.write(`  Weekly board: ${leaderboardUrl}\n`);
  process.stdout.write(`  Matchmaker: ${matchUrl}\n`);
  process.stdout.write(`  Diagnose missing complement: ${localHelperCommand('need', { host })}\n`);
  process.stdout.write(`  Install /vibestats for future reveals: ${localHelperCommand('install-claude-command', { host })}\n`);
  process.stdout.write(`  Weekly digest: ${digestUrl}\n`);
  return body;
}

export async function main() {
  const { command, options } = parseArgs(process.argv);
  if (command === 'help' || command === '--help' || command === '-h') {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  if (['install-claude-command', 'install-command', 'install-claude'].includes(command)) {
    await installClaudeCommand(options);
    return;
  }
  if (['status', 'doctor', 'check'].includes(command)) {
    await printOnboardingStatus(options);
    return;
  }
  if (command === 'share') {
    await printProfileShareKit(options);
    return;
  }
  if (command === 'intent') {
    await setMatchIntent(options);
    return;
  }
  if (command === 'need') {
    await runComplementNeed(options);
    return;
  }
  if (!isSyncCommand(command)) throw new Error(`Unknown command: ${command}`);
  await sync(options);
}

export function isDirectRun(entry = process.argv[1]) {
  if (!entry) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(entry);
  } catch {
    return import.meta.url === pathToFileURL(entry).href;
  }
}

if (isDirectRun()) {
  main().catch((err) => {
    process.stderr.write(`${cliErrorMessage(err)}\n`);
    process.stderr.write(`\n${usage()}\n`);
    process.exitCode = 1;
  });
}
