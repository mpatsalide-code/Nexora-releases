export function buildPlaybackStats({ mediaType, playbackEngine, video, rescueState = 'Idle', recoveryCount = 0, fallbackCount = 0, epgMatch = 'Missing', presentation = 'Local' } = {}) {
  const buffered = video?.buffered?.length ? Math.max(0, video.buffered.end(video.buffered.length - 1) - (video.currentTime || 0)) : null;
  return { playbackMethod: playbackEngine || 'HLS', mediaType: mediaType || 'Unknown', presentation, position: Number.isFinite(video?.currentTime) ? video.currentTime : null, resolution: video?.videoWidth && video?.videoHeight ? `${video.videoWidth}×${video.videoHeight}` : null, buffered, rescueState, recoveryCount: Number(recoveryCount) || 0, fallbackCount: Number(fallbackCount) || 0, epgMatch };
}
