const STORAGE_KEY = 'nexora:user-data';
const ACTIVE_NEXORA_PLUS_STATES = new Set(['active', 'trialing', 'paid', 'valid']);
const PIN_HASH_PREFIX = 'nexora-parental-pin-v1';

import { isDevPremiumBypassEnabled } from './isDevPremiumBypass.js';
import {
  getCleanMediaTitle,
  getCleanSeriesTitle,
  getLiveChannelIdentity,
  getMediaFamilyKey,
} from './seriesService.js';

if (typeof window !== 'undefined' && import.meta.env && import.meta.env.DEV) {
  // Developer-only premium diagnostics and optional bypass logging.
  const logPremiumDiagnostics = async () => {
    const premiumStatus = isDevPremiumBypassEnabled() || false;
    // Nexora Player support may be provided by the Electron main process via the preload bridge.
    let advancedAllowed = 'unknown';
    try {
      if (window.nexora?.getAdvancedPlaybackSupport) {
        const support = await window.nexora.getAdvancedPlaybackSupport().catch(() => null);
        advancedAllowed = support?.supported ? true : false;
      }
    } catch {
      advancedAllowed = 'error';
    }

    console.info('[NEXORA PREMIUM]');
    console.info('Premium status:', premiumStatus);
    console.info('Bypass active:', premiumStatus);
    console.info('Nexora Player allowed:', advancedAllowed);
  };

  // Run diagnostics shortly after startup; if preload isn't ready yet, retry a few times.
  (function tryLog(retries = 5, delay = 250) {
    setTimeout(async () => {
      await logPremiumDiagnostics();
      if (retries > 0) tryLog(retries - 1, delay);
    }, delay);
  }());
}

const defaultUserData = {
  favorites: [],
  history: [],
  downloads: [],
  playlists: [],
  settings: {
    theme: 'dark',
    displayMode: 'desktop',
    playbackEngine: 'auto',
    playbackEngineUserSelected: false,
  },
};

export function hasActiveNexoraPlusPackage(settings = {}) {
  if (isDevPremiumBypassEnabled()) return true;
  const entitlement = String(settings.nexoraPlusEntitlement || settings.subscriptionStatus || '').toLowerCase();
  const packageStatus = String(
    settings.nexoraPlusPackage?.status ||
    settings.plusPackage?.status ||
    settings.activePackage?.status ||
    '',
  ).toLowerCase();

  return (
    settings.plusActive === true ||
    settings.nexoraPlusActive === true ||
    ACTIVE_NEXORA_PLUS_STATES.has(entitlement) ||
    ACTIVE_NEXORA_PLUS_STATES.has(packageStatus)
  );
}

function getCryptoObject() {
  return globalThis.crypto || null;
}

