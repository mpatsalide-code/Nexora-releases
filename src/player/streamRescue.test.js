import test from 'node:test';
import assert from 'node:assert/strict';
import { StreamRescueCoordinator, RESCUE_STATES, classifyStreamIssue } from './streamRescue.js';

test('Stream Rescue is single-flight and bounded with fallback', async () => {
  const states = [];
  const rescue = new StreamRescueCoordinator({ delays: [0, 0, 0], onState: (state) => states.push(state) });
  let primary = 0;
  const result = await rescue.recover({ retryPrimary: async () => { primary += 1; return false; }, fallback: async () => true });
  assert.deepEqual(result, { ok: true, attempt: 2 });
  assert.equal(primary, 1);
  assert.equal(states.at(-1), RESCUE_STATES.IDLE);
});

test('Stream Rescue cancellation prevents stale retry', async () => {
  const rescue = new StreamRescueCoordinator({ delays: [40] });
  const pending = rescue.recover({ retryPrimary: async () => true });
  rescue.cancel();
  assert.deepEqual(await pending, { ok: false, cancelled: true });
});

test('stream issues are classified conservatively', () => {
  assert.equal(classifyStreamIssue({ stalled: true }), 'STALL');
  assert.equal(classifyStreamIssue({ error: new Error('network timeout') }), 'NETWORK');
  assert.equal(classifyStreamIssue({ error: 'codec decode failure' }), 'DECODER');
  assert.equal(classifyStreamIssue({ error: 'unknown' }), 'UNKNOWN');
});

test('manual retry is single-flight and routes through the coordinator', async () => {
  const rescue = new StreamRescueCoordinator({ maxAttempts: 1, delays: [0] });
  let retries = 0;
  const first = rescue.manualRetry({ retryPrimary: async () => { retries += 1; return true; } });
  const second = rescue.manualRetry({ retryPrimary: async () => { retries += 1; return true; } });
  assert.deepEqual(await first, { ok: true, attempt: 1 });
  assert.deepEqual(await second, { ok: true, attempt: 1 });
  assert.equal(retries, 1);
});

test('manual retry callback can reject a stale generation before mutation', async () => {
  const rescue = new StreamRescueCoordinator({ maxAttempts: 1, delays: [10] });
  let generation = 4;
  let mutated = false;
  const pending = rescue.manualRetry({
    retryPrimary: async () => {
      if (generation !== 4) return false;
      mutated = true;
      return true;
    },
  });
  generation = 5;
  const result = await pending;
  assert.equal(result.ok, false);
  assert.equal(mutated, false);
});
