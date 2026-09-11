import test from 'node:test';
import assert from 'node:assert/strict';
import { processCatalogCategories } from './catalogHealthProcessing.js';
import {
  PLAYBACK_HEALTH_EVENTS,
  PLAYBACK_HEALTH_MAX_AGE_MS,
  PLAYBACK_HEALTH_MAX_EVENTS,
  PROVIDER_HEALTH_STORAGE_KEY,
  deriveOverallHealth,
  derivePlaybackHealth,
  getProviderHealthRows,
  getProviderHealthSnapshot,
  recordCatalogCategory,
  recordPlaybackHealthEvent,
  recordSharedCatalogFailure,
  restoreProviderHealth,
} from './providerHealth.js';

function storage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), value: (key) => values.get(key) };
}
const processors = { live: (items) => items, movies: (items) => items, series: (items) => items };
const item = (type) => ({ id: `${type}-1`, title: type, type });
const reset = (store = storage(), now = Date.now()) => (restoreProviderHealth(store, now), store);

test('successful Live processing makes Live healthy', () => assert.deepEqual(processCatalogCategories([item('live')], processors).evidence.live, { ok: true, itemCount: 1, state: 'HEALTHY' }));
test('successful Movies processing makes Movies healthy', () => assert.equal(processCatalogCategories([item('movie')], processors).evidence.movies.state, 'HEALTHY'));
test('successful Series processing makes Series healthy', () => assert.equal(processCatalogCategories([item('series')], processors).evidence.series.state, 'HEALTHY'));
test('Live processing failure affects only Live', () => { const result = processCatalogCategories([], { ...processors, live: () => { throw new Error('processing'); } }); assert.equal(result.evidence.live.state, 'UNAVAILABLE'); assert.equal(result.evidence.movies.state, 'HEALTHY'); assert.equal(result.evidence.series.state, 'HEALTHY'); });
test('Movies processing failure affects only Movies', () => { const result = processCatalogCategories([], { ...processors, movies: () => { throw new Error('processing'); } }); assert.equal(result.evidence.live.state, 'HEALTHY'); assert.equal(result.evidence.movies.state, 'UNAVAILABLE'); assert.equal(result.evidence.series.state, 'HEALTHY'); });
test('Series processing failure affects only Series', () => { const result = processCatalogCategories([], { ...processors, series: () => { throw new Error('processing'); } }); assert.equal(result.evidence.live.state, 'HEALTHY'); assert.equal(result.evidence.movies.state, 'HEALTHY'); assert.equal(result.evidence.series.state, 'UNAVAILABLE'); });
test('shared upstream failure affects genuinely dependent categories', () => { const store = reset(); recordSharedCatalogFailure(['live', 'movies', 'series'], 'network', { storage: store }); assert.equal(getProviderHealthSnapshot().overall, 'UNAVAILABLE'); });
test('legitimate empty category remains healthy', () => assert.deepEqual(processCatalogCategories([], processors).evidence.movies, { ok: true, itemCount: 0, state: 'HEALTHY' }));
test('malformed catalog produces failure', () => assert.throws(() => processCatalogCategories([null], processors), /Malformed/));
test('partial provider outage aggregates to DEGRADED', () => assert.equal(deriveOverallHealth({ 'catalog.live': { state: 'HEALTHY' }, 'catalog.movies': { state: 'HEALTHY' }, 'catalog.series': { state: 'UNAVAILABLE' } }), 'DEGRADED'));
test('all core categories unavailable aggregates to UNAVAILABLE', () => assert.equal(deriveOverallHealth({ 'catalog.live': { state: 'UNAVAILABLE' }, 'catalog.movies': { state: 'UNAVAILABLE' }, 'catalog.series': { state: 'UNAVAILABLE' } }), 'UNAVAILABLE'));
test('Settings receives six independent category states', () => { const store = reset(); recordCatalogCategory('live', { ok: true, itemCount: 1 }, { storage: store }); const rows = getProviderHealthRows(); assert.deepEqual(rows.map((row) => row.label), ['Overall', 'Live TV', 'Movies', 'Series', 'EPG', 'Playback']); assert.equal(rows[1].state, 'HEALTHY'); });

