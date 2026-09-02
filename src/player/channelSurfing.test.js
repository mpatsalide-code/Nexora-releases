import test from 'node:test';
import assert from 'node:assert/strict';
import { getNextLiveChannel, getPreviousLiveChannel, toggleLastLiveChannel, updateLiveHistory } from './channelSurfing.js';

const channels = [{ type: 'live', id: 'a', streamUrl: 'a' }, { type: 'live', id: 'b', streamUrl: 'b' }, { type: 'live', id: 'c', streamUrl: 'c' }];
test('next/previous channel wrap deterministically', () => {
  assert.equal(getNextLiveChannel(channels, 'c').id, 'a');
  assert.equal(getPreviousLiveChannel(channels, 'a').id, 'c');
});
test('last channel toggles between two recent channels', () => {
  const history = updateLiveHistory(updateLiveHistory([], 'a'), 'b');
  assert.equal(toggleLastLiveChannel(history, 'b'), 'a');
  assert.equal(toggleLastLiveChannel(history, 'a'), 'b');
});
