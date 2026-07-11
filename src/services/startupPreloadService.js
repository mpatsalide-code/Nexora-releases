import { preloadAssetUrls } from './proxyClient.js';
import {
  getCategoryRank,
  getCleanCategory,
  getLiveCategoryRank,
  groupLiveChannels,
  groupMovieItems,
  groupSeriesShows,
} from './seriesService.js';

const FIRST_VISIBLE_ROW_LIMIT = 10;
const PRELOAD_ROW_COUNT = 3;
const STARTUP_TIMEOUT_MS = 8000;
const THUMBNAIL_PRELOAD_TIMEOUT_MS = 2000;

function uniqueById(items) {
  return Array.from(new Map(items.map((item) => [item.id, item])).values());
}

function getArtworkUrl(item) {
  return (
    item?.customCoverUrl ||
    item?.coverUrl ||
    item?.posterUrl ||
    item?.logoUrl ||
    item?.imageUrl ||
    item?.thumbnailUrl ||
    item?.metadata?.providerApiArtworkUrl ||
    item?.metadata?.epgIconUrl ||
    ''
  );
}

function getCategoryName(item, activeSection) {
  if (activeSection === 'live') {
    return item?.metadata?.liveCategory || item?.category || 'International';
  }

  const metadata = item?.metadata || {};
  const sourceMetadata = item?.sourceItem?.metadata || {};
  const category = [
    metadata.groupTitle,
    sourceMetadata.groupTitle,
    metadata.genre,
    sourceMetadata.genre,
    item?.genre,
    item?.groupTitle,
    item?.subtitle,
    item?.category,
  ].find(Boolean);

  return getCleanCategory(category, 'Recommended');
}

function sortByTitle(items) {
  return [...items].sort((left, right) => (
    String(left.displayTitle || left.cleanTitle || left.title || '').localeCompare(
      String(right.displayTitle || right.cleanTitle || right.title || ''),
      undefined,
      { sensitivity: 'base' },
    )
  ));
}

function getCategoryGroups(items, activeSection, history = []) {
  const groups = new Map();
  for (const item of items) {
    const category = getCategoryName(item, activeSection);
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(item);
  }

  const regularGroups = Array.from(groups.entries())
    .map(([name, groupItems]) => ({
      id: name,
      name,
      count: groupItems.length,
      items: sortByTitle(groupItems).slice(0, FIRST_VISIBLE_ROW_LIMIT),
    }))
    .sort((left, right) => (
      (activeSection === 'live'
        ? getLiveCategoryRank(left.name) - getLiveCategoryRank(right.name)
        : getCategoryRank(left.name) - getCategoryRank(right.name)) ||
      left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
    ));

  if (activeSection !== 'live') return regularGroups;

  const liveById = new Map(items.map((item) => [item.id, item]));
  const seen = new Set();
  const recentLiveItems = (history || []).reduce((recentItems, entry) => {
    if (entry?.type !== 'live' || !entry.id || seen.has(entry.id)) return recentItems;
    const resolved = liveById.get(entry.id) || entry;
    if (resolved?.type !== 'live') return recentItems;
    seen.add(entry.id);
    recentItems.push(resolved);
    return recentItems;
  }, []).slice(0, FIRST_VISIBLE_ROW_LIMIT);

  return [
    recentLiveItems.length
      ? { id: 'Last Played', name: 'Last Played', count: recentLiveItems.length, items: recentLiveItems }
      : null,
    ...regularGroups,
  ].filter(Boolean);
}

function getHeroItem(items, activeSection) {
  if (activeSection === 'live') return null;
  return [...items].sort((left, right) => {
    const leftScore = getArtworkUrl(left) ? 1 : 0;
    const rightScore = getArtworkUrl(right) ? 1 : 0;
    return rightScore - leftScore;
  })[0] || null;
}