for (const [name, type] of [
  ['playback success persisted', PLAYBACK_HEALTH_EVENTS.PLAYBACK_START_SUCCESS],
  ['playback failure persisted', PLAYBACK_HEALTH_EVENTS.PLAYBACK_START_FAILURE],
  ['recovery event persisted', PLAYBACK_HEALTH_EVENTS.RECOVERY_STARTED],
  ['fallback event persisted', PLAYBACK_HEALTH_EVENTS.FALLBACK_USED],
  ['terminal failure persisted', PLAYBACK_HEALTH_EVENTS.TERMINAL_FAILURE],
]) test(name, () => { const store = reset(); recordPlaybackHealthEvent(type, { mediaClass: 'Live', playbackMethod: 'HLS' }, { storage: store }); assert.equal(JSON.parse(store.value(PROVIDER_HEALTH_STORAGE_KEY)).playback[0].type, type); });

test('history restores after simulated restart', () => { const store = reset(); recordPlaybackHealthEvent(PLAYBACK_HEALTH_EVENTS.PLAYBACK_START_SUCCESS, {}, { storage: store }); restoreProviderHealth(store); assert.equal(getProviderHealthSnapshot().playback.length, 1); });
test('expired evidence is removed', () => { const now = Date.now(); const store = reset(); recordPlaybackHealthEvent(PLAYBACK_HEALTH_EVENTS.TERMINAL_FAILURE, {}, { storage: store, now: now - PLAYBACK_HEALTH_MAX_AGE_MS - 1 }); restoreProviderHealth(store, now); assert.equal(getProviderHealthSnapshot().playback.length, 0); });
test('maximum history bound is enforced', () => { const store = reset(); for (let index = 0; index < PLAYBACK_HEALTH_MAX_EVENTS + 20; index += 1) recordPlaybackHealthEvent(PLAYBACK_HEALTH_EVENTS.PLAYBACK_START_SUCCESS, {}, { storage: store, now: Date.now() + index }); assert.equal(getProviderHealthSnapshot().playback.length, PLAYBACK_HEALTH_MAX_EVENTS); });
test('malformed persisted evidence is ignored', () => { const store = storage({ [PROVIDER_HEALTH_STORAGE_KEY]: '{bad json' }); assert.doesNotThrow(() => restoreProviderHealth(store)); assert.equal(getProviderHealthSnapshot().playback.length, 0); });
test('storage failure does not affect playback', () => { reset(); const broken = { getItem() { throw new Error('quota'); }, setItem() { throw new Error('quota'); } }; assert.doesNotThrow(() => recordPlaybackHealthEvent(PLAYBACK_HEALTH_EVENTS.PLAYBACK_START_SUCCESS, {}, { storage: broken })); });
test('recent success supersedes old failure', () => { const now = Date.now(); const events = [{ type: PLAYBACK_HEALTH_EVENTS.TERMINAL_FAILURE, timestamp: new Date(now - 1000).toISOString() }, { type: PLAYBACK_HEALTH_EVENTS.PLAYBACK_START_SUCCESS, timestamp: new Date(now).toISOString() }]; assert.equal(derivePlaybackHealth(events, now), 'HEALTHY'); });
test('no raw stream URL is persisted', () => { const store = reset(); recordPlaybackHealthEvent(PLAYBACK_HEALTH_EVENTS.PLAYBACK_START_FAILURE, { error: 'https://provider.test/live/user/pass/1.ts', playbackMethod: 'https://provider.test/token' }, { storage: store }); assert.doesNotMatch(store.value(PROVIDER_HEALTH_STORAGE_KEY), /https?:|provider\.test/); });
test('no credential is persisted', () => { const store = reset(); recordPlaybackHealthEvent(PLAYBACK_HEALTH_EVENTS.TERMINAL_FAILURE, { error: 'username=alice password=secret bearer token' }, { storage: store }); const persisted = store.value(PROVIDER_HEALTH_STORAGE_KEY); assert.doesNotMatch(persisted, /alice|secret|bearer|token/i); });
