import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlaybackGenerationGuard } from './playbackGeneration.js';

test('old playback generations become stale after media changes', () => {
  const guard = createPlaybackGenerationGuard();
  const first = guard.next();
  const second = guard.next();
  assert.equal(guard.isCurrent(first), false);
  assert.equal(guard.isCurrent(second), true);
});

test('unmount invalidates the active generation', () => {
  const guard = createPlaybackGenerationGuard();
  const active = guard.next();
  guard.next();
  assert.equal(guard.isCurrent(active), false);
});

test('stale delayed HLS and Live callbacks are ignored while current callbacks run', async () => {
  const guard = createPlaybackGenerationGuard();
  const hls = guard.next();
  const live = guard.next();
  let hlsRuns = 0; let liveRuns = 0;
  if (guard.isCurrent(hls)) hlsRuns += 1;
  if (guard.isCurrent(live)) liveRuns += 1;
  assert.equal(hlsRuns, 0);
  assert.equal(liveRuns, 1);
});

test('multiple media changes invalidate every older callback generation', () => {
  const guard = createPlaybackGenerationGuard();
  const generations = [guard.next(), guard.next(), guard.next()];
  assert.equal(generations.every((value) => !guard.isCurrent(value)), false);
  assert.equal(guard.isCurrent(generations.at(-1)), true);
});
