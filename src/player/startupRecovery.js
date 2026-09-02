const VOD_TYPES = new Set(['movie', 'series']);

export function createStartupRecoveryState(maxAttempts = 1) {
  return { attempts: 0, maxAttempts };
}

export function shouldRecoverVODStartup({ mediaType, realPlaybackStarted = false, mediaErrorCode = 0, state } = {}) {
  if (!VOD_TYPES.has(mediaType) || realPlaybackStarted) return false;
  if (![3, 4].includes(Number(mediaErrorCode))) return false;
  if (!state || state.attempts >= state.maxAttempts) return false;
  return true;
}

export function consumeStartupRecovery(state) {
  if (!state) return { attempts: 0, maxAttempts: 0 };
  return { ...state, attempts: state.attempts + 1 };
}
