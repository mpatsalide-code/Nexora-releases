export const PROVIDER_HEALTH_STATES = Object.freeze({ HEALTHY: 'HEALTHY', DEGRADED: 'DEGRADED', UNAVAILABLE: 'UNAVAILABLE', UNKNOWN: 'UNKNOWN' });
export const PLAYBACK_HEALTH_EVENTS = Object.freeze({ PLAYBACK_START_SUCCESS: 'PLAYBACK_START_SUCCESS', PLAYBACK_START_FAILURE: 'PLAYBACK_START_FAILURE', RECOVERY_STARTED: 'RECOVERY_STARTED', RECOVERY_SUCCEEDED: 'RECOVERY_SUCCEEDED', FALLBACK_USED: 'FALLBACK_USED', TERMINAL_FAILURE: 'TERMINAL_FAILURE' });
export const PROVIDER_HEALTH_STORAGE_KEY = 'nexora:provider-health:v2';
export const PROVIDER_HEALTH_SCHEMA_VERSION = 2;
export const PLAYBACK_HEALTH_MAX_EVENTS = 100;
export const PLAYBACK_HEALTH_MAX_AGE_MS = 48 * 60 * 60 * 1000;

const CORE_COMPONENTS = ['catalog.live', 'catalog.movies', 'catalog.series'];
const EVENT_TYPES = new Set(Object.values(PLAYBACK_HEALTH_EVENTS));
const listeners = new Set();
let memoryStore = { schemaVersion: PROVIDER_HEALTH_SCHEMA_VERSION, components: {}, playback: [] };
const iso = (now = Date.now()) => new Date(now).toISOString();
const validTime = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));

function errorClass(value) {
  const text = String(value?.name || value?.code || value || 'PROVIDER_ERROR').toUpperCase();
  if (/TIMEOUT|ABORT/.test(text)) return 'TIMEOUT';
  if (/UNAVAILABLE|NOT_FOUND|404|ENDPOINT/.test(text)) return 'ENDPOINT_UNAVAILABLE';
  if (/MALFORM|INVALID|PARSE|SYNTAX|SCHEMA/.test(text)) return 'MALFORMED_DATA';
  if (/NETWORK|FETCH|ECONN|ENOTFOUND|SOCKET/.test(text)) return 'NETWORK_FAILURE';
  if (/PROCESS|NORMALI[ZS]|GROUP|WORKER/.test(text)) return 'PROCESSING_FAILURE';
  if (/DECODE|MEDIA|PLAYBACK|STREAM/.test(text)) return 'PLAYBACK_FAILURE';
  return 'PROVIDER_ERROR';
}

function cleanComponent(value = {}) {
  const state = Object.values(PROVIDER_HEALTH_STATES).includes(value.state) ? value.state : value.ok === true ? 'HEALTHY' : value.ok === false ? 'UNAVAILABLE' : 'UNKNOWN';
  const clean = { state, ok: state === 'HEALTHY' };
  for (const field of ['lastAttemptAt', 'lastSuccessAt', 'lastFailureAt']) if (validTime(value[field])) clean[field] = value[field];
  if (Number.isInteger(value.itemCount) && value.itemCount >= 0) clean.itemCount = value.itemCount;
  if (value.errorClass) clean.errorClass = errorClass(value.errorClass);
  if (value.stale === true) clean.stale = true;
  return clean;
}

export function prunePlaybackHistory(events, now = Date.now()) {
  const cutoff = now - PLAYBACK_HEALTH_MAX_AGE_MS;
  return (Array.isArray(events) ? events : []).filter((event) => event && EVENT_TYPES.has(event.type) && validTime(event.timestamp) && Date.parse(event.timestamp) >= cutoff).map((event) => ({
    type: event.type,
    timestamp: event.timestamp,
    mediaClass: ['Live', 'Movie', 'Series'].includes(event.mediaClass) ? event.mediaClass : 'Unknown',
    playbackMethod: String(event.playbackMethod || 'Unknown').replace(/[^a-z0-9 _-]/gi, '').slice(0, 40) || 'Unknown',
    ...(event.failureClass ? { failureClass: errorClass(event.failureClass) } : {}),
  })).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)).slice(-PLAYBACK_HEALTH_MAX_EVENTS);
}

function cleanStore(value, now = Date.now()) {
  if (!value || value.schemaVersion !== PROVIDER_HEALTH_SCHEMA_VERSION) return { schemaVersion: 2, components: {}, playback: [] };
  const components = {};
  if (value.components && typeof value.components === 'object') for (const [key, component] of Object.entries(value.components)) if (key.length <= 64) components[key] = cleanComponent(component);
  return { schemaVersion: 2, components, playback: prunePlaybackHistory(value.playback, now) };
}

function storageOrNull(storage) { if (storage) return storage; try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } }
function publish(store, storage) {
  memoryStore = cleanStore(store);
  try { storageOrNull(storage)?.setItem(PROVIDER_HEALTH_STORAGE_KEY, JSON.stringify(memoryStore)); } catch { /* diagnostics are optional */ }
  const snapshot = getProviderHealthSnapshot(memoryStore);
  listeners.forEach((listener) => { try { listener(snapshot); } catch { /* non-blocking */ } });
  return memoryStore;
}

export function restoreProviderHealth(storage, now = Date.now()) {
  let value;
  try { value = JSON.parse(storageOrNull(storage)?.getItem(PROVIDER_HEALTH_STORAGE_KEY) || 'null'); } catch { value = null; }
  memoryStore = cleanStore(value, now);
  try { storageOrNull(storage)?.setItem(PROVIDER_HEALTH_STORAGE_KEY, JSON.stringify(memoryStore)); } catch { /* in-memory fallback */ }
  return memoryStore;
}

