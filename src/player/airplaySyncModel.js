const MAX_MEDIA_SECONDS = 24 * 60 * 60;

const finite = (value, fallback = 0) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};

export function normalizeRemotePlaybackStatus(status = {}, previous = {}) {
  const active = Boolean(status.active);
  const state = String(status.state || status.playerState || previous.state || (active ? 'paused' : 'disconnected')).toLowerCase();
  const currentTime = Math.max(0, Math.min(MAX_MEDIA_SECONDS, finite(status.currentTime, finite(previous.currentTime, 0))));
  const duration = Math.max(0, Math.min(MAX_MEDIA_SECONDS, finite(status.duration, finite(previous.duration, 0))));
  return {
    ...previous,
    ...status,
    active,
    state,
    paused: status.paused == null ? state !== 'playing' : Boolean(status.paused),
    currentTime,
    duration,
    volume: Math.max(0, Math.min(1, finite(status.volume, finite(previous.volume, 1)))),
    muted: status.muted == null ? Boolean(previous.muted) : Boolean(status.muted),
  };
}

export function beginRemoteSeek(sync = {}, target, now = Date.now()) {
  return {
    ...sync,
    seekSequence: (sync.seekSequence || 0) + 1,
    pendingSeek: { sequence: (sync.seekSequence || 0) + 1, target: Math.max(0, finite(target)), startedAt: now },
  };
}

export function reconcileRemotePosition(sync = {}, remoteTime, now = Date.now()) {
  const pending = sync.pendingSeek;
  const time = Math.max(0, finite(remoteTime));
  if (!pending) return { ...sync, accepted: true, currentTime: time };
  const closeEnough = Math.abs(time - pending.target) <= 1.5;
  // A receiver can keep reporting its pre-seek position for several status
  // ticks. Never accept that stale value just because a timeout elapsed: doing
  // so makes the timeline jump back after a successful user seek. Keep the
  // requested target authoritative until the receiver confirms it.
  if (!closeEnough) return { ...sync, accepted: false, currentTime: pending.target, seekTimedOut: now - pending.startedAt > 2500 };
  return { ...sync, accepted: true, currentTime: time, pendingSeek: null };
}

export function isRemoteSeekable(status = {}, mediaType = '') {
  if (mediaType === 'live' && !status.seekable) return false;
  return Number(status.duration) > 0 || Boolean(status.seekable);
}
