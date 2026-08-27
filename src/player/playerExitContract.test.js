import assert from 'node:assert/strict';
import test from 'node:test';
import { runPlayerExitContract, waitForCleanupAcknowledgement } from './playerExitContract.js';

test('player exit completes cleanup in order before navigation', async () => {
  const calls = [];
  await runPlayerExitContract({
    destination: 'settings',
    saveProgress: () => calls.push('progress'),
    prepareUiForExit: () => calls.push('ui'),
    destroyPlaybackAdapters: () => calls.push('adapters'),
    stopExternalResources: async () => calls.push('external'),
    clearRuntimeState: () => calls.push('runtime'),
    exitFullscreen: async () => calls.push('fullscreen'),
    completeExit: (destination) => calls.push(`navigate:${destination}`),
  });

  assert.deepEqual(calls, [
    'progress',
    'ui',
    'adapters',
    'external',
    'runtime',
    'fullscreen',
    'navigate:settings',
  ]);
});

test('player exit continues when one cleanup step fails', async () => {
  const calls = [];
  await runPlayerExitContract({
    destination: 'home',
    saveProgress: () => calls.push('progress'),
    destroyPlaybackAdapters: () => { throw new Error('adapter failed'); },
    stopExternalResources: () => calls.push('external'),
    clearRuntimeState: () => calls.push('runtime'),
    completeExit: (destination) => calls.push(`navigate:${destination}`),
  });

  assert.deepEqual(calls, ['progress', 'external', 'runtime', 'navigate:home']);
});

test('external cleanup acknowledgement is bounded when a platform call stalls', async () => {
  const startedAt = Date.now();
  await waitForCleanupAcknowledgement(new Promise(() => {}), 15);
  const elapsed = Date.now() - startedAt;
  assert.ok(elapsed >= 10);
  assert.ok(elapsed < 150);
});
