import { getProxyUrl, parseM3uPlaylist } from './playlistService.js';
import { normalizeEpgTimestamp, readFreshEpgCacheEntry } from './epgService.js';

const XTREAM_REQUEST_TIMEOUT_MS = 45000;
const XTREAM_EPG_CACHE_TTL_MS = 5 * 60 * 1000;
const XTREAM_ACTIONS = {
  accountInfo: 'get_account_info',
  liveCategories: 'get_live_categories',
  vodCategories: 'get_vod_categories',
  seriesCategories: 'get_series_categories',
  liveStreams: 'get_live_streams',
  vodStreams: 'get_vod_streams',
  vodInfo: 'get_vod_info',
  seriesStreams: 'get_series',
  seriesInfo: 'get_series_info',
  shortEpg: 'get_short_epg',
  simpleDataTable: 'get_simple_data_table',
  simpleDateTable: 'get_simple_date_table',
};
const inFlightXtreamActions = new Map();
const epgCache = new Map();

function cleanTitle(value) {
  return String(value || 'Untitled')
    .replace(/\s+/g, ' ')
    .replace(/^[-\s|:;,]+|[-\s|:;,]+$/g, '')
    .trim() || 'Untitled';
}

function slugify(value) {
  return String(value || 'untitled')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function safeString(value) {
  return value == null ? '' : String(value).trim();
}

function normalizeServerUrl(value) {
  const withProtocol = /^https?:\/\//i.test(value) ? value : `http://${value}`;
  const parsed = new URL(withProtocol);
  if (/\/(?:player_api|get)\.php$/i.test(parsed.pathname)) {
    parsed.pathname = '/';
  }
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString().replace(/\/$/, '');
}

export function extractXtreamCredentialsFromUrl(value) {
  const rawValue = String(value || '').trim();
  if (!rawValue) return null;

  try {
    const parsed = new URL(/^https?:\/\//i.test(rawValue) ? rawValue : `http://${rawValue}`);
    const username = parsed.searchParams.get('username') || '';
    const password = parsed.searchParams.get('password') || '';
    if (!username || !password) return null;

    return {
      serverUrl: normalizeServerUrl(parsed.toString()),
      username,
      password,
    };
  } catch {
    return null;
  }
}

export function normalizeXtreamCredentials(credentials) {
  const serverUrl = safeString(credentials.serverUrl);
  return {
    serverUrl: serverUrl ? normalizeServerUrl(serverUrl) : '',
    username: safeString(credentials.username),
    password: safeString(credentials.password),
    streamFormat: safeString(credentials.streamFormat) || 'ts',
    userAgent: safeString(credentials.userAgent),
    referrer: safeString(credentials.referrer),
    origin: safeString(credentials.origin),
  };
}

function getRequestHeaders(credentials) {
  const headers = {};
  if (credentials.userAgent) headers['User-Agent'] = credentials.userAgent;
  if (credentials.referrer) headers.Referer = credentials.referrer;
  if (credentials.origin) headers.Origin = credentials.origin;
  return headers;
}

function buildApiUrl(credentials, action, params = {}) {
  const url = new URL(`${credentials.serverUrl}/player_api.php`);
  url.searchParams.set('username', credentials.username);
  url.searchParams.set('password', credentials.password);
  if (action) url.searchParams.set('action', action);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, String(value));
    }
  });
  return url.toString();
}

function getXtreamRequestKey(credentials, action, params = {}) {
  return JSON.stringify({
    serverUrl: credentials.serverUrl,
    username: credentials.username,
    password: credentials.password,
    action,
    params,
  });
}

