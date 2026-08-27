import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearCatalogSearchTextCache,
  getCachedCatalogSearchText,
  setCachedCatalogSearchText,
} from './catalogSearchTextCache.js';

test('catalog search text cache drops a superseded catalog generation', () => {
  const oldItem = { id: 'old' };
  setCachedCatalogSearchText(oldItem, 'old normalized title');
  assert.equal(getCachedCatalogSearchText(oldItem), 'old normalized title');

  clearCatalogSearchTextCache();

  assert.equal(getCachedCatalogSearchText(oldItem), undefined);
  const nextItem = { id: 'next' };
  setCachedCatalogSearchText(nextItem, 'next normalized title');
  assert.equal(getCachedCatalogSearchText(nextItem), 'next normalized title');
});
