import lexicon from './lexicon.js';

export const kinds = {
  person: 'Person',
  email: 'Email',
  phone: 'Phone',
  url: 'URL',
  ip: 'IP address',
  identifier: 'Identifier',
  organization: 'Organization',
  location: 'Location',
  role: 'Role',
  age: 'Age',
  room: 'Room or floor',
  tenure: 'Tenure',
  time: 'Time',
};

const direct = new Set(['person', 'email', 'phone', 'url', 'ip', 'identifier']);
const structured = new Set(['email', 'phone', 'url', 'ip', 'identifier']);
const given = new Set(lexicon.given);
const family = new Set(lexicon.family);
const avoidName = new Set(['Dear', 'Hi', 'Hello', 'May', 'Will', 'Bill', 'Mark', 'June', 'April', 'August']);

const escaped = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const choice = words => [...new Set(words)].sort((a, b) => b.length - a.length).map(escaped).join('|');
const word = String.raw`[\p{Lu}][\p{L}\p{M}'’.-]*`;
const left = String.raw`(?<![\p{L}\p{M}\d_])`;
const right = String.raw`(?![\p{L}\p{M}\d_])`;
const placeTerms = choice(lexicon.places);
const roleDescriptors = choice([...lexicon.jobDescriptors, 'junior', 'principal', 'assistant', 'acting']);
const roleAreas = choice([...lexicon.jobAreas, 'math', 'mathematics', 'science', 'history', 'english', 'music', 'software']);
const roleTypes = choice([
  ...lexicon.jobTypes, 'teacher', 'professor', 'nurse', 'doctor', 'librarian', 'analyst', 'developer',
  'designer', 'technician', 'therapist', 'accountant', 'receptionist', 'coach', 'principal', 'editor',
]);

const calendarPeriods = choice([
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  'morning', 'afternoon', 'evening', 'night', 'week', 'weekend', 'month', 'quarter', 'year', 'term',
  'spring', 'summer', 'autumn', 'fall', 'winter',
]);

