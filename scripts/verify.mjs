import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { analyzeClues } from '../docs/rules.js';

const base = '/quasi-id-redactor/';
const screenshots = new URL('../screens/', import.meta.url);
const axe = fileURLToPath(new URL('../node_modules/axe-core/axe.min.js', import.meta.url));
const privacy = 'Runs in your browser. No sign-up, no key — your data never leaves your device.';
const sampleCounts = ['Person\n0', 'Organization\n1', 'Location\n1', 'Combination\n1'];
const copyName = 'Copy redacted text';

const hash = createHash('sha256');
for (const index of [0, 1]) {
  const part = new URL(`../docs/models/Xenova/bert-base-NER/onnx/model_quantized.onnx.part${index}`, import.meta.url);
  for await (const buffer of createReadStream(part)) hash.update(buffer);
}
assert.equal(hash.digest('hex'), 'caaee70a5518ec7f9e46e5308fcc9263a8c227703a9ce46cf61c69a552349648');
console.log('Both model parts reconstruct the original weight SHA-256.');

const mergedAndSeparate = 'Qxzv Plkj. Brzx\nCqjk';
const pieces = [0, 5, 11, 16].map(start => ({
  start, end: start + 4, kind: 'location', source: 'ai', reason: 'Model span',
}));
assert.deepEqual(analyzeClues(mergedAndSeparate, pieces).candidates
  .map(({ start, end }) => mergedAndSeparate.slice(start, end)), ['Qxzv Plkj', 'Brzx', 'Cqjk']);
const timedRole = 'A math teacher started next Friday.';
const { candidates, riskGroups } = analyzeClues(timedRole);
const time = candidates.find(candidate => candidate.kind === 'time');
assert.equal(timedRole.slice(time.start, time.end), 'next Friday');
assert.ok(riskGroups.some(group => group.score === 2 && group.kinds.includes('time')));

function namedButton(page, name) {
  return page.getByRole('button', { name, exact: true });
}

async function focused(locator) {
  return locator.evaluate(node => node === document.activeElement);
}

async function tabTo(page, locator, key = 'Tab') {
  for (let attempt = 0; attempt < 45; attempt++) {
    if (await locator.count() && await focused(locator)) return;
    await page.keyboard.press(key);
  }
  assert.fail(`Could not reach ${locator} with ${key}`);
}

async function verifyFocus(locator) {
  const focus = await locator.evaluate(node => ({
    visible: node.matches(':focus-visible'),
    outline: getComputedStyle(node).outlineStyle,
    width: parseFloat(getComputedStyle(node).outlineWidth),
  }));
  assert.deepEqual(focus, { visible: true, outline: 'solid', width: 3 });
}

function ratio(first, second) {
  const luminance = hex => {
    const values = hex.match(/[0-9a-f]{2}/gi).map(channel => parseInt(channel, 16) / 255);
    const [r, g, b] = values.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

async function auditContrast(page) {
  const textPairs = [
    ...['paper', 'page', 'quiet', 'chip', 'hover', 'mark-person', 'mark-organization', 'mark-location', 'mark-other'].map(background => ['ink', background]),
    ...['paper', 'page', 'quiet'].map(background => ['muted', background]),
    ['on-ink', 'ink'], ['on-ink', 'muted'],
  ];
  const controlPairs = [
    ...['paper', 'page', 'quiet', 'hover'].map(background => ['control-line', background]),
    ...['paper', 'page', 'quiet', 'hover', 'mark-person', 'mark-organization', 'mark-location', 'mark-other']
      .map(background => ['focus', background]),
  ];
  const colors = await page.evaluate(names => {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries(names.map(name => [name, style.getPropertyValue('--' + name).trim()]));
  }, [...new Set([...textPairs, ...controlPairs].flat())]);
  const ratios = pairs => pairs.map(([first, second]) => ratio(colors[first], colors[second]));
  const minimumText = Math.min(...ratios(textPairs));
  const minimumControl = Math.min(...ratios(controlPairs));
  assert.ok(minimumText >= 4.5, `Low text contrast: ${minimumText}`);
  assert.ok(minimumControl >= 3, `Low control contrast: ${minimumControl}`);
  console.log(`Computed color pairs: text minimum ${minimumText.toFixed(2)}:1 across ${textPairs.length} pairs, controls and focus minimum ${minimumControl.toFixed(2)}:1 across ${controlPairs.length} pairs.`);
}

async function auditAxe(page, state) {
  const results = await page.evaluate(async () => {
    const { violations } = await window.axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    return violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }));
  });
  assert.deepEqual(results, [], `axe WCAG findings in ${state}`);
}

