import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createWatchlistResolverMaps,
  dedupeWatchlistItems,
  getWatchlistEpg,
  getWatchlistItemKey,
  getWatchlistProgressPercent,
  getWatchlistSeriesProgress,
  getWatchlistTitle,
  getWatchlistType,
  resolveWatchlistProgress,
  resolveWatchlistSeriesParent,
} from './watchlistService.js';
import { toggleFavorite } from './userDataService.js';

test('Watchlist keeps the approved stable identity for a normalized Series favorite', () => {
  const before = {
    type: 'series',
    title: 'EN - North Shore (US)',
    seriesTitle: 'North Shore (US)',
    seriesId: 'north-shore-us',
    metadata: { providerSeriesId: '101' },
  };
  const after = {
    ...before,
    title: 'North Shore (US)',
    displayTitle: 'North Shore (US)',
    favoriteKey: getWatchlistItemKey(before),
  };

  assert.equal(getWatchlistItemKey(before), getWatchlistItemKey(after));
  assert.equal(getWatchlistTitle(after), 'North Shore (US)');
  assert.equal(getWatchlistType(after), 'series');
});

test('Watchlist Series resolves the canonical parent instead of the resume episode', () => {
  const parent = {
    id: 'series-parent',
    type: 'series',
    title: 'The Night Agent (2023) (US)',
    metadata: { providerSeriesId: '42' },
    episodes: [{ id: 'episode-1', seasonNumber: 1, episodeNumber: 1 }],
  };
  const saved = {
    id: 'episode-1',
    type: 'series',
    title: 'The Night Agent (2023) (US) S01E01',
    seriesTitle: 'The Night Agent (2023) (US)',
    seriesId: 'series-parent',
    seasonNumber: 1,
    episodeNumber: 1,
    metadata: { providerSeriesId: '42', providerEpisodeId: 'episode-1' },
  };
  assert.equal(resolveWatchlistSeriesParent(saved, [parent]), parent);
});

test('Movie, Series and Live favorites are classified without changing stored records', () => {
  const movie = { id: 'movie-1', type: 'movie', title: 'A Movie' };
  const series = { id: 'series-1', type: 'series', title: 'A Series' };
  const live = { id: 'live-1', type: 'live', title: 'A Channel' };

  assert.deepEqual([getWatchlistType(movie), getWatchlistType(series), getWatchlistType(live)], ['movie', 'series', 'live']);
  assert.deepEqual(dedupeWatchlistItems([movie, series, live]), [movie, series, live].map((item) => ({
    ...item,
    favoriteKey: getWatchlistItemKey(item),
  })));
});

test('Duplicate favorites collapse by the existing favorite identity', () => {
  const first = { id: 'movie-1', type: 'movie', title: 'Same Movie', favoriteKey: 'movie:same-movie:2024' };
  const duplicate = { ...first, id: 'catalog-copy', posterUrl: 'https://example.invalid/poster.jpg' };

  const deduped = dedupeWatchlistItems([first, duplicate]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].id, 'movie-1');
});

test('Watchlist resolver scans only catalog identities needed by favorites', () => {
  const favorites = [
    { id: 'series-1', type: 'series', title: 'North Shore (US)' },
    { id: 'live-1', type: 'live', title: 'A Channel' },
  ];
  const maps = createWatchlistResolverMaps(favorites, {
    movieItems: [{ id: 'movie-unrelated', type: 'movie', title: 'Other Movie' }],
    seriesShows: [{ id: 'series-1', type: 'series', title: 'North Shore (US)' }],
    liveItems: [{ id: 'live-1', type: 'live', title: 'A Channel' }],
  });

  assert.equal(maps.currentItems.size, 2);
  assert.equal(maps.currentItemsByFavoriteKey.size, 2);
  assert.equal(maps.groupedItemsByFamily.size, 2);
  assert.equal(maps.currentItems.has('movie-unrelated'), false);
});

test('Persisted fallback records remain usable when the catalog no longer resolves them', () => {
  const fallback = {
    id: 'persisted-movie',
    type: 'movie',
    title: 'Saved Offline Metadata',
    favoriteKey: 'movie:saved-offline-metadata:2022',
  };

  const resolved = dedupeWatchlistItems([fallback]);
  assert.equal(resolved[0].title, 'Saved Offline Metadata');
  assert.equal(resolved[0].favoriteKey, fallback.favoriteKey);
});

test('Favorite removal uses the existing toggleFavorite persistence model', () => {
  const item = { id: 'movie-1', type: 'movie', title: 'A Movie', favoriteKey: 'movie:a-movie:2024' };
  const favorites = toggleFavorite([], item);
  assert.equal(favorites.length, 1);
  assert.equal(toggleFavorite(favorites, item).length, 0);
});

test('Movie progress resolves and exposes a bounded percentage', () => {
  const movie = {
    id: 'movie-1',
    type: 'movie',
    title: 'A Movie',
    favoriteKey: 'movie:a-movie:2024',
  };
  const history = [{
    ...movie,
    historyKey: 'movie:a-movie',
    playbackStarted: true,
    completed: false,
    progressSeconds: 600,
    durationSeconds: 1200,
  }];

  const progress = resolveWatchlistProgress(movie, history);
  assert.equal(progress, history[0]);
  assert.equal(getWatchlistProgressPercent(progress, movie), 50);
});

test('Series progress resolves by normalized family and keeps season/episode labels', () => {
  const series = {
    id: 'north-shore-us',
    type: 'series',
    title: 'North Shore (US)',
    seriesTitle: 'North Shore (US)',
    seriesId: 'north-shore-us',
    favoriteKey: 'series:north-shore-us',
  };
  const history = [{
    type: 'series',
    mediaType: 'episode',
    title: 'The Crossing',
    seriesTitle: 'North Shore (US)',
    seriesId: 'north-shore-us',
    seasonNumber: 1,
    episodeNumber: 3,
    playbackStarted: true,
    completed: false,
    progressSeconds: 300,
    durationSeconds: 900,
  }];

  const progress = resolveWatchlistProgress(series, history);
  assert.equal(progress, history[0]);
  assert.equal(getWatchlistSeriesProgress(progress), 'S01 · E03');
  assert.equal(Math.round(getWatchlistProgressPercent(progress, series)), 33);
});

test('Live favorites do not fabricate EPG when no mapping or programme exists', () => {
  const live = { id: 'live-1', type: 'live', title: 'A Channel', metadata: {} };
  assert.deepEqual(getWatchlistEpg(live), {
    current: null,
    next: null,
    progress: null,
    state: 'unavailable',
  });
});