export function recordProviderSignal(kind, ok, detail = {}, options = {}) {
  const timestamp = iso(options.now);
  const previous = memoryStore.components[kind] || {};
  const state = detail.state || (ok ? 'HEALTHY' : 'UNAVAILABLE');
  const component = cleanComponent({ ...previous, state, lastAttemptAt: timestamp, ...(ok ? { lastSuccessAt: timestamp } : { lastFailureAt: timestamp, errorClass: errorClass(detail.errorClass || detail.error) }), ...(Number.isInteger(detail.itemCount) ? { itemCount: detail.itemCount } : {}), stale: detail.stale });
  return publish({ ...memoryStore, components: { ...memoryStore.components, [kind]: component } }, options.storage);
}

export function recordCatalogCategory(category, result = {}, options = {}) {
  const kind = ({ live: 'catalog.live', movie: 'catalog.movies', movies: 'catalog.movies', series: 'catalog.series' })[category] || category;
  if (!CORE_COMPONENTS.includes(kind)) return memoryStore;
  const state = result.state || (result.ok === false ? 'UNAVAILABLE' : 'HEALTHY');
  return recordProviderSignal(kind, state === 'HEALTHY', { state, itemCount: result.itemCount, errorClass: result.errorClass || result.error, stale: result.stale }, options);
}

export function recordSharedCatalogFailure(categories, error, options = {}) { for (const category of categories || []) recordCatalogCategory(category, { ok: false, error }, options); return memoryStore; }

export function recordPlaybackHealthEvent(type, metadata = {}, options = {}) {
  if (!EVENT_TYPES.has(type)) return memoryStore;
  const event = { type, timestamp: iso(options.now), mediaClass: ['Live', 'Movie', 'Series'].includes(metadata.mediaClass) ? metadata.mediaClass : 'Unknown', playbackMethod: String(metadata.playbackMethod || 'Unknown').replace(/[^a-z0-9 _-]/gi, '').slice(0, 40) || 'Unknown', ...(metadata.failureClass || metadata.error ? { failureClass: errorClass(metadata.failureClass || metadata.error) } : {}) };
  return publish({ ...memoryStore, playback: prunePlaybackHistory([...memoryStore.playback, event], options.now) }, options.storage);
}

export function derivePlaybackHealth(events = [], now = Date.now()) {
  const recent = prunePlaybackHistory(events, now);
  if (!recent.length) return 'UNKNOWN';
  const success = [...recent].reverse().find((event) => ['PLAYBACK_START_SUCCESS', 'RECOVERY_SUCCEEDED'].includes(event.type));
  const failure = [...recent].reverse().find((event) => ['PLAYBACK_START_FAILURE', 'TERMINAL_FAILURE'].includes(event.type));
  if (success && (!failure || Date.parse(success.timestamp) > Date.parse(failure.timestamp))) return 'HEALTHY';
  return 'DEGRADED';
}

export function deriveOverallHealth(components = {}, playback = []) {
  const core = CORE_COMPONENTS.map((key) => components[key]?.state || 'UNKNOWN');
  if (core.every((state) => state === 'UNAVAILABLE')) return 'UNAVAILABLE';
  const known = [...core, components.epg?.state, derivePlaybackHealth(playback)].filter((state) => state && state !== 'UNKNOWN');
  if (!known.length) return 'UNKNOWN';
  return known.every((state) => state === 'HEALTHY') ? 'HEALTHY' : 'DEGRADED';
}

export function getProviderHealthSnapshot(store = memoryStore) { const clean = cleanStore(store); return { ...clean, overall: deriveOverallHealth(clean.components, clean.playback), playbackState: derivePlaybackHealth(clean.playback) }; }
export function getProviderHealthRows(snapshot = getProviderHealthSnapshot()) { return [
  { key: 'overall', label: 'Overall', state: snapshot.overall || 'UNKNOWN' },
  { key: 'catalog.live', label: 'Live TV', state: snapshot.components?.['catalog.live']?.state || 'UNKNOWN' },
  { key: 'catalog.movies', label: 'Movies', state: snapshot.components?.['catalog.movies']?.state || 'UNKNOWN' },
  { key: 'catalog.series', label: 'Series', state: snapshot.components?.['catalog.series']?.state || 'UNKNOWN' },
  { key: 'epg', label: 'EPG', state: snapshot.components?.epg?.state || 'UNKNOWN' },
  { key: 'playback', label: 'Playback', state: snapshot.playbackState || 'UNKNOWN' },
]; }
export function readProviderSignals(storage) { if (storage !== undefined) restoreProviderHealth(storage); return getProviderHealthSnapshot(); }
export function subscribeProviderHealth(listener) { listeners.add(listener); return () => listeners.delete(listener); }
export async function observeProviderOperation(kind, operation) { try { const result = await operation(); recordProviderSignal(kind, true, { itemCount: Array.isArray(result) ? result.length : undefined }); return result; } catch (error) { recordProviderSignal(kind, false, { error }); throw error; } }

export function deriveProviderHealth({ catalogOk, epgOk, liveOk, lastSuccessAt } = {}) { const values = [catalogOk, epgOk, liveOk].filter((value) => typeof value === 'boolean'); if (!values.length) return 'UNKNOWN'; if (values.every(Boolean)) return 'HEALTHY'; if (values.some(Boolean)) return 'DEGRADED'; return lastSuccessAt ? 'DEGRADED' : 'UNAVAILABLE'; }
export function sanitizeProviderHealth(snapshot = {}) { return { status: deriveProviderHealth(snapshot), catalogOk: snapshot.catalogOk === true, epgOk: snapshot.epgOk === true, liveOk: snapshot.liveOk === true, lastSuccessAt: snapshot.lastSuccessAt || null }; }

restoreProviderHealth();
