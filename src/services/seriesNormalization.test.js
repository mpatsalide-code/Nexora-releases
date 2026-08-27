import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getSeriesDetailState,
  getSeriesTextDirection,
  groupEpisodesBySeason,
  groupSeriesShows,
  parseSeriesEpisodeIdentity,
} from './seriesService.js';
import { getHistoryKey } from './userDataService.js';
import { getWatchProgress } from './watchProgressService.js';

function providerSeries({
  id,
  title,
  seriesId = id,
  category = 'Series',
  streamUrl = '',
  seasonNumber,
  episodeNumber,
  episodeTitle,
} = {}) {
  return {
    id: `provider-item-${id}`,
    title,
    seriesTitle: title,
    type: 'series',
    category,
    seriesId: `xtream-series-${seriesId}`,
    streamUrl,
    seasonNumber,
    episodeNumber,
    episodeTitle,
    metadata: {
      provider: 'QA provider',
      xtreamType: streamUrl ? 'seriesEpisode' : 'series',
      xtreamId: seriesId,
      xtreamEpisodeId: streamUrl ? id : undefined,
      xtream: { serverUrl: 'https://provider.example' },
    },
  };
}

test('provider Series IDs stay attached to versions and same-show language editions group safely', () => {
  const shows = groupSeriesShows([
    providerSeries({ id: '101', title: 'EN - North Shore (US)', seriesId: '101' }),
    providerSeries({ id: '202', title: 'DE - North Shore (US)', seriesId: '202' }),
    providerSeries({ id: '303', title: 'D+ - North Shore (US)', seriesId: '303' }),
  ]);

  assert.equal(shows.length, 1);
  assert.equal(shows[0].id, 'north-shore-us');
  assert.deepEqual(shows[0].metadata.providerSeriesIds.sort(), ['101', '202', '303']);
  assert.deepEqual(shows[0].versions.map((version) => version.metadata.xtreamId).sort(), ['101', '202', '303']);
});

test('provider ID priority prevents false merges when title metadata is not a version signal', () => {
  const shows = groupSeriesShows([
    providerSeries({ id: '301', title: 'North Shore', seriesId: '301' }),
    providerSeries({ id: '302', title: 'North Shore', seriesId: '302' }),
  ]);

  assert.equal(shows.length, 2);
  assert.notEqual(shows[0].id, shows[1].id);
});

test('episode identity parses explicit numbers, genuine episode titles, and Specials', () => {
  assert.deepEqual(
    parseSeriesEpisodeIdentity('North Shore S01E03 - The Crossing'),
    {
      providerSeriesId: '',
      providerEpisodeId: '',
      seriesTitle: 'North Shore',
      seasonNumber: 1,
      episodeNumber: 3,
      episodeTitle: 'The Crossing',
      hasReliableEpisodeIdentity: true,
      identitySource: 'explicit-or-title',
    },
  );

  const seasons = groupEpisodesBySeason([
    { id: 'special', seasonNumber: 0, episodeNumber: 1, episodeTitle: 'Behind the scenes', title: 'Behind the scenes' },
    { id: 'episode', seasonNumber: 1, episodeNumber: 1, episodeTitle: 'Pilot', title: 'Pilot' },
    { id: 'unknown', seasonNumber: null, episodeNumber: null, episodeTitle: 'Unnumbered', title: 'Unnumbered' },
  ]);

  assert.deepEqual(seasons.map((season) => season.seasonNumber), [0, 1, null]);
  assert.equal(seasons[0].episodes[0].episodeTitle, 'Behind the scenes');
});

test('missing episode metadata is not fabricated into Season 1 or an episode number', () => {
  const [show] = groupSeriesShows([
    providerSeries({
      id: '401',
      title: 'Uncatalogued Show',
      seriesId: '401',
      streamUrl: 'https://provider.example/series/401.mp4',
    }),
  ]);

  assert.equal(show.episodes.length, 1);
  assert.equal(show.episodes[0].seasonNumber, null);
  assert.equal(show.episodes[0].episodeNumber, null);
  assert.equal(show.episodes[0].subtitle, 'Episode metadata unavailable');
});

