import { getMediaEpgWindow } from './epgService.js';
import {
  getFavoriteKey,
  getHistoryFamilyKey,
  getHistoryKey,
  isUnfinishedProgress,
} from './userDataService.js';
import { getCleanMediaTitle, getCleanSeriesTitle } from './seriesService.js';

export const WATCHLIST_TYPES = Object.freeze(['movie', 'series', 'live']);

export function getWatchlistType(item = {}) {
  if (item?.type === 'live') return 'live';
  if (item?.type === 'series' || item?.seriesTitle || item?.episodeNumber || item?.seasonNumber) return 'series';
  return 'movie';
}

export function resolveWatchlistSeriesParent(item = {}, seriesShows = []) {
  const candidates = Array.isArray(seriesShows) ? seriesShows.filter((show) => show?.type === 'series' && show.id) : [];
  if (!candidates.length) return null;
  const identityValues = new Set([
    item.seriesId,
    item.parentSeriesId,
    item.metadata?.providerSeriesId,
    item.metadata?.xtreamSeriesId,
    item.sourceItem?.metadata?.providerSeriesId,
    item.sourceItem?.metadata?.xtreamSeriesId,
  ].map((value) => String(value || '').trim()).filter(Boolean));
  const idMatch = candidates.find((show) => {
    const showValues = new Set([
      show.id,
      show.metadata?.providerSeriesId,
      show.metadata?.xtreamSeriesId,
      ...(show.metadata?.providerSeriesIds || []),
      ...((show.versions || []).map((version) => version.id)),
      ...((show.versions || []).map((version) => version.metadata?.providerSeriesId || version.metadata?.xtreamSeriesId)),
    ].map((value) => String(value || '').trim()).filter(Boolean));
    return [...identityValues].some((value) => showValues.has(value));
  });
  if (idMatch) return idMatch;

  const familyKey = getHistoryFamilyKey({
    ...item,
    type: 'series',
    title: item.seriesTitle || item.title,
  });
  const familyMatches = candidates.filter((show) => getHistoryFamilyKey(show) === familyKey);
  return familyMatches.length === 1 ? familyMatches[0] : null;
}

export function getWatchlistItemKey(item = {}) {
  return String(getFavoriteKey(item) || item?.id || item?.streamId || '').trim();
}

export function dedupeWatchlistItems(items = []) {
  const deduped = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    const key = getWatchlistItemKey(item);
    if (!key || deduped.has(key)) continue;
    deduped.set(key, { ...item, favoriteKey: item.favoriteKey || key });
  }
  return Array.from(deduped.values());
}

// Resolve only identities that are present in the Watchlist. This avoids
// constructing a combined Movie+Series catalog on every Watchlist visit.
export function createWatchlistResolverMaps(
  favorites = [],
  { liveItems = [], movieItems = [], seriesShows = [] } = {},
) {
  const currentItems = new Map();
  const currentItemsByFavoriteKey = new Map();
  const groupedItemsByFamily = new Map();
  const unresolvedByType = {
    live: new Set(),
    movie: new Set(),
    series: new Set(),
  };
  const seedFavorite = (favorite) => {
    const favoriteKey = getWatchlistItemKey(favorite);
    if (!favoriteKey || !favorite?.id) return;
    currentItems.set(favorite.id, favorite);
    currentItemsByFavoriteKey.set(favoriteKey, favorite);
    groupedItemsByFamily.set(favoriteKey, favorite);
    const type = getWatchlistType(favorite);
    const hasPlayableData = Boolean(
      favorite.streamUrl ||
      favorite.sourceItem?.streamUrl ||
      (type === 'series' && (favorite.episodes?.length || favorite.versions?.length)),
    );
    if (!hasPlayableData) unresolvedByType[type].add(favoriteKey);
  };
  for (const favorite of Array.isArray(favorites) ? favorites : []) seedFavorite(favorite);

  const visit = (item, type) => {
    if (!item?.id) return;
    const favoriteKey = getWatchlistItemKey(item);
    if (!favoriteKey || !unresolvedByType[type].has(favoriteKey)) return;
    currentItems.set(item.id, item);
    currentItemsByFavoriteKey.set(favoriteKey, item);
    groupedItemsByFamily.set(favoriteKey, item);
    unresolvedByType[type].delete(favoriteKey);
  };

  for (const item of Array.isArray(liveItems) ? liveItems : []) {
    visit(item, 'live');
    if (!unresolvedByType.live.size) break;
  }
  for (const item of Array.isArray(movieItems) ? movieItems : []) {
    visit(item, 'movie');
    if (!unresolvedByType.movie.size) break;
  }
  for (const item of Array.isArray(seriesShows) ? seriesShows : []) {
    visit(item, 'series');
    if (!unresolvedByType.series.size) break;
  }

  return { currentItems, currentItemsByFavoriteKey, groupedItemsByFamily };
}

