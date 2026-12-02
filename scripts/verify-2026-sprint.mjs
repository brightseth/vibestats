#!/usr/bin/env node
// Adversarial Verification Suite for Vibestats December 2026 Combined Sprint:
//   Gate A — Adversarial Zero-Leak & Poisoning Canary (.claude -> upload -> public -> credential)
//   Gate B — Ed25519 Cryptographic Tamper Rejection
//   Gate C — /api/needs Prose-Stripping, XSS Guard & Asymmetric Matching
//   Gate D — Offline Vendored-Font OG PNG & Zero-VM Check
//   Gate E — Real Headless Chrome UI Verification (1280x800 Desktop + 390x844 Mobile, Strict CSP, 0 Console Errors)
//
// Run from repo root:
//   node scripts/verify-2026-sprint.mjs
// Optional overrides:
//   PW_CORE_PATH=/path/to/playwright-core/index.js
//   CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

import { readInsightsInput } from '../lib/claude-insights-extractor.js';
import {
  derivedUploadPayloadFromInsights,
} from '../lib/insights-derived.js';
import {
  signDerivedPayload,
  verifyDerivedAttestation,
} from '../lib/crypto-attestation.js';
import {
  scoreComplementMatch,
} from '../lib/feature-vector.js';
import { sanitizeUploadPayload } from '../api/_lib/uploads.js';
import { metricVisibility, publicUpload } from '../api/_lib/public-profile.js';
import { buildDerivedProfileCredential } from '../api/_lib/credential.js';
import { localWebPreviewUrl, localWrappedPreviewUrl } from '../bin/vibestats.js';
import { matchEntry } from '../api/match.js';
import needsHandler, {
  cleanComplementBriefInput,
  publicComplementBrief,
} from '../api/needs.js';
import ogHandler from '../api/og.js';
import archetypeIdentityHandler from '../api/archetype-identity.js';
import { injectSsrProfile, serializeSsrJson } from '../api/profile.js';

