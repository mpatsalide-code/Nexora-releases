import assert from 'node:assert/strict';
import test from 'node:test';
import { isLikelyCompanyCredit, isLikelyPersonName, mergeCastMembers } from './castMetadataService.js';
import { getMediaEpgWindow, getProgrammeProgress, normalizeEpgTimestamp, readFreshEpgCacheEntry, selectEpgWindow } from './epgService.js';
import { LOGIN_BRAND_FEATURES } from './loginBrandModel.js';
import { getNexoraTheme, normalizeNexoraTheme } from './themeService.js';

test('theme ids preserve current and legacy persisted values', () => {
  assert.equal(normalizeNexoraTheme('forest'), 'forest');
  assert.equal(normalizeNexoraTheme('purple'), 'classic');
  assert.equal(normalizeNexoraTheme('blue'), 'ocean');
  assert.equal(getNexoraTheme('classic').accentColor, '#3157FF');
});

test('login uses one static brand feature row without carousel state', () => {
  assert.deepEqual(LOGIN_BRAND_FEATURES.map((feature) => feature.id), ['live', 'movies', 'series']);
  assert.deepEqual(LOGIN_BRAND_FEATURES.map((feature) => feature.title), ['Live TV', 'Movies', 'Series']);
});

test('cast normalization rejects company credits and retains real portraits', () => {
  assert.equal(isLikelyCompanyCredit('Televisión Española'), true);
  assert.equal(isLikelyPersonName('one two three four five six seven eight'), false);
  const merged = mergeCastMembers(
    [{ name: 'Ellepi Films' }, { name: 'Carmen Maura' }],
    [{ name: 'Carmen Maura', photo: 'https://image.tmdb.org/person.jpg', character: 'Carmen' }],
  );
  assert.deepEqual(merged, [{ name: 'Carmen Maura', image: 'https://image.tmdb.org/person.jpg', character: 'Carmen' }]);
});

test('EPG timestamp normalization respects XMLTV offsets', () => {
  assert.equal(normalizeEpgTimestamp('20260823120000 +0200'), Date.UTC(2026, 7, 23, 10, 0, 0));
  assert.equal(normalizeEpgTimestamp('', 1_787_479_200), 1_787_479_200_000);
});

test('EPG selects current, next, and bounded progress', () => {
  const now = Date.UTC(2026, 7, 23, 10, 30);
  const programmes = [
    { title: 'Current', start: now - 30 * 60_000, stop: now + 30 * 60_000 },
    { title: 'Next', start: now + 30 * 60_000, stop: now + 90 * 60_000 },
  ];
  const window = selectEpgWindow(programmes, now);
  assert.equal(window.current.title, 'Current');
  assert.equal(window.next.title, 'Next');
  assert.equal(Math.round(window.progress), 50);
  assert.equal(getProgrammeProgress(window.current, now), 50);
});

test('EPG no-data state does not imply playback failure', () => {
  assert.deepEqual(getMediaEpgWindow({ metadata: {} }, [], Date.now()), {
    current: null,
    next: null,
    progress: null,
    state: 'unavailable',
  });
});

test('EPG cache returns only entries inside the configured TTL', () => {
  const cache = new Map([['channel', { createdAt: 1_000, items: [{ title: 'Now' }] }]]);
  assert.deepEqual(readFreshEpgCacheEntry(cache, 'channel', 1_500, 1_000), [{ title: 'Now' }]);
  assert.equal(readFreshEpgCacheEntry(cache, 'channel', 2_001, 1_000), null);
});