const definitions = [
  ['email', /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[a-z]{2,}/giu, 'Email address pattern'],
  ['url', /\b(?:https?:\/\/|www\.)[^\s<>"']+[^\s<>"'.,);!?:\]]/giu, 'Web address pattern'],
  ['phone', /(?<![\w@.+-])(?:\+\d{1,3}[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]?\d{3}[ .-]?\d{4}(?:\s*(?:x|ext\.?|#)\s*\d{1,7})?(?![\w+-]|\.\d)/gi, 'Phone number pattern'],
  ['ip', /(?<![.:\w])(?:\d{1,3}\.){3}\d{1,3}(?!\d|\.\d)/g, 'IPv4 address pattern',
    match => match[0].split('.').every(part => Number(part) <= 255)],
  ['ip', /(?<![\w:])(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}(?![\w:])/gi, 'Full IPv6 address pattern'],
  ['identifier', /(?<![\w-])\d{3}-\d{2}-\d{4}(?![\w-])/g, 'US Social Security number pattern'],
  ['identifier', /(?<!\d)\d(?:[ -]?\d){12,18}(?![ -]?\d)/g, 'Payment card number with a valid checksum',
    match => luhn(match[0])],
  ['organization', new RegExp(left + word + String.raw`(?:[ \t]+` + word + String.raw`){0,3}[,]?[ \t]+(?:Inc|LLC|LLP|Ltd|PLC|Corporation|Corp|GmbH|Company|Group|University|Hospital|Foundation|Institute)\b\.?`, 'gu'),
    'Named organization with a legal or institutional suffix'],
  ['organization', new RegExp(left + choice([
    'Acme', 'Amazon', 'Google', 'Microsoft', 'Apple', 'OpenAI', 'IBM', 'NASA', 'Red Cross',
    'Wikimedia Foundation', 'Bank of America', 'World Health Organization', 'United Nations',
  ]) + right, 'gu'), 'Organization word list'],
  ['location', new RegExp(left + '(?:' + placeTerms + ')' + right, 'gu'), 'Place word list'],
  ['location', new RegExp(left + String.raw`(?:[Cc]ity|[Tt]own|[Cc]ounty)(?: of[ \t]+|:[ \t]*)`
    + '(' + word + '(?:[ \\t]+' + word + '){0,2})', 'gu'), 'Location after a city, town, or county cue', undefined, 1],
  ['role', new RegExp(left + '(?:(?:' + roleDescriptors + ')[ \\t]+)?(?:(?:' + roleAreas
    + ')[ \\t]+)?(?:' + roleTypes + ')' + right, 'giu'), 'Job title word list'],
  ['age', /\b(\d{1,3})(?:(?:[ -]years?[ -](?:old|of age))|[ \t]+old)\b/gi, 'Age followed by an age cue', undefined, 1],
  ['age', /\b(?:age(?:d)?[ :]+)(\d{1,3})\b/gi, 'Age after an age cue', undefined, 1],
  ['room', /\b(?:(?:room|floor|unit|apartment|suite)[ \t]+[a-z]?\d+[a-z]?|(?:\d+(?:st|nd|rd|th)|ground|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)[ -]floor|corner[ -](?:room|unit|office|apartment))\b/gi, 'Room, floor, or unit description'],
  ['tenure', /\b(?:newly[ -](?:appointed|hired|promoted)|new hire|first[ -]year|recently[ -](?:hired|appointed|promoted))\b/gi, 'Tenure or recent appointment cue'],
  ['time', new RegExp(left + String.raw`(?:last|this|next)[ \t]+(?:` + calendarPeriods + ')' + right, 'giu'),
    'Relative calendar phrase'],
];

function luhn(value) {
  const digits = value.replace(/\D/g, '');
  let sum = 0;
  for (let i = digits.length - 1, double = false; i >= 0; i--, double = !double) {
    const digit = Number(digits[i]) * (double ? 2 : 1);
    sum += digit > 9 ? digit - 9 : digit;
  }
  return !/^(\d)\1+$/.test(digits) && sum % 10 === 0;
}

const overlaps = (a, b) => a.start < b.end && b.start < a.end;
const contains = (a, b) => a.start <= b.start && a.end >= b.end;

function ruleMatches(text) {
  const matches = [];
  for (const [kind, pattern, reason, keep = () => true, group = 0] of definitions) {
    for (const match of text.matchAll(pattern)) {
      if (!keep(match)) continue;
      const start = match.index + (group ? match[0].indexOf(match[group]) : 0);
      matches.push({ start, end: start + match[group].length, kind, reason, source: 'rules' });
    }
  }

  const names = [...text.matchAll(/(?<![\p{L}\p{M}\d_])[\p{Lu}][\p{L}\p{M}]+(?:['’\-][\p{Lu}\p{L}\p{M}]+)*/gu)];
  for (const [index, match] of names.entries()) {
    const value = match[0];
    const next = names[index + 1];
    const end = match.index + value.length;
    const hasSurname = next && /^[ \t]+$/.test(text.slice(end, next.index)) && family.has(next[0]);
    const hasHonorific = /\b(?:Mr|Mrs|Ms|Mx|Dr|Prof)\.?[ \t]+$/.test(text.slice(Math.max(0, match.index - 20), match.index));
    if (!(given.has(value) && !avoidName.has(value)) && !(family.has(value) && hasHonorific)) continue;
    matches.push({
      start: match.index,
      end: hasSurname ? next.index + next[0].length : end,
      kind: 'person',
      reason: hasSurname ? 'Given name and surname word lists' : 'Name word list',
      source: 'rules',
    });
  }
  return matches;
}

export function maskRanges(candidates) {
  const ranges = candidates.filter(item => item.selected).map(({ start, end }) => ({ start, end }));
  ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [];
  for (const range of ranges) {
    const last = merged.at(-1);
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else merged.push(range);
  }
  return merged;
}

export function redact(text, candidates) {
  const parts = [];
  let cursor = 0;
  for (const { start, end } of maskRanges(candidates)) {
    parts.push(text.slice(cursor, start), '[REDACTED]');
    cursor = end;
  }
  parts.push(text.slice(cursor));
  return parts.join('');
}

function priority(item) {
  if (structured.has(item.kind)) return 3;
  if (item.source === 'ai') return 2;
  return 1;
}

function chooseCandidates(matches) {
  const ordered = matches.toSorted((a, b) => priority(b) - priority(a)
    || (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  const candidates = [];
  for (const match of ordered) {
    if (candidates.some(other => contains(other, match)
      && (other.kind === match.kind || structured.has(other.kind)
        || (other.source === 'ai' && match.source === 'rules' && !direct.has(match.kind)
          && ['organization', 'location'].includes(match.kind))
        || (other.source === 'ai' && match.kind === 'person')))) continue;
    candidates.push(match);
  }
  return candidates.sort((a, b) => a.start - b.start || b.end - a.end);
}

function mergeAdjacent(text, candidates) {
  const merged = [];
  for (const candidate of candidates) {
    const previous = merged.at(-1);
    if (!previous || candidate.start < previous.end) {
      merged.push(candidate);
      continue;
    }

    const gap = text.slice(previous.end, candidate.start);
    // BERT can tag a place name's building suffix as a separate organization.
    const continuesLocation = previous.kind === 'location' && candidate.kind === 'organization'
      && previous.source === 'ai' && candidate.source === 'ai' && gap.length > 0
      && /^(?:House|Hall|Building)$/.test(text.slice(candidate.start, candidate.end));
    if (!/^[ \t]*$/.test(gap) || !(previous.kind === candidate.kind || continuesLocation)) {
      merged.push(candidate);
      continue;
    }

    const preferred = priority(previous) >= priority(candidate) ? previous : candidate;
    merged[merged.length - 1] = {
      ...preferred,
      start: previous.start,
      end: candidate.end,
      kind: previous.kind,
      reason: previous.reason === candidate.reason
        ? previous.reason : `${previous.reason}. ${candidate.reason}`,
    };
  }
  return merged;
}

function groupClues(text, candidates) {
  const groups = [];
  for (const clue of candidates.filter(item => !direct.has(item.kind))) {
    let group = groups.at(-1);
    if (!group || clue.start - group.end > 100 || clue.end - group.start > 200
      || /\n|[.!?](?:\s|$)/.test(text.slice(group.end, clue.start))) {
      group = { start: clue.start, end: clue.end, clues: [] };
      groups.push(group);
    }
    group.end = Math.max(group.end, clue.end);
    group.clues.push(clue);
  }
  return groups;
}

export function analyzeClues(text, nerMatches = []) {
  const chosen = chooseCandidates([...ruleMatches(text), ...nerMatches]);
  const candidates = mergeAdjacent(text, chosen).map((item, id) => ({
    ...item, id, selected: direct.has(item.kind), score: 0,
  }));
  const riskGroups = [];
  for (const group of groupClues(text, candidates)) {
    // Intersecting spans describe one clue, even when detectors use different labels.
    const independent = [];
    for (const item of group.clues.toSorted((a, b) => priority(b) - priority(a)
      || (b.end - b.start) - (a.end - a.start))) {
      if (!independent.some(other => overlaps(other, item))) independent.push(item);
    }
    const types = [...new Set(independent.map(item => item.kind))];
    for (const item of group.clues) {
      item.score = types.length;
      item.selected = types.length >= 2;
    }
    if (types.length >= 2) {
      riskGroups.push({ start: group.start, end: group.end, score: types.length, kinds: types });
    }
  }
  return { candidates, riskGroups };
}