function randomSalt() {
  const cryptoObject = getCryptoObject();
  if (cryptoObject?.getRandomValues) {
    const bytes = new Uint8Array(16);
    cryptoObject.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
}

async function sha256Hex(value) {
  const cryptoObject = getCryptoObject();
  if (!cryptoObject?.subtle) {
    throw new Error('Secure PIN hashing is not available in this environment.');
  }
  const encoded = new globalThis.TextEncoder().encode(value);
  const digest = await cryptoObject.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function isValidParentalPin(pin = '') {
  return /^\d{4}$/.test(String(pin || ''));
}

export async function createParentalPinRecord(pin = '') {
  if (!isValidParentalPin(pin)) {
    throw new Error('PIN must be exactly 4 digits.');
  }
  const salt = randomSalt();
  return {
    pinSalt: salt,
    pinHash: await sha256Hex(`${PIN_HASH_PREFIX}:${salt}:${pin}`),
    pinSetAt: new Date().toISOString(),
  };
}

export async function verifyParentalPin(parentalControls = {}, pin = '') {
  if (!parentalControls?.pinHash || !parentalControls?.pinSalt || !isValidParentalPin(pin)) return false;
  const candidate = await sha256Hex(`${PIN_HASH_PREFIX}:${parentalControls.pinSalt}:${pin}`);
  return candidate === parentalControls.pinHash;
}

export function hasParentalPin(settings = {}) {
  const parentalControls = settings.parentalControls || {};
  return Boolean(parentalControls.pinHash && parentalControls.pinSalt);
}

function textLooksAdult(value = '') {
  return /\b(adult|xxx|18\+|porn|erotic|explicit|sex)\b/i.test(String(value || ''));
}

export function isParentalRestrictedContent(item = {}, settings = {}) {
  const parentalControls = settings.parentalControls || {};
  if (!hasParentalPin(settings) || parentalControls.requirePinBeforePlayback !== true) return false;

  const rating = String(item.rating || item.contentRating || item.metadata?.rating || item.metadata?.contentRating || '').toLowerCase();
  if (/(^|\b)(g|tv-y|tv-g|u)(\b|$)/i.test(rating)) return false;
  if (/(18|adult|r|nc-17|tv-ma)/i.test(rating)) return true;

  const categoryText = [
    item.category,
    item.subtitle,
    item.genre,
    item.metadata?.genre,
    item.metadata?.groupTitle,
    item.metadata?.categoryName,
    item.title,
    item.seriesTitle,
  ].filter(Boolean).join(' ');

  if (parentalControls.lockAdultCategories !== false && textLooksAdult(categoryText)) return true;
  // Provider metadata is often incomplete. Only apply a restriction when an
  // explicit adult signal is present; unknown metadata must not turn nearly
  // every ordinary title into restricted content.
  return false;
}

const COMPACT_ITEM_FIELDS = [
  'id',
  'title',
  'subtitle',
  'type',
  'category',
  'logoUrl',
  'coverUrl',
  'posterUrl',
  'streamUrl',
  'streamId',
  'userAgent',
  'referer',
  'origin',
  'durationSeconds',
  'historyKey',
  'mediaType',
  'parentSeriesId',
  'stableItemId',
  'favoriteKey',
  'seriesId',
  'seriesTitle',
  'seasonNumber',
  'episodeNumber',
  'episodeTitle',
  'languageCode',
  'languageName',
  'selectedVersionId',
  'activeVersionId',
  'liveStatus',
  'accent',
  'metadata',
];

const COMPACT_METADATA_FIELDS = [
  'provider',
  'parser',
  'sourceType',
  'xtreamType',
  'xtreamId',
  'xtreamEpisodeId',
  'categoryId',
  'genre',
  'groupTitle',
  'extension',
  'epgChannelId',
  'liveStatus',
  'added',
  'rating',
  'releaseDate',
  'plot',
  'cast',
  'actors',
  'actor',
  'director',
  'movie_data',
  'backdrop',
  'youtubeTrailer',
  'tvgId',
  'tvgName',
  'tvgUrl',
  'tvgRec',
  'catchup',
  'timeshift',
  'radio',
  'line',
  'rawTitle',
  'cleanTitle',
  'liveStreamId',
  'liveSourceKey',
  'livePlaylistIndex',
  'country',
  'region',
  'regionSource',
  'providerApiTitle',
  'providerApiArtworkUrl',
  'epgIconUrl',
  'xtream',
  'languageCode',
  'languageName',
];

const COMPACT_XTREAM_METADATA_FIELDS = [
  'xtreamType',
  'xtreamId',
  'xtreamEpisodeId',
  'groupTitle',
  'genre',
  'extension',
  'epgChannelId',
  'tvgId',
  'liveStatus',
  'rawTitle',
  'liveStreamId',
  'liveSourceKey',
  'livePlaylistIndex',
  'plot',
  'cast',
  'actors',
  'actor',
  'director',
  'rating',
  'releaseDate',
  'backdrop',
  'youtubeTrailer',
];

function isPresent(value) {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function mediaCategoryForType(type) {
  if (type === 'movie') return 'Movies';
  if (type === 'series') return 'Series';
  return 'Live TV';
}

function normalizeXtreamRef(xtream = {}) {
  if (!xtream?.serverUrl || !xtream?.username || !xtream?.password) return null;
  return {
    serverUrl: String(xtream.serverUrl).replace(/\/+$/g, ''),
    username: String(xtream.username),
    password: String(xtream.password),
    streamFormat: xtream.streamFormat || 'ts',
    userAgent: xtream.userAgent || '',
    referrer: xtream.referrer || xtream.referer || '',
    origin: xtream.origin || '',
  };
}

function buildXtreamStreamUrl(xtream, item = {}) {
  const metadata = item.metadata || {};
  const streamId = metadata.xtreamEpisodeId || metadata.xtreamId;
  if (!xtream || !streamId) return '';

  if (metadata.xtreamType === 'series') return '';
  if (metadata.xtreamType === 'movie' || item.type === 'movie') {
    return `${xtream.serverUrl}/movie/${xtream.username}/${xtream.password}/${streamId}.${metadata.extension || 'mp4'}`;
  }
  if (metadata.xtreamType === 'seriesEpisode') {
    return `${xtream.serverUrl}/series/${xtream.username}/${xtream.password}/${streamId}.${metadata.extension || 'mp4'}`;
  }
  return `${xtream.serverUrl}/live/${xtream.username}/${xtream.password}/${streamId}.${xtream.streamFormat || 'ts'}`;
}

function hydrateMediaItem(playlist, item) {
  const xtream = playlist.sourceType === 'xtream' ? normalizeXtreamRef(playlist.xtream) : null;
  const isXtreamItem = item.metadata?.sourceType === 'xtream' || item.metadata?.xtreamType || item.metadata?.xtreamId;
  if (!xtream || !isXtreamItem) return item;

  const groupTitle = item.metadata?.groupTitle || item.subtitle || mediaCategoryForType(item.type);
  const metadata = {
    ...(item.metadata || {}),
    provider: item.metadata?.provider || playlist.name,
    sourceType: 'xtream',
    genre: item.metadata?.genre || groupTitle,
    groupTitle,
    xtream,
  };
  const streamUrl = item.streamUrl || buildXtreamStreamUrl(xtream, { ...item, metadata });

  return {
    ...item,
    subtitle: item.subtitle || groupTitle,
    category: item.category || mediaCategoryForType(item.type),
    streamUrl,
    userAgent: item.userAgent || xtream.userAgent,
    referer: item.referer || xtream.referrer,
    origin: item.origin || xtream.origin,
    metadata,
  };
}

function normalizeFavorites(favorites = []) {
  const deduped = new Map();
  for (const favorite of Array.isArray(favorites) ? favorites : []) {
    const favoriteKey = getFavoriteKey(favorite);
    if (!favoriteKey || deduped.has(favoriteKey)) continue;
    deduped.set(favoriteKey, {
      ...favorite,
      favoriteKey,
    });
  }
  return Array.from(deduped.values());
}

function normalizeHistory(history = []) {
  const deduped = new Map();
  for (const entry of Array.isArray(history) ? history : []) {
    if (!isUnfinishedProgress(entry)) continue;
    const mediaType = getHistoryMediaType(entry);
    if (mediaType === 'live') continue;
    const historyKey = getHistoryKey(entry);
    if (!historyKey || deduped.has(historyKey)) continue;
    const seasonNumber = getEpisodeNumber(entry.seasonNumber || entry.metadata?.seasonNumber || entry.metadata?.season);
    const episodeNumber = getEpisodeNumber(entry.episodeNumber || entry.metadata?.episodeNumber || entry.metadata?.episode);
    deduped.set(historyKey, {
      ...entry,
      historyKey,
      mediaType,
      parentSeriesId: entry.parentSeriesId || entry.seriesId || entry.sourceSeries?.id || '',
      stableItemId: getStableHistoryItemId(entry, historyKey),
      seasonNumber: seasonNumber || entry.seasonNumber,
      episodeNumber: episodeNumber || entry.episodeNumber,
    });
  }
  return Array.from(deduped.values());
}

function yieldToBrowser() {
  return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
}

// Hydrating every playlist item is cheap per-item but large playlists can run
// into the hundreds of thousands of entries; doing it all in one synchronous
// pass blocks the main thread (and freezes the startup splash animation) for
// multiple seconds. Chunking with rAF yields keeps the UI responsive during
// the initial load, which is the only place this really matters.
async function hydratePlaylistItemsChunked(items, playlist, onChunk) {
  const CHUNK_SIZE = 2000;
  const result = new Array(items.length);
  for (let start = 0; start < items.length; start += CHUNK_SIZE) {
    const end = Math.min(start + CHUNK_SIZE, items.length);
    for (let i = start; i < end; i += 1) {
      result[i] = hydrateMediaItem(playlist, items[i]);
    }
    onChunk?.(end - start);
    if (end < items.length) await yieldToBrowser();
  }
  return result;
}

async function normalizeCacheAsync(cache = {}, onProgress) {
  const normalizedFavorites = normalizeFavorites(cache.favorites);
  const sourcePlaylists = cache.playlists || [];
  const totalItems = sourcePlaylists.reduce(
    (sum, playlist) => sum + (Array.isArray(playlist.items) ? playlist.items.length : 0),
    0,
  );
  let hydratedItems = 0;
  onProgress?.({ stage: 'parsing', loaded: 0, total: totalItems });

  const playlists = [];
  for (const playlist of sourcePlaylists) {
    const items = Array.isArray(playlist.items)
      ? await hydratePlaylistItemsChunked(playlist.items, playlist, (count) => {
          hydratedItems += count;
          onProgress?.({ stage: 'parsing', loaded: hydratedItems, total: totalItems });
        })
      : [];
    playlists.push({
      ...playlist,
      xtream: normalizeXtreamRef(playlist.xtream) || playlist.xtream,
      items,
    });
  }
  onProgress?.({ stage: 'indexing', loaded: totalItems, total: totalItems });
  return {
    ...defaultUserData,
    ...cache,
    favorites: normalizedFavorites,
    history: normalizeHistory(cache.history),
    downloads: normalizeDownloadRecords(cache.downloads),
    playlists,
    settings: {
      ...defaultUserData.settings,
      ...(cache.settings || {}),
    },
  };
}

function normalizeDownloadRecords(downloads) {
  if (!Array.isArray(downloads)) return [];
  return downloads.map((download = {}) => {
    const safeDownload = { ...download };
    delete safeDownload.sourceUrl;
    delete safeDownload.headers;
    delete safeDownload.localFilePath;
    delete safeDownload.ownerId;
    return safeDownload;
  });
}

function normalizeCache(cache = {}) {
  const normalizedFavorites = normalizeFavorites(cache.favorites);
  return {
    ...defaultUserData,
    ...cache,
    favorites: normalizedFavorites,
    history: normalizeHistory(cache.history),
    downloads: normalizeDownloadRecords(cache.downloads),
    playlists: (cache.playlists || []).map((playlist) => ({
      ...playlist,
      xtream: normalizeXtreamRef(playlist.xtream) || playlist.xtream,
      items: Array.isArray(playlist.items)
        ? playlist.items.map((item) => hydrateMediaItem(playlist, item))
        : [],
    })),
    settings: {
      ...defaultUserData.settings,
      ...(cache.settings || {}),
    },
  };
}

function sanitizeForDisk(data) {
  const normalized = normalizeCache(data);

  return {
    ...normalized,
    playlists: normalized.playlists.map((playlist) => ({
      ...playlist,
      itemCount: Array.isArray(playlist.items) ? playlist.items.length : playlist.itemCount || 0,
      items: Array.isArray(playlist.items) ? playlist.items.map((item) => compactMediaItem(item, playlist)) : [],
    })),
  };
}

function compactMetadata(metadata = {}, keepXtream = true, xtreamPlaylistItem = false) {
  const compact = {};
  const fields = xtreamPlaylistItem ? COMPACT_XTREAM_METADATA_FIELDS : COMPACT_METADATA_FIELDS;
  for (const field of fields) {
    if (field === 'xtream' && !keepXtream) continue;
    if (xtreamPlaylistItem && field === 'groupTitle' && metadata.groupTitle === mediaCategoryForType(metadata.xtreamType)) continue;
    if (isPresent(metadata[field])) compact[field] = metadata[field];
  }
  return compact;
}

function compactMediaItem(item, playlist = null) {
  const compact = {};
  const playlistXtream = playlist?.sourceType === 'xtream' ? normalizeXtreamRef(playlist.xtream) : null;
  const isPlaylistXtreamItem = Boolean(
    playlistXtream && (item.metadata?.sourceType === 'xtream' || item.metadata?.xtreamType || item.metadata?.xtreamId),
  );

  for (const field of COMPACT_ITEM_FIELDS) {
    if (field === 'metadata') {
      const metadata = compactMetadata(item.metadata || {}, !isPlaylistXtreamItem, isPlaylistXtreamItem);
      if (Object.keys(metadata).length) compact.metadata = metadata;
      continue;
    }

    if ((field === 'coverUrl' || field === 'posterUrl') && item[field] === item.logoUrl) continue;
    if (field === 'subtitle' && isPlaylistXtreamItem && item.subtitle === (item.metadata?.groupTitle || item.metadata?.genre)) continue;
    if (field === 'category' && isPlaylistXtreamItem && item.category === mediaCategoryForType(item.type)) continue;
    if (field === 'accent' && (item.accent === '#A855F7' || item.accent === 'var(--accent)')) continue;

    if (field === 'streamUrl' && isPlaylistXtreamItem) {
      const rebuiltUrl = buildXtreamStreamUrl(playlistXtream, item);
      if (!rebuiltUrl || item.streamUrl !== rebuiltUrl) compact.streamUrl = item.streamUrl;
      continue;
    }

    if (field === 'userAgent' && isPlaylistXtreamItem && item.userAgent === playlistXtream.userAgent) continue;
    if (field === 'referer' && isPlaylistXtreamItem && item.referer === playlistXtream.referrer) continue;
    if (field === 'origin' && isPlaylistXtreamItem && item.origin === playlistXtream.origin) continue;
    if (isPresent(item[field])) compact[field] = item[field];
  }

  return compact;
}

export async function loadUserData(onProgress) {
  onProgress?.({ stage: 'fetching', loaded: 0, total: 0 });
  if (window.nexora?.cacheGet) {
    const cache = await window.nexora.cacheGet();
    return normalizeCacheAsync(cache, onProgress);
  }

  try {
    return await normalizeCacheAsync(JSON.parse(localStorage.getItem(STORAGE_KEY)), onProgress);
  } catch {
    return defaultUserData;
  }
}

export async function saveUserData(nextData) {
  const normalized = sanitizeForDisk(nextData);

  if (window.nexora?.cacheSet) {
    return window.nexora.cacheSet(normalized);
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

// Catalog/source mutations have their own Electron channel so a refresh does
// not sanitize, clone, and return the entire cache multiple times in the
// renderer. The main process still validates and compacts the catalog before
// its atomic encrypted write. Browser-only fallback preserves the old path.
export async function savePlaylistsData(nextData) {
  const playlists = Array.isArray(nextData?.playlists) ? nextData.playlists : [];

  if (window.nexora?.cacheSetPlaylists) {
    return window.nexora.cacheSetPlaylists(playlists);
  }

  return saveUserData(nextData);
}

export async function saveSettingsData(settings) {
  if (window.nexora?.cacheSetSettings) {
    return window.nexora.cacheSetSettings(settings);
  }

  let current = defaultUserData;
  try {
    current = normalizeCache(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch {
    current = defaultUserData;
  }

  const next = {
    ...current,
    settings: {
      ...current.settings,
      ...settings,
    },
  };
  const normalized = sanitizeForDisk(next);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  return normalized.settings;
}

export async function saveFavoritesData(favorites) {
  const normalizedFavorites = normalizeFavorites(favorites).map((favorite) => ({
    ...compactMediaItem(favorite),
    favoriteKey: getFavoriteKey(favorite),
    savedAt: favorite.savedAt || new Date().toISOString(),
  }));

  if (window.nexora?.cacheSetFavorites) {
    return window.nexora.cacheSetFavorites(normalizedFavorites);
  }

  let current = defaultUserData;
  try {
    current = normalizeCache(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch {
    current = defaultUserData;
  }

  const next = {
    ...current,
    favorites: normalizedFavorites,
  };
  const normalized = sanitizeForDisk(next);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  return normalizedFavorites;
}

// Continue Watching / progress writes must feel instant. Like settings and
// favorites, this uses a dedicated lightweight channel that only serializes the
// small history array (a few dozen entries) instead of local-cache.json, which
// holds every playlist item (200k+) and costs 4-5s to sanitize+clone on the
// renderer thread. That whole-catalog serialization — previously run on every
// 5s progress autosave and every Continue Watching removal — was the cause of
// periodic multi-second UI freezes during playback.
export async function saveHistoryData(history) {
  const normalizedHistory = normalizeHistory(history);

  if (window.nexora?.cacheSetHistory) {
    return window.nexora.cacheSetHistory(normalizedHistory);
  }

  let current = defaultUserData;
  try {
    current = normalizeCache(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch {
    current = defaultUserData;
  }

  const next = {
    ...current,
    history: normalizedHistory,
  };
  const normalized = sanitizeForDisk(next);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  return normalizedHistory;
}

export function toggleFavorite(favorites, item) {
  const currentFavorites = Array.isArray(favorites) ? favorites : [];
  const favoriteKey = getFavoriteKey(item);
  if (!favoriteKey) return currentFavorites;
  const exists = currentFavorites.some((favorite) => getFavoriteKey(favorite) === favoriteKey);
  if (exists) {
    return currentFavorites.filter((favorite) => getFavoriteKey(favorite) !== favoriteKey);
  }
  return [
    {
      ...compactMediaItem(item),
      favoriteKey,
      savedAt: new Date().toISOString(),
    },
    ...currentFavorites,
  ];
}

export function getFavoriteKey(item = {}) {
  if (!item) return '';
  const existingKey = String(item.favoriteKey || '').trim();
  if (existingKey && !/:untitled(?::|$)/.test(existingKey)) return existingKey;

  if (item.type === 'movie') {
    const familyKey = getHistoryFamilyKey(item);
    const year = getMediaYearKey(item);
    return ['movie', familyKey, year].filter(Boolean).join(':');
  }

  if (item.type === 'series') {
    const familyKey = getHistoryFamilyKey({
      ...item,
      title: item.seriesTitle || item.title,
    });
    const seasonNumber = getEpisodeNumber(item.seasonNumber || item.metadata?.seasonNumber || item.metadata?.season);
    const episodeNumber = getEpisodeNumber(item.episodeNumber || item.metadata?.episodeNumber || item.metadata?.episode);
    if (item.streamUrl && seasonNumber && episodeNumber) {
      return `episode:${familyKey}:s${seasonNumber}:e${episodeNumber}`;
    }
    const year = getMediaYearKey(item);
    return ['series', familyKey, year].filter(Boolean).join(':');
  }

  if (item.type === 'live') {
    const identity = getLiveChannelIdentity(item);
    const channelKey = identity.streamId || identity.tvgId || identity.sourceKey || item.id || '';
    return `live:${channelKey}`;
  }

  const streamId = item.streamId || item.metadata?.liveStreamId || item.metadata?.xtreamId || item.id || '';
  return `${item.type || 'item'}:${streamId || getHistoryFamilyKey(item)}`;
}

function getEpisodeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : 0;
}

function titleLooksLikeEpisode(item = {}) {
  const title = [
    item.title,
    item.name,
    item.displayTitle,
    item.cleanTitle,
    item.episodeTitle,
    item.metadata?.rawTitle,
    item.metadata?.providerApiTitle,
  ].filter(Boolean).join(' ');

  return /\bS\d{1,2}\s*E\d{1,3}\b/i.test(title) ||
    /\bseason\s*\d{1,2}\b.*\bepisode\s*\d{1,3}\b/i.test(title) ||
    /\b\d{1,2}x\d{1,3}\b/i.test(title);
}

export function getHistoryMediaType(item = {}) {
  const explicitType = String(item.mediaType || '').toLowerCase();
  if (['movie', 'series', 'episode', 'live'].includes(explicitType)) return explicitType;
  if (item.type === 'live') return 'live';

  const seasonNumber = getEpisodeNumber(item.seasonNumber || item.metadata?.seasonNumber || item.metadata?.season);
  const episodeNumber = getEpisodeNumber(item.episodeNumber || item.metadata?.episodeNumber || item.metadata?.episode);
  const hasEpisodeIdentity = Boolean(
    seasonNumber ||
    episodeNumber ||
    item.episodeTitle ||
    item.parentSeriesId ||
    item.seriesId ||
    item.seriesTitle ||
    item.sourceSeries?.id ||
    item.metadata?.xtreamEpisodeId ||
    titleLooksLikeEpisode(item),
  );

  if (hasEpisodeIdentity) return 'episode';
  if (item.type === 'series') return 'series';
  if (item.type === 'movie') return 'movie';
  return 'movie';
}

function getStableHistoryItemId(item = {}, historyKey = '') {
  return String(item.stableItemId || item.id || item.streamId || item.metadata?.xtreamEpisodeId || item.metadata?.xtreamId || historyKey || '').trim();
}

function getProviderSeriesIdentity(item = {}) {
  const metadata = item.metadata || {};
  return String(
    item.providerSeriesId ||
    metadata.providerSeriesId ||
    metadata.xtreamSeriesId ||
    (['series', 'seriesEpisode'].includes(metadata.xtreamType) ? metadata.xtreamId : '') ||
    '',
  ).trim();
}

function getProviderEpisodeIdentity(item = {}) {
  const metadata = item.metadata || {};
  return String(
    item.providerEpisodeId ||
    metadata.providerEpisodeId ||
    metadata.xtreamEpisodeId ||
    '',
  ).trim();
}

function historyKeyMatchesMediaType(historyKey = '', mediaType = '') {
  if (!historyKey) return false;
  if (mediaType === 'movie') return historyKey.startsWith('movie:');
  if (mediaType === 'episode' || mediaType === 'series') return historyKey.startsWith('series:');
  if (mediaType === 'live') return historyKey.startsWith('live:');
  return true;
}

function slugifyHistoryKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function getMediaYearKey(item = {}) {
  const rawYear = [
    item.year,
    item.releaseYear,
    item.metadata?.year,
    item.metadata?.releaseDate,
    item.metadata?.releasedate,
    item.metadata?.release_date,
    item.sourceItem?.metadata?.year,
    item.sourceItem?.metadata?.releaseDate,
  ].find((value) => value && String(value).trim());
  const match = String(rawYear || '').match(/\b(19|20)\d{2}\b/);
  return match?.[0] || '';
}

export function getHistoryFamilyKey(item = {}) {
  const serviceKey = getMediaFamilyKey(item);
  if (serviceKey && serviceKey !== 'untitled') return serviceKey;

  const providerSeriesIdentity = getProviderSeriesIdentity(item);
  if (providerSeriesIdentity && ['series', 'episode'].includes(getHistoryMediaType(item))) {
    return `provider-${slugifyHistoryKey(providerSeriesIdentity)}`;
  }

  const candidates = [
    item.cleanTitle,
    item.displayTitle,
    item.seriesTitle,
    item.title,
    item.name,
    item.metadata?.cleanTitle,
    item.metadata?.providerApiTitle,
    item.sourceItem?.cleanTitle,
    item.sourceItem?.seriesTitle,
    item.sourceItem?.title,
  ];

  for (const candidate of candidates) {
    if (!candidate || !String(candidate).trim()) continue;
    const cleanTitle = item.type === 'series'
      ? getCleanSeriesTitle(candidate)
      : getCleanMediaTitle(candidate);
    const key = slugifyHistoryKey(cleanTitle);
    if (key && key !== 'untitled') return key;
  }

  return slugifyHistoryKey(item.id || 'untitled') || 'untitled';
}

export function getHistoryKey(item = {}) {
  if (!item) return '';
  const mediaType = getHistoryMediaType(item);
  if (item.historyKey && historyKeyMatchesMediaType(String(item.historyKey), mediaType)) return String(item.historyKey);

  if (mediaType === 'episode' || mediaType === 'series') {
    const providerSeriesIdentity = getProviderSeriesIdentity(item);
    const providerEpisodeIdentity = getProviderEpisodeIdentity(item);
    const familyKey = getHistoryFamilyKey({
      ...item,
      type: 'series',
      title: item.seriesTitle || item.title,
    });
    const seasonNumber = getEpisodeNumber(item.seasonNumber || item.metadata?.seasonNumber || item.metadata?.season);
    const episodeNumber = getEpisodeNumber(item.episodeNumber || item.metadata?.episodeNumber || item.metadata?.episode);
    if (familyKey.startsWith('provider-') && providerSeriesIdentity && providerEpisodeIdentity && seasonNumber && episodeNumber) {
      // Keep old imported Xtream history resolvable while new records gain a
      // provider-backed identity. Existing entries still win via historyKey.
      return `series:xtream-${slugifyHistoryKey(providerSeriesIdentity)}-episode-${slugifyHistoryKey(providerEpisodeIdentity)}:s${seasonNumber}:e${episodeNumber}`;
    }
    if (familyKey && seasonNumber && episodeNumber) {
      return `series:${familyKey}:s${seasonNumber}:e${episodeNumber}`;
    }

    const episodeId = item.metadata?.xtreamEpisodeId || item.streamId || item.id || '';
    return `series:${familyKey || 'episode'}:${episodeId}`;
  }

  if (mediaType === 'movie') {
    const familyKey = getHistoryFamilyKey(item);
    if (familyKey) return `movie:${familyKey}`;
  }

  if (mediaType === 'live') {
    const streamId = item.streamId || item.metadata?.liveStreamId || item.metadata?.xtreamId || item.id || '';
    return `live:${streamId}`;
  }

  return `${item.type || 'item'}:${item.id || getMediaFamilyKey(item) || ''}`;
}

export function isUnfinishedProgress(item = {}) {
  if (!item || getHistoryMediaType(item) === 'live') return false;
  if (item.playbackStarted !== true) return false;
  if (item.completed === true) return false;
  const progressSeconds = Number(item.progressSeconds || 0);
  const durationSeconds = Number(item.durationSeconds || item.duration || 0);
  if (!Number.isFinite(progressSeconds) || progressSeconds <= 3) return false;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return true;
  if (durationSeconds - progressSeconds <= 30) return false;
  return progressSeconds / durationSeconds < 0.92;
}

export function upsertHistory(history, item, progressSeconds = 0, durationSeconds = 0) {
  const currentHistory = Array.isArray(history) ? history : [];
  const historyKey = getHistoryKey(item);
  const mediaType = getHistoryMediaType(item);
  const seasonNumber = getEpisodeNumber(item.seasonNumber || item.metadata?.seasonNumber || item.metadata?.season);
  const episodeNumber = getEpisodeNumber(item.episodeNumber || item.metadata?.episodeNumber || item.metadata?.episode);
  const parentSeriesId = item.parentSeriesId || item.seriesId || item.sourceSeries?.id || '';
  const completedEntry = !isUnfinishedProgress({ ...item, mediaType, progressSeconds, durationSeconds });
  const matchesEntry = (entry) => {
    const entryKey = getHistoryKey(entry);
    return (
      (historyKey && entryKey === historyKey) ||
      (item.id && entry.id === item.id) ||
      (item.id && entry.stableItemId === item.id)
    );
  };

  const nextEntry = {
    ...compactMediaItem(item),
    historyKey,
    mediaType,
    parentSeriesId,
    stableItemId: getStableHistoryItemId(item, historyKey),
    seasonNumber: seasonNumber || item.seasonNumber,
    episodeNumber: episodeNumber || item.episodeNumber,
    playbackStarted: true,
    completed: completedEntry,
    playbackStartedAt: item.playbackStartedAt || new Date().toISOString(),
    progressSeconds,
    durationSeconds,
    watchedAt: new Date().toISOString(),
  };

  return [nextEntry, ...currentHistory.filter((entry) => !matchesEntry(entry))].slice(0, 60);
}

export function removeHistoryItem(history, itemIdOrKey) {
  return (Array.isArray(history) ? history : []).filter((entry) => entry.id !== itemIdOrKey && getHistoryKey(entry) !== itemIdOrKey);
}

export function removePlaylistFromUserData(data = {}, playlistId) {
  const playlists = Array.isArray(data.playlists) ? data.playlists : [];
  const nextPlaylists = playlists.filter((playlist) => playlist.id !== playlistId);
  if (nextPlaylists.length === playlists.length) return data;
  return {
    ...data,
    playlists: nextPlaylists,
  };
}

export function upsertDownload(downloads, record) {
  const nextRecord = {
    ...record,
    id: record.id || `download-${Date.now()}`,
    status: record.status || 'downloaded',
    downloadedAt: record.downloadedAt || new Date().toISOString(),
  };
  return [nextRecord, ...(downloads || []).filter((download) => download.id !== nextRecord.id)];
}

export function removeDownloadItem(downloads, downloadId) {
  return (downloads || []).filter((download) => download.id !== downloadId);
}