async function takeScreenshot(page, name) {
  const path = fileURLToPath(new URL(name, screenshots));
  const png = await page.screenshot({ path, animations: 'disabled' });
  const expected = page.viewportSize();
  assert.equal(png.readUInt32BE(16), expected.width);
  assert.equal(png.readUInt32BE(20), expected.height);
  console.log(`Saved ${name} at ${expected.width}×${expected.height}.`);
}

async function verifyPage(context, url, mode) {
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const pageErrors = [];
  const consoleErrors = [];
  const requests = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  context.on('request', request => requests.push(request));
  context.on('requestfailed', request => pageErrors.push(request.failure()?.errorText));

  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Example ready.');
  assert.equal(await page.locator('.privacy').innerText(), privacy);
  assert.deepEqual(await page.locator('#counts li').allInnerTexts(), sampleCounts);
  assert.equal(await page.evaluate(() => crossOriginIsolated), false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await auditContrast(page);
  await page.evaluate(await readFile(axe, 'utf8'));
  await auditAxe(page, `${mode} initial`);
  await takeScreenshot(page, `${mode}-01-start.png`);

  const scan = namedButton(page, 'Find risky details');
  const source = page.getByRole('textbox', { name: 'Paste or enter text' });
  const groupKey = page.getByRole('button', { name: 'Review combination 1 at math teacher', exact: true });
  const detailTitle = page.getByRole('heading', { level: 3, name: 'Combination 1' });
  const mapleHouse = namedButton(page, 'Review Location, Maple House');
  const timeMark = namedButton(page, 'Review Time, last April');
  assert.equal(await mapleHouse.count(), 1);
  assert.equal(await page.locator('#marked-text').getByRole('button', { name: /, (?:Maple|House)$/ }).count(), 0);
  const back = namedButton(page, 'Back to mark');
  const redact = namedButton(page, 'Redact');
  const keep = namedButton(page, 'Keep');
  const undo = namedButton(page, 'Undo decision');
  const scoreHelp = page.getByText('How risk points are added', { exact: true });
  const copy = namedButton(page, copyName);

  await tabTo(page, scan);
  await verifyFocus(scan);
  await tabTo(page, timeMark);
  await verifyFocus(timeMark);
  await page.keyboard.press('Enter');
  const timeTitle = page.getByRole('heading', { level: 3, name: 'Time' });
  assert.equal(await focused(timeTitle), true);
  assert.equal(await page.locator('.candidate-quote').innerText(), 'last April');
  await tabTo(page, back);
  await page.keyboard.press('Enter');
  assert.equal(await focused(timeMark), true);
  await tabTo(page, groupKey, 'Shift+Tab');
  await verifyFocus(groupKey);
  await page.keyboard.press('Enter');
  assert.equal(await focused(detailTitle), true);
  await verifyFocus(detailTitle);
  assert.equal(await page.locator('.risk-points').innerText(), 'Risk score: 5 points');
  assert.equal(await page.locator('.combination-key[aria-pressed=true]').count(), 6);
  assert.deepEqual(await page.locator('.detail-list button').allInnerTexts(),
    ['math teacher', 'corner room', 'third floor', 'Maple House', 'last April', 'Northwind Labs']);
  await auditAxe(page, `${mode} candidate review`);
  await takeScreenshot(page, `${mode}-02-review.png`);

  await tabTo(page, scoreHelp);
  await page.keyboard.press('Space');
  assert.equal(await page.locator('#scoring').getAttribute('open'), '');
  assert.equal(await page.getByText(/a role and a room score 2 points/).isVisible(), true);
  await auditAxe(page, `${mode} expanded scoring`);
  await page.keyboard.press('Space');

  await tabTo(page, keep, 'Shift+Tab');
  await page.keyboard.press('Enter');
  assert.equal(await page.getByText('Marked to keep.').isVisible(), true);
  assert.equal(await copy.isDisabled(), true);
  await tabTo(page, undo);
  await page.keyboard.press('Enter');
  await tabTo(page, redact);
  await verifyFocus(redact);
  await page.keyboard.press('Enter');
  assert.equal(await page.getByText('Marked for redaction.').isVisible(), true);
  assert.equal(await page.locator('#redaction-count').innerText(), '6 redactions');
  assert.deepEqual(await page.locator('#counts li').allInnerTexts(), sampleCounts);
  await auditAxe(page, `${mode} after redaction`);

  await tabTo(page, back);
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.combination-key').first().evaluate(node => node === document.activeElement), true);
  await tabTo(page, copy);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#copy-status').textContent === 'Redacted text copied.');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(copied, 'The new [REDACTED] who moved into the [REDACTED] on the [REDACTED] of [REDACTED] [REDACTED] said the lab at [REDACTED] is hiring.');

  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, 'writeText', {
      value: async () => { throw new DOMException('Test clipboard failure', 'NotAllowedError'); },
    });
  });
  await page.getByRole('button', { name: copyName, exact: true }).waitFor();
  assert.equal(await focused(copy), true);
  await page.keyboard.press('Enter');
  const fallback = page.getByRole('textbox', { name: 'Redacted text for manual copying' });
  await fallback.waitFor();
  assert.equal(await focused(fallback), true);
  assert.equal(await fallback.inputValue(), copied);
  assert.equal(await fallback.evaluate(node => node.selectionEnd - node.selectionStart), copied.length);

  await tabTo(page, source, 'Shift+Tab');
  await page.keyboard.press('Control+Home');
  for (let i = 0; i < 7; i++) await page.keyboard.press('Shift+ArrowRight');
  const manual = namedButton(page, 'Redact selection');
  await tabTo(page, manual);
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#redaction-count').innerText(), '7 redactions');
  assert.equal(await page.locator('#marked-text .redacted-token').first().innerText(), '[REDACTED]');
  assert.deepEqual(await page.locator('#counts li').allInnerTexts(), sampleCounts);
  assert.equal(await fallback.isVisible(), false);
  await tabTo(page, back);
  await page.keyboard.press('Enter');
  await tabTo(page, source, 'Shift+Tab');

  await context.setOffline(true);
  await tabTo(page, namedButton(page, 'Clear'), 'Shift+Tab');
  await page.keyboard.press('Enter');
  assert.equal(await source.inputValue(), '');
  assert.equal(await page.locator('#marked-text button').count(), 0);
  await page.keyboard.type('Priya Shah is a senior engineer at Northstar Systems in Cambridge.');
  await tabTo(page, scan);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Scan complete.');
  const person = page.getByRole('button', { name: /Review Person, Priya Shah/ });
  await tabTo(page, person);
  await page.keyboard.press('Enter');
  assert.equal(await focused(page.getByRole('heading', { name: 'Person', level: 3 })), true);
  await tabTo(page, redact);
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#redaction-count').innerText(), '1 redaction');
  await tabTo(page, back);
  await page.keyboard.press('Enter');

  await tabTo(page, namedButton(page, 'Load example'), 'Shift+Tab');
  await page.keyboard.press('Enter');
  assert.equal(await source.inputValue(), await source.evaluate(node => node.defaultValue));

  assert.deepEqual(pageErrors, []);
  assert.deepEqual(consoleErrors, []);
  assert.ok(requests.length > 10);
  for (const request of requests) {
    assert.ok(request.url().startsWith(url), `Request escaped the Pages subpath: ${request.url()}`);
    assert.equal(request.method(), 'GET');
    assert.equal(request.postData(), null);
  }
  for (const file of ['model_quantized.onnx.part0', 'model_quantized.onnx.part1', 'ort-wasm-simd-threaded.wasm']) {
    assert.ok(requests.some(request => request.url().endsWith(file)), `Missing request for ${file}`);
  }
  console.log(`${mode}: keyboard scan/review/keep/undo/redact/copy/manual selection, clipboard fallback, embedded assets, offline rescan and axe checks passed. Observed ${requests.length} same-subpath GET requests.`);
}

await mkdir(screenshots, { recursive: true });
const { server, origin, url } = await serve({ base });
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE });
  console.log(`Headless Chromium ${browser.version()}`);
  for (const [mode, viewport, mobile] of [
    ['desktop', { width: 1440, height: 900 }, false],
    ['mobile', { width: 390, height: 844 }, true],
  ]) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
    try {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
      await verifyPage(context, url, mode);
    } finally {
      await context.close();
    }
  }

  const context = await browser.newContext();
  try {
    await context.route('**/model_quantized.onnx.part1', route => route.fulfill({ status: 503 }));
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Scan failed.'));
    assert.match(await page.locator('#status').innerText(), /HTTP 503/);
    await tabTo(page, namedButton(page, 'Retry with rules only'));
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'Rules-only scan complete.');
    console.log('Model asset HTTP 503 was reported and keyboard recovery with rules-only scan passed.');
  } finally {
    await context.close();
  }
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
