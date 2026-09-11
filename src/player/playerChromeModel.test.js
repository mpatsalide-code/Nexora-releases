import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PLAYER_CONTROLS_HIDE_DELAY_MS,
  shouldAutoHidePlayerChrome,
  shouldHidePlayerChrome,
} from './playerChromeModel.js';

test('Player controls use a single ten-second inactivity delay', () => {
  assert.equal(PLAYER_CONTROLS_HIDE_DELAY_MS, 10000);
  assert.equal(shouldAutoHidePlayerChrome({ playing: true }), true);
  assert.equal(shouldHidePlayerChrome({ playing: true, deadline: 10000, now: 9999 }), false);
  assert.equal(shouldHidePlayerChrome({ playing: true, deadline: 10000, now: 10000 }), true);
});

test('paused playback and open overlays keep Player chrome visible', () => {
  assert.equal(shouldAutoHidePlayerChrome({ playing: false }), false);
  assert.equal(shouldAutoHidePlayerChrome({ playing: true, panelOpen: true }), false);
  assert.equal(shouldAutoHidePlayerChrome({ playing: true, noticeOpen: true }), false);
  assert.equal(shouldAutoHidePlayerChrome({ playing: true, promptOpen: true }), false);
  assert.equal(shouldAutoHidePlayerChrome({ playing: true, error: true }), false);
});
