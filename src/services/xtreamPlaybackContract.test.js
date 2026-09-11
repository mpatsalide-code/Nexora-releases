import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMovieUrl,
  buildSeriesEpisodeUrl,
  resolveXtreamVodSource,
} from './xtreamService.js';

const credentials = {
  serverUrl: 'https://provider.invalid',
  username: 'user',
  password: 'pass',
};

test('Xtream VOD uses a provider direct_source when supplied', () => {
  const direct = 'https://cdn.invalid/media/movie-1.mkv';
  assert.equal(resolveXtreamVodSource({
    directSource: direct,
    credentials,
    streamId: '123',
    extension: 'mp4',
  }), direct);
});

test('Xtream VOD falls back to the canonical container extension', () => {
  assert.equal(resolveXtreamVodSource({
    credentials,
    streamId: '123',
    extension: 'mkv',
  }), buildMovieUrl(credentials, '123', 'mkv'));
  assert.equal(resolveXtreamVodSource({
    credentials,
    streamId: '456',
    extension: 'mkv',
    series: true,
  }), buildSeriesEpisodeUrl(credentials, '456', 'mkv'));
});

test('blank direct_source does not replace a valid canonical URL', () => {
  assert.equal(resolveXtreamVodSource({
    directSource: '  ',
    credentials,
    streamId: '789',
    extension: 'ts',
  }), buildMovieUrl(credentials, '789', 'ts'));
});
