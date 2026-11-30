const kindLabels = {
  person: ['FIRSTNAME', 'MIDDLENAME', 'LASTNAME'],
  organization: ['COMPANYNAME'],
  location: ['CITY', 'STATE', 'COUNTY', 'COUNTRY'],
  role: ['JOBTITLE'],
  email: ['EMAIL'],
  phone: ['PHONENUMBER'],
  url: ['URL'],
  ip: ['IP', 'IPV4', 'IPV6'],
  identifier: ['SSN', 'CREDITCARDNUMBER'],
  age: ['AGE'],
  room: ['SECONDARYADDRESS'],
  tenure: [],
};
const labelKind = new Map(Object.entries(kindLabels).flatMap(([kind, labels]) => labels.map(label => [label, kind])));
const divide = (value, total) => total ? value / total : null;

const counters = () => ({ gold: 0, full: 0, typed_full: 0, partial: 0 });
const chars = () => ({ masked_chars: 0, wrongly_masked_chars: 0, unannotated_chars: 0 });

function fieldStats(group) {
  return {
    ...group,
    recall: divide(group.full, group.gold),
    miss_rate: divide(group.gold - group.full, group.gold),
    typed_recall: divide(group.typed_full, group.gold),
  };
}

function errorStats(group) {
  return {
    ...group,
    false_discovery_rate: divide(group.wrongly_masked_chars, group.masked_chars),
    false_positive_rate: divide(group.wrongly_masked_chars, group.unannotated_chars),
  };
}

function cover(text, spans) {
  const covered = new Uint8Array(text.length);
  for (const { start, end } of spans) {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > text.length || start >= end) {
      throw new Error(`Invalid text span [${start}, ${end})`);
    }
    covered.fill(1, start, end);
  }
  return covered;
}

function observed(covered, meaningful, start, end) {
  let hit = 0;
  let total = 0;
  for (let i = start; i < end; i++) {
    if (meaningful[i]) {
      total++;
      if (covered?.[i]) hit++;
    }
  }
  if (!total) throw new Error('A reference field is only whitespace.');
  return { complete: total === hit, touched: hit > 0 };
}

function nonspace(text) {
  return Uint8Array.from(text.split(''), char => Number(!/\s/.test(char)));
}

function percentErrors(totals, gold, pred, meaningful) {
  for (let i = 0; i < meaningful.length; i++) {
    if (!meaningful[i]) continue;
    if (!gold[i]) totals.unannotated_chars++;
    if (!pred[i]) continue;
    totals.masked_chars++;
    if (!gold[i]) totals.wrongly_masked_chars++;
  }
}

function updateHits(stats, full, typed) {
  stats.gold++;
  if (full.complete) stats.full++;
  else if (full.touched) stats.partial++;
  if (typed.complete) stats.typed_full++;
}

export function scorePii(rows, results) {
  const byLabel = {};
  const byKind = Object.fromEntries(Object.keys(kindLabels).map(kind => [kind, { ...counters(), ...chars() }]));
  const overall = { ...counters(), ...chars() };
  let riskGroups = 0;
  let aiProposals = 0;

  for (const { text, gold, id } of rows) {
    const result = results.get(id);
    const active = result.candidates.filter(candidate => candidate.selected);
    const meaningful = nonspace(text);
    const pred = cover(text, active);
    const predByKind = {};
    riskGroups += result.riskGroups.length;
    aiProposals += result.candidates.filter(candidate => candidate.source === 'ai').length;
    percentErrors(overall, cover(text, gold), pred, meaningful);

    for (const [kind, labels] of Object.entries(kindLabels)) {
      const typed = cover(text, active.filter(item => item.kind === kind));
      predByKind[kind] = typed;
      const typedGold = cover(text, gold.filter(item => labels.includes(item.label)));
      percentErrors(byKind[kind], typedGold, typed, meaningful);
    }

    for (const { label, start, end } of gold) {
      const kind = labelKind.get(label);
      const goldHit = observed(pred, meaningful, start, end);
      const typedHit = observed(predByKind[kind], meaningful, start, end);
      byLabel[label] ??= counters();
      updateHits(overall, goldHit, typedHit);
      updateHits(byLabel[label], goldHit, typedHit);
      if (kind) updateHits(byKind[kind], goldHit, typedHit);
    }
  }

  return {
    documents: rows.length,
    overall: { ...fieldStats(overall), ...errorStats(overall) },
    by_kind: Object.fromEntries(Object.entries(byKind).map(([kind, c]) => [kind, {
      ...fieldStats(c), ...errorStats(c), labels: kindLabels[kind],
    }])),
    by_label: Object.fromEntries(Object.keys(byLabel).sort().map(label => [
      label, { ...fieldStats(byLabel[label]), detector_kind: labelKind.get(label) ?? null },
    ])),
    risk_groups: riskGroups,
    ai_proposals: aiProposals,
  };
}

