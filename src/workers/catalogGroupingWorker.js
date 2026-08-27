import {
  getCategoryRank,
  getCleanCategory,
  getLiveCategoryRank,
  groupLiveChannels,
  groupMovieItems,
  groupSeriesShows,
} from '../services/seriesService.js';

// Large Xtream panels can list hundreds of thousands of streams. Grouping
// that many items (title cleanup, slugify, version matching) is expensive
// enough to freeze the renderer's main thread for seconds, which both feels
// like a hang and increases the chance of the OS or Chromium treating the
// process as unresponsive. This worker runs that work off the main thread.
//
// MAX_ITEMS_PER_TYPE is a safety net, not a normal limit — it's far above any
// catalog size we've actually seen, and only protects against a pathological
// future case (e.g. a malformed playlist with millions of duplicate-looking
// entries) rather than trimming anyone's real content.
const MAX_ITEMS_PER_TYPE = 400000;

function partitionImportedItems(items = []) {
  const live = [];
  const movies = [];
  const series = [];

  for (const item of items) {
    if (item?.type === 'live') live.push(item);
    else if (item?.type === 'movie') movies.push(item);
    else if (item?.type === 'series') series.push(item);
  }

  return { live, movies, series };
}

function capItems(items, type) {
  if (items.length <= MAX_ITEMS_PER_TYPE) return items;
  console.warn(`Nexora catalog worker: capping ${type} from ${items.length} to ${MAX_ITEMS_PER_TYPE} items.`);
  return items.slice(0, MAX_ITEMS_PER_TYPE);
}

function getDisplayTitle(item) {
  return String(item?.displayTitle || item?.cleanTitle || item?.title || item?.name || 'Untitled');
}

function getCategoryName(item, section) {
  if (section === 'live') {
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

function buildCategoryGroups(items, section) {
  const groups = new Map();
  for (const item of items) {
    const category = getCategoryName(item, section);
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(item);
  }

  for (const groupItems of groups.values()) {
    groupItems.sort((left, right) => (
      getDisplayTitle(left).localeCompare(getDisplayTitle(right), undefined, { sensitivity: 'base' })
    ));
  }

  return Array.from(groups.entries())
    .map(([name, groupItems]) => ({
      id: name,
      name,
      count: groupItems.length,
      items: groupItems,
    }))
    .sort((left, right) => (
      (section === 'live'
        ? getLiveCategoryRank(left.name) - getLiveCategoryRank(right.name)
        : getCategoryRank(left.name) - getCategoryRank(right.name)) ||
      left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
    ));
}

self.onmessage = (event) => {
  const { requestId, importedItems } = event.data || {};
  try {
    const partitioned = partitionImportedItems(importedItems || []);
    const liveItems = groupLiveChannels(capItems(partitioned.live, 'live'));
    const movieItems = groupMovieItems(capItems(partitioned.movies, 'movie'));
    const seriesShows = groupSeriesShows(capItems(partitioned.series, 'series'));
    const categoryGroups = {
      live: buildCategoryGroups(liveItems, 'live'),
      movie: buildCategoryGroups(movieItems, 'movie'),
      series: buildCategoryGroups(seriesShows, 'series'),
    };
    self.postMessage({ requestId, liveItems, movieItems, seriesShows, categoryGroups });
  } catch (error) {
    self.postMessage({ requestId, error: error?.message || 'Catalog grouping failed.' });
  }
};