function buildGeneratedM3uUrl(credentials, output = 'mpegts') {
  const url = new URL(`${credentials.serverUrl}/get.php`);
  url.searchParams.set('username', credentials.username);
  url.searchParams.set('password', credentials.password);
  url.searchParams.set('type', 'm3u_plus');
  url.searchParams.set('output', output);
  return url.toString();
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const { timeout: timeoutMs = XTREAM_REQUEST_TIMEOUT_MS, ...fetchOptions } = options;
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...fetchOptions,
      signal: controller.signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('The Xtream provider took too long to respond.');
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

function isProxyResponse(url) {
  return /^https?:\/\/(?:127\.0\.0\.1|localhost):\d+\/proxy\?url=/i.test(url);
}

async function fetchXtreamAction(credentials, action, params = {}) {
  const requestKey = getXtreamRequestKey(credentials, action, params);
  const inFlightRequest = inFlightXtreamActions.get(requestKey);
  if (inFlightRequest) return inFlightRequest;

  const request = fetchXtreamActionUncached(credentials, action, params).finally(() => {
    inFlightXtreamActions.delete(requestKey);
  });
  inFlightXtreamActions.set(requestKey, request);
  return request;
}

async function fetchXtreamActionUncached(credentials, action, params = {}) {
  const apiUrl = buildApiUrl(credentials, action, params);
  try {
    const nativePayload = await fetchXtreamNativeJson(credentials, apiUrl);
    if (nativePayload != null) {
      if (nativePayload?.user_info?.auth === 0) {
        throw new Error('Xtream login failed. Check the server URL, username, and password.');
      }
      return nativePayload;
    }
  } catch (error) {
    console.warn('Native Xtream request failed, falling back to proxy:', error);
  }

  const proxiedUrl = await getProxyUrl(apiUrl, {
    rewriteManifest: false,
    headers: getRequestHeaders(credentials),
  });
  const response = await fetchWithTimeout(proxiedUrl);
  if (!response.ok) {
    throw new Error(`Xtream request failed with ${response.status}.`);
  }
  const payload = await response.json();
  if (payload?.user_info?.auth === 0) {
    throw new Error('Xtream login failed. Check the server URL, username, and password.');
  }
  return payload;
}

async function fetchXtreamNativeText(credentials, url) {
  if (!window.nexora?.fetchUrl) return null;

  const response = await window.nexora.fetchUrl(url, {
    timeout: XTREAM_REQUEST_TIMEOUT_MS,
    headers: getRequestHeaders(credentials),
  });
  if (response?.ok) return response.body || '';

  throw new Error(`Xtream request failed with ${response?.status || 0}.`);
}

async function fetchXtreamNativeJson(credentials, url) {
  const text = await fetchXtreamNativeText(credentials, url);
  if (text == null) return null;
  return JSON.parse(text);
}

async function fetchXtreamText(credentials, url) {
  try {
    const nativeText = await fetchXtreamNativeText(credentials, url);
    if (nativeText != null) return nativeText;
  } catch (error) {
    console.warn('Native Xtream playlist request failed, falling back to proxy:', error);
  }

  const proxiedUrl = await getProxyUrl(url, {
    rewriteManifest: false,
    headers: getRequestHeaders(credentials),
  });
  const response = await fetchWithTimeout(proxiedUrl);
  if (response.ok) return response.text();

  if (isProxyResponse(proxiedUrl)) {
    try {
      const directResponse = await fetchWithTimeout(url);
      if (directResponse.ok) return directResponse.text();
    } catch (error) {
      console.warn('Direct Xtream playlist fallback failed:', error);
    }
  }

  throw new Error(`Xtream generated playlist failed with ${response.status}.`);
}

function getCategoryMap(categories) {
  return new Map(
    (Array.isArray(categories) ? categories : [])
      .map((category) => [String(category.category_id ?? ''), cleanTitle(category.category_name || '')])
      .filter(([categoryId]) => categoryId),
  );
}

function categoryName(categoryMap, categoryId, fallback) {
  return categoryMap.get(String(categoryId ?? '')) || fallback;
}

function getArtwork(...values) {
  const value = values.flat().find((candidate) => typeof candidate === 'string' && candidate.trim());
  return value || '';
}

function addCastName(output, value) {
  const name = String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!name || /^(?:n\/a|na|none|null|unknown)$/i.test(name)) return;
  output.push(name);
}

function getCastObjectName(value = {}) {
  return (
    value.name ||
    value.title ||
    value.actor_name ||
    value.cast_name ||
    value.original_name ||
    value.full_name ||
    value.credit_name ||
    value.character_name ||
    (typeof value.person === 'string' ? value.person : value.person?.name) ||
    (typeof value.profile === 'string' ? value.profile : value.profile?.name) ||
    ''
  );
}

function normalizeCastValue(value, output, fromCollection = false) {
  if (!value) return;

  if (Array.isArray(value)) {
    value.forEach((entry) => normalizeCastValue(entry, output, true));
    return;
  }

  if (typeof value === 'object') {
    if (fromCollection) {
      addCastName(output, getCastObjectName(value));
    }

    [
      'cast',
      'casts',
      'actors',
      'actor',
      'director',
      'directors',
      'stars',
      'star',
      'people',
      'persons',
      'movie_data',
      'info',
      'metadata',
      'data',
      'tmdb',
      'credits',
      'crew',
      'cast_members',
      'castMembers',
    ].forEach((key) => {
      if (value[key]) normalizeCastValue(value[key], output, false);
    });
    return;
  }

  String(value)
    .split(/,|\||\n|;/)
    .forEach((name) => addCastName(output, name));
}

