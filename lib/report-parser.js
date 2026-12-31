// Universal isomorphic parser, privacy scrubber, and semantic obsession matcher
// for Claude Code `/insights` report.html -> Vibestats v2 1-of-1 Editorial Portraits.
// Runs identically in Browser (<script src="/lib/report-parser.js"> -> window.VibeReportParser)
// and in Node ESM (`import './report-parser.js'; const { VibeReportParser } = globalThis;`).
(function attachVibeReportParser(global) {
  const INK_ACCENTS = {
    vermilion: { id: 'vermilion', label: 'Vermilion', hex: '#C84324', soft: '#F9EAE5' },
    cobalt: { id: 'cobalt', label: 'Cobalt', hex: '#1E4DC4', soft: '#E8EEF9' },
    forest: { id: 'forest', label: 'Forest', hex: '#1F6A4C', soft: '#E6F2EC' },
    ochre: { id: 'ochre', label: 'Ochre', hex: '#A9630D', soft: '#F7EFE2' },
    plum: { id: 'plum', label: 'Plum', hex: '#7A2E66', soft: '#F3E8F0' },
  };

  const INK_IDS = Object.keys(INK_ACCENTS);

  const STOP_WORDS = new Set([
    'the', 'and', 'for', 'that', 'with', 'this', 'from', 'your', 'you', 'they', 'them', 'their',
    'have', 'has', 'had', 'were', 'was', 'are', 'been', 'being', 'will', 'would', 'could', 'should',
    'into', 'onto', 'over', 'under', 'about', 'after', 'before', 'across', 'through', 'between',
    'when', 'where', 'what', 'which', 'while', 'than', 'then', 'also', 'more', 'most', 'some',
    'such', 'only', 'just', 'very', 'much', 'many', 'each', 'other', 'like', 'make', 'made',
    'work', 'working', 'built', 'build', 'building', 'using', 'used', 'claude', 'code', 'session',
    'sessions', 'first', 'time', 'often', 'every', 'still', 'both', 'here', 'there', 'looking',
    'meet', 'someone', 'builder', 'builders', 'projects', 'project', 'things', 'stuff', 'really',
  ]);

  const TECH_PROPER_ALLOW = new Set([
    'Claude', 'Code', 'Anthropic', 'GitHub', 'Vercel', 'Neon', 'Postgres', 'PostgreSQL', 'Redis',
    'Docker', 'Kubernetes', 'AWS', 'Cloudflare', 'Stripe', 'Linear', 'Figma', 'Slack', 'Discord',
    'Zoom', 'Meet', 'WebRTC', 'LiveKit', 'TypeScript', 'JavaScript', 'Python', 'Rust', 'Swift',
    'SwiftUI', 'React', 'Next', 'Node', 'HTML', 'CSS', 'SQL', 'JSON', 'MCP', 'API', 'APIs',
    'CLI', 'SDK', 'SSH', 'VPN', 'Tailscale', 'Playwright', 'Chromium', 'Chrome', 'Safari',
    'Mac', 'Studio', 'iOS', 'macOS', 'Linux', 'Ubuntu', 'Fly', 'Satori', 'Ethereum', 'Solana',
    'Base', 'Coinbase', 'OpenAI', 'Codex', 'Gemini', 'Cursor', 'Aider', 'Telegram', 'WhatsApp',
    'Instagram', 'Twitter', 'TestFlight', 'Xcode', 'Tauri', 'Electron', 'GraphQL', 'OAuth',
    'Ed25519', 'NFT', 'LLM', 'AI', 'ML', 'GPU', 'CPU', 'PR', 'PRs', 'CI', 'CD', 'UX', 'UI', 'QA',
    'Google', 'Workspace', 'Meta', 'S3', 'HTTP', 'HTTPS', 'DNS', 'Cron', 'Actions',
  ]);

  function decodeEntities(str) {
    return String(str || '')
      .replace(/&apos;/g, "'")
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&mdash;/g, '—')
      .replace(/&ndash;/g, '–')
      .replace(/&nbsp;/g, ' ')
      .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code) || 32));
  }

  function stripTags(html) {
    return decodeEntities(String(html || '').replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cleanString(value, max = 320) {
    return String(value || '')
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/[<>]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  }

  function extractByClassRegex(html, className) {
    const out = [];
    const re = new RegExp(`<([a-z0-9]+)[^>]*class="[^"]*\\b${className}\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/\\1>`, 'gi');
    let m;
    while ((m = re.exec(html)) !== null) {
      out.push(stripTags(m[2]));
    }
    return out;
  }

  function distillHeadline(workingText, chapters, wins) {
    const w = String(workingText || '');
    // Try extracting a crisp role/metaphor phrase from "You run Claude as a ..." / "You use Claude as ..."
    const asMatch = w.match(/\b(?:run|use|treat)\s+Claude\s+as\s+(?:a|an)\s+([^.;,]{8,68})/i);
    if (asMatch) {
      const phrase = asMatch[1]
        .replace(/\s+rather than.*$/i, '')
        .replace(/\s+instead of.*$/i, '')
        .trim();
      if (phrase.length >= 6) {
        return phrase.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\b(Of|To|A|An|And|The|In|On|For)\b/g, (m, _, offset) => (offset === 0 ? m : m.toLowerCase()));
      }
    }
    if (chapters.length >= 2) {
      return `${chapters[0].title.split('&')[0].trim()} & ${chapters[1].title.split('&')[0].trim()}`;
    }
    if (wins.length) return wins[0].title;
    return 'A Month of Building With Claude Code';
  }

  function parseClaudeInsightsHtml(html) {
    const raw = String(html || '');
    if (!raw.trim()) throw new Error('Empty report HTML');

    let subtitle = '';
    let glanceSections = [];
    let chapters = [];
    let wins = [];
    let frictions = [];
    let horizons = [];
    let funHeadline = '';
    let funDetail = '';
    let topStats = [];

    if (typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(raw, 'text/html');
      subtitle = (doc.querySelector('.subtitle')?.textContent || '').replace(/\s+/g, ' ').trim();

      doc.querySelectorAll('.glance-section').forEach((el) => {
        const title = (el.querySelector('.glance-title')?.textContent || '').replace(/[:\s]+$/, '').trim();
        const clone = el.cloneNode(true);
        clone.querySelectorAll('.glance-title, a').forEach((n) => n.remove());
        const body = (clone.textContent || '').replace(/\s+/g, ' ').trim();
        if (title || body) glanceSections.push({ title, body });
      });

      doc.querySelectorAll('.project-area, #section-work .area-card, .area-item').forEach((el) => {
        const name = (el.querySelector('.area-name')?.textContent || '').trim();
        const count = (el.querySelector('.area-count')?.textContent || '').trim();
        const desc = (el.querySelector('.area-desc')?.textContent || '').replace(/\s+/g, ' ').trim();
        if (name) chapters.push({ title: name, count, desc });
      });
      if (!chapters.length) {
        const names = [...doc.querySelectorAll('.area-name')].map((n) => n.textContent.trim());
        const counts = [...doc.querySelectorAll('.area-count')].map((n) => n.textContent.trim());
        const descs = [...doc.querySelectorAll('.area-desc')].map((n) => n.textContent.replace(/\s+/g, ' ').trim());
        names.forEach((name, i) => chapters.push({ title: name, count: counts[i] || '', desc: descs[i] || '' }));
      }

      doc.querySelectorAll('.big-win').forEach((el) => {
        const title = (el.querySelector('.big-win-title')?.textContent || '').trim();
        const desc = (el.querySelector('.big-win-desc')?.textContent || '').replace(/\s+/g, ' ').trim();
        if (title) wins.push({ title, desc });
      });

      doc.querySelectorAll('.friction-category').forEach((el) => {
        const title = (el.querySelector('.friction-title')?.textContent || '').trim();
        const desc = (el.querySelector('.friction-desc')?.textContent || '').replace(/\s+/g, ' ').trim();
        if (title) frictions.push({ title, desc });
      });

      doc.querySelectorAll('.horizon-card').forEach((el) => {
        const title = (el.querySelector('.horizon-title, h3, strong')?.textContent || '').trim();
        const desc = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (title || desc) horizons.push({ title, desc });
      });

      funHeadline = (doc.querySelector('.fun-headline')?.textContent || '').replace(/\s+/g, ' ').trim().replace(/^["""]|["""]$/g, '');
      funDetail = (doc.querySelector('.fun-detail')?.textContent || '').replace(/\s+/g, ' ').trim();

      doc.querySelectorAll('.stat').forEach((el) => {
        const val = (el.querySelector('.stat-value')?.textContent || '').trim();
        const lbl = (el.querySelector('.stat-label')?.textContent || '').trim();
        if (val && lbl) topStats.push(`${val} ${lbl.toLowerCase()}`);
      });
    } else {
      // Deterministic Node parser fallback (zero DOM dependency for tests & SSR)
      const subM = raw.match(/class="subtitle"[^>]*>([\s\S]*?)<\/p>/i) || raw.match(/(\d[\d,]*\s+messages\s+across\s+\d[\d,]*\s+sessions[^<\n]*)/i);
      if (subM) subtitle = stripTags(subM[1]);

      const areaNames = extractByClassRegex(raw, 'area-name');
      const areaCounts = extractByClassRegex(raw, 'area-count');
      const areaDescs = extractByClassRegex(raw, 'area-desc');
      areaNames.forEach((title, i) => chapters.push({ title, count: areaCounts[i] || '', desc: areaDescs[i] || '' }));

      const winTitles = extractByClassRegex(raw, 'big-win-title');
      const winDescs = extractByClassRegex(raw, 'big-win-desc');
      winTitles.forEach((title, i) => wins.push({ title, desc: winDescs[i] || '' }));

      const fricTitles = extractByClassRegex(raw, 'friction-title');
      const fricDescs = extractByClassRegex(raw, 'friction-desc');
      fricTitles.forEach((title, i) => frictions.push({ title, desc: fricDescs[i] || '' }));

      const glanceBlocks = [...raw.matchAll(/class="glance-section"[^>]*>([\s\S]*?)<\/div>/gi)];
      for (const gb of glanceBlocks) {
        const full = stripTags(gb[1]);
        const colon = full.indexOf(':');
        if (colon > 0 && colon < 40) {
          glanceSections.push({ title: full.slice(0, colon).trim(), body: full.slice(colon + 1).replace(/→.*$/, '').trim() });
        }
      }

      const funH = extractByClassRegex(raw, 'fun-headline')[0] || '';
      funHeadline = funH.replace(/^["""]|["""]$/g, '');
      funDetail = extractByClassRegex(raw, 'fun-detail')[0] || '';

      const statVals = extractByClassRegex(raw, 'stat-value');
      const statLbls = extractByClassRegex(raw, 'stat-label');
      statVals.forEach((v, i) => { if (v && statLbls[i]) topStats.push(`${v} ${statLbls[i].toLowerCase()}`); });
    }

    const working = glanceSections.find((g) => /working/i.test(g.title))?.body || '';
    const hindering = glanceSections.find((g) => /hinder/i.test(g.title))?.body || '';

    const dateMatch = raw.match(/(\d{4}-\d{2}-\d{2})\s+to\s+(\d{4}-\d{2}-\d{2})/);
    const dateRange = dateMatch ? `${dateMatch[1]} to ${dateMatch[2]}` : '';

    const cleanChapters = chapters.slice(0, 4).map((c) => ({
      title: cleanString(c.title, 90),
      count: cleanString(c.count, 32),
      desc: cleanString(c.desc.split(/(?<=\.)\s+/)[0] || c.desc, 200),
    }));

    const cleanWins = wins.slice(0, 3).map((w) => ({
      title: cleanString(w.title, 90),
      desc: cleanString(w.desc.split(/(?<=\.)\s+/)[0] || w.desc, 200),
    }));

    const headline = cleanString(distillHeadline(working, cleanChapters, cleanWins), 96);
    const subhead = cleanString(
      (working.split(/(?<=\.)\s+/)[0] || '').trim()
      || (cleanChapters.length ? `Building across ${cleanChapters.slice(0, 3).map((c) => c.title).join(', ')}.` : 'A Claude Code builder portrait.'),
      220,
    );

    const blindSpot = cleanString(
      frictions.length
        ? `${frictions[0].title}${frictions[1] ? ` — and ${frictions[1].title.toLowerCase()}` : ''}.`
        : (hindering.split(/(?<=\.)\s+/)[0] || ''),
      240,
    );

    const obsessedWith = cleanString(
      cleanChapters.length
        ? cleanChapters.slice(0, 3).map((c) => c.title).join(' · ')
        : cleanWins.map((w) => w.title).join(' · '),
      200,
    );

    const lookingForNote = cleanString(
      frictions.length
        ? `Always down to compare notes with builders solving ${frictions[frictions.length - 1].title.toLowerCase()} or jamming on ${cleanChapters[0]?.title || 'agentic builds'}.`
        : `Open to trading notes and trying a 45-min build with people working on ${cleanChapters[0]?.title || 'ambitious AI software'}.`,
      240,
    );

    const statsLine = cleanString(
      subtitle
        ? subtitle.replace(/\s*\(\d[\d,]*\s+total\)/i, '').trim()
        : topStats.slice(0, 4).join(' · '),
      120,
    );

    const portrait = {
      headline,
      subhead,
      date_range: dateRange,
      stats_line: statsLine || 'Claude Code /insights',
      chapters: cleanChapters,
      wins: cleanWins,
      fun_moment: cleanString(funHeadline, 340),
      blind_spot: blindSpot,
      obsessed_with: obsessedWith,
      looking_for_note: lookingForNote,
      ink_accent: 'vermilion',
    };

    return {
      ...portrait,
      privacy_flags: detectPrivacyFlags(portrait),
    };
  }

  /**
   * Scans an extracted portrait locally in the browser to flag likely personal names,
   * emails, currency figures, or file paths so the builder can click-to-redact before publishing.
   */
  function detectPrivacyFlags(portrait = {}) {
    // Scan natural prose fields (not Title-Case headings) so regular nouns like "Staff" or "Fleet" aren't false-flagged
    const corpus = [
      portrait.subhead,
      portrait.fun_moment,
      portrait.blind_spot,
      portrait.looking_for_note,
      ...(portrait.chapters || []).map((c) => c.desc),
      ...(portrait.wins || []).map((w) => w.desc),
    ].filter(Boolean).join(' ');

    const flags = [];
    const seen = new Set();
    const pushFlag = (token, reason) => {
      const k = token.toLowerCase();
      if (seen.has(k) || flags.length >= 16) return;
      seen.add(k);
      flags.push({ token, reason });
    };

    for (const m of corpus.matchAll(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g)) {
      pushFlag(m[0], 'email');
    }
    for (const m of corpus.matchAll(/(?:\/Users\/|\/home\/|~\/)[^\s,.;]+/g)) {
      pushFlag(m[0], 'local path');
    }
    for (const m of corpus.matchAll(/\$\d[\d,.]*[kKmM]?/g)) {
      pushFlag(m[0], 'dollar figure');
    }
    // Mid-sentence capitalized words that aren't standard tech terms (possible collaborator/client names)
    for (const m of corpus.matchAll(/(?:[a-z,]\s+)([A-Z][a-z]{2,18})\b/g)) {
      const word = m[1];
      if (!TECH_PROPER_ALLOW.has(word) && !STOP_WORDS.has(word.toLowerCase())) {
        pushFlag(word, 'name or project');
      }
    }
    // ALL-CAPS codenames (3+ letters) not in tech allowlist
    for (const m of corpus.matchAll(/\b([A-Z]{4,14})\b/g)) {
      const word = m[1];
      if (!TECH_PROPER_ALLOW.has(word)) {
        pushFlag(word, 'codename');
      }
    }

    return flags;
  }

  function redactTokenInPortrait(portrait = {}, token = '', replacement = '[redacted]') {
    const t = String(token || '').trim();
    if (!t) return portrait;
    const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'gi');
    const swap = (s) => String(s || '').replace(re, replacement).replace(/\s+/g, ' ').trim();
    return {
      ...portrait,
      headline: swap(portrait.headline),
      subhead: swap(portrait.subhead),
      fun_moment: swap(portrait.fun_moment),
      blind_spot: swap(portrait.blind_spot),
      obsessed_with: swap(portrait.obsessed_with),
      looking_for_note: swap(portrait.looking_for_note),
      chapters: (portrait.chapters || []).map((c) => ({ ...c, title: swap(c.title), desc: swap(c.desc) })),
      wins: (portrait.wins || []).map((w) => ({ ...w, title: swap(w.title), desc: swap(w.desc) })),
    };
  }

  function cleanHttpsUrl(raw) {
    if (!raw) return null;
    const trimmed = String(raw).trim();
    if (!trimmed) return null;
    try {
      const u = new URL(trimmed);
      if (u.protocol !== 'https:') return null;
      return u.toString().slice(0, 400);
    } catch {
      return null;
    }
  }

  function sanitizeEditorialPortrait(input = {}) {
    const headline = cleanString(input.headline, 96);
    if (!headline || headline.length < 3) {
      const err = new Error('A short headline is required for your portrait.');
      err.statusCode = 400;
      throw err;
    }

    const chapters = Array.isArray(input.chapters)
      ? input.chapters
          .filter((c) => c && typeof c === 'object' && cleanString(c.title, 90))
          .slice(0, 4)
          .map((c) => ({
            title: cleanString(c.title, 90),
            count: cleanString(c.count || '', 32),
            desc: cleanString(c.desc || '', 220),
          }))
      : [];

    const wins = Array.isArray(input.wins)
      ? input.wins
          .filter((w) => w && typeof w === 'object' && cleanString(w.title, 90))
          .slice(0, 3)
          .map((w) => ({
            title: cleanString(w.title, 90),
            desc: cleanString(w.desc || '', 220),
          }))
      : [];

    const rawInk = String(input.ink_accent || 'vermilion').trim().toLowerCase();
    const inkAccent = Object.hasOwn(INK_ACCENTS, rawInk) ? rawInk : 'vermilion';

    const portrait = {
      headline,
      subhead: cleanString(input.subhead || '', 240),
      stats_line: cleanString(input.stats_line || 'Claude Code /insights', 120),
      chapters,
      wins,
      fun_moment: cleanString(input.fun_moment || '', 360),
      blind_spot: cleanString(input.blind_spot || '', 260),
      obsessed_with: cleanString(input.obsessed_with || '', 220),
      looking_for_note: cleanString(input.looking_for_note || '', 260),
      ink_accent: inkAccent,
      contact_url: cleanHttpsUrl(input.contact_url),
      open_to_connect: input.open_to_connect === true, // opt-in: anything but an explicit yes is no
    };

    return {
      ...portrait,
      search_tokens: extractSemanticTokens(portrait),
    };
  }

  function tokenizePhrase(text) {
    const words = String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9+#/-]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && w.length <= 24 && !STOP_WORDS.has(w));
    const out = new Set(words);
    // Add meaningful 2-word bigrams (e.g. "voice bots", "agent fleet", "cloud deploys")
    for (let i = 0; i < words.length - 1; i++) {
      out.add(`${words[i]} ${words[i + 1]}`);
    }
    return [...out];
  }

  function extractSemanticTokens(portrait = {}) {
    const text = [
      portrait.headline,
      portrait.subhead,
      portrait.obsessed_with,
      portrait.looking_for_note,
      portrait.blind_spot,
      ...(portrait.chapters || []).map((c) => `${c.title} ${c.desc}`),
      ...(portrait.wins || []).map((w) => `${w.title} ${w.desc}`),
    ].join(' ');
    return tokenizePhrase(text).slice(0, 64);
  }

  /**
   * Semantic Obsession & Puzzle-Piece Matcher:
   *  - Complementary fit: A's `looking_for_note` + `blind_spot` overlapping B's `chapters` + `wins` + `obsessed_with` (and vice versa!)
   *  - Shared obsession overlap: A's `obsessed_with` + `chapters` overlapping B's `obsessed_with` + `chapters`
   */
  function scoreSemanticObsessionMatch(a = {}, b = {}) {
    const aStrengths = new Set(tokenizePhrase([a.headline, a.obsessed_with, ...(a.chapters || []).map((c) => `${c.title} ${c.desc}`), ...(a.wins || []).map((w) => w.title)].join(' ')));
    const aNeeds = new Set(tokenizePhrase([a.looking_for_note, a.blind_spot].join(' ')));
    const bStrengths = new Set(tokenizePhrase([b.headline, b.obsessed_with, ...(b.chapters || []).map((c) => `${c.title} ${c.desc}`), ...(b.wins || []).map((w) => w.title)].join(' ')));
    const bNeeds = new Set(tokenizePhrase([b.looking_for_note, b.blind_spot].join(' ')));

    const bHelpsA = [...aNeeds].filter((t) => bStrengths.has(t));
    const aHelpsB = [...bNeeds].filter((t) => aStrengths.has(t));
    const sharedObsessions = [...aStrengths].filter((t) => bStrengths.has(t));

    // Prefer crisp bigrams or longer domain terms when explaining why two builders click
    const pickBestTerms = (list, limit = 3) => {
      const sorted = [...new Set(list)].sort((x, y) => (y.includes(' ') ? 100 : 0) + y.length - ((x.includes(' ') ? 100 : 0) + x.length));
      const chosen = [];
      for (const term of sorted) {
        if (chosen.some((c) => c.includes(term) || term.includes(c))) continue;
        chosen.push(term);
        if (chosen.length >= limit) break;
      }
      return chosen;
    };

    const bestBHelpsA = pickBestTerms(bHelpsA, 2);
    const bestAHelpsB = pickBestTerms(aHelpsB, 2);
    const bestShared = pickBestTerms(sharedObsessions, 3);

    const compScore = Math.min(40, (bHelpsA.length * 7) + (aHelpsB.length * 7));
    const sharedScore = Math.min(35, sharedObsessions.length * 4.5);
    const score = Math.max(58, Math.min(98, Math.round(52 + compScore + sharedScore)));

    const whoB = b.gh_handle ? `@${b.gh_handle}` : (b.headline || 'this builder');
    let why = '';
    if (bestBHelpsA.length && bestAHelpsB.length) {
      why = `${whoB} is deep in ${bestBHelpsA.join(' & ')} (right where you want leverage), while you bring ${bestAHelpsB.join(' & ')}.`;
    } else if (bestBHelpsA.length) {
      why = `${whoB} has real mileage in ${bestBHelpsA.join(' & ')}, matching what you're looking to solve right now.`;
    } else if (bestShared.length) {
      why = `Strong shared obsession around ${bestShared.join(', ')} — worth trading notes on how you each approach it.`;
    } else {
      why = `Complementary builder perspective from ${whoB} — different stack, adjacent momentum.`;
    }

    return {
      score,
      why,
      shared_topics: bestShared,
      complementary_topics: [...new Set([...bestBHelpsA, ...bestAHelpsB])].slice(0, 4),
    };
  }

  function claudeRedactPrompt() {
    return [
      'Read my ~/.claude/usage-data/report.html (or run /insights first if missing) and distill my last month into a 1-of-1 public Vibestats Editorial Portrait JSON.',
      'PRIVACY RULE: Scrub every private person name, client/company name, dollar amount, email, and local file path while keeping the real craft, specific systems I built, and the funny moment.',
      'Return ONLY clean JSON with keys: headline (max 80 chars, bespoke editorial title — NOT a generic archetype), subhead (1 crisp sentence), stats_line, chapters (3 items: {title, count, desc}), wins (3 items: {title, desc}), fun_moment (rewritten punchy 2-sentence version of the fun ending), blind_spot (1 honest sentence), obsessed_with (3 concrete themes), looking_for_note (1 natural sentence about who would be magical to meet or jam with).',
    ].join('\n');
  }

  global.VibeReportParser = {
    INK_ACCENTS,
    INK_IDS,
    parseClaudeInsightsHtml,
    detectPrivacyFlags,
    redactTokenInPortrait,
    sanitizeEditorialPortrait,
    extractSemanticTokens,
    scoreSemanticObsessionMatch,
    claudeRedactPrompt,
  };
})(typeof window !== 'undefined' ? window : globalThis);
