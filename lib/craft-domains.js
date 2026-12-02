// Closed-allowlist Latent Craft Taxonomy (`derived_capabilities.v1`).
//
// PRIVACY CONTRACT (mirrors api/_lib/facet-signals.js):
//   Raw `goal_categories`, `mcp__*` tool names, and file extensions can contain
//   project-specific or sensitive tokens. We map recognized patterns locally into a
//   FIXED 14-domain taxonomy weighted by recency and landed session outcomes.
//   Unrecognized strings are dropped locally AND re-validated server-side via
//   sanitizeCraftDomains(). Zero free text ever crosses the wire.

export const CRAFT_DOMAIN_DEFS = Object.freeze([
  {
    id: 'agent-orchestration',
    label: 'Agent Orchestration',
    short: 'Multi-Agent',
    detail: 'Swarm coordination, subagent delegation, and multi-session workflows',
  },
  {
    id: 'mcp-and-tooling',
    label: 'MCP & Dev Tooling',
    short: 'MCP / CLI',
    detail: 'MCP servers, terminal CLIs, skills, and developer harnesses',
  },
  {
    id: 'realtime-voice-media',
    label: 'Realtime Voice & Media',
    short: 'Voice / Media',
    detail: 'Conferencing rooms, audio/speech loops, WebRTC, and generative media',
  },
  {
    id: 'frontend-ui-craft',
    label: 'Frontend & UI Craft',
    short: 'Frontend / UI',
    detail: 'Interactive web surfaces, responsive layout polish, typography, and motion',
  },
  {
    id: 'backend-apis-data',
    label: 'Backend APIs & Data',
    short: 'APIs / SQL',
    detail: 'HTTP handlers, Postgres/SQL migrations, schemas, and data pipelines',
  },
  {
    id: 'systems-and-infra',
    label: 'Systems & Infra',
    short: 'Systems / Ops',
    detail: 'Cloud deploys, containers, daemons, scheduled jobs, and runtime performance',
  },
  {
    id: 'mobile-and-desktop',
    label: 'Mobile & Native Apps',
    short: 'iOS / Native',
    detail: 'Swift/iOS, macOS menu-bar clients, Tauri, and native device surfaces',
  },
  {
    id: 'ai-evals-and-ml',
    label: 'AI Evals & ML',
    short: 'Evals / ML',
    detail: 'LLM judges, rubrics, prompt tuning, embeddings, and Python ML workflows',
  },
  {
    id: 'protocols-and-crypto',
    label: 'Protocols & Cryptography',
    short: 'Protocols / Crypto',
    detail: 'Signed credentials, Ed25519 identity, open protocols, and on-chain anchors',
  },
  {
    id: 'testing-and-verification',
    label: 'Testing & Verification',
    short: 'Verification',
    detail: 'Headless browser harnesses, smoke suites, adversarial audits, and CI gates',
  },
  {
    id: 'security-and-privacy',
    label: 'Security & Privacy',
    short: 'Privacy / Auth',
    detail: 'Allowlist boundaries, OAuth/session security, redaction, and leak prevention',
  },
  {
    id: 'zero-to-one-shipping',
    label: '0-to-1 Product Shipping',
    short: '0-to-1 Ship',
    detail: 'Greenfield prototypes, end-to-end feature slices, and rapid launch iteration',
  },
  {
    id: 'architecture-and-refactoring',
    label: 'Architecture & Refactoring',
    short: 'Architecture',
    detail: 'System specs, repo consolidation, debt removal, and structural design',
  },
  {
    id: 'growth-and-viral-loops',
    label: 'Growth & Social Loops',
    short: 'Viral Loops',
    detail: 'Shareable cards, OG unfurls, onboarding funnels, and community mechanics',
  },
]);

export const CRAFT_DOMAIN_MAP = Object.freeze(
  Object.fromEntries(CRAFT_DOMAIN_DEFS.map((d) => [d.id, d])),
);

