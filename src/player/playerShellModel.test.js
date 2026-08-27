import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPlayerExitRequest,
  getPlayerRecoveryModel,
  getPlayerShellVisibility,
  PLAYER_NAVIGATION_SECTIONS,
} from './playerShellModel.js';

test('every supported Player sidebar destination creates an explicit exit request', () => {
  PLAYER_NAVIGATION_SECTIONS.forEach((destination, index) => {
    assert.deepEqual(createPlayerExitRequest(index + 1, destination), {
      id: index + 1,
      destination,
    });
  });
  assert.equal(createPlayerExitRequest(99, 'premium'), null);
});

test('Player recovery offers alternates only when they exist and never offers fullscreen', () => {
  assert.deepEqual(getPlayerRecoveryModel(), {
    primaryAction: 'retry',
    retryLabel: 'Retry',
    showFullscreen: false,
    footerMessage: 'Retry the stream or return to details.',
  });
  assert.deepEqual(getPlayerRecoveryModel({ hasAlternateSource: true }), {
    primaryAction: 'alternate',
    retryLabel: 'Try another source',
    showFullscreen: false,
    footerMessage: 'Choose another source or return to details.',
  });
  assert.equal(getPlayerRecoveryModel({ offline: true, hasAlternateSource: true }).primaryAction, 'retry');
});

test('windowed Player keeps navigation but never exposes the browsing TopBar', () => {
  assert.deepEqual(getPlayerShellVisibility(), {
    browsingTopBar: false,
    sidebar: true,
    compactPlayerHeader: true,
  });
  assert.deepEqual(getPlayerShellVisibility({ fullscreen: true }), {
    browsingTopBar: false,
    sidebar: false,
    compactPlayerHeader: true,
  });
});
