import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyPlaybackHealth,
  firstValidDuration,
  getEpisodeProgressPercent,
  getEpisodeSeasonNumber,
  getMediaDuration,
  getImmediateControlFeedback,
  getPlayerControlAvailability,
  getPlayerDuration,
  getPlayerSeasonNumbers,
  getSeekTarget,
  getTimelinePointerTarget,
  shouldShowTerminalPlaybackError,
  shouldShowSeriesQueue,
  shouldHoldPlayerControls,
  TV_MODE_RELEASE_ENABLED,
} from './playerUiModel.js';

test('Series Player season numbers are unique and ordered', () => {
  assert.deepEqual(getPlayerSeasonNumbers([
    { seasonNumber: 2 },
    { seasonNumber: 1 },
    { seasonNumber: 2 },
    { seasonNumber: 3 },
    { seasonNumber: 0 },
  ]), [0, 1, 2, 3]);
  assert.equal(getEpisodeSeasonNumber({ seasonNumber: 0 }), 0);
});

test('Playback recovery suppresses terminal error UI until fallback paths finish', () => {
  assert.equal(shouldShowTerminalPlaybackError({ error: 'codec', recoveryInFlight: true }), false);
  assert.equal(shouldShowTerminalPlaybackError({ error: 'codec', seekRecoveryActive: true }), false);
  assert.equal(shouldShowTerminalPlaybackError({ error: 'codec', fallbackInProgress: true }), false);
  assert.equal(shouldShowTerminalPlaybackError({ error: 'codec', startupRecoveryActive: true }), false);
  assert.equal(shouldShowTerminalPlaybackError({ error: 'codec', recoveryInFlight: false }), true);
  assert.equal(shouldShowTerminalPlaybackError({ error: '', recoveryInFlight: false }), false);
});

test('late engine duration replaces an unavailable metadata duration', () => {
  assert.equal(getMediaDuration({ durationSeconds: 0 }, 5235), 5235);
});

test('stale zero-valued version metadata cannot overwrite a valid media duration', () => {
  const media = {
    durationSeconds: 5235,
    sourceItem: { durationSeconds: 0, metadata: { durationSeconds: 0 } },
  };
  assert.equal(getMediaDuration(media), 5235);
  assert.equal(firstValidDuration(0, undefined, Number.NaN, 2861), 2861);
});

test('forward and backward seek targets clamp to the real VOD range', () => {
  assert.equal(getSeekTarget(120, 60, 5235), 180);
  assert.equal(getSeekTarget(120, -60, 5235), 60);
  assert.equal(getSeekTarget(5, -10, 5235), 0);
  assert.equal(getSeekTarget(5228, 10, 5235), 5235);
});

test('timeline drag target is calculated from pointer position and commits one bounded time', () => {
  assert.deepEqual(getTimelinePointerTarget(350, 100, 500, 3600), {
    ratio: 0.5,
    percent: 50,
    time: 1800,
  });
  assert.equal(getTimelinePointerTarget(100, 100, 0, 3600), null);
});

test('a transcoded HLS window cannot replace the real full VOD duration', () => {
  assert.equal(getPlayerDuration({ isTranscoded: true, mediaDuration: 5235, engineDuration: 744 }), 5235);
  assert.equal(getPlayerDuration({ isTranscoded: false, mediaDuration: 5235, engineDuration: 5300 }), 5300);
  assert.equal(getPlayerDuration({ isLive: true, mediaDuration: 5235, engineDuration: 744 }), 0);
});

test('movie and live content never expose the Series queue', () => {
  assert.equal(shouldShowSeriesQueue('movie', 8), false);
  assert.equal(shouldShowSeriesQueue('live', 8), false);
  assert.equal(shouldShowSeriesQueue('series', 8), true);
  assert.equal(shouldShowSeriesQueue('series', 0), false);
});

test('content-type controls gate VOD seeking and unavailable tracks', () => {
  const movie = getPlayerControlAvailability({
    mediaType: 'movie',
    hasSubtitleSelection: true,
    hasAudioSelection: false,
    hasQualitySelection: true,
    canDownload: true,
  });
  assert.equal(movie.skip, true);
  assert.equal(movie.timeline, true);
  assert.equal(movie.subtitles, true);
  assert.equal(movie.audio, false);
  assert.equal(movie.quality, true);
  assert.equal(movie.download, true);

  const live = getPlayerControlAvailability({ mediaType: 'live' });
  assert.equal(live.skip, false);
  assert.equal(live.timeline, false);
  assert.equal(live.liveState, true);
  assert.equal(live.settings, false);
  assert.equal(live.download, false);
});

test('Player Settings has one display-mode owner and hides partial TV mode', () => {
  assert.equal(TV_MODE_RELEASE_ENABLED, false);
  assert.equal(getPlayerControlAvailability({ mediaType: 'series' }).tvMode, false);
  assert.equal(getPlayerControlAvailability({ mediaType: 'series' }).playbackSpeed, true);
});

test('control feedback is available immediately without waiting for media confirmation', () => {
  assert.equal(getImmediateControlFeedback('play-pause', { playing: true }), '⏸');
  assert.equal(getImmediateControlFeedback('skip', { direction: 'forward', seconds: 10 }), '▶▶ 10s');
  assert.equal(getImmediateControlFeedback('volume', { percent: 0.37 }), '🔊 37%');
});

test('open Player menus and keyboard focus hold fullscreen controls visible', () => {
  assert.equal(shouldHoldPlayerControls({ panelOpen: true }), true);
  assert.equal(shouldHoldPlayerControls({ keyboardFocusVisible: true }), true);
  assert.equal(shouldHoldPlayerControls(), false);
});

test('episode progress is real, bounded, and completed state is explicit', () => {
  assert.equal(getEpisodeProgressPercent({ durationSeconds: 1000, progressSeconds: 250 }), 25);
  assert.equal(getEpisodeProgressPercent({ completed: true }), 100);
  assert.equal(getEpisodeProgressPercent({ durationSeconds: 0, progressSeconds: 20 }), 0);
});

test('playback health distinguishes network playback from presented video', () => {
  assert.equal(classifyPlaybackHealth({ paused: false, readyState: 3 }).visualState, 'transport-no-decoded-frame');
  assert.equal(classifyPlaybackHealth({
    paused: false,
    readyState: 4,
    videoWidth: 1920,
    videoHeight: 1080,
    decodedFrames: 12,
  }).visualState, 'decoded-no-presented-frame');
});

test('playback health distinguishes a sampled black frame from visible video', () => {
  const black = classifyPlaybackHealth({
    paused: false,
    readyState: 4,
    videoWidth: 1920,
    videoHeight: 1080,
    decodedFrames: 20,
    presentedFrames: 1,
    audioDecodedBytes: 500,
    frameSample: { available: true, likelyBlack: true },
  });
  assert.equal(black.visualState, 'presented-likely-black');
  assert.equal(black.audioState, 'decoded');

  const visible = classifyPlaybackHealth({
    paused: false,
    readyState: 4,
    videoWidth: 1280,
    videoHeight: 720,
    decodedFrames: 20,
    presentedFrames: 1,
    frameSample: { available: true, likelyBlack: false },
  });
  assert.equal(visible.visualState, 'presented-visible-frame');
});
