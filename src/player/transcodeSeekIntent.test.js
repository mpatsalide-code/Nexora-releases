import assert from 'node:assert/strict';
import test from 'node:test';
import { createLatestSeekIntent } from './transcodeSeekIntent.js';

test('rapid transcoded seeks retain only the final unconsumed intent', () => {
  const intents = createLatestSeekIntent();
  const first = intents.set(10);
  assert.deepEqual(intents.take(), first);

  intents.set(75);
  intents.set(25);
  intents.set(90);
  const last = intents.set(50);

  assert.deepEqual(intents.peek(), last);
  assert.equal(intents.take().targetTime, 50);
  assert.equal(intents.peek(), null);
});

test('clearing a transcoded seek intent prevents stale navigation work', () => {
  const intents = createLatestSeekIntent();
  intents.set(731.5);
  intents.clear();
  assert.equal(intents.take(), null);
});
