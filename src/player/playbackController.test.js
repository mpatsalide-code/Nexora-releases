import assert from 'node:assert/strict';
import test from 'node:test';

import { createLibmpvPrototypeController, normalizeState } from './playbackController.js';

test('prototype controller exposes the engine-neutral playback contract', async () => {
  const calls = [];
  const api = {
    loadLibmpvPrototype: async (payload) => { calls.push(['load', payload]); return { ok: true }; },
    libmpvPrototypeCommand: async (...args) => { calls.push(args); return { ok: true }; },
    getLibmpvPrototypeState: async () => ({
      currentTime: 12,
      duration: 120,
      volume: 0.5,
      muted: false,
      playbackState: 'playing',
      audioTracks: [{ id: 1 }],
      subtitleTracks: [{ id: 2 }],
    }),
    destroyLibmpvPrototype: async () => ({ ok: true }),
  };
  const controller = createLibmpvPrototypeController(api);
  assert.equal(controller.kind, 'embedded-libmpv-prototype');
  await controller.load({ url: 'https://example.invalid/movie.mkv' });
  await controller.play();
  await controller.pause();
  await controller.seek(42);
  await controller.setVolume(0.4);
  await controller.setMuted(true);
  await controller.selectAudio(1);
  await controller.selectSubtitle(2);
  const state = await controller.refresh();
  assert.equal(state.currentTime, 12);
  assert.equal(controller.duration, 120);
  assert.deepEqual(calls, [
    ['load', { url: 'https://example.invalid/movie.mkv' }],
    ['play', 0],
    ['pause', 0],
    ['seek', 42],
    ['volume', 40],
    ['mute', 1],
    ['selectAudio', 1],
    ['selectSubtitle', 2],
  ]);
});

test('prototype state normalization keeps UI values bounded', () => {
  assert.deepEqual(normalizeState({ currentTime: -2, duration: -1, volume: 4 }), {
    currentTime: 0,
    duration: 0,
    volume: 1,
    muted: false,
    subtitleTracks: [],
    audioTracks: [],
    playbackState: 'idle',
    error: '',
  });
});