export function getWatchlistTitle(item = {}) {
  const type = getWatchlistType(item);
  const explicitTitle = item.displayTitle || item.cleanTitle || item.metadata?.cleanTitle;
  if (explicitTitle) return String(explicitTitle);
  if (type === 'series') return getCleanSeriesTitle(item.seriesTitle || item.title || item.name);
  if (type === 'movie') return getCleanMediaTitle(item.title || item.name);
  return String(item.title || item.name || 'Untitled channel');
}

export function getWatchlistArtworkUrl(item = {}) {
  return String(
    item.customCoverUrl ||
    item.coverUrl ||
    item.posterUrl ||
    item.logoUrl ||
    item.imageUrl ||
    item.thumbnailUrl ||
    item.metadata?.providerApiArtworkUrl ||
    item.metadata?.epgIconUrl ||
    '',
  ).trim();
}

export function getWatchlistYear(item = {}) {
  const values = [
    item.year,
    item.releaseYear,
    item.releaseDate,
    item.metadata?.year,
    item.metadata?.releaseDate,
    item.metadata?.release_date,
  ];
  for (const value of values) {
    const year = String(value || '').match(/\b(?:19|20)\d{2}\b/)?.[0];
    if (year) return year;
  }
  return '';
}

export function getWatchlistRating(item = {}) {
  const values = [item.rating, item.metadata?.rating, item.metadata?.voteAverage];
  for (const value of values) {
    const rating = Number.parseFloat(value);
    if (Number.isFinite(rating) && rating > 0) return rating.toFixed(1).replace(/\.0$/, '');
  }
  return '';
}

export function getWatchlistCategory(item = {}) {
  return String(
    item.metadata?.displayCategory ||
    item.metadata?.genre ||
    item.metadata?.liveCategory ||
    item.metadata?.groupTitle ||
    item.genre ||
    item.category ||
    item.subtitle ||
    '',
  ).trim();
}

export function getWatchlistDurationSeconds(item = {}) {
  const value = Number(item.durationSeconds || item.duration || item.metadata?.durationSeconds || 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function formatWatchlistDuration(seconds) {
  const totalMinutes = Math.round(Number(seconds || 0) / 60);
  if (!totalMinutes) return '';
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h${minutes ? ` ${minutes}m` : ''}`;
}

function getHistoryFamilyProgressKey(item = {}) {
  const type = getWatchlistType(item);
  if (type === 'live') return '';
  return `${type}:${getHistoryFamilyKey({ ...item, type })}`;
}

export function resolveWatchlistProgress(item = {}, history = []) {
  const exactKey = getHistoryKey(item);
  const familyKey = getHistoryFamilyProgressKey(item);
  for (const entry of Array.isArray(history) ? history : []) {
    if (!isUnfinishedProgress(entry)) continue;
    if (exactKey && getHistoryKey(entry) === exactKey) return entry;
    if (familyKey && getHistoryFamilyProgressKey(entry) === familyKey) return entry;
  }
  return null;
}

export function getWatchlistProgressPercent(entry, item = {}) {
  if (!entry || !isUnfinishedProgress(entry)) return 0;
  const duration = Number(entry.durationSeconds || entry.duration || getWatchlistDurationSeconds(item));
  const progress = Number(entry.progressSeconds || 0);
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(progress) || progress <= 0) return 0;
  return Math.min(100, Math.max(0, (progress / duration) * 100));
}

export function getWatchlistProgressLabel(entry, item = {}) {
  if (!entry || !isUnfinishedProgress(entry)) return '';
  const progress = Number(entry.progressSeconds || 0);
  const duration = Number(entry.durationSeconds || entry.duration || getWatchlistDurationSeconds(item));
  if (!Number.isFinite(duration) || duration <= 0 || progress <= 0) return 'In progress';
  const remainingMinutes = Math.max(1, Math.round(Math.max(0, duration - progress) / 60));
  if (remainingMinutes < 60) return `${remainingMinutes}m left`;
  const hours = Math.floor(remainingMinutes / 60);
  const minutes = remainingMinutes % 60;
  return `${hours}h${minutes ? ` ${minutes}m` : ''} left`;
}

export function getWatchlistSeriesProgress(entry) {
  if (!entry || !isUnfinishedProgress(entry)) return '';
  const season = Number(entry.seasonNumber || entry.metadata?.seasonNumber || entry.metadata?.season);
  const episode = Number(entry.episodeNumber || entry.metadata?.episodeNumber || entry.metadata?.episode);
  if (Number.isInteger(season) && Number.isInteger(episode)) return `S${String(season).padStart(2, '0')} · E${String(episode).padStart(2, '0')}`;
  if (Number.isInteger(season)) return `Season ${season}`;
  return 'Episode in progress';
}

export function getWatchlistEpg(item = {}, fetchedProgrammes = [], now = Date.now()) {
  if (getWatchlistType(item) !== 'live') {
    return { current: null, next: null, progress: null, state: 'unavailable' };
  }
  return getMediaEpgWindow(item, fetchedProgrammes, now);
}