export function normalizeCastList(...sources) {
  const output = [];
  sources.forEach((source) => normalizeCastValue(source, output));

  const seen = new Set();
  return output.filter((name) => {
    const key = name.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function getXtreamCast(details, fallback = {}) {
  const info = details?.info || {};
  const movieData = details?.movie_data || info.movie_data || {};
  const data = details?.data || {};
  const dataMovieData = data?.movie_data || {};
  const tmdb = details?.tmdb || info.tmdb || movieData.tmdb || data.tmdb || {};
  const credits = details?.credits || info.credits || movieData.credits || data.credits || tmdb.credits || {};
  const fallbackMetadata = fallback?.metadata || {};
  const episodes = flattenSeriesEpisodes(details);

  return normalizeCastList(
    info.cast,
    info.actors,
    info.actor,
    info.director,
    info.movie_data,
    movieData.cast,
    movieData.actors,
    movieData.actor,
    movieData.director,
    data.cast,
    data.actors,
    data.actor,
    data.director,
    data.movie_data,
    dataMovieData.cast,
    dataMovieData.actors,
    dataMovieData.actor,
    dataMovieData.director,
    tmdb.cast,
    tmdb.actors,
    tmdb.actor,
    tmdb.director,
    tmdb.credits,
    credits.cast,
    credits.crew,
    credits.actors,
    credits.actor,
    credits.director,
    details?.cast,
    details?.actors,
    details?.actor,
    details?.director,
    details?.movie_data,
    details?.tmdb,
    details?.credits,
    episodes.map((episode) => [
      episode.cast,
      episode.actors,
      episode.actor,
      episode.director,
      episode.movie_data,
      episode.info?.cast,
      episode.info?.actors,
      episode.info?.actor,
      episode.info?.director,
      episode.info?.movie_data,
    ]),
    fallback.cast,
    fallback.actors,
    fallback.actor,
    fallback.director,
    fallbackMetadata.cast,
    fallbackMetadata.actors,
    fallbackMetadata.actor,
    fallbackMetadata.director,
    fallbackMetadata.movie_data,
    fallbackMetadata.data,
    fallbackMetadata.tmdb,
    fallbackMetadata.credits,
  );
}

function makeBaseMetadata({ playlistName, credentials, xtreamType, item, category }) {
  return {
    provider: playlistName,
    sourceType: 'xtream',
    xtreamType,
    xtreamId: item.stream_id ?? item.series_id ?? item.id ?? '',
    categoryId: item.category_id ?? '',
    genre: category,
    groupTitle: category,
    xtream: {
      serverUrl: credentials.serverUrl,
      username: credentials.username,
      password: credentials.password,
      streamFormat: credentials.streamFormat,
      userAgent: credentials.userAgent,
      referrer: credentials.referrer,
      origin: credentials.origin,
    },
  };
}

function buildLiveUrl(credentials, streamId) {
  return `${credentials.serverUrl}/live/${credentials.username}/${credentials.password}/${streamId}.${credentials.streamFormat || 'ts'}`;
}

function buildMovieUrl(credentials, streamId, extension = 'mp4') {
  return `${credentials.serverUrl}/movie/${credentials.username}/${credentials.password}/${streamId}.${extension || 'mp4'}`;
}

function buildSeriesEpisodeUrl(credentials, episodeId, extension = 'mp4') {
  return `${credentials.serverUrl}/series/${credentials.username}/${credentials.password}/${episodeId}.${extension || 'mp4'}`;
}

function getProviderEpisodeTitle(rawTitle, seasonNumber, episodeNumber) {
  const title = cleanTitle(rawTitle);
  const match = title.match(/(?:^|[\s._-])s\d{1,2}\s*e\d{1,3}(?:[\s._-]+(?<episodeTitle>.*))?$/i);
  const parsedRawTitle = String(match?.groups?.episodeTitle || '').trim();
  const parsedTitle = parsedRawTitle ? cleanTitle(parsedRawTitle) : '';
  if (parsedTitle && !/^s\d{1,2}e\d{1,3}$/i.test(parsedTitle)) return parsedTitle;
  return Number.isInteger(episodeNumber) ? `Episode ${episodeNumber}` : title;
}

function getProviderEpisodePosition(episode) {
  const seasonValue = episode.season ?? episode.season_number ?? episode.seasonNumber;
  const episodeValue = episode.episode_num ?? episode.episodeNumber;
  const title = cleanTitle(episode.title || '');
  const titleMatch = title.match(/(?:^|[\s._-])s(?<season>\d{1,2})\s*e(?<episode>\d{1,3})(?:$|[\s._-])/i);
  const toNumber = (value, allowZero = false) => {
    const number = Number(value);
    return Number.isInteger(number) && number >= 0 && (allowZero || number > 0) ? number : null;
  };

  return {
    seasonNumber: toNumber(seasonValue, true) ?? toNumber(titleMatch?.groups?.season, true),
    episodeNumber: toNumber(episodeValue, true) ?? toNumber(titleMatch?.groups?.episode, true),
  };
}

function decodeBase64Unicode(value) {
  const rawValue = String(value || '');
  if (!rawValue) return '';

  try {
    const binary = globalThis.atob(rawValue);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new globalThis.TextDecoder().decode(bytes).trim();
  } catch {
    return rawValue.trim();
  }
}

function parseUnixTimestamp(value) {
  const timestamp = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null;
}

function normalizeEpgDate(value) {
  const rawValue = String(value || '').trim();
  if (!rawValue) return '';
  const parsed = normalizeEpgTimestamp(rawValue);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : rawValue;
}

function toIsoFromTimestamp(timestamp) {
  return timestamp ? new Date(timestamp * 1000).toISOString() : '';
}

function getEpgListings(response) {
  const listings = response?.epg_listings;
  if (!listings) return [];
  return Array.isArray(listings) ? listings : Object.values(listings);
}

function getEpgTimeMs(item) {
  const timestamp = parseUnixTimestamp(item.start_timestamp);
  if (timestamp) return timestamp * 1000;
  return Date.parse(item.start || '');
}

function normalizeEpgItems(response) {
  return getEpgListings(response)
    .map((item, index) => {
      const startTimestamp = parseUnixTimestamp(item.start_timestamp);
      const stopTimestamp = parseUnixTimestamp(item.stop_timestamp);
      const start = toIsoFromTimestamp(startTimestamp) || normalizeEpgDate(item.start);
      const stop = toIsoFromTimestamp(stopTimestamp) || normalizeEpgDate(item.stop || item.end);

      return {
        id: String(item.id || item.epg_id || index),
        title: decodeBase64Unicode(item.title),
        description: decodeBase64Unicode(item.description),
        start,
        stop,
        channelId: String(item.channel_id || ''),
        lang: String(item.lang || ''),
        startTimestamp,
        stopTimestamp,
      };
    })
    .filter((item) => item.start && item.stop)
    .sort((left, right) => getEpgTimeMs(left) - getEpgTimeMs(right));
}

function mapLiveStream(stream, context) {
  const title = cleanTitle(stream.name || stream.title || `Live ${stream.stream_id}`);
  const category = categoryName(context.liveCategories, stream.category_id, 'Live TV');
  const artwork = getArtwork(stream.stream_icon, stream.logo, stream.icon);
  const streamId = String(stream.stream_id ?? stream.id ?? '').trim();
  const streamUrl = stream.direct_source || buildLiveUrl(context.credentials, stream.stream_id);

  return {
    id: `xtream-${context.playlistId}-live-${stream.stream_id}`,
    title,
    subtitle: category,
    type: 'live',
    category: 'Live TV',
    logoUrl: artwork,
    coverUrl: artwork,
    posterUrl: artwork,
    streamId,
    streamUrl,
    userAgent: context.credentials.userAgent,
    referer: context.credentials.referrer,
    origin: context.credentials.origin,
    accent: 'var(--accent)',
    palette: ['var(--accent)', 'var(--accent-2)', '#101010'],
    metadata: {
      ...makeBaseMetadata({
        playlistName: context.playlistName,
        credentials: context.credentials,
        xtreamType: 'live',
        item: stream,
        category,
      }),
      rawTitle: title,
      liveStreamId: streamId,
      liveSourceKey: streamId,
      epgChannelId: stream.epg_channel_id || '',
      tvgId: stream.epg_channel_id || '',
      liveStatus: stream.tv_archive ? 'Catch-up' : '',
      added: stream.added || '',
    },
  };
}

function mapVodStream(stream, context) {
  const title = cleanTitle(stream.name || stream.title || `Movie ${stream.stream_id}`);
  const category = categoryName(context.vodCategories, stream.category_id, 'Movies');
  const artwork = getArtwork(stream.stream_icon, stream.cover, stream.movie_image, stream.poster);
  const extension = stream.container_extension || stream.containerExtension || 'mp4';
  const cast = normalizeCastList(stream.cast, stream.actors, stream.actor, stream.director, stream.movie_data);

  return {
    id: `xtream-${context.playlistId}-movie-${stream.stream_id}`,
    title,
    subtitle: category,
    type: 'movie',
    category: 'Movies',
    logoUrl: artwork,
    coverUrl: artwork,
    posterUrl: artwork,
    streamUrl: buildMovieUrl(context.credentials, stream.stream_id, extension),
    userAgent: context.credentials.userAgent,
    referer: context.credentials.referrer,
    origin: context.credentials.origin,
    durationSeconds: Number(stream.duration_secs || stream.durationSeconds || 0) || 0,
    accent: 'var(--accent)',
    palette: ['var(--accent)', 'var(--accent-alt)', '#101010'],
    metadata: {
      ...makeBaseMetadata({
        playlistName: context.playlistName,
        credentials: context.credentials,
        xtreamType: 'movie',
        item: stream,
        category,
      }),
      extension,
      plot: stream.plot || stream.description || '',
      genre: stream.genre || category,
      cast,
      actors: cast,
      actor: stream.actor || '',
      director: stream.director || '',
      rating: stream.rating || stream.rating_5based || '',
      added: stream.added || '',
      releaseDate: stream.releasedate || stream.releaseDate || stream.release_date || '',
    },
  };
}

function mapSeriesItem(series, context) {
  const title = cleanTitle(series.name || series.title || `Series ${series.series_id}`);
  const category = categoryName(context.seriesCategories, series.category_id, series.genre || 'Series');
  const artwork = getArtwork(series.cover, series.stream_icon, series.poster, series.backdrop_path);
  const seriesId = `xtream-series-${series.series_id || slugify(title)}`;
  const cast = normalizeCastList(series.cast, series.actors, series.actor, series.director, series.movie_data);

  return {
    id: `xtream-${context.playlistId}-series-${series.series_id}`,
    title,
    subtitle: category,
    type: 'series',
    category: 'Series',
    seriesId,
    seriesTitle: title,
    logoUrl: artwork,
    coverUrl: artwork,
    posterUrl: artwork,
    streamUrl: '',
    accent: 'var(--accent)',
    palette: ['var(--accent)', 'var(--accent-alt)', '#101010'],
    metadata: {
      ...makeBaseMetadata({
        playlistName: context.playlistName,
        credentials: context.credentials,
        xtreamType: 'series',
        item: series,
        category,
      }),
      providerSeriesId: String(series.series_id ?? ''),
      plot: series.plot || '',
      cast,
      actors: cast,
      actor: series.actor || '',
      director: series.director || '',
      rating: series.rating || '',
      releaseDate: series.releaseDate || series.release_date || '',
      backdrop: Array.isArray(series.backdrop_path) ? series.backdrop_path : [series.backdrop_path].filter(Boolean),
    },
  };
}

function getPlaylistContext(name, credentials, categories) {
  const playlistName = cleanTitle(name || credentials.serverUrl.replace(/^https?:\/\//i, ''));
  return {
    playlistName,
    playlistId: slugify(`${playlistName}-${credentials.serverUrl}-${credentials.username}`),
    credentials,
    liveCategories: getCategoryMap(categories.live),
    vodCategories: getCategoryMap(categories.vod),
    seriesCategories: getCategoryMap(categories.series),
  };
}

function enrichGeneratedM3uItems(items, context) {
  const enriched = items.map((item) => {
    const xtreamType = item.type === 'movie'
      ? 'movie'
      : item.type === 'series'
        ? 'seriesEpisode'
        : 'live';

    return {
      ...item,
      id: `xtream-${context.playlistId}-m3u-${item.id}`,
      userAgent: context.credentials.userAgent,
      referer: context.credentials.referrer,
      origin: context.credentials.origin,
      metadata: {
        ...(item.metadata || {}),
        provider: context.playlistName,
        sourceType: 'xtream',
        xtreamType,
        xtream: {
          serverUrl: context.credentials.serverUrl,
          username: context.credentials.username,
          password: context.credentials.password,
          streamFormat: context.credentials.streamFormat,
          userAgent: context.credentials.userAgent,
          referrer: context.credentials.referrer,
          origin: context.credentials.origin,
        },
      },
    };
  });
  enriched.importInfo = items.importInfo;
  return enriched;
}

async function fetchGeneratedM3uFallback(credentials, context) {
  const preferredOutput = credentials.streamFormat === 'm3u8' ? 'm3u8' : 'mpegts';
  const outputs = [...new Set([preferredOutput, 'mpegts', 'ts', 'm3u8'])];

  for (const output of outputs) {
    try {
      const m3uUrl = buildGeneratedM3uUrl(credentials, output);
      const text = await fetchXtreamText(credentials, m3uUrl);
      const parsedItems = parseM3uPlaylist(text, context.playlistName, m3uUrl);
      if (parsedItems.length) {
        return enrichGeneratedM3uItems(parsedItems, context);
      }
    } catch (error) {
      console.warn(`Xtream generated M3U fallback failed for ${output}:`, error);
    }
  }

  return [];
}

export async function testXtreamConnection(rawCredentials) {
  const credentials = normalizeXtreamCredentials(rawCredentials);
  if (!credentials.serverUrl || !credentials.username || !credentials.password) {
    throw new Error('Xtream server URL, username, and password are required.');
  }

  const account = await fetchXtreamAction(credentials, XTREAM_ACTIONS.accountInfo);
  return {
    account,
    status: account?.user_info?.status || 'Unknown',
    expiresAt: account?.user_info?.exp_date ? new Date(Number(account.user_info.exp_date) * 1000).toISOString() : '',
    maxConnections: account?.user_info?.max_connections || '',
    activeConnections: account?.user_info?.active_cons || '',
  };
}

const XTREAM_CATEGORY_LABELS = { live: 'Live TV', movie: 'Movies', series: 'TV Series' };

// Builds the same warning text everywhere a partial Xtream import happens
// (initial import or a reload), so the wording doesn't drift between
// SourceManager's status line and HomeDashboard's toast.
export function describeXtreamImportWarning(failedCategories = []) {
  if (!failedCategories.length) return '';
  const failedLabels = failedCategories.map((category) => XTREAM_CATEGORY_LABELS[category] || category);
  const succeededLabels = Object.keys(XTREAM_CATEGORY_LABELS)
    .filter((category) => !failedCategories.includes(category))
    .map((category) => XTREAM_CATEGORY_LABELS[category]);

  if (!succeededLabels.length) {
    return `${failedLabels.join(' and ')} failed to load. Try refreshing your playlist.`;
  }
  return `${succeededLabels.join(' and ')} loaded, but ${failedLabels.join(' and ')} failed to load. Try refreshing your playlist.`;
}

// Fetches one Xtream stream-list category, logging and recording a failure
// instead of silently swallowing it. Unlike the category-metadata calls
// (get_vod_categories etc., used only for grouTitle context), a failure here
// directly means that content type will show 0 items, which previously
// looked identical to a fully successful import.
async function fetchXtreamStreamList(credentials, action, category, failedCategories) {
  try {
    const result = await fetchXtreamAction(credentials, action);
    return Array.isArray(result) ? result : [];
  } catch (error) {
    console.error(`Nexora Xtream import: failed to fetch ${category} streams (${action}):`, error);
    failedCategories.push(category);
    return [];
  }
}

export async function fetchXtreamPlaylist(rawCredentials, name) {
  const credentials = normalizeXtreamCredentials(rawCredentials);
  if (!credentials.serverUrl || !credentials.username || !credentials.password) {
    throw new Error('Xtream server URL, username, and password are required.');
  }

  const failedCategories = [];

  const [
    account,
    liveCategories,
    vodCategories,
    seriesCategories,
    liveStreams,
    vodStreams,
    seriesStreams,
  ] = await Promise.all([
    fetchXtreamAction(credentials, XTREAM_ACTIONS.accountInfo).catch(() => null),
    fetchXtreamAction(credentials, XTREAM_ACTIONS.liveCategories).catch((error) => {
      console.error('Nexora Xtream import: failed to fetch live categories:', error);
      return [];
    }),
    fetchXtreamAction(credentials, XTREAM_ACTIONS.vodCategories).catch((error) => {
      console.error('Nexora Xtream import: failed to fetch movie categories:', error);
      return [];
    }),
    fetchXtreamAction(credentials, XTREAM_ACTIONS.seriesCategories).catch((error) => {
      console.error('Nexora Xtream import: failed to fetch series categories:', error);
      return [];
    }),
    fetchXtreamStreamList(credentials, XTREAM_ACTIONS.liveStreams, 'live', failedCategories),
    fetchXtreamStreamList(credentials, XTREAM_ACTIONS.vodStreams, 'movie', failedCategories),
    fetchXtreamStreamList(credentials, XTREAM_ACTIONS.seriesStreams, 'series', failedCategories),
  ]);

  const context = getPlaylistContext(name, credentials, {
    live: liveCategories,
    vod: vodCategories,
    series: seriesCategories,
  });

  let items = [
    ...(Array.isArray(liveStreams) ? liveStreams.map((stream) => mapLiveStream(stream, context)) : []),
    ...(Array.isArray(vodStreams) ? vodStreams.map((stream) => mapVodStream(stream, context)) : []),
    ...(Array.isArray(seriesStreams) ? seriesStreams.map((series) => mapSeriesItem(series, context)) : []),
  ];

  if (!items.length) {
    items = await fetchGeneratedM3uFallback(credentials, context);
  }

  if (!items.length) {
    throw new Error('No playable Xtream entries were found for this account.');
  }

  items.importInfo = {
    sourceType: 'xtream',
    account,
    categories: {
      live: Array.isArray(liveCategories) ? liveCategories.length : 0,
      movie: Array.isArray(vodCategories) ? vodCategories.length : 0,
      series: Array.isArray(seriesCategories) ? seriesCategories.length : 0,
    },
    failedCategories,
  };
  return items;
}

function flattenSeriesEpisodes(details) {
  if (Array.isArray(details?.episodes)) return details.episodes;
  if (!details?.episodes || typeof details.episodes !== 'object') return [];

  return Object.entries(details.episodes).flatMap(([seasonNumber, episodes]) => (
    Array.isArray(episodes)
      ? episodes.map((episode) => ({ ...episode, season: episode.season || seasonNumber }))
      : []
  ));
}

export async function fetchXtreamSeriesEpisodes(series) {
  const xtream = series?.metadata?.xtream;
  const seriesXtreamId = series?.metadata?.xtreamId;
  if (!xtream || !seriesXtreamId) {
    throw new Error('This series is missing Xtream metadata.');
  }

  const credentials = normalizeXtreamCredentials(xtream);
  const details = await fetchXtreamAction(credentials, XTREAM_ACTIONS.seriesInfo, {
    series_id: seriesXtreamId,
  });
  const detailsInfo = details?.info || {};
  const seriesTitle = cleanTitle(series.seriesTitle || series.title || detailsInfo.name);
  const seriesId = series.seriesId || `xtream-series-${seriesXtreamId}`;
  const seriesArtwork = getArtwork(detailsInfo.cover, series.coverUrl, series.posterUrl, series.logoUrl);
  const seriesCast = getXtreamCast(details, series);

  return flattenSeriesEpisodes(details).map((episode) => {
    const { seasonNumber, episodeNumber } = getProviderEpisodePosition(episode);
    const episodeTitle = getProviderEpisodeTitle(episode.title, seasonNumber, episodeNumber);
    const extension = episode.container_extension || episode.containerExtension || 'mp4';
    const artwork = getArtwork(episode.info?.movie_image, episode.info?.cover, episode.cover, seriesArtwork);
    const episodeCast = normalizeCastList(
      episode.cast,
      episode.actors,
      episode.actor,
      episode.director,
      episode.movie_data,
      episode.info?.cast,
      episode.info?.actors,
      episode.info?.actor,
      episode.info?.director,
      episode.info?.movie_data,
      seriesCast,
    );

    return {
      id: `xtream-${slugify(seriesTitle)}-${seriesXtreamId}-episode-${episode.id}`,
      title: Number.isInteger(seasonNumber) && Number.isInteger(episodeNumber)
        ? `${seriesTitle} S${String(seasonNumber).padStart(2, '0')}E${String(episodeNumber).padStart(2, '0')}`
        : `${seriesTitle} - ${episodeTitle}`,
      subtitle: Number.isInteger(seasonNumber) && Number.isInteger(episodeNumber)
        ? `Season ${seasonNumber}, Episode ${episodeNumber}`
        : 'Episode metadata unavailable',
      type: 'series',
      category: 'Series',
      seriesId,
      seriesTitle,
      seasonNumber,
      episodeNumber,
      episodeTitle,
      logoUrl: artwork,
      coverUrl: artwork,
      posterUrl: artwork,
      streamUrl: buildSeriesEpisodeUrl(credentials, episode.id, extension),
      userAgent: credentials.userAgent,
      referer: credentials.referrer,
      origin: credentials.origin,
      durationSeconds: Number(episode.info?.duration_secs || episode.duration_secs || 0) || 0,
      accent: series.accent || 'var(--accent)',
      palette: series.palette || ['var(--accent)', 'var(--accent-alt)', '#101010'],
      metadata: {
        ...(series.metadata || {}),
        xtreamType: 'seriesEpisode',
        xtreamSeriesId: String(seriesXtreamId),
        providerSeriesId: String(seriesXtreamId),
        xtreamEpisodeId: episode.id,
        providerEpisodeId: String(episode.id ?? ''),
        providerEpisodeTitle: episodeTitle,
        extension,
        cast: episodeCast,
        actors: episodeCast,
        director: episode.info?.director || episode.director || series.metadata?.director || '',
      },
    };
  });
}

export async function fetchXtreamSeriesInfo(series) {
  const xtream = series?.metadata?.xtream;
  const seriesXtreamId = series?.metadata?.xtreamId;
  if (!xtream || !seriesXtreamId) {
    throw new Error('This series is missing Xtream metadata.');
  }

  const credentials = normalizeXtreamCredentials(xtream);
  const details = await fetchXtreamAction(credentials, XTREAM_ACTIONS.seriesInfo, {
    series_id: seriesXtreamId,
  });
  const info = details?.info || {};
  const title = cleanTitle(info.name || series.seriesTitle || series.title);
  const artwork = getArtwork(info.cover, series.coverUrl, series.posterUrl, series.logoUrl);
  const backdrop = Array.isArray(info.backdrop_path) ? info.backdrop_path : [info.backdrop_path].filter(Boolean);
  const cast = getXtreamCast(details, series);

  return {
    ...series,
    title,
    seriesTitle: title,
    logoUrl: artwork,
    coverUrl: artwork,
    posterUrl: artwork,
    metadata: {
      ...(series.metadata || {}),
      plot: info.plot || info.description || series.metadata?.plot || '',
      description: info.plot || info.description || series.metadata?.description || '',
      cast,
      actors: cast,
      actor: info.actor || series.metadata?.actor || '',
      director: info.director || series.metadata?.director || '',
      rating: info.rating || info.rating_5based || series.metadata?.rating || '',
      releaseDate: info.releasedate || info.releaseDate || info.release_date || series.metadata?.releaseDate || '',
      genre: info.genre || series.metadata?.genre || series.subtitle || '',
      backdrop,
      youtubeTrailer: info.youtube_trailer || series.metadata?.youtubeTrailer || '',
    },
  };
}

export async function fetchXtreamMovieInfo(movie) {
  const xtream = movie?.metadata?.xtream;
  const movieXtreamId = movie?.metadata?.xtreamId;
  if (!xtream || !movieXtreamId) {
    throw new Error('This movie is missing Xtream metadata.');
  }

  const credentials = normalizeXtreamCredentials(xtream);
  const details = await fetchXtreamAction(credentials, XTREAM_ACTIONS.vodInfo, {
    vod_id: movieXtreamId,
  });
  const info = details?.info || {};
  const movieData = details?.movie_data || {};
  const data = details?.data || {};
  const tmdb = details?.tmdb || info.tmdb || movieData.tmdb || data.tmdb || {};
  const credits = details?.credits || info.credits || movieData.credits || data.credits || tmdb.credits || {};
  const extension = movieData.container_extension || info.container_extension || movie.metadata?.extension || 'mp4';
  const artwork = getArtwork(info.movie_image, info.cover_big, info.cover, movie.coverUrl, movie.posterUrl, movie.logoUrl);
  const streamId = movieData.stream_id || movieXtreamId;
  const title = cleanTitle(info.name || movieData.name || movie.title);
  const durationSeconds = Number(info.duration_secs || movieData.duration_secs || movie.durationSeconds || 0) || 0;
  const backdrop = Array.isArray(info.backdrop_path) ? info.backdrop_path : [info.backdrop_path].filter(Boolean);
  const cast = getXtreamCast(details, movie);
  const castDetails = [
    info.cast,
    info.actors,
    info.actor,
    info.director,
    info.movie_data,
    movieData.cast,
    movieData.actors,
    movieData.actor,
    movieData.director,
    data.cast,
    data.actors,
    data.actor,
    data.director,
    data.movie_data,
    tmdb.cast,
    tmdb.actors,
    tmdb.actor,
    tmdb.director,
    credits.cast,
    credits.crew,
    credits.actors,
    details?.cast,
    details?.actors,
    details?.actor,
    details?.director,
  ].filter(Boolean);

  return {
    ...movie,
    title,
    subtitle: info.genre || movie.subtitle,
    logoUrl: artwork,
    coverUrl: artwork,
    posterUrl: artwork,
    streamUrl: movieData.direct_source || buildMovieUrl(credentials, streamId, extension),
    durationSeconds,
    metadata: {
      ...(movie.metadata || {}),
      extension,
      genre: info.genre || movie.metadata?.genre || movie.subtitle || '',
      plot: info.plot || info.description || movie.metadata?.plot || '',
      description: info.plot || info.description || movie.metadata?.description || '',
      cast,
      actors: cast,
      castDetails,
      xtreamVodInfoHasCast: cast.length > 0,
      actor: info.actor || movieData.actor || movie.metadata?.actor || '',
      director: info.director || movie.metadata?.director || '',
      rating: info.rating || info.rating_5based || movie.metadata?.rating || '',
      releaseDate: info.releasedate || info.releaseDate || info.release_date || movie.metadata?.releaseDate || '',
      duration: info.duration || movie.metadata?.duration || '',
      backdrop,
      youtubeTrailer: info.youtube_trailer || movie.metadata?.youtubeTrailer || '',
    },
  };
}

export async function fetchXtreamEpg(media, limit = 8) {
  const xtream = media?.metadata?.xtream;
  const streamId = media?.metadata?.xtreamId;
  if (!xtream || !streamId || media?.type !== 'live') return [];

  const credentials = normalizeXtreamCredentials(xtream);
  const cacheKey = getXtreamRequestKey(credentials, 'epg', { stream_id: streamId, limit });
  const cachedItems = readFreshEpgCacheEntry(epgCache, cacheKey, Date.now(), XTREAM_EPG_CACHE_TTL_MS);
  if (cachedItems) return cachedItems;

  const params = {
    stream_id: streamId,
    limit,
  };

  try {
    const response = await fetchXtreamAction(credentials, XTREAM_ACTIONS.shortEpg, params);
    const items = normalizeEpgItems(response);
    if (items.length) {
      epgCache.set(cacheKey, { createdAt: Date.now(), items });
      return items;
    }
  } catch {
    // Some panels only expose the full data table endpoints.
  }

  try {
    const response = await fetchXtreamAction(credentials, XTREAM_ACTIONS.simpleDataTable, params);
    const items = normalizeEpgItems(response);
    if (items.length) {
      epgCache.set(cacheKey, { createdAt: Date.now(), items });
      return items;
    }
  } catch {
    // Fall back to the common typoed legacy endpoint below.
  }

  const response = await fetchXtreamAction(credentials, XTREAM_ACTIONS.simpleDateTable, params);
  const items = normalizeEpgItems(response);
  epgCache.set(cacheKey, { createdAt: Date.now(), items });
  return items;
}
