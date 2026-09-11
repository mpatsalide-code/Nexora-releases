const { CatalogStore } = require('./catalog-store.cjs');
const http = require('node:http');
const https = require('node:https');

function apiUrl(c, action) {
  const u = new URL(`${c.serverUrl}/player_api.php`); u.searchParams.set('username', c.username); u.searchParams.set('password', c.password); u.searchParams.set('action', action); return u;
}

function requestStream(url, { timeoutMs = 120000 } = {}) {
  const transport = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const request = transport.get(url, { headers: { Accept: 'application/json', Connection: 'close' } }, (response) => {
      if ((response.statusCode || 0) < 200 || (response.statusCode || 0) >= 300) {
        response.resume(); reject(new Error(`Xtream request failed (${response.statusCode || 0}).`)); return;
      }
      response.setEncoding('utf8');
      resolve({ status: response.statusCode, body: response });
    });
    request.setTimeout(timeoutMs, () => request.destroy(new Error('Xtream catalog request timed out.')));
    request.on('error', reject);
  });
}

async function requestJson(url, { timeoutMs = 120000 } = {}) {
  const response = await requestStream(url, { timeoutMs });
  let body = '';
  for await (const chunk of response.body) body += chunk;
  try { return JSON.parse(body); } catch { return []; }
}

async function* jsonArrayStream(response) {
  if (!response.body) throw new Error('Provider returned no response body.');
  let buf = ''; let started = false; let depth = 0; let inString = false; let escaped = false; let start = -1; let cursor = 0;
  for await (const chunk of response.body) {
    buf += Buffer.from(chunk).toString('utf8');
    for (let i = cursor; i < buf.length; i += 1) {
      const ch = buf[i];
      if (inString) { if (escaped) escaped = false; else if (ch === '\\') escaped = true; else if (ch === '"') inString = false; continue; }
      if (ch === '"') { inString = true; continue; }
      if (!started) { if (ch === '[') { started = true; } continue; }
      if (start < 0) { if (ch === '{' || ch === '[') { start = i; depth = 1; } else if (ch === ']') return; continue; }
      if (ch === '{' || ch === '[') depth += 1; else if (ch === '}' || ch === ']') depth -= 1;
      if (depth === 0) { const value = JSON.parse(buf.slice(start, i + 1)); yield value; buf = buf.slice(i + 1); i = -1; cursor = 0; start = -1; }
    }
    cursor = buf.length;
  }
}

function normalize(type, item, credentials, categoryNames = new Map()) {
  const id = String(item.stream_id ?? item.series_id ?? item.num ?? item.id ?? '');
  const title = String(item.name || item.title || 'Untitled');
  const categoryId = String(item.category_id ?? item.categoryId ?? 'Recommended');
  const categoryName = String(categoryNames.get(categoryId) || categoryId);
  const mediaType = type === 'live' ? 'live' : type === 'movie' ? 'movie' : 'series';
  const firstText = (...values) => values.find((value) => typeof value === 'string' && value.trim())?.trim() || '';
  const firstArtwork = (...values) => values.find((value) => typeof value === 'string' && value.trim())?.trim() || '';
  const posterUrl = mediaType === 'live'
    ? firstArtwork(item.stream_icon, item.logo, item['tvg-logo'], item.cover, item.cover_big)
    : mediaType === 'series'
      ? firstArtwork(item.cover_big, item.cover, item.series_image, item.poster, item.image, item.stream_icon)
      : firstArtwork(item.stream_icon, item.cover_big, item.cover, item.movie_image, item.poster, item.image);
  const coverUrl = firstArtwork(item.cover_big, item.cover, item.movie_image, item.series_image, posterUrl);
  const logoUrl = firstArtwork(item.stream_icon, item.logo, item['tvg-logo'], mediaType === 'live' ? posterUrl : '');
  const rawBackdrop = Array.isArray(item.backdrop) ? item.backdrop.find((value) => typeof value === 'string' && value.trim()) : item.backdrop;
  const backdropUrl = firstArtwork(rawBackdrop, item.backdrop_path, item.background);
  const releaseDate = firstText(item.releaseDate, item.releasedate, item.release_date, item.year);
  const genre = firstText(item.genre, item.genres);
  const rating = firstText(item.rating, item.rating_5based);
  return {
    id: `${type}-${id}`,
    title,
    type: mediaType,
    categoryId,
    category: categoryName,
    year: releaseDate,
    rating,
    streamUrl: mediaType !== 'series' ? firstText(item.direct_source) : '',
    posterUrl,
    coverUrl,
    logoUrl,
    backdropUrl,
    metadata: {
      sourceType: 'xtream',
      xtreamId: id,
      xtreamType: type,
      categoryId,
      categoryName,
      groupTitle: categoryName,
      genre,
      releaseDate,
      rating,
      plot: firstText(item.plot, item.description),
      providerApiArtworkUrl: posterUrl,
      extension: item.container_extension || item.container_extension_name || credentials.streamFormat || 'ts',
      xtream: { serverUrl: credentials.serverUrl, username: credentials.username, password: credentials.password, streamFormat: credentials.streamFormat || 'ts' },
    },
  };
}

async function ingestXtreamCatalog({ root, identity, credentials, onProgress }) {
  const store = new CatalogStore(root);
  const categoryActions = { live: 'get_live_categories', movie: 'get_vod_categories', series: 'get_series_categories' };
  const categoriesByType = {};
  const categoryMaps = {};
  for (const [type, action] of Object.entries(categoryActions)) {
    const payload = await requestJson(apiUrl(credentials, action)).catch(() => []);
    const categories = Array.isArray(payload) ? payload.map((entry) => ({
      categoryId: String(entry.category_id ?? entry.categoryId ?? entry.id ?? '').trim(),
      name: String(entry.category_name ?? entry.categoryName ?? entry.name ?? '').trim(),
    })).filter((entry) => entry.categoryId && entry.name) : [];
    categoriesByType[type] = categories;
    categoryMaps[type] = new Map(categories.map((entry) => [entry.categoryId, entry.name]));
  }
  // Defer each request until CatalogStore starts consuming that media type.
  // Opening all three provider streams up front leaves earlier sockets idle
  // while later types are requested and can trigger provider/transport
  // termination on large catalogs.
  const streams = {};
  for (const [type, action] of Object.entries({ live: 'get_live_streams', movie: 'get_vod_streams', series: 'get_series' })) {
    streams[type] = (async function* () {
      const response = await requestStream(apiUrl(credentials, action));
      onProgress?.({ type, status: 'started' });
      for await (const item of jsonArrayStream(response)) yield normalize(type, item, credentials, categoryMaps[type]);
      onProgress?.({ type, status: 'complete' });
    }());
  }
  return store.ingestContext(identity, streams, categoriesByType);
}

async function fetchCategoryMetadata(credentials, type) {
  const action = { live: 'get_live_categories', movie: 'get_vod_categories', series: 'get_series_categories' }[type];
  if (!action) return [];
  const payload = await requestJson(apiUrl(credentials, action), { timeoutMs: 10000 });
  return Array.isArray(payload) ? payload : [];
}

module.exports = { ingestXtreamCatalog, jsonArrayStream, normalize, fetchCategoryMetadata };
