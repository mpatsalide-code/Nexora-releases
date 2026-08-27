export const PLAYER_NAVIGATION_SECTIONS = Object.freeze([
  'home',
  'live',
  'movie',
  'series',
  'search',
  'favorites',
  'downloads',
  'settings',
]);

export function createPlayerExitRequest(id, destination) {
  if (!PLAYER_NAVIGATION_SECTIONS.includes(destination)) return null;
  return { id, destination };
}

export function getPlayerShellVisibility({ fullscreen = false } = {}) {
  return {
    browsingTopBar: false,
    sidebar: !fullscreen,
    compactPlayerHeader: true,
  };
}

export function getPlayerRecoveryModel({ offline = false, hasAlternateSource = false } = {}) {
  const primaryAction = offline || !hasAlternateSource ? 'retry' : 'alternate';
  return {
    primaryAction,
    retryLabel: primaryAction === 'alternate' ? 'Try another source' : 'Retry',
    showFullscreen: false,
    footerMessage: hasAlternateSource
      ? 'Choose another source or return to details.'
      : 'Retry the stream or return to details.',
  };
}
