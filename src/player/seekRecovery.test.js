import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SEEK_RECOVERY_GRACE_MS,
  beginSeekRecovery,
  clampVODSeekTarget,
  completeSeekRecovery,
  consumeSeekRecovery,
  createSeekRecoveryState,
  getSeekGraceRemaining,
  MAX_SEEK_RECOVERY_ATTEMPTS,
  shouldRecoverPostSeekFailure,
  isNearVODEndTarget,
  shouldDeferSeekFailure,
} from './seekRecovery.js';

test('seek recovery defers transient failures during the bounded grace window', () => {
  const state = beginSeekRecovery(createSeekRecoveryState(), 2400, 1000);
  assert.equal(state.target, 2400);
  assert.equal(getSeekGraceRemaining(state, 1000), SEEK_RECOVERY_GRACE_MS);
  assert.equal(shouldDeferSeekFailure(state, 2500, { requiresAdvanced: true, postReadyFailure: true }), true);
  assert.equal(shouldDeferSeekFailure(state, 7000, {}), false);
});

test('a newer seek supersedes an older seek recovery identity', () => {
  const first = beginSeekRecovery(createSeekRecoveryState(), 100, 0);
  const second = beginSeekRecovery(first, 900, 500);
  assert.equal(second.id, first.id + 1);
  assert.equal(second.target, 900);
});

test('explicit terminal failures are never hidden by seek grace', () => {
  const state = beginSeekRecovery(createSeekRecoveryState(), 100, 0);
  assert.equal(shouldDeferSeekFailure(state, 100, { terminal: true }), false);
});

test('post-seek recovery is VOD-only and requires prior playable output', () => {
  const state = beginSeekRecovery(createSeekRecoveryState(), 2700, 0);
  assert.equal(shouldRecoverPostSeekFailure(state, { mediaType: 'movie', realPlaybackStarted: true }, 100), true);
  assert.equal(shouldRecoverPostSeekFailure(state, { mediaType: 'live', realPlaybackStarted: true }, 100), false);
  assert.equal(shouldRecoverPostSeekFailure(state, { mediaType: 'series', realPlaybackStarted: false }, 100), false);
});

test('post-seek recovery is bounded and preserves the target until playing', () => {
  let state = beginSeekRecovery(createSeekRecoveryState(), 2700, 0);
  state = consumeSeekRecovery(state, 100);
  assert.equal(state.target, 2700);
  assert.equal(state.attempts, 1);
  assert.equal(state.recovering, true);
  state = consumeSeekRecovery(state, 200);
  assert.equal(state.attempts, 2);
  assert.equal(consumeSeekRecovery(state, 300), null);
  assert.equal(completeSeekRecovery(state).target, null);
  assert.equal(MAX_SEEK_RECOVERY_ATTEMPTS, 2);
});

test('terminal and expired failures do not consume post-seek recovery budget', () => {
  const state = beginSeekRecovery(createSeekRecoveryState(), 100, 0);
  assert.equal(shouldRecoverPostSeekFailure(state, { mediaType: 'movie', realPlaybackStarted: true, details: { terminal: true } }, 100), false);
  assert.equal(shouldRecoverPostSeekFailure(state, { mediaType: 'movie', realPlaybackStarted: true, details: { seekGraceExpired: true } }, 100), false);
  assert.equal(shouldRecoverPostSeekFailure(state, { mediaType: 'movie', realPlaybackStarted: true }, 6000), false);
});

test('finite VOD targets never seek to the exact duration or beyond it', () => {
  assert.equal(clampVODSeekTarget(3600, 3600), 3599);
  assert.equal(clampVODSeekTarget(4200, 3600), 3599);
  assert.equal(clampVODSeekTarget(-10, 3600), 0);
  assert.equal(clampVODSeekTarget(0.4, 0.8), 0);
  assert.equal(isNearVODEndTarget(3599, 3600), true);
  assert.equal(isNearVODEndTarget(3500, 3600), false);
});
