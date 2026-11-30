import { Tokenizer } from './vendor/tokenizers.mjs';
import * as ort from './vendor/ort.wasm.mjs';
import { alignedTokens } from './alignment.js';

const modelRoot = new URL('./models/Xenova/bert-base-NER/', import.meta.url);
const coreTokens = 320;
const contextTokens = 32;
const categories = { PER: 'person', ORG: 'organization', LOC: 'location' };
let loading;

async function getAsset(name) {
  const response = await fetch(new URL(name, modelRoot));
  if (!response.ok) throw new Error(`Model asset ${name} returned HTTP ${response.status}.`);
  return response;
}

// Reassemble the original ONNX bytes from two same-origin files below GitHub's file limit.
async function getWeights() {
  const lengths = [67_108_864, 41_843_391];
  const weights = new Uint8Array(lengths.reduce((total, length) => total + length, 0));
  let offset = 0;
  for (const [index, length] of lengths.entries()) {
    const response = await getAsset(`onnx/model_quantized.onnx.part${index}`);
    const reader = response.body.getReader();
    const end = offset + length;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.length > end) throw new Error('The model file part is larger than expected.');
        weights.set(value, offset);
        offset += value.length;
      }
    } finally {
      await reader.cancel();
    }
    if (offset !== end) throw new Error('The model file part is incomplete.');
  }
  return weights.buffer;
}

function load(onProgress) {
  loading ??= (async () => {
    onProgress('Loading the local model and tokenizer…');
    const [config, tokenizerJson, tokenizerConfig, weights] = await Promise.all([
      getAsset('config.json').then(response => response.json()),
      getAsset('tokenizer.json').then(response => response.json()),
      getAsset('tokenizer_config.json').then(response => response.json()),
      getWeights(),
    ]);
    const tokenizer = new Tokenizer(tokenizerJson, tokenizerConfig);
    if (tokenizerJson.normalizer.type !== 'BertNormalizer'
      || tokenizerJson.normalizer.lowercase || tokenizerJson.normalizer.strip_accents
      || tokenizerJson.pre_tokenizer.type !== 'BertPreTokenizer') {
      throw new Error('The local tokenizer does not match the supported cased BERT configuration.');
    }
    const bytes = weights.byteLength;
    ort.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;
    ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency) : 1;
    ort.env.logLevel = 'error';
    onProgress('Starting the WebAssembly inference session…');
    const session = await ort.InferenceSession.create(weights, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    });
    return { tokenizer, config, session, bytes, threads: ort.env.wasm.numThreads };
  })().catch(error => {
    loading = undefined;
    throw error;
  });
  return loading;
}

function makeInput(ids) {
  const dims = [1, ids.length];
  return {
    input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), dims),
    attention_mask: new ort.Tensor('int64', new BigInt64Array(ids.length).fill(1n), dims),
    token_type_ids: new ort.Tensor('int64', new BigInt64Array(ids.length), dims),
  };
}

function entitySpans(logits, tokens, labels, text) {
  const [,, width] = logits.dims;
  const entities = [];
  let active;

  for (const [i, token] of tokens.entries()) {
    const offset = (i + 1) * width;
    let best = 0;
    for (let j = 1; j < width; j++) {
      if (logits.data[offset + j] > logits.data[offset + best]) best = j;
    }
    const [prefix, label] = labels[best].split('-');
    const kind = categories[label];
    if (!kind) {
      active = undefined;
      continue;
    }
    const gap = active ? text.slice(active.end, token.wordStart) : '';
    if (active?.kind === kind && (prefix === 'I' || token.wordStart < active.end)
      && /^[\s'’.-]*$/.test(gap)) {
      active.end = Math.max(active.end, token.wordEnd);
    } else {
      active = { start: token.wordStart, end: token.wordEnd, kind, first: i };
      entities.push(active);
    }
  }
  return entities;
}

export async function findNamedEntities(text, onProgress) {
  const { tokenizer, config, session, bytes, threads } = await load(onProgress);
  const tokens = alignedTokens(tokenizer, text);
  const found = [];
  onProgress('Finding named entities in this browser…');

  for (let core = 0; core < tokens.length; core += coreTokens) {
    const from = Math.max(0, core - contextTokens);
    const to = Math.min(tokens.length, core + coreTokens + contextTokens);
    const window = tokens.slice(from, to);
    const ids = [tokenizer.token_to_id('[CLS]'), ...window.map(token => token.id), tokenizer.token_to_id('[SEP]')];
    const feed = makeInput(ids);
    const output = await session.run(feed);
    try {
      for (const { first, ...span } of entitySpans(output.logits, window, config.id2label, text)) {
        if (from + first >= core && from + first < core + coreTokens) {
          found.push({ ...span, source: 'ai', reason: 'Named entity found by the local BERT model' });
        }
      }
    } finally {
      for (const tensor of [...Object.values(feed), ...Object.values(output)]) tensor.dispose();
    }
  }

  return { found, model: { bytes, threads, backend: 'wasm', tokens: tokens.length } };
}
