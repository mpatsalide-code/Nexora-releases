import { groupLiveChannels, groupMovieItems, groupSeriesShows } from './seriesService.js';

export const CATALOG_CATEGORY_CONFIG = Object.freeze({
  live: { type: 'live', output: 'liveItems', process: groupLiveChannels },
  movies: { type: 'movie', output: 'movieItems', process: groupMovieItems },
  series: { type: 'series', output: 'seriesShows', process: groupSeriesShows },
});

export function partitionCatalogItems(items = []) {
  if (!Array.isArray(items)) throw new TypeError('Malformed catalog: expected an item array.');
  const result = { live: [], movies: [], series: [] };
  for (const item of items) {
    if (!item || typeof item !== 'object') throw new TypeError('Malformed catalog item.');
    if (item.type === 'live') result.live.push(item);
    else if (item.type === 'movie') result.movies.push(item);
    else if (item.type === 'series') result.series.push(item);
  }
  return result;
}

export function processCatalogCategories(items, processors = {}) {
  const partitioned = partitionCatalogItems(items);
  const output = {};
  const evidence = {};
  for (const [category, config] of Object.entries(CATALOG_CATEGORY_CONFIG)) {
    try {
      const process = processors[category] || config.process;
      const usable = process(partitioned[category]);
      if (!Array.isArray(usable)) throw new TypeError(`Malformed ${category} processing result.`);
      output[config.output] = usable;
      evidence[category] = { ok: true, itemCount: usable.length, state: 'HEALTHY' };
    } catch (error) {
      output[config.output] = [];
      evidence[category] = { ok: false, itemCount: 0, state: 'UNAVAILABLE', errorClass: /malform|invalid|type/i.test(String(error?.message)) ? 'MALFORMED_DATA' : 'PROCESSING_FAILURE' };
    }
  }
  return { ...output, evidence };
}
