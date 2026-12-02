import { ARCHETYPE_KEYS } from './signatures.js';

export const GOAL_LABELS = {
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

export const ARCHETYPE_LABELS = {
  orchestrator: 'Orchestrator',
  shipper: 'Shipper',
  architect: 'Architect',
  debugger: 'Debugger',
  polyglot: 'Polyglot',
  sprinter: 'Sprinter',
  deepdiver: 'Deep Diver',
  builder: 'Builder',
};

const ROLE_FIT = {
  'pair-coding': {
    builder: 16,
    shipper: 15,
    debugger: 13,
    sprinter: 12,
    orchestrator: 12,
    architect: 10,
    deepdiver: 10,
    polyglot: 9,
  },
  'pair-jam': {
    builder: 16,
    shipper: 15,
    debugger: 13,
    sprinter: 12,
    orchestrator: 12,
    architect: 10,
    deepdiver: 10,
    polyglot: 9,
  },
  'co-founder': {
    architect: 16,
    orchestrator: 16,
    builder: 14,
    shipper: 12,
    deepdiver: 10,
    debugger: 9,
    polyglot: 8,
    sprinter: 8,
  },
  'core-team': {
    architect: 15,
    shipper: 15,
    builder: 15,
    debugger: 14,
    orchestrator: 13,
    deepdiver: 12,
    polyglot: 11,
    sprinter: 9,
  },
  'sprint-contractor': {
    shipper: 16,
    debugger: 15,
    builder: 15,
    sprinter: 13,
    polyglot: 12,
    architect: 11,
    orchestrator: 10,
    deepdiver: 10,
  },
  hire: {
    shipper: 16,
    debugger: 14,
    builder: 14,
    architect: 12,
    polyglot: 12,
    orchestrator: 10,
    deepdiver: 10,
    sprinter: 9,
  },
  mentor: {
    architect: 16,
    deepdiver: 15,
    debugger: 13,
    orchestrator: 13,
    polyglot: 11,
    builder: 10,
    shipper: 9,
    sprinter: 7,
  },
  mentee: {
    sprinter: 14,
    builder: 13,
    shipper: 12,
    polyglot: 10,
    debugger: 9,
    architect: 8,
    orchestrator: 8,
    deepdiver: 7,
  },
};

const PAIR_FIT = {
  'pair-coding': {
    'architect:builder': 24,
    'builder:shipper': 23,
    'debugger:shipper': 23,
    'debugger:deepdiver': 22,
    'deepdiver:orchestrator': 22,
    'orchestrator:sprinter': 21,
    'architect:sprinter': 20,
    'builder:orchestrator': 20,
    'builder:sprinter': 19,
    'deepdiver:shipper': 18,
  },
  'pair-jam': {
    'architect:builder': 24,
    'builder:shipper': 23,
    'debugger:shipper': 23,
    'debugger:deepdiver': 22,
    'deepdiver:orchestrator': 22,
    'orchestrator:sprinter': 21,
    'architect:sprinter': 20,
    'builder:orchestrator': 20,
    'builder:sprinter': 19,
    'deepdiver:shipper': 18,
  },
  'co-founder': {
    'architect:shipper': 23,
    'builder:orchestrator': 22,
    'architect:builder': 21,
    'deepdiver:shipper': 19,
    'debugger:shipper': 18,
    'orchestrator:sprinter': 18,
  },
  'core-team': {
    'architect:shipper': 23,
    'architect:builder': 22,
    'builder:orchestrator': 22,
    'debugger:shipper': 22,
    'deepdiver:orchestrator': 20,
    'debugger:polyglot': 19,
  },
  'sprint-contractor': {
    'debugger:shipper': 23,
    'architect:shipper': 22,
    'builder:orchestrator': 22,
    'architect:builder': 21,
    'builder:shipper': 21,
    'orchestrator:shipper': 21,
  },
  hire: {
    'debugger:shipper': 22,
    'architect:builder': 21,
    'builder:shipper': 21,
    'debugger:polyglot': 19,
    'deepdiver:orchestrator': 18,
  },
  mentor: {
    'architect:sprinter': 21,
    'debugger:builder': 20,
    'deepdiver:shipper': 19,
    'orchestrator:sprinter': 18,
    'architect:polyglot': 17,
  },
  mentee: {
    'architect:sprinter': 21,
    'debugger:builder': 20,
    'deepdiver:shipper': 19,
    'orchestrator:sprinter': 18,
    'architect:polyglot': 17,
  },
};

const GOAL_FACET_WEIGHTS = {
  'pair-coding': {
    build_energy: 0.22,
    shipping_velocity: 0.18,
    debug_patience: 0.18,
    tool_orchestration: 0.16,
    system_design: 0.12,
    deep_focus: 0.1,
    stack_breadth: 0.04,
  },
  'pair-jam': {
    build_energy: 0.22,
    shipping_velocity: 0.18,
    debug_patience: 0.18,
    tool_orchestration: 0.16,
    system_design: 0.12,
    deep_focus: 0.1,
    stack_breadth: 0.04,
  },
  'co-founder': {
    system_design: 0.24,
    build_energy: 0.2,
    tool_orchestration: 0.18,
    shipping_velocity: 0.14,
    debug_patience: 0.1,
    deep_focus: 0.08,
    stack_breadth: 0.06,
  },
  'core-team': {
    system_design: 0.2,
    shipping_velocity: 0.2,
    build_energy: 0.18,
    debug_patience: 0.18,
    tool_orchestration: 0.12,
    deep_focus: 0.06,
    stack_breadth: 0.06,
  },
  'sprint-contractor': {
    shipping_velocity: 0.24,
    debug_patience: 0.22,
    build_energy: 0.18,
    tool_orchestration: 0.14,
    system_design: 0.1,
    stack_breadth: 0.06,
    deep_focus: 0.06,
  },
  hire: {
    shipping_velocity: 0.22,
    debug_patience: 0.2,
    build_energy: 0.18,
    stack_breadth: 0.14,
    system_design: 0.12,
    tool_orchestration: 0.08,
    deep_focus: 0.06,
  },
  mentor: {
    system_design: 0.24,
    deep_focus: 0.22,
    debug_patience: 0.18,
    tool_orchestration: 0.14,
    stack_breadth: 0.1,
    build_energy: 0.08,
    shipping_velocity: 0.04,
  },
  mentee: {
    build_energy: 0.22,
    shipping_velocity: 0.2,
    stack_breadth: 0.16,
    tool_orchestration: 0.14,
    debug_patience: 0.1,
    system_design: 0.1,
    deep_focus: 0.08,
  },
};

const FACET_LABELS = {
  shipping_velocity: 'shipping velocity',
  system_design: 'system design',
  debug_patience: 'debug patience',
  tool_orchestration: 'tool orchestration',
  stack_breadth: 'stack breadth',
  deep_focus: 'deep focus',
  build_energy: 'build energy',
};

export function supplyModesForGoal(goal) {
  switch (goal) {
    case 'hire':
      return ['sprint-contractor', 'core-team', 'hire'];
    case 'sprint-contractor':
      return ['sprint-contractor', 'core-team', 'hire'];
    case 'core-team':
      return ['core-team', 'sprint-contractor', 'co-founder', 'hire'];
    case 'pair-coding':
    case 'pair-jam':
      return ['pair-coding', 'pair-jam'];
    case 'co-founder':
      return ['co-founder', 'core-team'];
    case 'mentor':
      return ['mentee', 'mentor'];
    case 'mentee':
      return ['mentor', 'mentee'];
    default:
      return goal ? [goal] : [];
  }
}

function clampScore(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function pairKey(a, b) {
  return [a, b].sort().join(':');
}

export function cleanSeekerArchetype(value) {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw == null || raw === '' || raw === 'any') return null;
  const archetype = String(raw).trim().toLowerCase();
  if (!ARCHETYPE_KEYS.includes(archetype)) {
    const err = new Error('Invalid seeker archetype');
    err.statusCode = 400;
    throw err;
  }
  return archetype;
}

export function intentBonus(goal, lookingFor, availabilityModes = []) {
  const modes = new Set(Array.isArray(availabilityModes) ? availabilityModes : []);
  if (lookingFor && lookingFor !== 'idle') modes.add(lookingFor);
  if (!modes.size) return 0;

  if (goal === 'hire') {
    if (modes.has('sprint-contractor') || modes.has('core-team')) return 25;
    if (modes.has('hire')) return 20;
    return 8;
  }
  if (goal === 'sprint-contractor') {
    if (modes.has('sprint-contractor')) return 25;
    if (modes.has('core-team')) return 20;
    if (modes.has('hire')) return 16;
    return 8;
  }
  if (goal === 'core-team') {
    if (modes.has('core-team')) return 25;
    if (modes.has('sprint-contractor')) return 21;
    if (modes.has('co-founder') || modes.has('hire')) return 18;
    return 8;
  }
  if (goal === 'mentor') {
    if (modes.has('mentee')) return 24;
    if (modes.has('mentor')) return 22;
    return 8;
  }
  if (goal === 'mentee') {
    if (modes.has('mentor')) return 24;
    if (modes.has('mentee')) return 22;
    return 8;
  }
  if ((goal === 'pair-coding' || goal === 'pair-jam') && (modes.has('pair-coding') || modes.has('pair-jam'))) {
    return 22;
  }
  if (modes.has(goal)) return 22;
  return 8;
}

function archetypeBonus(goal, candidateArchetype, seekerArchetype) {
  if (seekerArchetype) {
    if (seekerArchetype === candidateArchetype) return goal === 'co-founder' ? 6 : 10;
    return PAIR_FIT[goal]?.[pairKey(seekerArchetype, candidateArchetype)] || 12;
  }
  return ROLE_FIT[goal]?.[candidateArchetype] || 8;
}

function facetGoalSignal(goal, candidateFacets = []) {
  const weights = GOAL_FACET_WEIGHTS[goal];
  if (!weights || !Array.isArray(candidateFacets) || !candidateFacets.length) {
    return { bonus: 0, focus: null };
  }

  let weighted = 0;
  let top = null;
  for (const facet of candidateFacets) {
    const id = facet?.id;
    const weight = weights[id] || 0;
    const value = clampScore(facet?.value);
    if (!weight) continue;
    weighted += value * weight;
    if (!top || (value * weight) > top.weighted) {
      top = {
        id,
        label: FACET_LABELS[id] || id,
        value,
        weighted: value * weight,
      };
    }
  }

  if (!top) return { bonus: 0, focus: null };
  return {
    bonus: Math.round(weighted * 0.12),
    focus: {
      id: top.id,
      label: top.label,
      value: top.value,
    },
  };
}

function levelFor(score) {
  if (score >= 90) return 'strong';
  if (score >= 80) return 'good';
  return 'available';
}

function primarySupplyLabel(goal, lookingFor, availabilityModes = []) {
  const modes = new Set(Array.isArray(availabilityModes) ? availabilityModes : []);
  if (lookingFor && lookingFor !== 'idle') modes.add(lookingFor);
  for (const preferred of supplyModesForGoal(goal)) {
    if (modes.has(preferred)) return GOAL_LABELS[preferred]?.toLowerCase() || preferred;
  }
  if (lookingFor && lookingFor !== 'idle') {
    return GOAL_LABELS[lookingFor]?.toLowerCase() || lookingFor;
  }
  const first = [...modes][0];
  return first ? (GOAL_LABELS[first]?.toLowerCase() || first) : null;
}

function reasonFor({ goal, lookingFor, availabilityModes, candidateArchetype, seekerArchetype, pairBonus, facetFocus }) {
  const candidateLabel = ARCHETYPE_LABELS[candidateArchetype] || candidateArchetype;
  const matchedLabel = primarySupplyLabel(goal, lookingFor, availabilityModes);
  const intentText = matchedLabel
    ? `active ${matchedLabel} intent`
    : 'recent public profile';

  if (!seekerArchetype) {
    return `${candidateLabel} profile with ${intentText}.${facetFocus ? ` Facet fit: ${facetFocus.label}.` : ''}`;
  }

  const seekerLabel = ARCHETYPE_LABELS[seekerArchetype] || seekerArchetype;
  const complement = pairBonus >= 20 ? 'strong complement' : pairBonus >= 14 ? 'clean complement' : 'shared-style fit';
  return `${seekerLabel} + ${candidateLabel}: ${complement}, ${intentText}.${facetFocus ? ` Facet fit: ${facetFocus.label}.` : ''}`;
}

export function goalFit({
  goal,
  lookingFor,
  availabilityModes = [],
  candidateArchetype,
  seekerArchetype = null,
  signal = 0,
  candidateFacets = [],
}) {
  const normalizedSeeker = cleanSeekerArchetype(seekerArchetype);
  const signalScore = clampScore(signal);
  const pairBonus = archetypeBonus(goal, candidateArchetype, normalizedSeeker);
  const facetSignal = facetGoalSignal(goal, candidateFacets);
  const score = Math.max(
    55,
    Math.min(
      99,
      48 + intentBonus(goal, lookingFor, availabilityModes) + pairBonus + facetSignal.bonus + Math.round(signalScore * 0.07),
    ),
  );

  return {
    score,
    level: levelFor(score),
    facet_focus: facetSignal.focus,
    reason: reasonFor({
      goal,
      lookingFor,
      availabilityModes,
      candidateArchetype,
      seekerArchetype: normalizedSeeker,
      pairBonus,
      facetFocus: facetSignal.focus,
    }),
  };
}
