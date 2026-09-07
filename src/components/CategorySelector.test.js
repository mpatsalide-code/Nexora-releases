import test from 'node:test';
import assert from 'node:assert/strict';
import { filterCategoryOptions } from './categorySelectorModel.js';

const categories = Array.from({ length: 100 }, (_, index) => ({
  id: String(index),
  name: index === 73 ? 'Greece International' : `Category ${index}`,
  count: index + 1,
}));

test('bounds the default category selector window while retaining the complete metadata set', () => {
  const result = filterCategoryOptions(categories);
  assert.equal(result.total, 100);
  assert.equal(result.options.length, 40);
  assert.equal(result.matchingTotal, 100);
});

test('category-name search reaches categories outside the bounded default window', () => {
  const result = filterCategoryOptions(categories, 'GREECE');
  assert.equal(result.total, 100);
  assert.equal(result.matchingTotal, 1);
  assert.deepEqual(result.options.map((entry) => entry.name), ['Greece International']);
});

test('empty and All entries are excluded from the provider category options', () => {
  const result = filterCategoryOptions([{ id: 'all', name: 'All', count: 100 }, { id: '1', name: 'Action', count: 4 }]);
  assert.deepEqual(result.options.map((entry) => entry.id), ['1']);
});
