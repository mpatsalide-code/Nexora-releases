import assert from 'node:assert/strict';
import test from 'node:test';
import { episodesRepresentSameItem, getSeriesHydrationTarget, mergeSeriesEpisodes } from './seriesNavigationContext.js';

const xtream = { serverUrl: 'https://provider.invalid', username: 'user', password: 'secret' };

test('Continue Watching episode becomes a parent-Series hydration target', () => {
  const target = getSeriesHydrationTarget({
    id: 'episode-local-id',
    type: 'series',
    seriesTitle: 'Example Series',
    seasonNumber: 1,
    episodeNumber: 2,
    metadata: {
      xtreamType: 'seriesEpisode',
      xtreamId: 'episode-provider-id',
      providerSeriesId: 'series-provider-id',
      xtream,
    },
  });

  assert.equal(target.id, 'xtream-series-series-provider-id');
  assert.equal(target.metadata.xtreamType, 'series');
  assert.equal(target.metadata.xtreamId, 'series-provider-id');
  assert.equal(target.metadata.providerSeriesId, 'series-provider-id');
});

test('legacy history can match hydrated episodes by provider episode identity', () => {
  assert.equal(episodesRepresentSameItem(
    { id: 'new-local-id', metadata: { providerEpisodeId: 'episode-provider-id' } },
    { id: 'old-history-id', metadata: { xtreamEpisodeId: 'episode-provider-id' } },
  ), true);
});

test('legacy grouped parent identity recovers the provider Series id', () => {
  const target = getSeriesHydrationTarget({
    id: 'episode-local-id',
    parentSeriesId: 'provider-source-key-321',
    type: 'series',
    metadata: { xtreamType: 'seriesEpisode', xtreamId: 'episode-7', xtream: { serverUrl: 'https://provider.invalid' } },
  });
  assert.equal(target.metadata.xtreamId, '321');
  assert.equal(target.metadata.xtreamType, 'series');
});

test('episode identity falls back to season and episode position', () => {
  assert.equal(episodesRepresentSameItem(
    { id: 'new-id', seasonNumber: 3, episodeNumber: 9 },
    { id: 'old-id', seasonNumber: 3, episodeNumber: 9 },
  ), true);
  assert.equal(episodesRepresentSameItem(
    { seasonNumber: 3, episodeNumber: 9 },
    { seasonNumber: 3, episodeNumber: 10 },
  ), false);
});

test('hydrated episodes extend a bounded current-season list without duplicates', () => {
  const merged = mergeSeriesEpisodes(
    [{ id: 's1e1', seasonNumber: 1, episodeNumber: 1 }],
    [
      { id: 's1e1-new', seasonNumber: 1, episodeNumber: 1 },
      { id: 's2e1', seasonNumber: 2, episodeNumber: 1 },
    ],
  );

  assert.deepEqual(merged.map(({ seasonNumber, episodeNumber }) => [seasonNumber, episodeNumber]), [[1, 1], [2, 1]]);
});
