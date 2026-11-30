import { scan } from './engine-client.js';
import { kinds, maskRanges, redact } from './rules.js';

const get = id => document.getElementById(id);
const source = get('source-text');
const example = source.defaultValue;
const scanButton = get('scan');
const exampleButton = get('example');
const clearButton = get('clear');
const manualButton = get('manual');
const copyButton = get('copy');
const retryButton = get('retry-rules');
const status = get('status');
const counts = get('counts');
const legend = get('legend');
const markedText = get('marked-text');
const detail = get('candidate-detail');
const copyFallback = get('copy-fallback');
const copyText = get('copy-text');
const copyStatus = get('copy-status');
const initialDetail = [...detail.childNodes].map(node => node.cloneNode(true));

const categoryLabels = [
  ['person', 'Person'], ['organization', 'Organization'],
  ['location', 'Location'], ['combination', 'Combination'],
];
const namedKinds = new Set(['person', 'organization', 'location']);
const label = kind => kinds[kind] ?? 'Manual selection';
const clip = (value, length = 90) => value.length > length ? value.slice(0, length) + '…' : value;

let result;
let running = false;
let selection;
let returnMark;
let nextManualId;
let copyFeedbackTimer;
let copyRequest = 0;
let groups = [];
let groupByCandidate = new Map();
let candidatesById = new Map();

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, className, action) {
  const node = element('button', className, text);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function updateControls() {
  scanButton.disabled = !running && !source.value.trim();
  scanButton.setAttribute('aria-disabled', String(running || scanButton.disabled));
  source.readOnly = running;
  clearButton.disabled = running || !source.value;
  exampleButton.disabled = running;
  manualButton.hidden = !result || source.selectionStart === source.selectionEnd;
  get('manual-hint').hidden = !result;
  copyButton.disabled = !result?.candidates.some(item => item.selected);
}

function renderCounts() {
  const totals = new Map();
  for (const candidate of result?.candidates ?? []) {
    if (candidate.kind === 'manual') continue;
    const category = namedKinds.has(candidate.kind) ? candidate.kind : 'other';
    if (category === 'other' && groupByCandidate.has(candidate.id)) continue;
    totals.set(category, (totals.get(category) ?? 0) + 1);
  }
  totals.set('combination', groups.length);
  const categories = totals.has('other') ? [...categoryLabels, ['other', 'Other']] : categoryLabels;
  counts.replaceChildren();
  legend.replaceChildren();
  for (const [kind, name] of categories) {
    const count = element('li');
    const figure = element('strong', '', result ? totals.get(kind) ?? 0 : '–');
    count.append(element('span', '', name), figure);
    counts.append(count);

    const key = element('li');
    const swatch = element('span', `swatch swatch-${kind}`);
    swatch.setAttribute('aria-hidden', 'true');
    key.append(swatch, name);
    legend.append(key);
  }
}

function indexFindings() {
  groupByCandidate = new Map();
  candidatesById = new Map(result?.candidates.map(item => [item.id, item]));
  groups = (result?.riskGroups ?? []).map((group, index) => ({
    ...group, number: index + 1, members: [],
  }));
  let index = 0;
  for (const item of result?.candidates ?? []) {
    if (!item.score) continue;
    while (groups[index]?.end <= item.start) index++;
    const group = groups[index];
    if (group && group.start <= item.start && item.end <= group.end) {
      group.members.push(item);
      groupByCandidate.set(item.id, group);
    }
  }
}

function collectRuns(candidates, masks) {
  const ranges = [...candidates.map(item => ({ start: item.start, end: item.end, item })), ...masks];
  ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  const runs = [];
  for (const range of ranges) {
    let run = runs.at(-1);
    if (!run || range.start >= run.end) {
      run = { start: range.start, end: range.end, items: [], masks: [] };
      runs.push(run);
    }
    run.end = Math.max(run.end, range.end);
    if (range.item) run.items.push(range.item);
    else run.masks.push(range);
  }
  return runs;
}

function itemTarget(item) {
  return { type: 'item', id: item.id };
}

function groupTarget(group) {
  return { type: 'group', id: group.number };
}

function membersOf(run) {
  return [...new Set(run.items.map(item => groupByCandidate.get(item.id)).filter(Boolean))];
}

function renderRun(run) {
  const primary = run.items.find(item => item.kind === 'manual')
    ?? run.items.find(item => namedKinds.has(item.kind)) ?? run.items[0];
  const group = groupByCandidate.get(primary.id);
  const target = itemTarget(primary);
  const category = namedKinds.has(primary.kind) ? primary.kind : group ? 'combination' : 'other';
  const linkedGroups = membersOf(run);
  const excerpt = clip(source.value.slice(run.start, run.end));
  const name = label(primary.kind);
  const mark = button(undefined, `mark mark-${category}`, event => openDetail(target, event.currentTarget, run.items));
  mark.dataset.mark = `text-${primary.id}`;
  if (linkedGroups.length) {
    mark.classList.add('mark-linked');
    mark.dataset.groups = linkedGroups.map(linked => linked.number).join(' ');
  }
  mark.setAttribute('aria-controls', 'candidate-detail');
  mark.setAttribute('aria-label', `Review ${name}, ${run.masks.length ? 'contains redacted text' : excerpt}`);
  mark.dataset.target = `${target.type}-${target.id}`;

  let cursor = run.start;
  for (const mask of run.masks) {
    mark.append(source.value.slice(cursor, mask.start), element('span', 'redacted-token', '[REDACTED]'));
    cursor = mask.end;
  }
  mark.append(source.value.slice(cursor, run.end));

  const chunk = element('span', 'mark-run');
  chunk.append(mark);
  for (const linked of linkedGroups) {
    const number = button(linked.number, 'combination-key',
      event => openDetail(groupTarget(linked), event.currentTarget, run.items));
    number.dataset.mark = `number-${primary.id}-${linked.number}`;
    number.setAttribute('aria-controls', 'candidate-detail');
    number.setAttribute('aria-label', `Review combination ${linked.number} at ${run.masks.length ? 'redacted text' : excerpt}`);
    number.dataset.target = `group-${linked.number}`;
    chunk.append(number);
  }
  return chunk;
}

function syncHighlights() {
  const target = selection ? `${selection.type}-${selection.id}` : '';
  for (const mark of markedText.querySelectorAll('[data-target]')) {
    const active = target === mark.dataset.target;
    const inGroup = selection?.type === 'group' && mark.dataset.groups?.split(' ').includes(String(selection.id));
    mark.dataset.active = String(active || Boolean(inGroup));
    mark.setAttribute('aria-pressed', String(active));
  }
}

function renderDocument() {
  markedText.classList.toggle('empty', !result);
  if (!result) {
    markedText.textContent = running ? 'Looking for details on this device…' : 'Run a scan to find details to review.';
    get('redaction-count').textContent = '';
    return;
  }

  const masks = maskRanges(result.candidates);
  const fragment = document.createDocumentFragment();
  let cursor = 0;
  for (const run of collectRuns(result.candidates, masks)) {
    fragment.append(source.value.slice(cursor, run.start), renderRun(run));
    cursor = run.end;
  }
  fragment.append(source.value.slice(cursor));
  markedText.replaceChildren(fragment);
  get('redaction-count').textContent = `${masks.length} ${masks.length === 1 ? 'redaction' : 'redactions'}`;
  syncHighlights();
}

function openDetail(target, trigger, related) {
  if (trigger) returnMark = trigger.dataset.mark;
  selection = { ...target, related: related?.map(item => item.id) ?? [] };
  syncHighlights();
  renderDetail(true);
}

function backToMark() {
  const active = markedText.querySelector(`[data-mark="${returnMark}"]`)
    ?? markedText.querySelector('[aria-pressed="true"]') ?? markedText.querySelector('button');
  (active ?? scanButton).focus();
}

function itemList(items) {
  const list = element('ul', 'detail-list');
  list.setAttribute('role', 'list');
  for (const item of items) {
    const row = element('li');
    const excerpt = clip(source.value.slice(item.start, item.end));
    const control = button(excerpt, '', () => openDetail(itemTarget(item), null, items));
    control.setAttribute('aria-label', `Review ${label(item.kind)}, ${excerpt}`);
    row.append(control);
    list.append(row);
  }
  return list;
}

function renderDetail(moveFocus = false) {
  detail.replaceChildren();
  if (!selection) {
    detail.append(...initialDetail.map(node => node.cloneNode(true)));
    return;
  }

  const group = selection.type === 'group' ? groups[selection.id - 1] : undefined;
  const item = group ? undefined : candidatesById.get(selection.id);
  const members = group ? group.members : [item];
  const title = element('h3', 'candidate-title', group ? 'Combination' : label(item.kind));
  title.tabIndex = -1;
  if (group) title.append(element('span', 'combination-badge', group.number));
  const heading = element('div', 'panel-heading detail-heading');
  heading.append(title, button('Back to mark', 'text-button', backToMark));
  detail.append(heading);

  if (group) {
    const points = element('p', 'risk-points', `Risk score: ${group.score} points`);
    const types = group.kinds.map(label).join(', ');
    detail.append(points, element('p', 'subtle', `1 point each: ${types}.`), itemList(members));
  } else {
    detail.append(
      element('p', 'candidate-quote', source.value.slice(item.start, item.end)),
      element('p', 'subtle', item.reason + '.'),
    );
    const related = selection.related.filter(id => id !== item.id).map(id => candidatesById.get(id));
    if (related.length) {
      detail.append(element('p', 'subtle', 'Related marks'), itemList(related));
    }
  }

  const actions = element('div', 'detail-actions');
  const decision = members[0]?.decision;
  const sharedDecision = decision && members.every(member => member.decision === decision) ? decision : '';
  if (sharedDecision) {
    const message = sharedDecision === 'redact' ? 'Marked for redaction.' : 'Marked to keep.';
    detail.append(element('p', 'subtle decision', message));
    actions.append(button('Undo decision', 'button button-secondary', () => decide(members, '')));
  } else {
    actions.append(
      button('Redact', 'button button-primary', () => decide(members, 'redact')),
      button('Keep', 'button button-secondary', () => decide(members, 'keep')),
    );
  }
  detail.append(actions);
  if (moveFocus) title.focus();
}

function decide(members, decision) {
  for (const item of members) {
    item.decision = decision;
    item.selected = decision === 'redact';
  }
  renderDocument();
  renderDetail(true);
  clearCopyFeedback();
  updateControls();
}

function clearCopyFeedback() {
  copyRequest++;
  window.clearTimeout(copyFeedbackTimer);
  copyButton.textContent = 'Copy redacted text';
  copyFallback.hidden = true;
  copyText.value = '';
  copyStatus.textContent = '';
}

function resetReview() {
  result = undefined;
  selection = undefined;
  returnMark = undefined;
  clearCopyFeedback();
  retryButton.hidden = true;
  indexFindings();
  renderCounts();
  renderDocument();
  renderDetail();
  updateControls();
}

async function analyze({ useAI = true, initial = false } = {}) {
  if (running || !source.value.trim()) return;
  running = true;
  resetReview();
  status.textContent = useAI ? 'Starting local analysis…' : 'Checking text patterns…';
  try {
    const scanned = await scan(source.value, { useAI, onProgress: message => { status.textContent = message; } });
    // Candidate selection is a review decision in this UI. The original scores and spans are preserved.
    result = { ...scanned, candidates: scanned.candidates.map(item => ({ ...item, selected: false })) };
    nextManualId = result.candidates.length;
    indexFindings();
    renderCounts();
    renderDocument();
    status.textContent = !result.candidates.length
      ? 'No marks found. Read the document for details the scan may have missed.'
      : initial ? 'Example ready.'
      : useAI ? 'Scan complete.' : 'Rules-only scan complete.';
  } catch (error) {
    status.textContent = `Scan failed. ${error.message}`;
    retryButton.hidden = !useAI;
  } finally {
    running = false;
    if (!result) renderDocument();
    updateControls();
  }
}

function editSource(text) {
  source.value = text;
  resetReview();
  status.textContent = '';
  source.focus();
}

source.addEventListener('input', () => {
  resetReview();
  status.textContent = '';
});
source.addEventListener('select', updateControls);
source.addEventListener('selectionchange', updateControls);
scanButton.addEventListener('click', () => analyze());
exampleButton.addEventListener('click', () => editSource(example));
clearButton.addEventListener('click', () => editSource(''));
retryButton.addEventListener('click', () => {
  scanButton.focus();
  analyze({ useAI: false });
});

manualButton.addEventListener('click', () => {
  const { selectionStart: start, selectionEnd: end } = source;
  if (!result || start === end) return;
  const item = { id: nextManualId++, start, end, kind: 'manual', selected: true, score: 0,
    decision: 'redact', reason: 'Manually selected in the input' };
  result.candidates.push(item);
  result.candidates.sort((a, b) => a.start - b.start || b.end - a.end);
  indexFindings();
  clearCopyFeedback();
  renderDocument();
  const trigger = markedText.querySelector(`[data-mark="text-${item.id}"]`);
  openDetail(itemTarget(item), trigger, [item]);
  updateControls();
});

copyButton.addEventListener('click', async () => {
  if (!result?.candidates.some(item => item.selected)) return;
  const text = redact(source.value, result.candidates);
  clearCopyFeedback();
  const request = copyRequest;
  try {
    await navigator.clipboard.writeText(text);
    if (request !== copyRequest) return;
    copyStatus.textContent = 'Redacted text copied.';
    copyButton.textContent = 'Copied';
    copyFeedbackTimer = window.setTimeout(clearCopyFeedback, 2000);
  } catch {
    if (request !== copyRequest) return;
    copyText.value = text;
    copyFallback.hidden = false;
    copyText.focus();
    copyText.select();
    copyStatus.textContent = 'Clipboard access was unavailable. Copy the selected text using your keyboard.';
  }
});

resetReview();
analyze({ initial: true });
