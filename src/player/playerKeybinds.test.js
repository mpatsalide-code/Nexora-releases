import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPlayerKeybindSettings,
  formatPlayerKey,
  getPlayerKeybindAction,
  getPlayerKeybindConflict,
  isPlayerShortcutEditableTarget,
  keyEventToPlayerKey,
  normalizePlayerKeybinds,
} from './playerKeybinds.js';

test('default Player bindings use the approved shortcuts', () => {
  const config = normalizePlayerKeybinds();
  assert.equal(config.bindings.playPause, 'Space');
  assert.equal(config.bindings.playPauseAlternate, 'KeyK');
  assert.equal(config.bindings.seekForward, 'ArrowRight');
  assert.equal(config.bindings.seekBackward, 'ArrowLeft');
  assert.equal(config.bindings.seekForwardAlternate, 'KeyL');
  assert.equal(config.bindings.seekBackwardAlternate, 'KeyJ');
  assert.equal(config.bindings.volumeUp, 'ArrowUp');
  assert.equal(config.bindings.volumeDown, 'ArrowDown');
  assert.equal(config.bindings.toggleMute, 'KeyM');
  assert.equal(config.bindings.toggleFullscreen, 'KeyF');
});

test('key events resolve to centralized Player commands', () => {
  const config = normalizePlayerKeybinds();
  assert.equal(getPlayerKeybindAction({ code: 'Space' }, config)?.command, 'togglePlayback');
  assert.equal(getPlayerKeybindAction({ code: 'KeyK' }, config)?.command, 'togglePlayback');
  assert.equal(getPlayerKeybindAction({ code: 'ArrowRight' }, config)?.command, 'seekForward');
  assert.equal(getPlayerKeybindAction({ code: 'KeyJ' }, config)?.command, 'seekBackward');
  assert.equal(getPlayerKeybindAction({ code: 'KeyF' }, config)?.command, 'toggleFullscreen');
});

test('custom bindings normalize and format with friendly labels', () => {
  const config = createPlayerKeybindSettings({
    playPause: 'p',
    seekForward: 'KeyD',
    toggleFullscreen: 'Enter',
  });
  assert.equal(config.bindings.playPause, 'KeyP');
  assert.equal(formatPlayerKey(config.bindings.seekForward), 'D');
  assert.equal(formatPlayerKey(config.bindings.toggleFullscreen), 'Enter');
  assert.equal(keyEventToPlayerKey({ code: 'KeyQ' }), 'KeyQ');
});

test('unknown future bindings survive normalization', () => {
  const config = normalizePlayerKeybinds({
    version: 1,
    bindings: { futureAction: 'KeyZ' },
  });
  assert.equal(config.bindings.futureAction, 'KeyZ');
  assert.equal(config.bindings.toggleMute, 'KeyM');
});

test('conflicts reject different commands while aliases remain valid', () => {
  const config = normalizePlayerKeybinds();
  assert.equal(getPlayerKeybindConflict('playPauseAlternate', 'Space', config), null);
  assert.equal(getPlayerKeybindConflict('toggleMute', 'KeyF', config)?.id, 'toggleFullscreen');
});

test('system-modified and editable-target shortcuts are ignored', () => {
  assert.equal(keyEventToPlayerKey({ code: 'KeyQ', metaKey: true }), '');
  assert.equal(keyEventToPlayerKey({ code: 'KeyQ', ctrlKey: true }), '');
  assert.equal(isPlayerShortcutEditableTarget({ tagName: 'INPUT' }), true);
  assert.equal(isPlayerShortcutEditableTarget({ tagName: 'DIV' }), false);
});
