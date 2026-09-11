export function firstValidDuration(...values) {
  for (const value of values.flat(Infinity)) {
    const duration = Number(value);
    if (Number.isFinite(duration) && duration > 0) return duration;
  }
  return 0;
}

export function getMediaDuration(media = {}, engineDuration = 0) {
  return firstValidDuration(
    engineDuration,
    media.durationSeconds,
    media.metadata?.durationSeconds,
    media.duration,
    media.sourceItem?.durationSeconds,
    media.sourceItem?.metadata?.durationSeconds,
    media.sourceItem?.duration,
  );
}

export function getSeekTarget(currentTime, deltaSeconds, duration) {
  const current = Number.isFinite(Number(currentTime)) ? Number(currentTime) : 0;
  const delta = Number.isFinite(Number(deltaSeconds)) ? Number(deltaSeconds) : 0;
  const maximum = firstValidDuration(duration);
  const target = Math.max(0, current + delta);
  return maximum > 0 ? Math.min(maximum, target) : target;
}

export function getTimelinePointerTarget(clientX, left, width, duration) {
  const timelineWidth = Number(width);
  const maximum = firstValidDuration(duration);
  if (!Number.isFinite(timelineWidth) || timelineWidth <= 0 || maximum <= 0) return null;
  const ratio = Math.min(1, Math.max(0, (Number(clientX) - Number(left || 0)) / timelineWidth));
  return { ratio, percent: ratio * 100, time: ratio * maximum };
}

export function getPlayerDuration({ isLive = false, isTranscoded = false, mediaDuration = 0, engineDuration = 0 } = {}) {
  if (isLive) return 0;
  const safeMediaDuration = Number(mediaDuration) > 0 ? Number(mediaDuration) : 0;
  const safeEngineDuration = Number(engineDuration) > 0 ? Number(engineDuration) : 0;
  // A local FFmpeg-HLS manifest initially describes only its generated window.
  // It must not replace an already-known provider duration for the full VOD.
  if (isTranscoded && safeMediaDuration) return safeMediaDuration;
  return safeEngineDuration || safeMediaDuration;
}

export function shouldShowSeriesQueue(mediaType, episodeCount) {
  return mediaType === 'series' && Number(episodeCount) > 0;
}

export function getEpisodeSeasonNumber(episode = {}) {
  const value = episode?.seasonNumber;
  if (value === 0 || value === '0') return 0;
  const season = Number(value);
  return Number.isFinite(season) ? season : 1;
}

export function getPlayerSeasonNumbers(episodes = []) {
  return Array.from(new Set(
    (Array.isArray(episodes) ? episodes : [])
      .map(getEpisodeSeasonNumber)
      .filter((season) => Number.isFinite(season) && season >= 0),
  )).sort((left, right) => left - right);
}

export function shouldShowTerminalPlaybackError({
  error = '',
  recoveryInFlight = false,
  seekRecoveryActive = false,
  startupRecoveryActive = false,
  fallbackInProgress = false,
} = {}) {
  return Boolean(error && !recoveryInFlight && !seekRecoveryActive && !startupRecoveryActive && !fallbackInProgress);
}

// TV mode is deliberately unavailable for this release. The previous UI
// exposed a partially implemented mode with larger controls and a few remote
// keys, but it did not provide reliable spatial focus navigation. Keeping the
// decision in the pure UI model makes Player and Settings agree on one source
// of truth without mutating a user's persisted preferences during startup.
export const TV_MODE_RELEASE_ENABLED = false;

export function getPlayerControlAvailability({
  mediaType = 'movie',
  hasSubtitleSelection = false,
  hasAudioSelection = false,
  hasQualitySelection = false,
  canDownload = false,
  canCast = true,
} = {}) {
  const isLive = mediaType === 'live';
  const showSettings = !isLive || Boolean(hasQualitySelection);

  return {
    playPause: true,
    seek: !isLive,
    skip: !isLive,
    timeline: !isLive,
    liveState: isLive,
    volume: true,
    subtitles: Boolean(hasSubtitleSelection),
    audio: Boolean(hasAudioSelection),
    quality: Boolean(hasQualitySelection),
    settings: showSettings,
    playbackSpeed: !isLive,
    cast: Boolean(canCast),
    download: !isLive && Boolean(canDownload),
    fullscreen: true,
    tvMode: TV_MODE_RELEASE_ENABLED,
  };
}

export function shouldHoldPlayerControls({ panelOpen = false, keyboardFocusVisible = false } = {}) {
  return Boolean(panelOpen || keyboardFocusVisible);
}

export function getImmediateControlFeedback(kind, payload = {}) {
  if (kind === 'play-pause') return payload.playing ? '⏸' : '▶';
  if (kind === 'volume') {
    if (payload.muted) return '🔇 Muted';
    return `🔊 ${Math.round((Number(payload.percent) || 0) * 100)}%`;
  }
  if (kind === 'skip') {
    const forward = payload.direction === 'forward';
    return `${forward ? '▶▶' : '◀◀'} ${Math.round(Number(payload.seconds) || 10)}s`;
  }
  return '';
}

export function getEpisodeProgressPercent(episode = {}) {
  if (episode.completed === true || episode.watched === true) return 100;
  const duration = firstValidDuration(episode.durationSeconds, episode.duration, episode.metadata?.durationSeconds);
  const progress = Number(
    episode.progressSeconds
    || episode.resumeTime
    || episode.watchProgress?.progressSeconds
    || episode.metadata?.progressSeconds
    || 0,
  );
  if (!duration || !Number.isFinite(progress) || progress <= 0) return 0;
  return Math.min(100, Math.max(0, (progress / duration) * 100));
}

export function classifyPlaybackHealth({
  paused = true,
  ended = false,
  readyState = 0,
  videoWidth = 0,
  videoHeight = 0,
  decodedFrames = null,
  presentedFrames = 0,
  audioDecodedBytes = null,
  frameSample = null,
} = {}) {
  const transportPlaying = !paused && !ended && Number(readyState) >= 2;
  const hasDimensions = Number(videoWidth) > 0 && Number(videoHeight) > 0;
  const framesDecoded = Number(decodedFrames) > 0;
  const framePresented = Number(presentedFrames) > 0;
  const likelyBlackFrame = frameSample?.available === true && frameSample?.likelyBlack === true;

  let visualState = 'transport-not-playing';
  if (transportPlaying && !hasDimensions && !framesDecoded) visualState = 'transport-no-decoded-frame';
  else if (transportPlaying && (hasDimensions || framesDecoded) && !framePresented) visualState = 'decoded-no-presented-frame';
  else if (framePresented && likelyBlackFrame) visualState = 'presented-likely-black';
  else if (framePresented && frameSample?.available === true) visualState = 'presented-visible-frame';
  else if (framePresented) visualState = 'presented-frame-unsampled';

  return {
    transportPlaying,
    hasDimensions,
    framesDecoded,
    framePresented,
    likelyBlackFrame,
    visualState,
    audioState: audioDecodedBytes == null
      ? 'unknown'
      : Number(audioDecodedBytes) > 0 ? 'decoded' : 'no-decoded-audio',
  };
}