export const CRAFT_DOMAIN_IDS = new Set(CRAFT_DOMAIN_DEFS.map((d) => d.id));
export const MAX_PUBLISHED_CRAFT_DOMAINS = 8;

const GOAL_RULES = [
  [/\b(subagent|multi_agent|orchestrat|swarm|coordinator|delegate|parallel|agent_team|bot)\b/i, 'agent-orchestration', 3.0],
  [/\b(mcp|cli|skill|command_line|terminal|sdk|plugin|hook)\b/i, 'mcp-and-tooling', 2.6],
  [/\b(voice|video|call|conferenc|speech|audio|webrtc|avatar|media|stream|podcast)\b/i, 'realtime-voice-media', 3.2],
  [/\b(ui|frontend|css|html|layout|mobile_view|responsive|design|landing|visual|card|animation|modal)\b/i, 'frontend-ui-craft', 2.4],
  [/\b(api|sql|database|postgres|migration|schema|endpoint|query|webhook|backend|crud)\b/i, 'backend-apis-data', 2.4],
  [/\b(deploy|infra|cron|daemon|docker|fly|vercel|aws|server|ops|performance|cache|ssh)\b/i, 'systems-and-infra', 2.3],
  [/\b(ios|swift|macos|tauri|desktop|xcode|testflight|native_app)\b/i, 'mobile-and-desktop', 3.0],
  [/\b(eval|rubric|model|llm|prompt|fine_tun|embedding|ml|training|dataset|judge)\b/i, 'ai-evals-and-ml', 2.6],
  [/\b(protocol|ed25519|signature|crypto|credential|solidity|erc|token|wallet|x402|airc)\b/i, 'protocols-and-crypto', 3.0],
  [/\b(test|verify|playwright|smoke|audit|qa|regression|harness|e2e|check)\b/i, 'testing-and-verification', 2.4],
  [/\b(privacy|security|auth|oauth|allowlist|sanitize|redact|leak|permission|secret|csp)\b/i, 'security-and-privacy', 2.6],
  [/\b(implement_feature|feature_implementation|prototype|mvp|launch|ship|greenfield|scaffold|create)\b/i, 'zero-to-one-shipping', 2.0],
  [/\b(refactor|architect|consolidat|cleanup|reposition|spec|plan|tidy|restructure)\b/i, 'architecture-and-refactoring', 2.2],
  [/\b(share|viral|funnel|og|wrapped|onboard|outreach|badge|leaderboard|match|growth)\b/i, 'growth-and-viral-loops', 2.4],
];

const MCP_NAMESPACE_RULES = [
  [/vibeconferenc|voice|audio|speech|livekit|daily|media|fal/i, ['realtime-voice-media', 'mcp-and-tooling']],
  [/chrome|playwright|puppeteer|browser/i, ['testing-and-verification', 'frontend-ui-craft']],
  [/postgres|supabase|neon|sqlite|db|redis/i, ['backend-apis-data']],
  [/github|git|linear|sentry|vercel|aws|fly/i, ['systems-and-infra', 'mcp-and-tooling']],
  [/vibe|airc|spirit|agent/i, ['agent-orchestration', 'mcp-and-tooling']],
];

const LANGUAGE_RULES = {
  typescript: [['mcp-and-tooling', 0.8], ['zero-to-one-shipping', 0.7]],
  javascript: [['frontend-ui-craft', 0.7], ['backend-apis-data', 0.7]],
  html: [['frontend-ui-craft', 1.5]],
  css: [['frontend-ui-craft', 1.6]],
  sql: [['backend-apis-data', 2.0]],
  python: [['ai-evals-and-ml', 1.5], ['systems-and-infra', 0.6]],
  swift: [['mobile-and-desktop', 2.8]],
  kotlin: [['mobile-and-desktop', 2.6]],
  rust: [['systems-and-infra', 2.2], ['protocols-and-crypto', 1.0]],
  go: [['systems-and-infra', 2.0], ['backend-apis-data', 1.0]],
  solidity: [['protocols-and-crypto', 3.0]],
  shell: [['systems-and-infra', 1.2], ['mcp-and-tooling', 0.8]],
};

