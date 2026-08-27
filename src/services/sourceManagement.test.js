import assert from 'node:assert/strict';
import test from 'node:test';
import { getPlaylistSourceSummary } from './playlistService.js';
import { removePlaylistFromUserData } from './userDataService.js';

test('source summary reports catalog counts and EPG from the shared normalized model', () => {
  const now = Date.UTC(2026, 7, 22, 12, 0, 0);
  const summary = getPlaylistSourceSummary({
    sourceType: 'm3u-url',
    sourceUrl: 'https://provider.example/list.m3u',
    items: [
      {
        id: 'live-1',
        type: 'live',
        metadata: {
          tvgId: 'channel-1',
          epgProgrammes: [
            { title: 'Now', start: now - 30 * 60_000, stop: now + 30 * 60_000 },
            { title: 'Next', start: now + 30 * 60_000, stop: now + 90 * 60_000 },
          ],
        },
      },
      { id: 'movie-1', type: 'movie' },
      { id: 'series-1', type: 'series' },
    ],
  }, now);

  assert.deepEqual(summary.counts, { live: 1, movie: 1, series: 1, total: 3 });
  assert.equal(summary.connection.state, 'connected');
  assert.equal(summary.epg.state, 'ready');
  assert.equal(summary.refreshable, true);
});

test('Xtream EPG status stays honest when programme data has not been requested yet', () => {
  const summary = getPlaylistSourceSummary({
    sourceType: 'xtream',
    items: [{
      id: 'live-1',
      type: 'live',
      metadata: {
        xtreamId: '42',
        xtream: { serverUrl: 'https://provider.example' },
      },
    }],
  });

  assert.equal(summary.epg.state, 'on-demand');
  assert.equal(summary.epg.label, 'EPG available on demand');
});

test('removing a source preserves unrelated local user data by reference', () => {
  const favorites = [{ id: 'favorite-1' }];
  const history = [{ id: 'history-1', progressSeconds: 120 }];
  const downloads = [{ id: 'download-1' }];
  const settings = { theme: 'forest', fallbackMetadata: { title: 'Saved metadata' } };
  const data = {
    favorites,
    history,
    downloads,
    settings,
    playlists: [{ id: 'source-a' }, { id: 'source-b' }],
  };

  const next = removePlaylistFromUserData(data, 'source-a');

  assert.deepEqual(next.playlists, [{ id: 'source-b' }]);
  assert.equal(next.favorites, favorites);
  assert.equal(next.history, history);
  assert.equal(next.downloads, downloads);
  assert.equal(next.settings, settings);
});

test('removing an unknown source is a no-op', () => {
  const data = { playlists: [{ id: 'source-a' }], favorites: [] };
  assert.equal(removePlaylistFromUserData(data, 'missing-source'), data);
});
