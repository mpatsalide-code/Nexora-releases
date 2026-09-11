import assert from 'node:assert/strict';
import test from 'node:test';
import { beginRemoteSeek, isRemoteSeekable, normalizeRemotePlaybackStatus, reconcileRemotePosition } from './airplaySyncModel.js';

test('normalizes remote playing and paused state for the controller UI', () => {
  const playing = normalizeRemotePlaybackStatus({ active: true, state: 'playing', currentTime: 42, duration: 100 });
  assert.equal(playing.paused, false);
  assert.equal(playing.currentTime, 42);
  const paused = normalizeRemotePlaybackStatus({ active: true, state: 'paused' }, playing);
  assert.equal(paused.paused, true);
  assert.equal(paused.currentTime, 42);
});

test('stale remote position does not overwrite a newer user seek', () => {
  const sync = beginRemoteSeek({}, 120, 1000);
  const stale = reconcileRemotePosition(sync, 60, 1100);
  assert.equal(stale.accepted, false);
  const confirmed = reconcileRemotePosition(stale, 120.4, 1200);
  assert.equal(confirmed.accepted, true);
  assert.equal(confirmed.pendingSeek, null);
});

test('a stale receiver position never replaces the requested target after timeout', () => {
  const sync = beginRemoteSeek({}, 120, 1000);
  const settled = reconcileRemotePosition(sync, 118, 4000);
  assert.equal(settled.accepted, false);
  assert.equal(settled.currentTime, 120);
  assert.equal(settled.seekTimedOut, true);
  assert.ok(settled.pendingSeek);
});

test('live streams without a DVR window remain non-seekable', () => {
  assert.equal(isRemoteSeekable({ duration: 0 }, 'live'), false);
  assert.equal(isRemoteSeekable({ duration: 0, seekable: true }, 'live'), true);
  assert.equal(isRemoteSeekable({ duration: 600 }, 'movie'), true);
});
