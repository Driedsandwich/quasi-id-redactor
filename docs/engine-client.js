export const MAX_TEXT_LENGTH = 50000;
let worker;
let nextId = 0;
const pending = new Map();

function failWorker(event) {
  for (const { reject } of pending.values()) {
    reject(new Error(event.message || 'The analysis worker stopped.'));
  }
  pending.clear();
  worker.terminate();
  worker = undefined;
}

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./engine-worker.js', import.meta.url), { type: 'module' });
    worker.addEventListener('error', failWorker);
    worker.addEventListener('message', ({ data: { id, progress, result, error } }) => {
      const request = pending.get(id);
      if (!request) return;
      if (progress) {
        request.onProgress?.(progress);
        return;
      }
      pending.delete(id);
      if (error) request.reject(new Error(error));
      else request.resolve(result);
    });
  }
  return worker;
}

export async function scan(text, { useAI = true, onProgress } = {}) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Enter some text first.');
  if (text.length > MAX_TEXT_LENGTH) throw new Error('Use up to 50,000 characters per scan.');
  const active = getWorker();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    active.postMessage({ id, text, useAI });
  });
}
