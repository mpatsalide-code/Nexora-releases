import assert from 'node:assert/strict';
import test from 'node:test';
import { isCatalogUsable, resolveStartupState } from './startupLifecycle.js';

test('usable hydrated catalog settles startup without waiting for section events', () => {
  assert.equal(isCatalogUsable({ authLoading: false, dataLoading: false, hasUser: true, hasCatalogItems: true }), true);
  assert.deepEqual(resolveStartupState({ authLoading: false, dataLoading: false, hasUser: true, hasCatalogItems: true }), {
    catalogUsable: true,
    categoryIndexComplete: true,
    showBlockingLoader: false,
    showRecovery: false,
  });
});

test('empty signed-out and empty hydrated catalogs are safe to show', () => {
  assert.equal(isCatalogUsable({ authLoading: false, dataLoading: false, hasUser: false, hasCatalogItems: false }), true);
  assert.equal(isCatalogUsable({ authLoading: false, dataLoading: false, hasUser: true, hasCatalogItems: false }), false);
});

test('main-process catalog surface is usable even when renderer playlist items are empty', () => {
  const state = resolveStartupState({ authLoading: false, dataLoading: false, hasUser: true, hasCatalogItems: false, hasUsableSurface: true });
  assert.equal(state.catalogUsable, true);
  assert.equal(state.showBlockingLoader, false);
  assert.equal(state.showRecovery, false);
});

test('usable bounded catalog is not blocked by pending category finalization', () => {
  const state = resolveStartupState({ authLoading: false, dataLoading: false, hasUser: true, hasUsableSurface: true, recovery: true });
  assert.equal(state.catalogUsable, true);
  assert.equal(state.showBlockingLoader, false);
  assert.equal(state.showRecovery, false);
});

test('recovery replaces an endless blocking loader', () => {
  assert.deepEqual(resolveStartupState({ authLoading: true, dataLoading: true, hasUser: true, recovery: true }), {
    catalogUsable: false,
    categoryIndexComplete: false,
    showBlockingLoader: false,
    showRecovery: true,
  });
});
