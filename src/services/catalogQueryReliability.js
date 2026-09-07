// Shared lifecycle guard for bounded catalog queries. It keeps generation and
// query identity separate from the records so stale asynchronous pages can
// never become authoritative.
export function stableSerialize(value) {
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableSerialize(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export function createCatalogQueryIdentity({
  accountId = '', profileId = '', sourceId = '', mediaType = '', search = '',
  categoryId = '', filters = {}, sort = 'default', generation = '',
} = {}) {
  return stableSerialize({ accountId, profileId, sourceId, mediaType, search, categoryId, filters, sort, generation });
}

export function createCatalogQueryCoordinator() {
  const contexts = new Map();
  const failures = new Map();
  const activeQueries = new Map();
  let sequence = 0;

  function updateContext(type, context = {}) {
    const next = { ...context, generation: context.generation || null };
    const previous = contexts.get(type);
    const changed = !previous || stableSerialize(previous) !== stableSerialize(next);
    if (changed) {
      contexts.set(type, next);
      activeQueries.delete(type);
      for (const key of failures.keys()) if (key.startsWith(`${type}|`)) failures.delete(key);
    }
    return { changed, context: next };
  }

  function begin(type, query = {}) {
    const context = contexts.get(type) || {};
    const identity = createCatalogQueryIdentity({ ...context, ...query, mediaType: type });
    const token = ++sequence;
    activeQueries.set(type, identity);
    return { type, identity, token, generation: context.generation || null, query };
  }

  function isCurrent(request) {
    const context = contexts.get(request?.type);
    if (!context || !request) return false;
    return request.identity === activeQueries.get(request.type)
      && request.identity === createCatalogQueryIdentity({ ...context, mediaType: request.type, ...request.query });
  }

  function rememberFailure(request, offset, error) {
    if (!request) return;
    failures.set(`${request.type}|${request.identity}|${Number(offset) || 0}`, { error: String(error?.message || error || 'Range failed') });
  }

  function clearFailure(request, offset) {
    if (!request) return;
    failures.delete(`${request.type}|${request.identity}|${Number(offset) || 0}`);
  }

  function getFailure(request, offset) {
    return request ? failures.get(`${request.type}|${request.identity}|${Number(offset) || 0}`) || null : null;
  }

  return {
    updateContext,
    begin,
    isCurrent,
    rememberFailure,
    clearFailure,
    getFailure,
    getContext: (type) => contexts.get(type) || null,
    reset: () => { contexts.clear(); failures.clear(); activeQueries.clear(); sequence += 1; },
  };
}
