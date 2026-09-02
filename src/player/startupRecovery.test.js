import assert from 'node:assert/strict';
import test from 'node:test';
import { consumeStartupRecovery, createStartupRecoveryState, shouldRecoverVODStartup } from './startupRecovery.js';

test('VOD decode/unsupported startup errors get one bounded recovery attempt', () => {
  const state = createStartupRecoveryState();
  assert.equal(shouldRecoverVODStartup({ mediaType: 'movie', mediaErrorCode: 4, state }), true);
  const next = consumeStartupRecovery(state);
  assert.equal(shouldRecoverVODStartup({ mediaType: 'movie', mediaErrorCode: 4, state: next }), false);
});

test('startup recovery never changes Live semantics or retries after playback starts', () => {
  const state = createStartupRecoveryState();
  assert.equal(shouldRecoverVODStartup({ mediaType: 'live', mediaErrorCode: 3, state }), false);
  assert.equal(shouldRecoverVODStartup({ mediaType: 'series', mediaErrorCode: 3, realPlaybackStarted: true, state }), false);
});