function outcomeMultiplier(outcome) {
  if (outcome === 'fully_achieved') return 1.5;
  if (outcome === 'mostly_achieved') return 1.25;
  if (outcome === 'partially_achieved') return 0.9;
  if (outcome === 'not_achieved') return 0.55;
  return 1.0;
}

function recencyMultiplier(isoTime, referenceMs) {
  if (!isoTime || !Number.isFinite(referenceMs)) return 1.0;
  const ts = new Date(isoTime).getTime();
  if (!Number.isFinite(ts)) return 1.0;
  const ageDays = Math.max(0, (referenceMs - ts) / 86400000);
  if (ageDays <= 30) return 1.8;
  if (ageDays <= 60) return 1.45;
  if (ageDays <= 120) return 1.15;
  return 0.8;
}

/**
 * Computes allowlisted Latent Craft Domains locally from joined sessions + facets.
 * Raw strings never leave this function; output contains only canonical IDs & bounded scores.
 */
export function deriveCraftDomains({ joinedSessions = [], rawToolNames = {}, languages = {}, nowMs = Date.now() } = {}) {
  const totals = {};
  const recentTotals = {};
  for (const id of CRAFT_DOMAIN_IDS) {
    totals[id] = 0;
    recentTotals[id] = 0;
  }

  // Latest timestamp in dataset anchors recency so historical fixtures stay deterministic
  let anchorMs = nowMs;
  const timestamps = joinedSessions
    .map((s) => new Date(s.start_time || 0).getTime())
    .filter((t) => Number.isFinite(t) && t > 0);
  if (timestamps.length) anchorMs = Math.max(...timestamps);

  for (const s of joinedSessions) {
    const outMult = outcomeMultiplier(s.facet?.outcome);
    const recMult = recencyMultiplier(s.start_time, anchorMs);
    const weight = outMult * recMult;
    const isRecent = recMult >= 1.4;

    // 1. Goal category rules (closed allowlist regex match; raw keys discarded)
    const goalCats = s.facet?.goal_categories;
    if (goalCats && typeof goalCats === 'object') {
      for (const [rawCat, count] of Object.entries(goalCats)) {
        const c = Math.min(10, Math.max(1, Number(count) || 1));
        for (const [pattern, domainId, baseWeight] of GOAL_RULES) {
          if (pattern.test(rawCat)) {
            const delta = c * baseWeight * weight;
            totals[domainId] += delta;
            if (isRecent) recentTotals[domainId] += delta;
          }
        }
      }
    }

    // 2. Session-level behavioral/tool markers
    if (s.uses_task_agent || Number(s.delegate_calls) > 0) {
      const delta = (2.2 + Math.min(4, Number(s.delegate_calls || 0) * 0.4)) * weight;
      totals['agent-orchestration'] += delta;
      if (isRecent) recentTotals['agent-orchestration'] += delta;
    }
    if (s.uses_mcp || Number(s.mcp_calls) > 0) {
      const delta = (1.8 + Math.min(3.5, Number(s.mcp_calls || 0) * 0.15)) * weight;
      totals['mcp-and-tooling'] += delta;
      if (isRecent) recentTotals['mcp-and-tooling'] += delta;
    }
    if (Number(s.git_commits) > 0 && s.facet?.primary_success === 'multi_file_changes') {
      const delta = 2.0 * weight;
      totals['zero-to-one-shipping'] += delta;
      if (isRecent) recentTotals['zero-to-one-shipping'] += delta;
    }
    if (s.facet?.primary_success === 'good_debugging' || Number(s.test_runs) > 0) {
      const delta = (1.6 + Math.min(2.5, Number(s.test_runs || 0) * 0.3)) * weight;
      totals['testing-and-verification'] += delta;
      if (isRecent) recentTotals['testing-and-verification'] += delta;
    }

    // 3. Per-session MCP namespace classification
    const sessionTools = s.tool_counts || {};
    for (const [toolName, rawCount] of Object.entries(sessionTools)) {
      const count = Number(rawCount) || 0;
      if (count <= 0) continue;
      if (/^mcp__/i.test(toolName)) {
        for (const [nsPattern, domainIds] of MCP_NAMESPACE_RULES) {
          if (nsPattern.test(toolName)) {
            for (const domainId of domainIds) {
              const delta = Math.log2(1 + count) * 1.6 * weight;
              totals[domainId] += delta;
              if (isRecent) recentTotals[domainId] += delta;
            }
          }
        }
      }
    }
  }

  // 4. Aggregate MCP tool namespaces if passed at top level
  for (const [toolName, rawCount] of Object.entries(rawToolNames || {})) {
    const count = Number(rawCount) || 0;
    if (count <= 0 || !/^mcp__/i.test(toolName)) continue;
    for (const [nsPattern, domainIds] of MCP_NAMESPACE_RULES) {
      if (nsPattern.test(toolName)) {
        for (const domainId of domainIds) {
          totals[domainId] += Math.log2(1 + count) * 1.2;
          recentTotals[domainId] += Math.log2(1 + count) * 0.9;
        }
      }
    }
  }

  // 5. Language affinities (log-scaled so huge LOC files don't drown session intent)
  for (const [lang, rawCount] of Object.entries(languages || {})) {
    const count = Number(rawCount) || 0;
    if (count <= 0) continue;
    const rules = LANGUAGE_RULES[String(lang).toLowerCase()];
    if (!rules) continue;
    const scale = Math.log2(1 + count);
    for (const [domainId, w] of rules) {
      totals[domainId] += scale * w;
      recentTotals[domainId] += scale * w * 0.75;
    }
  }

  const positive = Object.entries(totals)
    .filter(([, val]) => val > 1.2)
    .sort((a, b) => b[1] - a[1]);

  if (!positive.length) return [];

  const maxVal = positive[0][1] || 1;
  return positive.slice(0, MAX_PUBLISHED_CRAFT_DOMAINS).map(([id, val]) => {
    const ratio = val / maxVal;
    const score = Math.max(18, Math.min(98, Math.round(Math.pow(ratio, 0.55) * 94)));
    const recentShare = val > 0 ? Math.min(1, (recentTotals[id] || 0) / val) : 0.5;
    const recentWeight = Math.max(10, Math.min(100, Math.round(recentShare * 100)));
    return {
      id,
      score,
      recent_weight: recentWeight,
    };
  });
}

