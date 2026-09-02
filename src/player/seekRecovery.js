export const SEEK_RECOVERY_GRACE_MS = 5000;
export const MAX_SEEK_RECOVERY_ATTEMPTS = 2;
export const VOD_END_SAFETY_MARGIN_SECONDS = 1;

export function clampVODSeekTarget(target, duration, margin = VOD_END_SAFETY_MARGIN_SECONDS) {
  const numericTarget = Number(target);
  const numericDuration = Number(duration);
  if (!Number.isFinite(numericTarget)) return null;
  if (!Number.isFinite(numericDuration) || numericDuration <= 0) return Math.max(0, numericTarget);
  const safeEnd = Math.max(0, numericDuration - Math.max(0.25, Number(margin) || VOD_END_SAFETY_MARGIN_SECONDS));
  return Math.min(safeEnd, Math.max(0, numericTarget));
}

export function isNearVODEndTarget(target, duration, margin = VOD_END_SAFETY_MARGIN_SECONDS + 0.5) {
  const numericDuration = Number(duration);
  const numericTarget = Number(target);
  return Number.isFinite(numericDuration) && numericDuration > 0
    && Number.isFinite(numericTarget)
    && numericTarget >= Math.max(0, numericDuration - Math.max(0.25, Number(margin) || 1.5));
}

export function createSeekRecoveryState() {
  return { id: 0, target: null, until: 0, attempts: 0, recovering: false };
}

export function beginSeekRecovery(state, target, now = Date.now()) {
  return {
    id: Number(state?.id || 0) + 1,
    target: Number.isFinite(Number(target)) ? Number(target) : null,
    until: now + SEEK_RECOVERY_GRACE_MS,
    attempts: 0,
    recovering: false,
  };
}

export function consumeSeekRecovery(state, now = Date.now()) {
  if (!state || state.target === null || Number(state.attempts || 0) >= MAX_SEEK_RECOVERY_ATTEMPTS) return null;
  return { ...state, attempts: Number(state.attempts || 0) + 1, recovering: true, until: now + SEEK_RECOVERY_GRACE_MS };
}

export function completeSeekRecovery(state) {
  if (!state) return createSeekRecoveryState();
  return { ...state, target: null, until: 0, recovering: false };
}

export function shouldRecoverPostSeekFailure(state, { mediaType, realPlaybackStarted, details = {} } = {}, now = Date.now()) {
  if (!['movie', 'series'].includes(mediaType) || !realPlaybackStarted) return false;
  if (details?.terminal === true || details?.seekGraceExpired === true) return false;
  if (state?.target === null || getSeekGraceRemaining(state, now) <= 0) return false;
  return Number(state?.attempts || 0) < MAX_SEEK_RECOVERY_ATTEMPTS;
}

export function getSeekGraceRemaining(state, now = Date.now()) {
  return Math.max(0, Number(state?.until || 0) - now);
}

export function shouldDeferSeekFailure(state, now = Date.now(), details = {}) {
  return getSeekGraceRemaining(state, now) > 0
    && details?.terminal !== true
    && details?.seekGraceExpired !== true;
}
