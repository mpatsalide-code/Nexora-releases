import test from 'node:test';
import assert from 'node:assert/strict';
import { createPipRequestGate, isPipSupported, nextPipAction } from './pipModel.js';

test('PiP capability and action detection', () => {
  globalThis.document = { exitPictureInPicture() {} };
  const video = { requestPictureInPicture() {} };
  assert.equal(isPipSupported({ video }), true);
  assert.equal(isPipSupported({ video, airplayActive: true }), false);
  assert.equal(nextPipAction(false), 'enter');
  assert.equal(nextPipAction(true), 'exit');
});

test('PiP request gate deduplicates concurrent requests and reopens after completion', async () => {
  const gate = createPipRequestGate();
  let calls = 0;
  const operation = async () => { calls += 1; await Promise.resolve(); return 'done'; };
  const first = gate(operation);
  const second = gate(operation);
  assert.strictEqual(first, second);
  assert.equal(await first, 'done');
  assert.equal(calls, 1);
  await gate(operation);
  assert.equal(calls, 2);
});
