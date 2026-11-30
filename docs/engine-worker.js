import { analyzeClues } from './rules.js';

self.addEventListener('message', async ({ data: { id, text, useAI } }) => {
  try {
    let inference;
    if (useAI) {
      const { findNamedEntities } = await import('./ner.js');
      inference = await findNamedEntities(text, message => self.postMessage({ id, progress: message }));
    }
    self.postMessage({
      id,
      result: { ...analyzeClues(text, inference?.found), model: inference?.model ?? null },
    });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
});