export function scoreContext(rows, results) {
  const scores = {};
  const totals = { examples: 0, linkable_after: 0, no_full_clue_masked: 0, no_two_clue_group: 0 };
  const failure = {};

  for (const [index, { text, clues, match_counts, suite, variant }] of rows.entries()) {
    const key = `${suite}/${variant}`;
    const stats = scores[key] ??= { ...totals, examples: 0, linkable_after: 0, no_full_clue_masked: 0, no_two_clue_group: 0 };
    const result = results[index];
    const selected = result.candidates.filter(candidate => candidate.selected);
    const covered = cover(text, selected);
    const meaningful = nonspace(text);
    let visible = 0;
    let fullClues = 0;
    for (const { index: bit, start, end } of clues) {
      const { complete, touched } = observed(covered, meaningful, start, end);
      if (!touched) visible |= 1 << bit;
      if (complete) fullClues++;
    }
    const linkable = match_counts[visible] === 1;
    if (linkable && suite === 'teacher_roster') failure[key] ??= text;

    const groupMatch = result.riskGroups.some(group => clues.filter(clue => selected.some(candidate =>
      candidate.score >= 2 && candidate.start >= group.start && candidate.end <= group.end
      && candidate.start < clue.end && candidate.end > clue.start)).length >= 2);
    for (const item of [stats, totals]) {
      item.examples++;
      item.linkable_after += Number(linkable);
      item.no_full_clue_masked += Number(!fullClues);
      item.no_two_clue_group += Number(!groupMatch);
    }
  }

  const rates = values => ({
    ...values,
    miss_rate: divide(values.linkable_after, values.examples),
    no_full_clue_masked_rate: divide(values.no_full_clue_masked, values.examples),
    no_two_clue_group_rate: divide(values.no_two_clue_group, values.examples),
  });
  return {
    overall: rates(totals),
    by_suite: Object.fromEntries(Object.entries(scores).map(([key, values]) => [key, rates(values)])),
    synthetic_failure_examples: failure,
  };
}

// Chosen before running inference. Use three equally weighted hard classes and
// reject a detector that improves recall by masking too much additional text.
export function killTest(ai, rules) {
  const macro = metrics => (
    metrics.by_kind.person.recall + metrics.by_label.COMPANYNAME.recall + metrics.by_label.CITY.recall
  ) / 3;
  const withAI = macro(ai);
  const withoutAI = macro(rules);
  const recallGain = withAI - withoutAI;
  const excess = ai.overall.false_positive_rate - rules.overall.false_positive_rate;
  return {
    passed: recallGain >= 0.10 && excess <= 0.02,
    metric: 'Macro full-span recall over person names, company names, and cities',
    with_ai: withAI,
    without_ai: withoutAI,
    detail: {
      min_recall_gain: 0.10,
      observed_recall_gain: recallGain,
      max_false_positive_rate_increase: 0.02,
      observed_false_positive_rate_increase: excess,
    },
  };
}