test('S01E03 stream entries become episodes under their parsed parent Series', () => {
  const [show] = groupSeriesShows([{
    id: 'm3u-s01e03',
    title: 'North Shore S01E03 - The Crossing',
    type: 'series',
    category: 'Series',
    streamUrl: 'https://provider.example/series/north-shore-s01e03.mp4',
    metadata: { provider: 'M3U QA', rawTitle: 'North Shore S01E03 - The Crossing' },
  }]);

  assert.equal(show.title, 'North Shore');
  assert.equal(show.episodes.length, 1);
  assert.equal(show.episodes[0].seasonNumber, 1);
  assert.equal(show.episodes[0].episodeNumber, 3);
  assert.equal(show.episodes[0].episodeTitle, 'The Crossing');
});

test('stable history identity remains title/episode based after Series display normalization', () => {
  const before = {
    type: 'series',
    title: 'EN - North Shore (US) S01E03',
    seriesTitle: 'North Shore (US)',
    seasonNumber: 1,
    episodeNumber: 3,
    metadata: { xtreamEpisodeId: '999' },
  };
  const after = {
    ...before,
    title: 'North Shore (US) S01E03',
    seriesId: 'north-shore-us',
    providerSeriesId: '101',
  };

  assert.equal(getHistoryKey(before), 'series:north-shore-us:s1:e3');
  assert.equal(getHistoryKey(after), 'series:north-shore-us:s1:e3');
});

test('provider-backed Arabic history keeps the legacy imported key resolvable', () => {
  const historyEntry = {
    historyKey: 'series:xtream-41809-episode-1834800:s1:e3',
    type: 'series',
    mediaType: 'episode',
    title: '!هي كيميا؟ S01E03',
    seriesTitle: '!هي كيميا؟',
    seasonNumber: 1,
    episodeNumber: 3,
    metadata: {
      xtreamType: 'seriesEpisode',
      xtreamId: 41809,
      xtreamEpisodeId: '1834800',
    },
  };
  const normalizedEpisode = { ...historyEntry };
  delete normalizedEpisode.historyKey;

  assert.equal(getHistoryKey(historyEntry), historyEntry.historyKey);
  assert.equal(getHistoryKey(normalizedEpisode), historyEntry.historyKey);
});

test('episode progress survives provider-backed identity normalization', () => {
  const history = [{
    historyKey: 'series:xtream-41809-episode-1834800:s1:e3',
    type: 'series',
    mediaType: 'episode',
    title: '!هي كيميا؟ S01E03',
    seriesTitle: '!هي كيميا؟',
    seasonNumber: 1,
    episodeNumber: 3,
    progressSeconds: 412,
    durationSeconds: 1800,
    playbackStarted: true,
    completed: false,
    metadata: {
      xtreamType: 'seriesEpisode',
      xtreamId: 41809,
      xtreamEpisodeId: '1834800',
    },
  }];
  const normalizedEpisode = {
    type: 'series',
    mediaType: 'episode',
    title: '!هي كيميا؟ S01E03',
    seriesTitle: '!هي كيميا؟',
    seriesId: 'provider-catalog-41809',
    seasonNumber: 1,
    episodeNumber: 3,
    metadata: {
      xtreamType: 'seriesEpisode',
      xtreamSeriesId: '41809',
      xtreamEpisodeId: '1834800',
    },
  };

  const progress = getWatchProgress(history, normalizedEpisode);
  assert.equal(progress.progressSeconds, 412);
  assert.equal(progress.durationSeconds, 1800);
  assert.equal(progress.completed, false);
});

test('detail state is mutually exclusive and Arabic metadata receives RTL direction', () => {
  assert.equal(getSeriesDetailState({ loading: true, episodes: [] }), 'loading');
  assert.equal(getSeriesDetailState({ error: 'provider failed', episodes: [] }), 'error');
  assert.equal(getSeriesDetailState({ episodes: [] }), 'empty');
  assert.equal(getSeriesDetailState({ episodes: [{ id: '1' }] }), 'populated');
  assert.equal(getSeriesTextDirection('مسلسل عربي'), 'rtl');
  assert.equal(getSeriesTextDirection('Arabic Series'), 'ltr');
});
