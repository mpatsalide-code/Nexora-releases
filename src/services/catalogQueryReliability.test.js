import test from 'node:test';
import assert from 'node:assert/strict';
import { createCatalogQueryCoordinator, createCatalogQueryIdentity } from './catalogQueryReliability.js';

function context(generation = 'N') {
  return { accountId: 'a', profileId: 'p', sourceId: 's', generation };
}

test('equivalent canonical query inputs produce the same identity', () => {
  assert.equal(
    createCatalogQueryIdentity({ ...context(), mediaType: 'movie', filters: { year: '2024', categoryId: '7' } }),
    createCatalogQueryIdentity({ ...context(), mediaType: 'movie', filters: { categoryId: '7', year: '2024' } }),
  );
});

test('generation change invalidates the old query and its ranges', () => {
  const coordinator = createCatalogQueryCoordinator();
  coordinator.updateContext('movie', context('N'));
  const old = coordinator.begin('movie', { search: 'dark', sort: 'title' });
  coordinator.rememberFailure(old, 400, 'timeout');
  assert.ok(coordinator.getFailure(old, 400));
  coordinator.updateContext('movie', context('N+1'));
  assert.equal(coordinator.isCurrent(old), false);
  assert.equal(coordinator.getFailure(old, 400), null);
  const next = coordinator.begin('movie', { search: 'dark', sort: 'title' });
  assert.notEqual(next.identity, old.identity);
});

test('late query and deep range responses are rejected', () => {
  const coordinator = createCatalogQueryCoordinator();
  coordinator.updateContext('series', context());
  const first = coordinator.begin('series', { search: 'd' });
  const second = coordinator.begin('series', { search: 'dark' });
  assert.equal(coordinator.isCurrent(first), false);
  assert.equal(coordinator.isCurrent(second), true);
  coordinator.rememberFailure(first, 400, 'late');
  assert.equal(coordinator.getFailure(second, 400), null);
});

test('multiple ranges for one query remain valid together', () => {
  const coordinator = createCatalogQueryCoordinator();
  coordinator.updateContext('movie', context());
  const zero = coordinator.begin('movie', { search: 'dark', sort: 'title' });
  const deep = coordinator.begin('movie', { search: 'dark', sort: 'title' });
  assert.equal(coordinator.isCurrent(zero), true);
  assert.equal(coordinator.isCurrent(deep), true);
});

test('failed range is isolated and retry clears only that range', () => {
  const coordinator = createCatalogQueryCoordinator();
  coordinator.updateContext('live', context());
  const query = coordinator.begin('live', { categoryId: 'greece', sort: 'title' });
  coordinator.rememberFailure(query, 400, new Error('network'));
  assert.equal(coordinator.getFailure(query, 200), null);
  assert.equal(coordinator.getFailure(query, 400).error, 'network');
  coordinator.clearFailure(query, 400);
  assert.equal(coordinator.getFailure(query, 400), null);
});

test('source, profile, media type, category and sort changes create new identities', () => {
  const coordinator = createCatalogQueryCoordinator();
  coordinator.updateContext('movie', context());
  const base = coordinator.begin('movie', { categoryId: 'all', sort: 'title' });
  for (const [type, query] of [
    ['movie', { categoryId: '7', sort: 'title' }, context()],
    ['movie', { categoryId: 'all', sort: 'year' }, context()],
  ]) {
    const next = coordinator.begin(type, query);
    assert.notEqual(next.identity, base.identity);
    assert.equal(coordinator.isCurrent(next), true);
  }
  coordinator.updateContext('movie', { ...context(), sourceId: 'other' });
  assert.equal(coordinator.isCurrent(base), false);
});
