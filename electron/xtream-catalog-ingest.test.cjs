const test = require('node:test');
const assert = require('node:assert/strict');
const { normalize } = require('./xtream-catalog-ingest.cjs');

const credentials = { serverUrl: 'https://provider.example', username: 'user', password: 'password', streamFormat: 'ts' };

test('normalizes movie artwork and lightweight presentation metadata', () => {
  const movie = normalize('movie', {
    stream_id: 42,
    name: 'Example Movie',
    stream_icon: 'http://provider.example/movie.jpg',
    cover_big: 'http://provider.example/movie-large.jpg',
    movie_image: 'http://provider.example/movie-alt.jpg',
    releaseDate: '2024-05-01',
    rating: '8.2',
    genre: 'Drama',
  }, credentials);

  assert.equal(movie.posterUrl, 'http://provider.example/movie.jpg');
  assert.equal(movie.coverUrl, 'http://provider.example/movie-large.jpg');
  assert.equal(movie.year, '2024-05-01');
  assert.equal(movie.rating, '8.2');
  assert.equal(movie.metadata.providerApiArtworkUrl, movie.posterUrl);
  assert.equal(movie.metadata.genre, 'Drama');
});

test('uses series covers and live logos with deterministic fallback order', () => {
  const series = normalize('series', { series_id: 7, name: 'Example Series', cover: 'https://provider.example/series.jpg' }, credentials);
  const live = normalize('live', { stream_id: 8, name: 'Example Channel', logo: 'https://provider.example/logo.png' }, credentials);

  assert.equal(series.posterUrl, 'https://provider.example/series.jpg');
  assert.equal(series.coverUrl, 'https://provider.example/series.jpg');
  assert.equal(live.posterUrl, 'https://provider.example/logo.png');
  assert.equal(live.logoUrl, 'https://provider.example/logo.png');
});

test('keeps valid records when artwork is absent', () => {
  const item = normalize('movie', { stream_id: 9, name: 'No Artwork Movie' }, credentials);
  assert.equal(item.id, 'movie-9');
  assert.equal(item.title, 'No Artwork Movie');
  assert.equal(item.posterUrl, '');
  assert.equal(item.type, 'movie');
});