function clampBoundedInt(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const rounded = Math.round(n);
  if (rounded < min) return null;
  return Math.min(max, rounded);
}

/**
 * Server-side & public-read boundary validator.
 * Drops any unknown ID, free text, prototype key, or malformed entry.
 */
export function sanitizeCraftDomains(input, { allowedIds = null } = {}) {
  if (!Array.isArray(input) || !input.length) return null;
  const filterSet = allowedIds instanceof Set ? allowedIds : null;
  const seen = new Set();
  const out = [];

  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!CRAFT_DOMAIN_IDS.has(id) || seen.has(id)) continue;
    if (filterSet && !filterSet.has(id)) continue;
    const score = clampBoundedInt(item.score, 1, 100);
    if (score == null) continue;
    const recentWeight = clampBoundedInt(item.recent_weight ?? item.recentWeight ?? 60, 1, 100) || 60;
    seen.add(id);
    out.push({ id, score, recent_weight: recentWeight });
    if (out.length >= MAX_PUBLISHED_CRAFT_DOMAINS) break;
  }

  return out.length ? out : null;
}

export function decorateCraftDomains(domains = []) {
  const clean = sanitizeCraftDomains(domains) || [];
  return clean.map((item) => {
    const def = CRAFT_DOMAIN_MAP[item.id];
    return {
      ...item,
      label: def.label,
      short: def.short,
      detail: def.detail,
    };
  });
}
