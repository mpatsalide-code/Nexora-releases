import { Document } from 'flexsearch';

const SEARCH_LIMIT = 1200;

let generation = 0;
let index = createIndex();

function createIndex() {
  return new Document({
    tokenize: 'forward',
    cache: 100,
    document: {
      id: 'id',
      index: ['title', 'text'],
    },
  });
}

function collectResultIds(results) {
  const ids = [];
  const seen = new Set();

  for (const fieldResult of Array.isArray(results) ? results : []) {
    for (const rawResult of Array.isArray(fieldResult?.result) ? fieldResult.result : []) {
      const id = typeof rawResult === 'object' ? rawResult?.id : rawResult;
      const numericId = Number(id);
      if (!Number.isInteger(numericId) || seen.has(numericId)) continue;
      seen.add(numericId);
      ids.push(numericId);
      if (ids.length >= SEARCH_LIMIT) return ids;
    }
  }

  return ids;
}

self.onmessage = async ({ data }) => {
  const message = data || {};

  if (message.type === 'reset') {
    generation = message.generation;
    index = createIndex();
    return;
  }

  if (message.generation !== generation) return;

  if (message.type === 'add') {
    for (const document of Array.isArray(message.documents) ? message.documents : []) {
      index.add(document);
    }
    return;
  }

  if (message.type === 'complete') {
    self.postMessage({ type: 'ready', generation });
    return;
  }

  if (message.type === 'search') {
    const query = String(message.query || '').trim();
    if (!query) {
      self.postMessage({ type: 'results', generation, requestId: message.requestId, ids: [] });
      return;
    }

    try {
      const results = await index.searchAsync(query, {
        enrich: true,
        limit: SEARCH_LIMIT,
      });
      self.postMessage({
        type: 'results',
        generation,
        requestId: message.requestId,
        ids: collectResultIds(results),
      });
    } catch (error) {
      self.postMessage({
        type: 'error',
        generation,
        requestId: message.requestId,
        message: error?.message || 'Catalog search failed.',
      });
    }
  }
};
