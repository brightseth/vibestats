// Universal isomorphic archetype & behavioral physics scoring core.
// Runs identically in Browser (<script src="/lib/scoring-core.js"> -> window.VibeScoring)
// and in Node ESM (`import './scoring-core.js'; const { VibeScoring } = globalThis;`)
// with zero build step and zero duplicate logic.
(function attachVibeScoring(global) {
  const ARCHETYPE_KEYS = [
    'orchestrator',
    'shipper',
    'architect',
    'debugger',
    'polyglot',
    'sprinter',
    'deepdiver',
    'builder',
  ];

  const NON_CODE_LANGS = new Set([
    'markdown', 'md', 'json', 'toml', 'yaml', 'yml', 'xml', 'csv', 'txt', 'ini', 'conf', 'env',
  ]);

  const CHRONOTYPE_BUCKETS = ['night', 'morning', 'afternoon', 'evening', 'flexible'];

  function sig(x, midpoint, steepness) {
    return 1 / (1 + Math.exp(-steepness * (Number(x || 0) - midpoint)));
  }

  function clampInt(value, min = 0, max = 100) {
    const n = Number(value);
    if (!Number.isFinite(n)) return min;
    return Math.min(max, Math.max(min, Math.round(n)));
  }

  function parseDays(data = {}) {
    try {
      const range = data.meta?.date_range || '';
      const parts = range.split(' to ');
      if (parts.length === 2) {
        const start = new Date(parts[0].trim());
        const end = new Date(parts[1].trim());
        if (Number.isFinite(start.getTime()) && Number.isFinite(end.getTime())) {
          return Math.max(1, Math.ceil((end - start) / 86400000));
        }
      }
    } catch {
      // Fall through to active_days or session estimate.
    }
    const activeDays = Number(data.metrics?.active_days || 0);
    if (Number.isFinite(activeDays) && activeDays > 0) return Math.max(1, Math.round(activeDays));
    return Math.max(1, Math.ceil((Number(data.metrics?.total_sessions) || 100) / 20));
  }

  function chronotypeFromHistogram(hourHistogram = []) {
    if (!Array.isArray(hourHistogram) || hourHistogram.length < 24) return 'flexible';
    const total = hourHistogram.reduce((sum, n) => sum + (Number(n) || 0), 0);
    if (total < 5) return 'flexible';
    const windows = {
      night: hourHistogram.slice(0, 6).reduce((s, n) => s + (Number(n) || 0), 0) / total,
      morning: hourHistogram.slice(6, 12).reduce((s, n) => s + (Number(n) || 0), 0) / total,
      afternoon: hourHistogram.slice(12, 18).reduce((s, n) => s + (Number(n) || 0), 0) / total,
      evening: hourHistogram.slice(18, 24).reduce((s, n) => s + (Number(n) || 0), 0) / total,
    };
    const sorted = Object.entries(windows).sort((a, b) => b[1] - a[1]);
    if (!sorted[0] || sorted[0][1] < 0.34) return 'flexible';
    return sorted[0][0];
  }

  function scoreArchetypes(data = {}) {
    const m = data.metrics || {};
    const tools = m.tool_usage || {};
    const langMap = m.language_usage || {};
    const codeLangEntries = Object.entries(langMap)
      .filter(([lang, val]) => !NON_CODE_LANGS.has(lang.toLowerCase()) && Number(val || 0) > 0);
    const totalCodeLangHits = codeLangEntries.reduce((sum, [, val]) => sum + Number(val || 0), 0);
    const minLangThreshold = totalCodeLangHits >= 40 ? Math.max(2, totalCodeLangHits * 0.02) : 1;
    const langs = codeLangEntries
      .filter(([, val]) => Number(val || 0) >= minLangThreshold)
      .map(([lang]) => lang);
    const totalTools = Object.values(tools).reduce((sum, value) => sum + Number(value || 0), 0) || 1;
    const sessions = Math.max(1, Number(m.total_sessions) || 1);
    const messages = Number(m.total_messages) || 0;
    const commits = Number(m.commits) || 0;
    const days = parseDays(data);

    const msgsPerSession = messages / sessions;
    const commitsPerSession = commits / sessions;
    const sessionsPerDay = sessions / Math.max(days, 1);

    const bashCount = Number(tools.bash || 0);
    const readCount = Number(tools.read || 0);
    const writeCount = Number(tools.write || 0);
    const editCount = Number(tools.edit || 0);
    const grepCount = Number(tools.grep || 0);
    const mcpCalls = Number(m.mcp_tool_calls ?? tools.mcp ?? 0);
    const delegateCalls = Number(m.delegate_tool_calls ?? tools.delegate ?? 0);

    const bashRate = bashCount / totalTools;
    const readRate = readCount / totalTools;
    const writeRate = writeCount / totalTools;
    const grepRate = grepCount / totalTools;
    const bashEditRatio = bashCount / Math.max(editCount || 1, 1);
    const readWriteRatio = readCount / Math.max(writeCount + editCount, 1);
    const writeEditRate = (writeCount + editCount) / totalTools;

    // Multi-agent & orchestration composite:
    // Honors legacy `multi_clauding_rate` (`uses_task_agent`) AND incorporates real
    // wall-clock concurrent sessions, MCP tool orchestration, delegation calls, and
    // multi-repo portfolio breadth when extracted locally.
    const baseMcRate = Number(m.multi_clauding_rate) || 0;
    const parallelShare = Number(m.parallel_session_rate) || 0;
    const mcpSessionRate = Number(m.mcp_session_rate) || 0;
    const delegationDensity = (delegateCalls + mcpCalls * 0.25) / sessions;
    const distinctProjects = Number(m.distinct_projects) || 0;
    const hasRichOrchestration = (
      parallelShare > 0 || mcpSessionRate > 0 || delegateCalls > 0 || mcpCalls > 0 || distinctProjects > 1
    );

    const effectiveOrchestration = hasRichOrchestration
      ? Math.min(
          1,
          baseMcRate * 0.42
            + parallelShare * 0.35
            + mcpSessionRate * 0.28
            + Math.min(0.45, delegationDensity * 0.08)
            + (distinctProjects >= 6 ? Math.min(0.25, (distinctProjects - 4) * 0.012) : 0),
        )
      : baseMcRate;

    // Debugger fix (FUTURE-DIRECTIONS.md): reward investigation + resolution/recovery,
    // NEVER reward producing unrecovered buggy sessions. Falls back cleanly for legacy
    // coarse fixtures that only carry `buggy_code_events`.
    const facetSignals = m.facet_signals || null;
    const goodDebugging = Number(facetSignals?.success_mix?.good_debugging || 0);
    const analyzedSessions = Number(facetSignals?.sessions_analyzed || 0);
    const recoveryRate = m.recovery_rate != null ? Number(m.recovery_rate) : null;
    const testRunsRate = Number(m.test_runs || 0) / sessions;
    const legacyFrictionRate = (Number(m.buggy_code_events) || 0) / sessions;

    let debugResolutionSignal;
    if (recoveryRate != null || goodDebugging > 0) {
      const rec = recoveryRate != null ? recoveryRate : 0.5;
      const goodDbgShare = analyzedSessions > 0 ? goodDebugging / analyzedSessions : 0;
      debugResolutionSignal = sig(rec * 0.08 + goodDbgShare * 0.35 + testRunsRate * 0.04, 0.045, 35);
    } else {
      debugResolutionSignal = sig(legacyFrictionRate, 0.03, 40);
    }

    const portfolioSignal = distinctProjects > 0
      ? sig(distinctProjects, 10, 0.16) * 12 + sig(sessions, 140, 0.01) * 8
      : sig(sessions, 400, 0.005) * 20;

    const raw = {
      orchestrator:
        sig(effectiveOrchestration, 0.14, 12) * 56
        + sig(bashEditRatio + (mcpCalls / Math.max(editCount, 1)) * 0.5, 2.2, 1) * 28
        + portfolioSignal,
      shipper:
        sig(commitsPerSession, 1.0, 2.5) * 50
        + sig(commits / Math.max(days, 1), 8, 0.2) * 30
        + sig(writeRate, 0.06, 25) * 20,
      architect:
        sig(readWriteRatio, 2.5, 1.5) * 50
        + sig(readRate, 0.25, 8) * 30
        + sig(msgsPerSession, 10, 0.15) * 20,
      debugger:
        sig(grepRate, 0.05, 35) * 50
        + debugResolutionSignal * 30
        + sig(bashRate + Math.min(0.25, testRunsRate * 0.1), 0.4, 5) * 20,
      polyglot:
        sig(langs.length, 6, 0.75) * 56
        + sig(langs.length, 3.5, 1.3) * 38,
      sprinter:
        sig(sessionsPerDay, 6, 0.4) * 50
        + sig(messages, 4000, 0.0004) * 25
        + (1 - sig(msgsPerSession, 12, 0.2)) * 25,
      deepdiver:
        sig(msgsPerSession, 12, 0.25) * 50
        + (1 - sig(sessionsPerDay, 5, 0.4)) * 30
        + sig(msgsPerSession, 20, 0.15) * 20,
      builder:
        sig(writeEditRate, 0.2, 10) * 50
        + (1 - sig(readWriteRatio, 2.0, 1)) * 30
        + sig(writeCount + editCount, 1500, 0.001) * 20,
    };

    const primarySignals = {
      orchestrator: sig(effectiveOrchestration, 0.15, 12),
      shipper: sig(commitsPerSession, 1.0, 2.5),
      architect: sig(readWriteRatio, 2.5, 1.5),
      debugger: sig(grepRate, 0.05, 35),
      polyglot: sig(langs.length, 5, 0.8),
      sprinter: sig(sessionsPerDay, 6, 0.4),
      deepdiver: sig(msgsPerSession, 12, 0.25),
      builder: sig(writeEditRate, 0.2, 10),
    };

    const maxRaw = Math.max(...Object.values(raw));
    const scores = {};
    for (const key of ARCHETYPE_KEYS) {
      const ratio = maxRaw > 0 ? raw[key] / maxRaw : 0;
      scores[key] = Math.round(Math.pow(ratio, 1.5) * 92);
    }

    scores._percentiles = {};
    for (const key of ARCHETYPE_KEYS) {
      scores._percentiles[key] = Math.max(1, Math.round((1 - primarySignals[key]) * 100));
    }

    return scores;
  }

  function wordleSparkline(facets = [], { archetype = 'builder', signature = '' } = {}) {
    const blocks = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
    const values = Array.isArray(facets) && facets.length
      ? facets.slice(0, 7).map((f) => clampInt(f?.value ?? f, 0, 100))
      : [50, 50, 50, 50, 50, 50, 50];
    const bars = values
      .map((v) => blocks[Math.min(7, Math.floor((v / 100) * 7.99))])
      .join('');
    const title = signature || archetype.toUpperCase();
    return `vibestats 2026 · ${title} [${bars}]`;
  }

  global.VibeScoring = {
    ARCHETYPE_KEYS,
    NON_CODE_LANGS,
    CHRONOTYPE_BUCKETS,
    sig,
    parseDays,
    chronotypeFromHistogram,
    scoreArchetypes,
    wordleSparkline,
  };
})(typeof window !== 'undefined' ? window : globalThis);
