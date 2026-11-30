import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
import { killTest, scoreContext, scorePii } from './score.mjs';

const [fixturePath, outputPath] = process.argv.slice(2);
if (!fixturePath || !outputPath) {
  throw new Error('Usage: node scripts/benchmark.mjs FIXTURES.json METRICS.json');
}
const fixtures = JSON.parse(await readFile(fixturePath, 'utf8'));
const { server, url } = await serve({ base: '/quasi-id-redactor/' });
let browser;

try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE });
  const context = await browser.newContext();
  const requests = [];
  const errors = [];
  context.on('request', request => requests.push(request));
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Example ready.');
  await context.setOffline(true);

  async function scanRows(rows, suite) {
    const results = { ai: [], rules: [] };
    for (let offset = 0; offset < rows.length; offset += 20) {
      const texts = rows.slice(offset, offset + 20).map(row => row.text);
      const batch = await page.evaluate(async texts => {
        const engine = new URL('./engine-client.js', document.baseURI);
        const { scan } = await import(engine.href);
        const ai = [];
        const rules = [];
        for (const text of texts) {
          rules.push(await scan(text, { useAI: false }));
          ai.push(await scan(text, { useAI: true }));
        }
        return { ai, rules };
      }, texts);
      results.ai.push(...batch.ai);
      results.rules.push(...batch.rules);
      if (offset % 100 === 0 || results.ai.length === rows.length) {
        console.log(`${suite}: ${results.ai.length}/${rows.length}`);
      }
    }
    return results;
  }

  const piiResults = await scanRows(fixtures.pii, 'PII');
  const contextResults = await scanRows(fixtures.context, 'Context');
  const { bytes, threads, backend } = piiResults.ai[0].model;
  assert.deepEqual({ bytes, threads, backend }, { bytes: 108952255, threads: 1, backend: 'wasm' });
  for (const results of [piiResults, contextResults]) {
    assert.ok(results.ai.every(row => row.model?.bytes === bytes && row.model.tokens > 0));
    assert.ok(results.rules.every(row => row.model === null));
  }
  assert.deepEqual(errors, []);
  for (const request of requests) {
    assert.ok(request.url().startsWith(url), request.url());
    assert.equal(request.method(), 'GET');
    assert.equal(request.postData(), null);
  }

  const uniform = fixtures.pii.filter(row => row.uniform);
  const pii = {};
  const contextScores = {};
  for (const mode of ['ai', 'rules']) {
    const outputs = new Map(fixtures.pii.map((row, index) => [row.id, piiResults[mode][index]]));
    pii[mode] = {
      stratified: scorePii(fixtures.pii, outputs),
      uniform: scorePii(uniform, outputs),
    };
    const { overall, by_suite } = scoreContext(fixtures.context, contextResults[mode]);
    contextScores[mode] = { overall, by_suite };
  }
  const gate = killTest(pii.ai.stratified, pii.rules.stratified);
  const metrics = {
    environment: { chromium: browser.version(), node: process.version },
    data: fixtures.meta,
    model: { bytes, threads, backend },
    kill_test: gate,
    pii,
    context: contextScores,
  };
  await writeFile(outputPath, JSON.stringify(metrics, null, 2) + '\n');
  console.log(JSON.stringify({
    kill_test: gate,
    ai: pii.ai.stratified.overall,
    rules: pii.rules.stratified.overall,
    linkable: { ai: contextScores.ai.overall.linkable_after, rules: contextScores.rules.overall.linkable_after },
  }, null, 2));
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
