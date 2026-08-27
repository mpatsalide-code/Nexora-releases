let searchTextCache = new WeakMap();

export function getCachedCatalogSearchText(item) {
  return item && typeof item === 'object' ? searchTextCache.get(item) : undefined;
}

export function setCachedCatalogSearchText(item, text) {
  if (item && typeof item === 'object') searchTextCache.set(item, text);
}

export function clearCatalogSearchTextCache() {
  searchTextCache = new WeakMap();
}