function getVisibleArtworkUrls({ movieItems, seriesShows, liveItems, history }) {
  const sections = [
    { name: 'movie', items: movieItems },
    { name: 'series', items: seriesShows },
    { name: 'live', items: liveItems },
  ];

  const visibleItems = [];
  for (const section of sections) {
    const heroItem = getHeroItem(section.items, section.name);
    if (heroItem) visibleItems.push(heroItem);

    const groups = getCategoryGroups(section.items, section.name, history).slice(0, PRELOAD_ROW_COUNT);
    for (const group of groups) {
      visibleItems.push(...group.items);
    }
  }

  return visibleItems.map(getArtworkUrl).filter(Boolean);
}

function withTimeout(work, timeoutMs) {
  return Promise.race([
    work,
    new Promise((resolve) => {
      window.setTimeout(() => resolve({ timedOut: true }), timeoutMs);
    }),
  ]);
}

// Grouping 100k+ items is expensive enough to freeze the main thread (and the
// rAF-driven splash intro along with it) if run as one synchronous block.
// Yielding to the browser between each heavy step lets pending animation
// frames/paints run instead of starving for several seconds straight.
function yieldToBrowser() {
  return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
}

function preloadVisibleArtworkInBackground(artworkUrls) {
  if (!artworkUrls.length) return;

  window.setTimeout(() => {
    void withTimeout(
      preloadAssetUrls(artworkUrls, { limit: 24, timeoutMs: 500 }),
      THUMBNAIL_PRELOAD_TIMEOUT_MS,
    ).catch(() => {
      // Thumbnail preload is opportunistic. The library uses lazy images/placeholders after startup.
    });
  }, 0);
}

export async function prepareStartupExperience({ userData, onProgress = () => {} }) {
  const startedAt = window.performance.now();
  const playlists = Array.isArray(userData?.playlists) ? userData.playlists : [];
  const history = Array.isArray(userData?.history) ? userData.history : [];

  const work = (async () => {
    onProgress({ progress: 18, message: 'Preparing Nexora', detail: 'Loading your profile' });

    const importedItems = uniqueById(playlists.flatMap((playlist) => playlist.items || []));
    onProgress({ progress: 38, message: 'Loading your library', detail: 'Indexing playlists' });
    await yieldToBrowser();

    const movieItems = groupMovieItems(importedItems.filter((item) => item.type === 'movie'));
    await yieldToBrowser();
    const seriesShows = groupSeriesShows(importedItems.filter((item) => item.type === 'series'));
    await yieldToBrowser();
    const liveItems = groupLiveChannels(importedItems.filter((item) => item.type === 'live'));
    await yieldToBrowser();
    const counts = {
      movie: movieItems.length,
      series: seriesShows.length,
      live: liveItems.length,
      playlists: playlists.length,
      recent: history.length,
    };

    onProgress({
      progress: 62,
      message: 'Preparing first rows',
      detail: `${counts.movie.toLocaleString()} movies · ${counts.series.toLocaleString()} series · ${counts.live.toLocaleString()} channels`,
      counts,
    });

    const artworkUrls = getVisibleArtworkUrls({ movieItems, seriesShows, liveItems, history });
    preloadVisibleArtworkInBackground(artworkUrls);

    onProgress({
      progress: 92,
      message: 'Opening Nexora',
      detail: artworkUrls.length
        ? 'Finalizing your library'
        : 'Finalizing launch',
      counts,
    });

    return {
      ready: true,
      timedOut: false,
      counts,
      preloadResult: { requested: artworkUrls.length, loaded: 0, background: true },
      durationMs: Math.round(window.performance.now() - startedAt),
    };
  })();

  const result = await withTimeout(work, STARTUP_TIMEOUT_MS);
  if (result?.timedOut) {
    onProgress({
      progress: 96,
      message: 'Opening Nexora',
      detail: 'Still optimizing thumbnails in the background',
    });
    return { ready: true, timedOut: true, durationMs: STARTUP_TIMEOUT_MS };
  }

  onProgress({ progress: 100, message: 'Opening Nexora', detail: 'Finalizing launch' });
  return result;
}