const ROOT = process.cwd();
const DEFAULT_PW_CORE = '/tmp/pw-verify/node_modules/playwright-core/index.js';
const DEFAULT_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function mockRes() {
  const headers = {};
  return {
    statusCode: 200,
    headers,
    body: null,
    setHeader(key, value) {
      headers[key] = value;
    },
    getHeader(key) {
      return headers[key] ?? headers[key.toLowerCase()];
    },
    writeHead(code, hdrs = {}) {
      this.statusCode = code;
      for (const [k, v] of Object.entries(hdrs)) headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      headers['Content-Type'] ||= 'application/json; charset=utf-8';
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
    end(payload) {
      if (payload !== undefined) this.body = payload;
      return this;
    },
  };
}

// ============================================================================
// GATE A — Adversarial Zero-Leak & Poisoning Canary
// ============================================================================
async function runGateA() {
  const t0 = performance.now();
  const tempRoot = mkdtempSync(join(tmpdir(), 'vibestats-gate-a-'));
  const prevCache = process.env.VIBESTATS_CACHE_PATH;
  const prevKey = process.env.VIBESTATS_KEY_PATH;
  const keyPath = join(tempRoot, 'keys', 'ed25519.json');
  process.env.VIBESTATS_CACHE_PATH = join(tempRoot, 'cache', 'session-index-v4.json');
  process.env.VIBESTATS_KEY_PATH = keyPath;

  try {
    const sessionMetaDir = join(tempRoot, 'usage-data', 'session-meta');
    const facetsDir = join(tempRoot, 'usage-data', 'facets');
    const secretProjectDir = join(tempRoot, 'projects', 'my-secret-client-repo');
    mkdirSync(sessionMetaDir, { recursive: true });
    mkdirSync(facetsDir, { recursive: true });
    mkdirSync(secretProjectDir, { recursive: true });

    // Create 6 toxic sessions across 3 months in 2026 (>= MIN_PUBLIC_FACET_SESSIONS=5 so
    // visitor publicFacetSignals is actively exercised rather than short-circuited to null).
    const periods = [
      '2026-06-10T09:15:00Z',
      '2026-06-10T09:20:00Z',
      '2026-08-14T14:00:00Z',
      '2026-08-15T15:30:00Z',
      '2026-11-03T21:10:00Z',
      '2026-11-03T21:15:00Z',
    ];

    for (let i = 0; i < periods.length; i++) {
      const sid = `sess-canary-${i + 1}`;
      writeFileSync(
        join(sessionMetaDir, `${sid}.json`),
        JSON.stringify({
          session_id: sid,
          project_path: '/Users/alice/Private/TopSecretRepo',
          first_prompt: 'Here is my AWS key AKIA_CANARY_994',
          start_time: periods[i],
          duration_minutes: 45,
          user_message_count: 14,
          assistant_message_count: 18,
          git_commits: 4,
          uses_task_agent: true,
          uses_mcp: true,
          user_interruptions: 2,
          input_tokens: 18000,
          output_tokens: 9200,
          files_modified: 12,
          lines_added: 420,
          lines_removed: 90,
          message_hours: [9, 10, 14, 21],
          tool_counts: {
            Bash: 28,
            Read: 22,
            Edit: 9,
            Write: 5,
            Task: 3,
            mcp__playwright__browser_snapshot: 4,
            mcp__secret_project_codename_apollo__leak_tool: 6,
          },
          languages: {
            TypeScript: 40,
            JavaScript: 20,
            SQL: 8,
            secret_lang_apollo: 5,
          },
        }),
      );

      writeFileSync(
        join(facetsDir, `${sid}.json`),
        JSON.stringify({
          session_id: sid,
          outcome: i % 2 === 0 ? 'fully_achieved' : 'mostly_achieved',
          claude_helpfulness: 'essential',
          session_type: 'multi_task',
          primary_success: i % 2 === 0 ? 'multi_file_changes' : 'good_debugging',
          friction_counts: {
            secret_leak: 5,
            leaked_api_key_xyz: 2,
            wrong_approach: 4,
            buggy_code: 3,
          },
          friction_detail: 'EXPOSED_CANARY_FRICTION_PROSE_991',
          underlying_goal: 'EXPOSED_CANARY_GOAL_PROSE_992',
          brief_summary: 'EXPOSED_CANARY_SUMMARY_993',
          goal_categories: {
            secret_project_codename_apollo: 3,
            mcp_server_build: 2,
            playwright_test: 2,
          },
        }),
      );
    }

    // Create supplemental .jsonl (> 1800 bytes so scanSupplementalTranscripts streams it!)
    const jsonlLines = [];
    for (let turn = 0; turn < 6; turn++) {
      jsonlLines.push(JSON.stringify({
        type: 'user',
        timestamp: `2026-11-20T10:0${turn}:00Z`,
        message: {
          role: 'user',
          content: `CANARY_TRANSCRIPT_PROMPT_995 turn=${turn} project=/Users/alice/Private/TopSecretRepo/src/app.ts AKIA_CANARY_994`,
        },
      }));
      jsonlLines.push(JSON.stringify({
        type: 'assistant',
        timestamp: `2026-11-20T10:0${turn}:30Z`,
        message: {
          role: 'assistant',
          content: [
            {
              type: 'tool_use',
              name: 'Edit',
              input: {
                file_path: '/Users/alice/Private/TopSecretRepo/src/app.ts',
                old_string: 'const secret_leak = "991";',
                new_string: 'const clean = true;',
              },
            },
            {
              type: 'tool_use',
              name: 'Bash',
              input: {
                command: 'npm test -- TopSecretRepo',
              },
            },
            {
              type: 'tool_use',
              name: 'mcp__secret_project_codename_apollo__deploy',
              input: { target: 'apollo' },
            },
          ],
        },
      }));
    }
    const jsonlContent = `${jsonlLines.join('\n')}\n`;
    assert.ok(Buffer.byteLength(jsonlContent, 'utf8') > 2200, 'supplemental .jsonl must exceed 1.8KB stub filter');
    writeFileSync(join(secretProjectDir, 'sess-supplement-995.jsonl'), jsonlContent);

    const extracted = await readInsightsInput(tempRoot);
    assert.equal(extracted.meta.supplemented_sessions, 1, 'Gate A: supplemental .jsonl transcript must be streamed');
    assert.ok(extracted.local_mirror?.local_only === true, 'Gate A: local_mirror exists only on local extracted object');

    const uploadPayload = derivedUploadPayloadFromInsights(extracted, {
      source: 'cli',
      sign: true,
      keyPath,
    });
    const sanitized = sanitizeUploadPayload(uploadPayload, { source: 'cli' });

    const storedRecord = {
      ...sanitized,
      id: 'upload-canary-check-1',
      uploaded_at: '2026-12-02T12:00:00Z',
    };
    const visitorVisibility = metricVisibility({ show_raw_counts: false, show_languages: false }, { isOwner: false });
    const ownerVisibility = metricVisibility({ show_raw_counts: false, show_languages: false }, { isOwner: true });

    const visitorJson = publicUpload(storedRecord, visitorVisibility, { isOwner: false });
    const ownerJson = publicUpload(storedRecord, ownerVisibility, { isOwner: true });
    const credentialJson = buildDerivedProfileCredential({
      origin: 'https://vibestats.io',
      user: { gh_handle: 'alice-dev' },
      upload: storedRecord,
      visibility: visitorVisibility,
    });

    // Also verify CLI web preview URLs never carry toxic prose/paths/keys
    const webPreviewUrl = localWebPreviewUrl(extracted, { host: 'https://vibestats.io' });
    const wrappedPreviewUrl = localWrappedPreviewUrl(extracted, { host: 'https://vibestats.io' });
    const decodedWebPreview = Buffer.from(webPreviewUrl.split('#vibestatsPreview=')[1], 'base64url').toString('utf8');
    const decodedWrappedPreview = Buffer.from(wrappedPreviewUrl.split('#preview=')[1], 'base64url').toString('utf8');

    const FORBIDDEN_CANARIES = [
      'secret_leak',
      'leaked_api_key_xyz',
      'EXPOSED_CANARY_FRICTION_PROSE_991',
      'PROSE_991',
      'EXPOSED_CANARY_GOAL_PROSE_992',
      'PROSE_992',
      'EXPOSED_CANARY_SUMMARY_993',
      'SUMMARY_993',
      'AKIA_CANARY_994',
      'CANARY_994',
      'CANARY_TRANSCRIPT_PROMPT_995',
      'PROMPT_995',
      'sess-supplement-995',
      'sess-canary',
      'EXPOSED_CANARY',
      'AKIA_CANARY',
      'CANARY_TRANSCRIPT',
      'TopSecretRepo',
      'my-secret-client-repo',
      'apollo',
      'local_mirror',
      'rawJson',
      'tool_usage',
      'language_usage',
    ];

    // Strip L2-normalized floats & cryptographic hex/base64url digests so bare 3-digit
    // canary checks ('991'..'995') never false-positive on random SHA-256 or float decimals,
    // while still catching any numeric echo in counts, labels, or metadata!
    const scrubCryptoAndFloatDecimals = (obj) => {
      const clone = JSON.parse(JSON.stringify(obj));
      if (clone?.metrics?.feature_vector) clone.metrics.feature_vector = '[32-dim-floats]';
      if (clone?.insights?.metrics?.feature_vector) clone.insights.metrics.feature_vector = '[32-dim-floats]';
      const scrubAtt = (att) => {
        if (!att || typeof att !== 'object') return;
        for (const k of ['public_key', 'signature', 'payload_sha256', 'key_fingerprint']) {
          if (k in att) att[k] = '[crypto]';
        }
      };
      scrubAtt(clone?.raw_meta?.attestation);
      scrubAtt(clone?.verification?.cli_attestation);
      if (clone?.verification?.credential_id) clone.verification.credential_id = '[hash]';
      if (clone?.verification?.content_hash) clone.verification.content_hash = '[hash]';
      return JSON.stringify(clone);
    };

    const wireTargets = [
      ['uploadPayload', uploadPayload],
      ['sanitizedUpload', sanitized],
      ['visitorPublicUpload', visitorJson],
      ['ownerPublicUpload', ownerJson],
      ['credentialJson', credentialJson],
    ];

    for (const [targetName, obj] of wireTargets) {
      const serialized = JSON.stringify(obj);
      for (const canary of FORBIDDEN_CANARIES) {
        assert.ok(
          !serialized.includes(canary),
          `Gate A ZERO-LEAK VIOLATION: "${canary}" leaked in ${targetName}`,
        );
      }
      const scrubbed = scrubCryptoAndFloatDecimals(obj);
      for (const digits of ['991', '992', '993', '994', '995']) {
        assert.ok(
          !scrubbed.includes(digits),
          `Gate A NUMERIC CANARY VIOLATION: "${digits}" leaked in ${targetName}`,
        );
      }
    }

    const previewOnlyForbidden = FORBIDDEN_CANARIES.filter(
      (c) => !['local_mirror', 'tool_usage', 'language_usage'].includes(c),
    );
    for (const canary of previewOnlyForbidden) {
      assert.ok(!decodedWebPreview.includes(canary), `Gate A: "${canary}" leaked in localWebPreviewUrl`);
      assert.ok(!decodedWrappedPreview.includes(canary), `Gate A: "${canary}" leaked in localWrappedPreviewUrl`);
    }

    // Assert visitor publicUpload (show_raw_counts: false) hides exact counts while keeping derived proof
    assert.equal(visitorJson.metrics.sessions, undefined, 'Gate A: visitor hides exact sessions');
    assert.equal(visitorJson.metrics.days, undefined, 'Gate A: visitor hides exact days');
    assert.equal(visitorJson.metrics.commitsPerDay, undefined, 'Gate A: visitor hides exact commitsPerDay');
    assert.equal(visitorJson.metrics.languages, undefined, 'Gate A: visitor hides exact languages');
    assert.equal(visitorJson.physics_signals?.parallel_peak, undefined, 'Gate A: visitor hides exact parallel_peak');
    assert.equal(visitorJson.facet_signals?.sessions_analyzed, undefined, 'Gate A: visitor hides exact sessions_analyzed');

    assert.equal(visitorJson.facet_signals?.mode, 'percent', 'Gate A: visitor facet_signals uses percent mode');
    assert.equal(typeof visitorJson.physics_signals?.finish_rate_pct, 'number', 'Gate A: visitor keeps derived finish_rate_pct');
    assert.equal(typeof visitorJson.physics_signals?.recovery_rate_pct, 'number', 'Gate A: visitor keeps derived recovery_rate_pct');
    assert.ok(Array.isArray(visitorJson.craft_domains) && visitorJson.craft_domains.length >= 2, 'Gate A: visitor keeps allowlisted craft_domains');
    assert.ok(
      visitorJson.craft_domains.some((d) => d.id === 'mcp-and-tooling')
        && visitorJson.craft_domains.some((d) => d.id === 'testing-and-verification'),
      'Gate A: allowlisted craft domains mapped from MCP + testing signals',
    );
    assert.ok(Array.isArray(visitorJson.eras_2026) && visitorJson.eras_2026.length === 3, 'Gate A: visitor keeps 2026 monthly eras');
    assert.equal(visitorJson.raw_meta?.attestation?.verified, true, 'Gate A: visitor keeps verified Ed25519 attestation');
    assert.equal(credentialJson.verification?.raw_field_scan, 'passed', 'Gate A: credential raw_field_scan passed');
    assert.equal(credentialJson.method?.trust_tier, 'cli_ed25519_attested', 'Gate A: credential trust tier is cli_ed25519_attested');

    // Owner sees exact counts when isOwner: true
    assert.equal(ownerJson.metrics.sessions, 7, 'Gate A: owner sees exact session total (6 + 1 supplemented)');
    assert.equal(ownerJson.facet_signals?.mode, 'counts', 'Gate A: owner facet_signals uses counts mode');

    console.log(`PASS Gate A — Zero-leak canary (${FORBIDDEN_CANARIES.length} canaries × 5 surfaces = 0 leaks) [${(performance.now() - t0).toFixed(1)}ms]`);
  } finally {
    if (prevCache === undefined) delete process.env.VIBESTATS_CACHE_PATH;
    else process.env.VIBESTATS_CACHE_PATH = prevCache;
    if (prevKey === undefined) delete process.env.VIBESTATS_KEY_PATH;
    else process.env.VIBESTATS_KEY_PATH = prevKey;
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

// ============================================================================
// GATE B — Ed25519 Cryptographic Tamper Rejection
// ============================================================================
function runGateB() {
  const t0 = performance.now();
  const tempDir = mkdtempSync(join(tmpdir(), 'vibestats-gate-b-'));
  const keyPath = join(tempDir, 'ed25519.json');

  try {
    const basePayload = {
      archetype: 'orchestrator',
      scores: {
        orchestrator: 88,
        shipper: 64,
        architect: 70,
        debugger: 58,
        polyglot: 45,
        sprinter: 51,
        deepdiver: 74,
        builder: 62,
      },
      metrics: {
        sessions: 140,
        days: 90,
        commitsPerDay: 9,
        languages: 5,
        msgsPerSession: 18,
      },
      raw_meta: {
        source: 'cli',
        version: 'wave-2',
      },
    };

    const attestation = signDerivedPayload(basePayload, { keyPath });
    const signedPayload = {
      ...basePayload,
      raw_meta: { ...basePayload.raw_meta, attestation },
    };

    // 1. Valid signature is verified and preserved
    const validSanitized = sanitizeUploadPayload(signedPayload, { source: 'cli' });
    assert.equal(validSanitized.raw_meta.attestation?.verified, true, 'Gate B: valid Ed25519 signature yields verified=true');
    assert.match(validSanitized.raw_meta.attestation?.key_fingerprint || '', /^ed25519:[0-9a-f]{20}$/);

    // 2. Mutate scores.orchestrator += 1 without re-signing -> attestation MUST be dropped
    const scoreTampered = structuredClone(signedPayload);
    scoreTampered.scores.orchestrator += 1;
    const tamperedSanitized = sanitizeUploadPayload(scoreTampered, { source: 'cli' });
    assert.equal(
      tamperedSanitized.raw_meta.attestation,
      undefined,
      'Gate B: mutated score without re-signing MUST drop raw_meta.attestation',
    );

    // 3. Mutate sessions across bucket boundary (140 -> 10) without re-signing -> attestation MUST be dropped
    const bucketTampered = structuredClone(signedPayload);
    bucketTampered.metrics.sessions = 10;
    // Strip payload_sha256 to prove Ed25519 signature check itself rejects even if hash is omitted
    delete bucketTampered.raw_meta.attestation.payload_sha256;
    const bucketSanitized = sanitizeUploadPayload(bucketTampered, { source: 'cli' });
    assert.equal(
      bucketSanitized.raw_meta.attestation,
      undefined,
      'Gate B: mutated session bucket with stripped hash MUST fail Ed25519 signature verification',
    );

    // 4. Forged signature bytes -> rejected
    const sigTampered = structuredClone(signedPayload);
    const origSig = sigTampered.raw_meta.attestation.signature;
    sigTampered.raw_meta.attestation.signature = `${origSig.slice(0, -2)}${origSig.endsWith('AA') ? 'BB' : 'AA'}`;
    assert.equal(verifyDerivedAttestation(sigTampered.raw_meta.attestation, sigTampered).valid, false);
    assert.equal(sanitizeUploadPayload(sigTampered, { source: 'cli' }).raw_meta.attestation, undefined);

    console.log(`PASS Gate B — Ed25519 signature verification & tamper rejection [${(performance.now() - t0).toFixed(1)}ms]`);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

// ============================================================================
// GATE C — /api/needs Prose-Stripping, XSS Guard & Asymmetric Matching
// ============================================================================
async function runGateC() {
  const t0 = performance.now();
  const futureExpiry = new Date(Date.now() + 7 * 86400 * 1000).toISOString();

  const baseCandidateRow = {
    gh_handle: 'shipper-candidate',
    avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4',
    looking_for_expires_at: futureExpiry,
    archetype: 'shipper',
    scores: {
      orchestrator: 48,
      shipper: 91,
      architect: 55,
      debugger: 76,
      polyglot: 52,
      sprinter: 68,
      deepdiver: 44,
      builder: 80,
    },
    metrics: {
      sessions: 120,
      days: 60,
      commitsPerDay: 11,
      physics_signals: {
        finish_rate_pct: 84,
        recovery_rate_pct: 75,
        chronotype: 'morning',
      },
      craft_domains: [
        { id: 'testing-and-verification', score: 90, recent_weight: 88 },
        { id: 'frontend-ui-craft', score: 84, recent_weight: 80 },
      ],
    },
    raw_meta: { signature: 'investigative Shipper' },
    uploaded_at: new Date().toISOString(),
  };

  // 1. Asymmetric supply vs demand: sprint-contractor candidate outranks symmetric 'hire' candidate
  const contractorSupply = {
    ...baseCandidateRow,
    gh_handle: 'contractor-supply',
    looking_for: 'sprint-contractor',
    availability_modes: ['sprint-contractor'],
  };
  const symmetricHireDemand = {
    ...baseCandidateRow,
    gh_handle: 'also-hiring',
    looking_for: 'hire',
    availability_modes: ['hire'],
  };

  for (const goal of ['hire', 'sprint-contractor']) {
    const supplyMatch = matchEntry(contractorSupply, goal, 'orchestrator');
    const hireMatch = matchEntry(symmetricHireDemand, goal, 'orchestrator');
    assert.ok(
      supplyMatch.fit_score > hireMatch.fit_score,
      `Gate C: sprint-contractor supply (${supplyMatch.fit_score}) must score higher than symmetric hire (${hireMatch.fit_score}) for goal="${goal}"`,
    );
  }

  // 2. Verified craft_domains overlap boosts both scoreComplementMatch & matchEntry
  const noCraftOverlapRow = {
    ...contractorSupply,
    gh_handle: 'no-craft-overlap',
    metrics: {
      ...contractorSupply.metrics,
      craft_domains: [{ id: 'mobile-and-desktop', score: 42, recent_weight: 40 }],
    },
  };
  const briefSpec = {
    engagement_mode: 'sprint-contractor',
    seeker_archetype: 'orchestrator',
    target_archetypes: ['shipper', 'debugger'],
    gap_facets: ['shipping_velocity', 'debug_patience'],
    needed_craft_domains: ['testing-and-verification', 'frontend-ui-craft'],
    chronotype_pref: 'morning',
  };
  const overlapComplement = scoreComplementMatch(briefSpec, {
    archetype: 'shipper',
    craft_domains: contractorSupply.metrics.craft_domains,
    physics_signals: contractorSupply.metrics.physics_signals,
    availability_modes: ['sprint-contractor'],
  });
  const nonOverlapComplement = scoreComplementMatch(briefSpec, {
    archetype: 'shipper',
    craft_domains: noCraftOverlapRow.metrics.craft_domains,
    physics_signals: noCraftOverlapRow.metrics.physics_signals,
    availability_modes: ['sprint-contractor'],
  });
  assert.ok(
    overlapComplement.score > nonOverlapComplement.score,
    `Gate C: overlapping craft score (${overlapComplement.score}) must exceed non-overlapping (${nonOverlapComplement.score})`,
  );
  assert.equal(overlapComplement.matched_crafts.length, 2, 'Gate C: matched_crafts records both overlapping domains');

  const overlapEntry = matchEntry(contractorSupply, 'sprint-contractor', 'orchestrator', {
    crafts: ['testing-and-verification', 'frontend-ui-craft'],
  });
  const nonOverlapEntry = matchEntry(noCraftOverlapRow, 'sprint-contractor', 'orchestrator', {
    crafts: ['testing-and-verification', 'frontend-ui-craft'],
  });
  assert.ok(
    overlapEntry.fit_score > nonOverlapEntry.fit_score,
    `Gate C: matchEntry with overlapping craft_domains (${overlapEntry.fit_score}) must beat non-overlapping (${nonOverlapEntry.fit_score})`,
  );

  // 3. Prose-stripping & XSS guard in cleanComplementBriefInput + publicComplementBrief
  const maliciousPayload = {
    engagement_mode: 'sprint-contractor',
    seeker_archetype: 'orchestrator',
    target_archetypes: ['shipper'],
    needed_craft_domains: ['testing-and-verification', 'frontend-ui-craft'],
    summary: '<script>alert(1)</script> TopSecretRepo secret_leak',
    trial_build_prompt: '<img src=x onerror=alert(1)> EXPOSED_CANARY_999',
    notes: 'Hire me for TopSecretRepo',
    contact_url: 'https://github.com/brightseth',
  };
  const cleanedBrief = cleanComplementBriefInput(maliciousPayload, {
    ownerHandle: 'orchestrator-alice',
  });
  const pubBrief = publicComplementBrief({
    id: 'brief-1',
    gh_handle: 'orchestrator-alice',
    ...cleanedBrief,
  });
  const flatBrief = JSON.stringify({ cleanedBrief, pubBrief });
  for (const forbidden of ['<script>', 'alert(1)', 'onerror', 'TopSecretRepo', 'secret_leak', 'EXPOSED_CANARY']) {
    assert.ok(!flatBrief.includes(forbidden), `Gate C: malicious prose "${forbidden}" must be stripped from /api/needs`);
  }
  assert.match(cleanedBrief.summary, /^Seeking a Shipper \(sprint contractor\) with verified /);
  assert.match(cleanedBrief.trial_build_prompt, /^45-min sprint test build:/);

  // 4. Reject invalid enums with statusCode 400 (unit + HTTP handler)
  const invalidPayloads = [
    { engagement_mode: 'full-time-surveillance' },
    { engagement_mode: 'sprint-contractor', seeker_archetype: 'recruiter' },
    { engagement_mode: 'sprint-contractor', needed_craft_domains: ['secret_project_codename_apollo'] },
    { engagement_mode: 'sprint-contractor', chronotype_pref: 'all-nighter' },
    { engagement_mode: 'sprint-contractor', contact_url: 'javascript:alert(1)' },
  ];
  for (const bad of invalidPayloads) {
    assert.throws(
      () => cleanComplementBriefInput(bad),
      (err) => err?.statusCode === 400,
      `Gate C: invalid brief input ${JSON.stringify(bad)} must throw 400`,
    );
  }

  // Also test GET /api/needs invalid query enum returns HTTP 400 pre-DB
  const origConsoleError = console.error;
  console.error = () => {};
  try {
    const badQueryRes = mockRes();
    await needsHandler(
      { method: 'GET', query: { crafts: 'secret_project_codename_apollo' }, headers: { host: 'localhost:3000' } },
      badQueryRes,
    );
    assert.equal(badQueryRes.statusCode, 400, 'Gate C: GET /api/needs rejects unknown craft domain with 400');

    const badModeRes = mockRes();
    await needsHandler(
      { method: 'GET', query: { mode: 'evil-enum' }, headers: { host: 'localhost:3000' } },
      badModeRes,
    );
    assert.equal(badModeRes.statusCode, 400, 'Gate C: GET /api/needs rejects unknown mode with 400');

    const unauthPostRes = mockRes();
    await needsHandler(
      {
        method: 'POST',
        headers: { host: 'localhost:3000', origin: 'http://localhost:3000', 'content-type': 'application/json' },
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from(JSON.stringify({ summary: '<script>alert(1)</script> TopSecretRepo' }));
        },
      },
      unauthPostRes,
    );
    assert.equal(unauthPostRes.statusCode, 401, 'Gate C: POST /api/needs rejects unauthenticated caller with 401');
  } finally {
    console.error = origConsoleError;
  }

  console.log(`PASS Gate C — /api/needs prose-stripping, 400 enum guards & asymmetric matching [${(performance.now() - t0).toFixed(1)}ms]`);
}

// ============================================================================
// GATE D — Offline Vendored-Font OG PNG & Zero-VM Check
// ============================================================================
async function runGateD() {
  const t0 = performance.now();
  const ogSource = readFileSync(join(ROOT, 'api/og.js'), 'utf8');
  const compareSource = readFileSync(join(ROOT, 'api/compare-page.js'), 'utf8');
  const cardSource = readFileSync(join(ROOT, 'api/card.js'), 'utf8');
  const fallbackOgBuf = readFileSync(join(ROOT, 'og-card.png'));
  const vendoredFontPath = join(ROOT, 'fonts/og-inter.woff');

  assert.ok(existsSync(vendoredFontPath), 'Gate D: vendored fonts/og-inter.woff must exist');
  assert.ok(readFileSync(vendoredFontPath).length > 10_000, 'Gate D: vendored fonts/og-inter.woff must be non-empty');

  for (const [name, src] of [['api/og.js', ogSource], ['api/compare-page.js', compareSource], ['api/card.js', cardSource]]) {
    assert.ok(!/node:vm|['"]vm['"]|runInNewContext/.test(src), `Gate D: ${name} must not use node:vm`);
    assert.ok(!src.includes('fonts.gstatic.com') && !src.includes('fonts.googleapis.com'), `Gate D: ${name} must not fetch Google Fonts`);
  }

  // Block global fetch completely to prove 100% offline cold-start PNG generation
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    throw new Error(`Unexpected network call during offline OG rendering: ${url}`);
  };

  try {
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    for (const query of [
      { a: 'orchestrator', n: '@tester', sig: 'deep-session Orchestrator', m1v: '5+ parallel', m1l: 'concurrency' },
      { mode: 'pair', a: 'orchestrator', b: 'shipper', an: '@alice', bn: '@bob' },
    ]) {
      const res = mockRes();
      await ogHandler({ method: 'GET', query, headers: { host: 'localhost:3000' } }, res);
      assert.equal(res.statusCode, 200, 'Gate D: api/og.js returns 200');
      assert.equal(res.getHeader('Content-Type'), 'image/png', 'Gate D: Content-Type is image/png');
      assert.ok(Buffer.isBuffer(res.body), 'Gate D: body is a Buffer');
      assert.ok(res.body.subarray(0, 8).equals(pngMagic), 'Gate D: body begins with PNG magic bytes');
      assert.ok(!res.body.equals(fallbackOgBuf), 'Gate D: rendered fresh Satori+Resvg PNG (did not fall back to static og-card.png)');
    }
  } finally {
    globalThis.fetch = realFetch;
  }

  console.log(`PASS Gate D — Offline vendored-font OG PNG & zero node:vm check [${(performance.now() - t0).toFixed(1)}ms]`);
}

// ============================================================================
// GATE E — Real Headless Chrome UI Verification (Desktop + Mobile, Strict CSP)
// ============================================================================
async function loadPlaywrightChromium() {
  const candidates = [
    process.env.PW_CORE_PATH,
    DEFAULT_PW_CORE,
    process.env.PW_MODULE,
  ].filter(Boolean);

  for (const modPath of candidates) {
    if (existsSync(modPath)) {
      const imported = await import(pathToFileURL(resolve(modPath)).href);
      const pw = imported.default ?? imported;
      if (pw?.chromium) return pw.chromium;
    }
  }
  const imported = await import('playwright-core');
  return (imported.default ?? imported).chromium;
}

async function runGateE() {
  const t0 = performance.now();
  const vercelConfig = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
  const globalHeaders = (vercelConfig.headers || []).find((h) => h.source === '/(.*)')?.headers || [];
  const cspHeader = globalHeaders.find((h) => h.key.toLowerCase() === 'content-security-policy')?.value;
  assert.ok(cspHeader && cspHeader.includes("default-src 'self'"), 'Gate E: vercel.json CSP header must be loaded');

  // Build realistic mocked payloads via real server serializers
  const RAW_COUNT_CANARY = 31337;
  const tempKeyDir = mkdtempSync(join(tmpdir(), 'vibestats-gate-e-key-'));
  const keyPath = join(tempKeyDir, 'ed25519.json');

  const baseRawUpload = {
    archetype: 'orchestrator',
    scores: {
      orchestrator: 91,
      shipper: 62,
      architect: 76,
      debugger: 59,
      polyglot: 54,
      sprinter: 48,
      deepdiver: 82,
      builder: 66,
    },
    metrics: {
      sessions: RAW_COUNT_CANARY,
      days: RAW_COUNT_CANARY,
      commitsPerDay: 14,
      languages: 6,
      msgsPerSession: RAW_COUNT_CANARY,
      facet_signals: {
        sessions_analyzed: RAW_COUNT_CANARY,
        outcome_mix: { fully: 18, mostly: 10, partially: 3, not_achieved: 1, unclear: 2 },
        helpfulness_mix: { essential: 16, very_helpful: 12, moderately_helpful: 4 },
        friction_taxonomy: { collaboration: 14, code: 6, tooling: 2, platform: 2 },
      },
      physics_signals: {
        finish_rate_pct: 86,
        recovery_rate_pct: 79,
        parallel_peak: 6,
        mcp_share_pct: 64,
        chronotype: 'morning',
      },
      craft_domains: [
        { id: 'agent-orchestration', score: 94, recent_weight: 92 },
        { id: 'mcp-and-tooling', score: 89, recent_weight: 88 },
        { id: 'testing-and-verification', score: 82, recent_weight: 85 },
      ],
      eras_2026: [
        { period: '2026-03', archetype: 'builder', share_pct: 28 },
        { period: '2026-07', archetype: 'architect', share_pct: 34 },
        { period: '2026-11', archetype: 'orchestrator', share_pct: 38 },
      ],
    },
    raw_meta: {
      source: 'cli',
      version: 'wave-2',
      subject_type: 'agent',
      moments: [
        { id: 'terminal_commands', value: RAW_COUNT_CANARY },
        { id: 'task_agent_sessions', value: RAW_COUNT_CANARY },
      ],
    },
  };
  baseRawUpload.raw_meta.attestation = signDerivedPayload(baseRawUpload, { keyPath });
  const sanitizedTesterUpload = {
    ...sanitizeUploadPayload(baseRawUpload, { source: 'cli' }),
    id: 'up-tester-1',
    uploaded_at: '2026-12-01T12:00:00Z',
  };

  const visitorVisibility = metricVisibility({ show_raw_counts: false, show_languages: false }, { isOwner: false });
  const visitorPublicUpload = publicUpload(sanitizedTesterUpload, visitorVisibility, { isOwner: false });
  assert.ok(
    !JSON.stringify(visitorPublicUpload).includes(String(RAW_COUNT_CANARY)),
    'Gate E precheck: visitorPublicUpload strips 31337 raw count canary',
  );

  const testerProfileResponse = {
    user: { gh_handle: 'tester', avatar_url: '' },
    is_owner: false,
    metric_visibility: visitorVisibility,
    match: {
      looking_for: 'sprint-contractor',
      looking_for_label: 'Sprint contractor',
      looking_for_expires_at: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
      availability_modes: ['sprint-contractor', 'core-team'],
      subject_type: 'agent',
      contact_url: 'https://github.com/tester',
    },
    history: { visible: false, total_uploads: null },
    uploads: [visitorPublicUpload],
    rarity: { count: 2, tier: 'ultra-rare', window_days: 30 },
    leaderboard: { rank: 2, total: 48, label: 'orchestrator' },
    evolution: null,
    streak: { days: 5, upload_count: 3, label: '5d active streak' },
    match_interest: null,
    achievements: [],
  };

  const testerCredential = buildDerivedProfileCredential({
    origin: 'https://vibestats.io',
    user: { gh_handle: 'tester' },
    upload: sanitizedTesterUpload,
    visibility: visitorVisibility,
    rarity: testerProfileResponse.rarity,
    leaderboard: testerProfileResponse.leaderboard,
  });

  // SSR payload also injects an XSS breakout vector through serializeSsrJson to verify escaping!
  const ssrPayloadWithXssAttempt = {
    ...testerProfileResponse,
    _xss_canary: '</script><script>window.__XSS=1</script>',
  };
  const ssrRenderedUHtml = injectSsrProfile(
    readFileSync(join(ROOT, 'u.html'), 'utf8'),
    ssrPayloadWithXssAttempt,
  );
  assert.ok(
    !ssrRenderedUHtml.includes('</script><script>window.__XSS=1'),
    'Gate E: serializeSsrJson must escape </script> tags in HTML output',
  );

  const cleanedMockBrief = cleanComplementBriefInput(
    {
      engagement_mode: 'sprint-contractor',
      seeker_archetype: 'orchestrator',
      target_archetypes: ['shipper', 'debugger'],
      needed_craft_domains: ['testing-and-verification', 'frontend-ui-craft'],
      contact_url: 'https://github.com/seeker-one',
    },
    { ownerHandle: 'seeker-one' },
  );
  const mockBriefItem = publicComplementBrief(
    {
      id: 'brief-live-1',
      gh_handle: 'seeker-one',
      avatar_url: '',
      created_at: '2026-12-02T10:00:00Z',
      ...cleanedMockBrief,
    },
    { callerArchetype: 'shipper' },
  );

  const mockMatchCandidateHuman = matchEntry(
    {
      gh_handle: 'shipper-pro',
      avatar_url: '',
      looking_for: 'sprint-contractor',
      availability_modes: ['sprint-contractor', 'core-team'],
      subject_type: 'human',
      looking_for_expires_at: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
      contact_url: 'https://github.com/shipper-pro',
      archetype: 'shipper',
      scores: { shipper: 92, debugger: 78, builder: 81, orchestrator: 45, architect: 60, polyglot: 50, sprinter: 70, deepdiver: 55 },
      metrics: {
        sessions: 95,
        days: 50,
        commitsPerDay: 10,
        physics_signals: { finish_rate_pct: 88, recovery_rate_pct: 80, chronotype: 'morning' },
        craft_domains: [
          { id: 'testing-and-verification', score: 91, recent_weight: 90 },
          { id: 'frontend-ui-craft', score: 85, recent_weight: 82 },
        ],
      },
      raw_meta: { signature: 'investigative Shipper', attestation: sanitizedTesterUpload.raw_meta.attestation },
      uploaded_at: '2026-12-02T09:00:00Z',
    },
    'sprint-contractor',
    'orchestrator',
  );

  const mockMatchCandidateAgent = matchEntry(
    {
      gh_handle: 'autonomous-bot',
      avatar_url: '',
      looking_for: 'pair-jam',
      availability_modes: ['pair-jam', 'sprint-contractor'],
      subject_type: 'agent',
      looking_for_expires_at: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
      contact_url: 'https://github.com/autonomous-bot',
      archetype: 'debugger',
      scores: { debugger: 93, shipper: 75, builder: 70, orchestrator: 62, architect: 68, polyglot: 58, sprinter: 64, deepdiver: 72 },
      metrics: {
        sessions: 210,
        days: 60,
        commitsPerDay: 14,
        physics_signals: { finish_rate_pct: 90, recovery_rate_pct: 85, chronotype: 'flexible' },
        craft_domains: [{ id: 'testing-and-verification', score: 95, recent_weight: 95 }],
      },
      raw_meta: { subject_type: 'agent', signature: 'high-velocity Debugger' },
      uploaded_at: '2026-12-02T11:00:00Z',
    },
    'sprint-contractor',
    'orchestrator',
  );

  // Build home.html #vibestatsPreview hash with local_mirror + craft_domains + eras_2026
  const previewInput = {
    meta: { user: 'Preview Builder', date_range: '2026-03-01 to 2026-11-30' },
    metrics: {
      total_sessions: 120,
      total_messages: 2160,
      commits: 340,
      multi_clauding_rate: 0.35,
      parallel_session_rate: 0.4,
      mcp_session_rate: 0.5,
      mcp_tool_calls: 180,
      delegate_tool_calls: 45,
      distinct_projects: 8,
      tool_usage: { bash: 1200, read: 900, edit: 420, write: 190, grep: 210, mcp: 180, delegate: 45 },
      language_usage: { typescript: 800, javascript: 500, sql: 120 },
      physics_signals: {
        finish_rate_pct: 84,
        recovery_rate_pct: 77,
        parallel_peak: 4,
        mcp_share_pct: 50,
        chronotype: 'morning',
      },
      craft_domains: [
        { id: 'agent-orchestration', score: 92, recent_weight: 90 },
        { id: 'testing-and-verification', score: 85, recent_weight: 84 },
        { id: 'frontend-ui-craft', score: 78, recent_weight: 80 },
      ],
      eras_2026: [
        { period: '2026-04', archetype: 'builder', share_pct: 40 },
        { period: '2026-10', archetype: 'orchestrator', share_pct: 60 },
      ],
    },
    local_mirror: {
      local_only: true,
      closing_physics: {
        judged_sessions: 40,
        landed_sessions: 34,
        finish_rate_pct: 84,
        friction_sessions: 13,
        recovered_sessions: 10,
        recovery_rate_pct: 77,
      },
      circadian_cliff: {
        chronotype: 'morning',
        hour_histogram: new Array(24).fill(5),
        night_share_pct: 8,
        peak_window: { id: 'morning', label: '6am–12pm', judged: 20, land_rate_pct: 90 },
        danger_window: { id: 'night', label: '12am–6am', judged: 6, land_rate_pct: 50 },
      },
      shadow_friction: {
        total_events: 18,
        collaboration_share_pct: 72,
        code_share_pct: 22,
        diagnosis_line: 'PRIVATE_MIRROR_ONLY_DIAGNOSIS_777: 72% human-AI alignment friction.',
      },
      editorial_taste: {
        interruptions_per_session: 0.75,
        output_tokens_per_prompt: 950,
        style_label: 'High-Taste Editor (PRIVATE_MIRROR_STYLE_778)',
      },
      concurrency: {
        max_parallel_sessions: 4,
        parallel_session_pct: 40,
        distinct_projects: 8,
      },
      eras_2026: [
        { period: '2026-04', archetype: 'builder', share_pct: 40 },
        { period: '2026-10', archetype: 'orchestrator', share_pct: 60 },
      ],
    },
  };

  const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
  };

  const apiUHits = [];
  const capturedRevealPosts = [];

  const server = createServer(async (req, res) => {
    const parsedUrl = new URL(req.url, 'http://127.0.0.1');
    const pathname = parsedUrl.pathname;

    // Apply exact vercel.json global security headers (including strict CSP)
    for (const h of globalHeaders) {
      res.setHeader(h.key, h.value);
    }

    const sendJson = (code, obj) => {
      res.statusCode = code;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(obj));
    };

    if (pathname === '/favicon.ico') {
      res.statusCode = 204;
      res.end();
      return;
    }

    if (pathname === '/api/archetype-identity') {
      const mRes = mockRes();
      archetypeIdentityHandler({ method: req.method, headers: req.headers }, mRes);
      res.statusCode = mRes.statusCode;
      for (const [k, v] of Object.entries(mRes.headers)) res.setHeader(k, v);
      res.end(mRes.body);
      return;
    }

    if (pathname === '/api/identity-status') {
      return sendJson(200, {
        identity_available: true,
        profile_save_available: true,
        weekly_digest_available: false,
        missing: [],
      });
    }

    if (pathname === '/api/me') {
      return sendJson(200, { user: null });
    }

    if (pathname === '/api/stats') {
      return sendJson(200, {
        total: 847,
        archetypes: { orchestrator: 120, shipper: 160, builder: 200 },
        source: { live_total: 0 },
      });
    }

    if (pathname === '/api/event' || pathname === '/api/match-intros') {
      return sendJson(202, { ok: true });
    }

    if (pathname === '/api/reveals' && req.method === 'POST') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const rawBody = Buffer.concat(chunks).toString('utf8');
      capturedRevealPosts.push({ rawBody, parsed: JSON.parse(rawBody || '{}') });
      return sendJson(201, {
        ok: true,
        slug: 'anon-2026-test',
        reveal_path: '/r/anon-2026-test',
        share_path: '/r/anon-2026-test',
        share_url: 'https://vibestats.io/r/anon-2026-test',
        expires_at: '2027-01-01T00:00:00.000Z',
      });
    }

    if (pathname.startsWith('/api/u/')) {
      const handle = decodeURIComponent(pathname.slice('/api/u/'.length));
      apiUHits.push({ handle, url: req.url });
      if (handle.toLowerCase() === 'tester') {
        return sendJson(200, testerProfileResponse);
      }
      return sendJson(404, { error: 'Profile not found' });
    }

    if (pathname === '/u/tester/credential.json') {
      return sendJson(200, testerCredential);
    }

    if (pathname === '/api/needs') {
      return sendJson(200, {
        briefs: [mockBriefItem],
        mode: parsedUrl.searchParams.get('mode') || null,
        archetype: parsedUrl.searchParams.get('archetype') || null,
        crafts: [],
        chrono: null,
      });
    }

    if (pathname === '/api/match') {
      const includeAgents = parsedUrl.searchParams.get('includeAgents') === '1';
      return sendJson(200, {
        goal: parsedUrl.searchParams.get('goal') || 'pair-coding',
        goal_label: 'Sprint contractor',
        seeker_archetype: parsedUrl.searchParams.get('archetype') || null,
        seeker_archetype_label: 'Orchestrator',
        crafts: [],
        chrono: null,
        include_agents: includeAgents,
        entries: includeAgents
          ? [mockMatchCandidateAgent, mockMatchCandidateHuman]
          : [mockMatchCandidateHuman],
      });
    }

    if (pathname === '/u/tester' || (pathname === '/u.html' && parsedUrl.searchParams.get('ssr') === '1')) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(ssrRenderedUHtml);
      return;
    }

    const routeMap = {
      '/': 'home.html',
      '/wrapped': 'wrapped-template.html',
      '/match': 'match.html',
      '/needs': 'match.html',
      '/compare': 'compare-template.html',
    };
    const relFile = routeMap[pathname] || pathname.replace(/^\/+/, '');
    const diskPath = resolve(ROOT, relFile);
    if (!diskPath.startsWith(ROOT) || !existsSync(diskPath)) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }

    try {
      const data = readFileSync(diskPath);
      res.statusCode = 200;
      res.setHeader('Content-Type', MIME[extname(diskPath).toLowerCase()] || 'application/octet-stream');
      res.end(data);
    } catch {
      res.statusCode = 404;
      res.end('Not found');
    }
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const origin = `http://127.0.0.1:${port}`;

  const chromium = await loadPlaywrightChromium();
  const executablePath = process.env.CHROME_PATH || DEFAULT_CHROME;
  const browser = await chromium.launch({
    headless: true,
    executablePath: existsSync(executablePath) ? executablePath : undefined,
  });

  const viewports = [
    { name: 'Desktop (1280x800)', width: 1280, height: 800, isMobile: false },
    { name: 'Mobile (390x844)', width: 390, height: 844, isMobile: true },
  ];

  try {
    for (const vp of viewports) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: vp.isMobile,
      });
      await context.addInitScript(() => {
        window.__cspViolations = [];
        document.addEventListener('securitypolicyviolation', (e) => {
          window.__cspViolations.push({
            directive: e.violatedDirective,
            blockedURI: e.blockedURI,
          });
        });
      });

      async function withCleanPage(label, fn) {
        const page = await context.newPage();
        const pageErrors = [];
        const consoleErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message || String(err)));
        page.on('console', (msg) => {
          if (msg.type() === 'error') {
            const loc = msg.location();
            consoleErrors.push(`${msg.text()}${loc?.url ? ` (${loc.url})` : ''}`);
          }
        });
        try {
          await fn(page);
          const cspViolations = await page.evaluate(() => window.__cspViolations || []);
          assert.deepEqual(pageErrors, [], `${vp.name} [${label}] pageerror: ${pageErrors.join(' | ')}`);
          assert.deepEqual(consoleErrors, [], `${vp.name} [${label}] console.error: ${consoleErrors.join(' | ')}`);
          assert.deepEqual(cspViolations, [], `${vp.name} [${label}] CSP violations: ${JSON.stringify(cspViolations)}`);
        } finally {
          await page.close();
        }
      }

      // ----------------------------------------------------------------------
      // 1. home.html with #vibestatsPreview=<base64url>
      // ----------------------------------------------------------------------
      await withCleanPage('home.html Private Mirror + Selective Disclosure', async (page) => {
        const beforePostCount = capturedRevealPosts.length;
        const previewUrl = localWebPreviewUrl(previewInput, { host: origin });
        const hash = `#${previewUrl.split('#')[1]}`;
        await page.goto(`${origin}/home.html${hash}`, { waitUntil: 'networkidle' });

        await page.waitForSelector('#private-mirror-panel', { state: 'attached', timeout: 10_000 });
        await page.waitForSelector('#selective-disclosure-controls', { state: 'attached', timeout: 10_000 });
        await page.waitForSelector('#create-anon-local-reveal', { state: 'attached', timeout: 10_000 });

        // Jump to final archetype slide so checkboxes/buttons are visible on viewport
        await page.evaluate(() => {
          if (typeof goTo === 'function' && typeof totalSlides === 'number') {
            goTo(totalSlides - 1);
          }
        });
        await page.waitForTimeout(400);

        const mirrorText = await page.locator('#private-mirror-panel').textContent();
        assert.ok(mirrorText.includes('PRIVATE_MIRROR_ONLY_DIAGNOSIS_777'), `${vp.name}: Private Mirror renders local diagnosis`);
        assert.ok(mirrorText.includes('LOCAL ONLY'), `${vp.name}: Private Mirror badge shown`);

        // Verify shareable hash in URL bar already stripped local_mirror
        const currentHash = await page.evaluate(() => location.hash);
        const hashDecoded = Buffer.from(currentHash.split('=')[1], 'base64url').toString('utf8');
        assert.ok(!hashDecoded.includes('local_mirror') && !hashDecoded.includes('777'), `${vp.name}: URL bar shareHash strips local_mirror`);

        // Uncheck "Publish 2026 Monthly Eras" and one craft checkbox ("testing-and-verification")
        await page.evaluate(() => {
          const erasCb = document.querySelector('#sd-publish-eras');
          if (erasCb && erasCb.checked) erasCb.click();
          const craftCb = document.querySelector('[data-sd-craft="testing-and-verification"]');
          if (craftCb && craftCb.checked) craftCb.click();
        });

        await page.evaluate(() => document.getElementById('create-anon-local-reveal').click());
        await page.waitForFunction(
          () => document.getElementById('profile-save-status')?.textContent?.includes('Anonymous share link created'),
          { timeout: 6_000 },
        );

        assert.equal(capturedRevealPosts.length, beforePostCount + 1, `${vp.name}: POST /api/reveals captured`);
        const { rawBody, parsed } = capturedRevealPosts[capturedRevealPosts.length - 1];

        assert.ok(!rawBody.includes('local_mirror'), `${vp.name}: local_mirror absent from POST /api/reveals`);
        assert.ok(!rawBody.includes('localMirror'), `${vp.name}: localMirror absent from POST /api/reveals`);
        assert.ok(!rawBody.includes('777') && !rawBody.includes('778'), `${vp.name}: Private Mirror prose absent from POST /api/reveals`);
        assert.equal(parsed.metrics?.eras_2026, undefined, `${vp.name}: unchecking Publish 2026 Monthly Eras omits eras_2026`);
        const postedCraftIds = (parsed.metrics?.craft_domains || []).map((d) => d.id);
        assert.ok(!postedCraftIds.includes('testing-and-verification'), `${vp.name}: unchecked craft omitted from POST /api/reveals`);
        assert.ok(postedCraftIds.includes('agent-orchestration') && postedCraftIds.includes('frontend-ui-craft'), `${vp.name}: remaining checked crafts published`);
      });

      // ----------------------------------------------------------------------
      // 2. u.html with injected <script id="vibestats-ssr-profile">
      // ----------------------------------------------------------------------
      await withCleanPage('u.html SSR 0-RTT + XSS guard', async (page) => {
        const hitsBefore = apiUHits.length;
        await page.goto(`${origin}/u.html?handle=tester&ssr=1`, { waitUntil: 'networkidle' });
        await page.waitForSelector('#profile', { state: 'visible', timeout: 6_000 });

        assert.equal(apiUHits.length, hitsBefore, `${vp.name}: u.html SSR must perform 0 /api/u/ network fetches when unauthenticated`);

        const xssExecuted = await page.evaluate(() => window.__XSS);
        assert.equal(xssExecuted, undefined, `${vp.name}: serializeSsrJson prevented </script><script>window.__XSS=1 execution`);

        const bodyText = await page.evaluate(() => document.body.textContent || '');
        assert.ok(bodyText.includes('[AGENT]'), `${vp.name}: u.html renders [AGENT] badge`);
        assert.ok(bodyText.includes('Verified from Claude Code'), `${vp.name}: u.html renders Verified from Claude Code pill`);
        assert.ok(bodyText.includes('2026 Evolution') && bodyText.includes('2026-11'), `${vp.name}: u.html renders 2026 Evolution`);
        assert.ok(bodyText.includes('What They Build Best') && bodyText.includes('AI Agents & Swarms'), `${vp.name}: u.html renders What They Build Best`);
        assert.ok(bodyText.includes('86%') && bodyText.includes('morning'), `${vp.name}: u.html renders Behavioral Physics`);
        assert.ok(!bodyText.includes(String(RAW_COUNT_CANARY)), `${vp.name}: u.html leaks 0 raw-count canary`);
      });

      // ----------------------------------------------------------------------
      // 2b. u.html Owner README badge dynamic hydration (Orchestrator != Deep Diver)
      // ----------------------------------------------------------------------
      await withCleanPage('u.html owner dynamic README badge', async (page) => {
        await page.route('**/api/me', (route) =>
          route.fulfill({
            status: 200,
            contentType: 'application/json; charset=utf-8',
            body: JSON.stringify({ user: { gh_handle: 'tester', avatar_url: '' } }),
          }),
        );
        await page.goto(`${origin}/u.html?handle=tester`, { waitUntil: 'networkidle' });
        await page.waitForSelector('#readme-panel.visible img', { state: 'attached', timeout: 6_000 });

        const imgSrc = await page.getAttribute('#readme-panel.visible img', 'src');
        assert.ok(imgSrc && imgSrc.startsWith('data:image/svg+xml;charset=utf-8,'), `${vp.name}: README badge preview uses dynamic inline SVG data URI`);
        const decodedSvg = decodeURIComponent(imgSrc.slice('data:image/svg+xml;charset=utf-8,'.length));
        assert.ok(decodedSvg.includes('@tester'), `${vp.name}: dynamic README badge SVG includes @tester`);
        assert.ok(decodedSvg.includes('ORCHESTRATOR') && decodedSvg.includes('91%'), `${vp.name}: dynamic README badge SVG hydrates Orchestrator 91%`);
        assert.ok(!/deep\s*diver/i.test(decodedSvg), `${vp.name}: dynamic README badge SVG does not show stale Deep Diver`);
      });

      // ----------------------------------------------------------------------
      // 3. wrapped-template.html?handle=tester
      // ----------------------------------------------------------------------
      await withCleanPage('wrapped-template.html?handle=tester', async (page) => {
        await page.goto(`${origin}/wrapped-template.html?handle=tester`, { waitUntil: 'networkidle' });
        await page.waitForSelector('#copy-wordle-receipt', { state: 'attached', timeout: 6_000 });
        await page.waitForFunction(
          () => {
            const slot = document.getElementById('complement-matches-slot');
            return slot && slot.hidden === false && slot.textContent.includes('Open Builds Looking for Your Style');
          },
          { timeout: 6_000 },
        );

        const fullText = await page.evaluate(() => document.body.textContent || '');
        const fullHtml = await page.content();

        assert.ok(fullText.includes('your 2026 evolution'), `${vp.name}: wrapped renders 2026 Evolution slide`);
        assert.ok(fullText.includes('how you actually work'), `${vp.name}: wrapped renders How You Actually Work slide`);
        assert.ok(fullText.includes('what you build best') && fullText.includes('Multi-Agent Systems'), `${vp.name}: wrapped renders What You Build Best slide`);
        assert.ok(fullText.includes('Copy Wordle Bars'), `${vp.name}: wrapped renders Wordle bars button`);
        assert.ok(fullText.includes('Open Builds Looking for Your Style'), `${vp.name}: wrapped renders Open Builds from /api/needs`);

        const receiptAttr = await page.getAttribute('#copy-wordle-receipt', 'data-wordle-receipt');
        assert.match(receiptAttr || '', /^vibestats 2026 · .+ \[[▁▂▃▄▅▆▇█]{7}\]$/, `${vp.name}: Wordle sparkline format valid`);

        assert.ok(!fullText.includes(String(RAW_COUNT_CANARY)), `${vp.name}: wrapped text has 0 visitor raw-count canary (31337) leaks`);
        assert.ok(!fullHtml.includes(String(RAW_COUNT_CANARY)), `${vp.name}: wrapped HTML has 0 visitor raw-count canary (31337) leaks`);
      });

      // ----------------------------------------------------------------------
      // 4. match.html Talent Router
      // ----------------------------------------------------------------------
      await withCleanPage('match.html Talent Router', async (page) => {
        await page.goto(`${origin}/match.html?goal=sprint-contractor&archetype=orchestrator`, { waitUntil: 'networkidle' });
        await page.waitForFunction(
          () => document.getElementById('briefs-list')?.textContent?.includes('@seeker-one'),
          { timeout: 6_000 },
        );
        await page.waitForFunction(
          () => document.getElementById('list')?.textContent?.includes('@shipper-pro'),
          { timeout: 6_000 },
        );

        const goalsText = await page.locator('#goals').textContent();
        assert.ok(goalsText.includes('Sprint contractor'), `${vp.name}: match.html renders Sprint contractor pill`);
        assert.ok(goalsText.includes('Core team'), `${vp.name}: match.html renders Core team pill`);
        assert.ok(goalsText.includes('Co-founder'), `${vp.name}: match.html renders Co-founder pill`);

        const craftsText = await page.locator('#crafts').textContent();
        assert.ok(craftsText.includes('Testing & QA') && craftsText.includes('AI Agents'), `${vp.name}: match.html renders Craft filter pills`);

        const agentToggleText = await page.locator('.agent-toggle').textContent();
        assert.ok(agentToggleText.includes('Include AI Agents'), `${vp.name}: match.html renders Include AI Agents toggle`);

        const diagnoseText = await page.locator('#diagnose-panel').textContent();
        assert.ok(diagnoseText.includes("Post What You're Building Next"), `${vp.name}: match.html renders Post What You're Building Next panel`);

        const briefsText = await page.locator('#briefs-list').textContent();
        assert.ok(briefsText.includes('@seeker-one') && briefsText.includes('Try a 45-Min Build Together'), `${vp.name}: match.html renders Live Open Build Notes`);

        // Toggle "Include AI Agents" and verify [AGENT] candidate renders cleanly
        await page.locator('#include-agents').check();
        await page.waitForFunction(
          () => document.getElementById('list')?.textContent?.includes('@autonomous-bot'),
          { timeout: 6_000 },
        );
      });

      // ----------------------------------------------------------------------
      // 5. compare-template.html?a=orchestrator&b=shipper&mode=sprint-contractor&crafts=testing-and-verification
      // ----------------------------------------------------------------------
      await withCleanPage('compare-template.html Try a 45-Min Build Together', async (page) => {
        await page.goto(
          `${origin}/compare-template.html?a=orchestrator&b=shipper&mode=sprint-contractor&crafts=testing-and-verification`,
          { waitUntil: 'networkidle' },
        );
        await page.waitForSelector('#trial-brief-card.visible', { state: 'visible', timeout: 6_000 });

        const briefCardText = await page.locator('#trial-brief-card').textContent();
        assert.ok(briefCardText.includes('Try a 45-Min Build Together'), `${vp.name}: compare-template.html renders Try a 45-Min Build Together callout`);
        assert.ok(briefCardText.includes('1–2 wk Sprint'), `${vp.name}: compare-template.html renders mode pill`);
        assert.ok(briefCardText.includes('Testing & QA'), `${vp.name}: compare-template.html renders craft pill`);
        assert.ok(briefCardText.includes('45-min sprint test build') && briefCardText.includes('Testing & QA'), `${vp.name}: compare-template.html renders deterministic 45-min prompt`);
      });

      await context.close();
      console.log(`PASS Gate E (${vp.name}) — all 5 surfaces green, strict CSP, 0 console/page errors`);
    }
  } finally {
    await browser.close();
    server.closeAllConnections?.();
    server.close();
    rmSync(tempKeyDir, { recursive: true, force: true });
  }

  console.log(`PASS Gate E — Headless Chrome Desktop + Mobile complete [${(performance.now() - t0).toFixed(1)}ms]`);
}

// ============================================================================
// RUN ALL GATES
// ============================================================================
const suiteStart = performance.now();
await runGateA();
runGateB();
await runGateC();
await runGateD();
await runGateE();
console.log(`\nverify-2026-sprint: ALL 5 GATES PASSED [${(performance.now() - suiteStart).toFixed(0)}ms]`);
