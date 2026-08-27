import { useEffect, useRef, useState } from 'react';

const INDEX_BATCH_SIZE = 750;
const sharedWorkerState = {
  worker: null,
  indexedKey: null,
  generation: 0,
  ready: false,
  building: false,
  activeHandler: null,
};

export function invalidateCatalogSearchIndex() {
  if (!sharedWorkerState.indexedKey && !sharedWorkerState.ready && !sharedWorkerState.building) return;

  const generation = sharedWorkerState.generation + 1;
  sharedWorkerState.indexedKey = null;
  sharedWorkerState.generation = generation;
  sharedWorkerState.ready = false;
  sharedWorkerState.building = false;
  // When Search is not mounted, terminate the old worker generation instead
  // of asking it to reset in place. A real indexed-catalog refresh retained
  // the superseded catalog/serialized batches until process exit even though
  // indexedKey was cleared. The next Search mount recreates the shared worker.
  if (sharedWorkerState.worker && !sharedWorkerState.activeHandler) {
    sharedWorkerState.worker.terminate();
    sharedWorkerState.worker = null;
  } else {
    sharedWorkerState.worker?.postMessage({ type: 'reset', generation });
  }
}

function scheduleIndexWork(callback) {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(callback, { timeout: 120 });
    return () => window.cancelIdleCallback(id);
  }

  const id = window.setTimeout(() => callback({ timeRemaining: () => 8 }), 0);
  return () => window.clearTimeout(id);
}

export function useCatalogSearch(items, query, createDocument, { prewarm = false } = {}) {
  const workerRef = useRef(null);
  const generationRef = useRef(0);
  const requestRef = useRef(0);
  const [workerAvailable, setWorkerAvailable] = useState(true);
  const [readyGeneration, setReadyGeneration] = useState(0);
  const [resultIndexes, setResultIndexes] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const hasQuery = Boolean(String(query || '').trim());
  const shouldIndex = prewarm || hasQuery;

  useEffect(() => {
    if (typeof Worker === 'undefined') {
      setWorkerAvailable(false);
      return undefined;
    }

    if (!sharedWorkerState.worker) {
      const worker = new Worker(new URL('../workers/catalogSearchWorker.js', import.meta.url), { type: 'module' });
      sharedWorkerState.worker = worker;
      worker.onmessage = ({ data }) => {
        const message = data || {};
        if (
          message.type === 'ready' &&
          message.generation === sharedWorkerState.generation
        ) {
          sharedWorkerState.ready = true;
          sharedWorkerState.building = false;
        }
        sharedWorkerState.activeHandler?.(message);
      };
      worker.onerror = () => {
        sharedWorkerState.activeHandler?.({
          type: 'error',
          message: 'The fast catalog search worker stopped unexpectedly.',
        });
      };
    }

    const worker = sharedWorkerState.worker;
    workerRef.current = worker;
    const handler = (message = {}) => {
      if (message.generation !== generationRef.current) return;

      if (message.type === 'ready') {
        setReadyGeneration(message.generation);
        sharedWorkerState.ready = true;
        sharedWorkerState.building = false;
        setSearchError('');
        return;
      }

      if (message.type === 'results' && message.requestId === requestRef.current) {
        setResultIndexes(Array.isArray(message.ids) ? message.ids : []);
        setIsSearching(false);
        setSearchError('');
        return;
      }

      if (message.type === 'error' && message.requestId === requestRef.current) {
        setSearchError(message.message || 'Catalog search failed.');
        setWorkerAvailable(false);
        setIsSearching(false);
      }
    };
    sharedWorkerState.activeHandler = handler;

    return () => {
      if (sharedWorkerState.activeHandler === handler) sharedWorkerState.activeHandler = null;
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const worker = workerRef.current;
    if (!worker || !workerAvailable) return undefined;

    // Browsing a library does not need a search index. Leave the shared
    // worker untouched until the user actually searches so a route change
    // cannot spend seconds indexing hundreds of thousands of records.
    if (!shouldIndex) {
      setReadyGeneration(sharedWorkerState.ready ? sharedWorkerState.generation : 0);
      setIsSearching(false);
      return undefined;
    }

    const indexKey = items;
    if (sharedWorkerState.indexedKey === indexKey) {
      generationRef.current = sharedWorkerState.generation;
      setReadyGeneration(sharedWorkerState.ready ? sharedWorkerState.generation : 0);
      return undefined;
    }

    const generation = sharedWorkerState.generation + 1;
    sharedWorkerState.indexedKey = indexKey;
    sharedWorkerState.generation = generation;
    sharedWorkerState.ready = false;
    sharedWorkerState.building = false;
    generationRef.current = generation;
    setResultIndexes([]);
    setSearchError('');
    worker.postMessage({ type: 'reset', generation });

    setReadyGeneration(0);
    sharedWorkerState.building = true;

    let cancelled = false;
    let cursor = 0;
    let cancelScheduledWork = () => {};

    const addNextBatch = (deadline) => {
      if (cancelled || generation !== generationRef.current) return;
      const documents = [];
      const batchEnd = Math.min(items.length, cursor + INDEX_BATCH_SIZE);

      while (cursor < batchEnd && (documents.length < 100 || deadline.timeRemaining() > 1)) {
        documents.push(createDocument(items[cursor], cursor));
        cursor += 1;
      }

      if (documents.length) worker.postMessage({ type: 'add', generation, documents });

      if (cursor < items.length) {
        cancelScheduledWork = scheduleIndexWork(addNextBatch);
      } else {
        worker.postMessage({ type: 'complete', generation });
      }
    };

    cancelScheduledWork = scheduleIndexWork(addNextBatch);
    return () => {
      cancelled = true;
      cancelScheduledWork();
    };
  }, [createDocument, items, shouldIndex, workerAvailable]);

  useEffect(() => {
    const normalizedQuery = String(query || '').trim().toLowerCase();
    if (!normalizedQuery || !workerAvailable) {
      requestRef.current += 1;
      setResultIndexes([]);
      setIsSearching(false);
      return;
    }

    const worker = workerRef.current;
    if (!worker) return;
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setIsSearching(true);
    worker.postMessage({
      type: 'search',
      generation: generationRef.current,
      requestId,
      query: normalizedQuery,
    });
  }, [query, readyGeneration, workerAvailable]);

  return {
    resultIndexes,
    isIndexing: workerAvailable && readyGeneration !== generationRef.current,
    isSearching,
    workerAvailable,
    searchError,
  };
}
