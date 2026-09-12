import Hls from 'hls.js';
import {
  Captions,
  CheckCircle2,
  ChevronLeft,
  Cast,
  Download,
  Expand,
  PictureInPicture2,
  Gauge,
  Info,
  Languages,
  MoreVertical,
  Pause,
  Play,
  Plus,
  RotateCw,
  Settings as SettingsIcon,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Tv,
  X,
} from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PremiumUpgradeModal from '../components/PremiumUpgradeModal.jsx';
import { usePlayerControls } from '../hooks/usePlayerControls.js';
import {
  classifyPlaybackHealth,
  getEpisodeProgressPercent,
  getEpisodeSeasonNumber,
  getImmediateControlFeedback,
  getMediaDuration,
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
import {
  getPlayerKeybindAction,
  isPlayerShortcutEditableTarget,
  normalizePlayerKeybinds,
} from './playerKeybinds.js';
import {
  PLAYER_CONTROLS_HIDE_DELAY_MS,
  shouldAutoHidePlayerChrome,
} from './playerChromeModel.js';
import { createLatestSeekIntent } from './transcodeSeekIntent.js';
import { beginRemoteSeek, normalizeRemotePlaybackStatus, reconcileRemotePosition } from './airplaySyncModel.js';
import { getProxyUrl } from '../services/playlistService.js';
import { checkConnectivityNow, getIsOnline } from '../services/networkStatus.js';
import { proxifyAssetUrl } from '../services/proxyClient.js';
import {
  getLiveChannelIdentity,
  getMediaLanguageCode,
  getMediaLanguageLabel,
  getMediaVersionEpisodes,
  getMediaVersionSelectionKey,
  getProviderMediaVersions,
} from '../services/seriesService.js';
import { fetchXtreamEpg } from '../services/xtreamService.js';
import { formatEpgTimeRange, getMediaEpgWindow } from '../services/epgService.js';
import { createPlaybackGenerationGuard } from './playbackGeneration.js';
import { beginSeekRecovery, clampVODSeekTarget, completeSeekRecovery, consumeSeekRecovery, createSeekRecoveryState, getSeekGraceRemaining, isNearVODEndTarget, shouldDeferSeekFailure, shouldRecoverPostSeekFailure } from './seekRecovery.js';
import { StreamRescueCoordinator } from './streamRescue.js';
import { createPipRequestGate, isPipSupported } from './pipModel.js';
import { getNextLiveChannel, getPreviousLiveChannel, toggleLastLiveChannel, updateLiveHistory } from './channelSurfing.js';
import { fetchXtreamSeriesEpisodes } from '../services/xtreamService.js';
import { getHistoryKey, hasActiveNexoraPlusPackage } from '../services/userDataService.js';
import { isDevPremiumBypassEnabled } from '../services/isDevPremiumBypass.js';
import { scheduleDownload } from '../services/downloadManager.js';
import { getDownloadSourceId } from '../pages/downloadSourceModel.js';
import { chooseSubtitleTrack } from '../services/subtitlePreferences.js';
import { buildPlaybackStats } from '../services/statsForNerds.js';
import { observeProviderOperation, PLAYBACK_HEALTH_EVENTS, recordPlaybackHealthEvent } from '../services/providerHealth.js';
import { redactDiagnosticValue } from '../services/diagnosticRedaction.js';
import { PlayerStateCard } from './PlayerShellState.jsx';
import { runPlayerExitContract, waitForCleanupAcknowledgement } from './playerExitContract.js';
import { getPlayerRecoveryModel } from './playerShellModel.js';
import { consumeStartupRecovery, createStartupRecoveryState, shouldRecoverVODStartup } from './startupRecovery.js';
import { episodesRepresentSameItem, getSeriesHydrationTarget, mergeSeriesEpisodes } from './seriesNavigationContext.js';

const STREAM_PROBE_CACHE_LIMIT = 80;
const UI_LONG_TASK_REPORT_INTERVAL_MS = 15000;
const PLAYER_DIAGNOSTICS_ENABLED = import.meta.env.DEV;
const streamProbeCache = new Map();
let dashjsPromise;
let mpegtsPromise;

function loadDashjs() {
  dashjsPromise ||= import('dashjs').then((module) => module.default || module);
  return dashjsPromise;
}

function loadMpegts() {
  mpegtsPromise ||= import('mpegts.js').then((module) => module.default || module);
  return mpegtsPromise;
}

// macOS gets native AirPlay (built into WebKit/Chromium, no device list needed);
// every other platform keeps the existing Chromecast (mDNS) implementation.
// window.nexora.platform is process.platform from the main process (exposed
// synchronously via preload); navigator.platform is a best-effort fallback for
// the rare case the bridge isn't available yet.
function getIsMacPlatform() {
  if (typeof window !== 'undefined' && window.nexora?.platform) {
    return window.nexora.platform === 'darwin';
  }
  return typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || '');
}

function getPerfNow() {
  return typeof globalThis.performance !== 'undefined' && typeof globalThis.performance.now === 'function'
    ? globalThis.performance.now()
    : Date.now();
}

function getCachedStreamProbe(cacheKey) {
  if (!cacheKey || !streamProbeCache.has(cacheKey)) return null;
  const value = streamProbeCache.get(cacheKey);
  streamProbeCache.delete(cacheKey);
  streamProbeCache.set(cacheKey, value);
  return value;
}

function setCachedStreamProbe(cacheKey, probe) {
  if (!cacheKey || !probe || !Object.keys(probe).length) return;
  streamProbeCache.set(cacheKey, probe);
  while (streamProbeCache.size > STREAM_PROBE_CACHE_LIMIT) {
    streamProbeCache.delete(streamProbeCache.keys().next().value);
  }
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '00:00';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

// Provider category labels sometimes pack a language code against the rest of
// the name with no separating space (e.g. "ES| NETFLIX"). Insert one so the
// player subtitle line reads cleanly without altering the underlying data.
function formatPlayerSubtitle(value) {
  const text = String(value || '').trim();
  if (!text) return text;
  return text.replace(/^([A-Za-z]{2,3})\|\s*/, '$1 | ');
}

function formatDurationLong(seconds) {
  const totalSeconds = Number(seconds);
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return 'Unknown';
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.round((totalSeconds % 3600) / 60);
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  return `${Math.max(1, minutes)}m`;
}

function episodeSort(a, b) {
  return (
    getEpisodeSeasonNumber(a) - getEpisodeSeasonNumber(b) ||
    (a.episodeNumber || 1) - (b.episodeNumber || 1) ||
    a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
  );
}

function getArtwork(item) {
  return item?.customCoverUrl || item?.coverUrl || item?.posterUrl || item?.logoUrl || item?.imageUrl || item?.thumbnailUrl || '';
}

function isLocalPlaybackUrl(url = '') {
  return /^file:/i.test(String(url || ''));
}

function getMediaStreamUrl(media) {
  return String(media?.streamUrl || media?.url || media?.metadata?.streamUrl || '').trim();
}

function getMediaExtension(media, url = '') {
  const metadata = media?.metadata || {};
  const rawExtension = (
    metadata.extension ||
    metadata.container_extension ||
    metadata.containerExtension ||
    media?.extension ||
    ''
  );
  if (rawExtension) return String(rawExtension).replace(/^\./, '').toLowerCase();

  try {
    const pathname = new URL(url).pathname;
    return (pathname.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
  } catch {
    return (String(url || '').split(/[?#]/)[0].match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
  }
}

function isAdvancedPlayerContainer(extension = '') {
  return ['mkv', 'avi'].includes(String(extension || '').toLowerCase());
}

function getVideoErrorCode(error) {
  return Number(error?.code || error?.mediaError?.code || 0) || 0;
}

function getMediaErrorName(code = 0) {
  switch (Number(code)) {
    case 1: return 'MEDIA_ERR_ABORTED';
    case 2: return 'MEDIA_ERR_NETWORK';
    case 3: return 'MEDIA_ERR_DECODE';
    case 4: return 'MEDIA_ERR_SRC_NOT_SUPPORTED';
    default: return 'UNKNOWN_MEDIA_ERROR';
  }
}

function getVideoErrorDiagnostics(error) {
  const code = getVideoErrorCode(error);
  return {
    code,
    name: getMediaErrorName(code),
    message: error?.message || '',
  };
}

function getRedactedHeaders(headers = {}) {
  return redactDiagnosticValue(headers);
}

function getHlsErrorDiagnostics(data = {}) {
  const networkDetails = data.networkDetails || {};
  return {
    type: data.type || '',
    details: data.details || '',
    fatal: data.fatal === true,
    url: data.url || data.context?.url || '',
    responseCode: data.response?.code || networkDetails.status || '',
    responseText: data.response?.text || networkDetails.statusText || '',
    responseUrl: networkDetails.responseURL || '',
  };
}

function logDebugObject(level, label, payload) {
  const logger = level === 'error' ? console.error : level === 'warn' ? console.warn : console.info;
  const safePayload = redactDiagnosticValue(payload);
  logger(label, safePayload);
  try {
    logger(`${label}_JSON`, JSON.stringify(safePayload));
  } catch {
    logger(`${label}_JSON`, 'unserializable');
  }
}

function compactLiveIdentity(identity = {}) {
  return {
    displayName: identity.displayName || '',
    streamId: identity.streamId || '',
    category: identity.category || '',
    tvgId: identity.tvgId || '',
    key: identity.sourceKey || identity.id || '',
  };
}

function logEngineSwitch(reason, details = {}) {
  console.info('NEXORA_ENGINE_SWITCH', {
    reason,
    mediaType: details.mediaType || 'unknown',
    title: details.title || 'Nexora',
    from: details.from || 'none',
    to: details.to || 'none',
    mode: details.mode || 'auto',
    streamId: details.streamId || '',
  });
}

const LIVE_HLS_SYNC_CONFIG = {
  liveSyncDurationCount: 3,
  liveMaxLatencyDurationCount: 6,
  maxBufferLength: 24,
  maxMaxBufferLength: 36,
  maxBufferSize: 80 * 1000 * 1000,
  backBufferLength: 18,
  maxLiveSyncPlaybackRate: 1.03,
  softLatencyDriftSeconds: 8,
  hardLatencyDriftSeconds: 16,
  mpegTsMaxLatencySeconds: 10,
  mpegTsMinBufferForChaseSeconds: 3,
  seekBehindLiveEdgeSeconds: 3,
  correctionCooldownMs: 6000,
  abrEwmaDefaultEstimate: 2_000_000,
  startLevel: -1,
  liveStallRecoveryDelayMs: 4500,
};

// getBufferedAhead removed — unused helper (seek/buffer calculations use other helpers)

function getBufferedRangeInfo(video) {
  if (!video?.buffered?.length) {
    return {
      bufferLength: 0,
      bufferStart: 0,
      bufferEnd: 0,
      rangeCount: 0,
    };
  }

  const currentTime = video.currentTime || 0;
  let nearestStart = 0;
  let nearestEnd = 0;
  let furthestEnd = 0;

  for (let index = 0; index < video.buffered.length; index += 1) {
    try {
      const start = video.buffered.start(index);
      const end = video.buffered.end(index);
      furthestEnd = Math.max(furthestEnd, end);
      if (currentTime >= start && currentTime <= end) {
        nearestStart = start;
        nearestEnd = end;
      }
    } catch {
      // Ignore transient TimeRanges errors while live buffers rotate.
    }
  }

  const bufferEnd = nearestEnd || furthestEnd;
  return {
    bufferLength: Math.max(0, bufferEnd - currentTime),
    bufferStart: nearestStart,
    bufferEnd,
    rangeCount: video.buffered.length,
  };
}

function getLivePlaybackMetrics(video, hlsPlayer = null) {
  const ranges = getBufferedRangeInfo(video);
  const currentTime = video?.currentTime || 0;
  const hlsLiveEdge = Number(hlsPlayer?.liveSyncPosition || 0);
  const hlsLatency = Number(hlsPlayer?.latency || 0);
  const hlsTargetLatency = Number(hlsPlayer?.targetLatency || 0);
  const liveEdge = hlsLiveEdge > 0 ? hlsLiveEdge : ranges.bufferEnd;
  const liveEdgeLatency = liveEdge > 0 ? Math.max(0, liveEdge - currentTime) : null;
  const latencyDrift = hlsLatency > 0 && hlsTargetLatency > 0
    ? Math.max(0, hlsLatency - hlsTargetLatency)
    : liveEdgeLatency;
  return {
    currentTime,
    bufferLength: ranges.bufferLength,
    bufferStart: ranges.bufferStart,
    bufferEnd: ranges.bufferEnd,
    bufferRangeCount: ranges.rangeCount,
    liveEdge,
    liveEdgeDetected: liveEdge > 0,
    liveEdgeLatency,
    hlsLatency: hlsLatency || null,
    hlsTargetLatency: hlsTargetLatency || null,
    latencyDrift,
  };
}

function getVideoQualityMetrics(video) {
  if (!video || typeof video.getVideoPlaybackQuality !== 'function') {
    return {
      decodedFrames: null,
      droppedFrames: null,
      corruptedFrames: null,
      droppedFrameRatio: null,
    };
  }

  try {
    const quality = video.getVideoPlaybackQuality();
    const decodedFrames = Number(quality.totalVideoFrames || 0);
    const droppedFrames = Number(quality.droppedVideoFrames || 0);
    const corruptedFrames = Number(quality.corruptedVideoFrames || 0);
    return {
      decodedFrames,
      droppedFrames,
      corruptedFrames,
      droppedFrameRatio: decodedFrames > 0 ? Number((droppedFrames / decodedFrames).toFixed(4)) : 0,
    };
  } catch {
    return {
      decodedFrames: null,
      droppedFrames: null,
      corruptedFrames: null,
      droppedFrameRatio: null,
    };
  }
}

function sampleVideoFrameAppearance(video) {
  if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return { available: false, reason: 'no-video-dimensions' };
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 18;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return { available: false, reason: 'canvas-context-unavailable' };
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let luminanceTotal = 0;
    let luminanceSquaredTotal = 0;
    let darkPixels = 0;
    const pixelCount = pixels.length / 4;
    for (let index = 0; index < pixels.length; index += 4) {
      const luminance = (pixels[index] * 0.2126) + (pixels[index + 1] * 0.7152) + (pixels[index + 2] * 0.0722);
      luminanceTotal += luminance;
      luminanceSquaredTotal += luminance * luminance;
      if (luminance < 12) darkPixels += 1;
    }
    const meanLuminance = luminanceTotal / pixelCount;
    const variance = Math.max(0, (luminanceSquaredTotal / pixelCount) - (meanLuminance * meanLuminance));
    const darkPixelRatio = darkPixels / pixelCount;
    return {
      available: true,
      meanLuminance: Number(meanLuminance.toFixed(2)),
      variance: Number(variance.toFixed(2)),
      darkPixelRatio: Number(darkPixelRatio.toFixed(4)),
      likelyBlack: meanLuminance < 8 && variance < 18 && darkPixelRatio > 0.97,
    };
  } catch (error) {
    return {
      available: false,
      reason: error?.name === 'SecurityError' ? 'cross-origin-frame' : 'frame-sample-failed',
    };
  }
}

function getLiveCurrentTimeBehavior(previousTime, currentTime) {
  if (!Number.isFinite(previousTime) || previousTime <= 0) return 'initial';
  if (currentTime + 2 < previousTime) return 'jumped-back';
  if (currentTime > previousTime + 0.25) return 'advancing';
  return 'stalled';
}

function getLiveCatchupStatus(media) {
  const metadata = media?.metadata || {};
  const title = String(media?.title || metadata.rawTitle || '').toLowerCase();
  const status = String(metadata.liveStatus || '').toLowerCase();
  const archiveFlag = metadata.item?.tv_archive || metadata.tv_archive || metadata.hasCatchup;
  const streamUrl = getMediaStreamUrl(media);
  if (
    status.includes('catch') ||
    archiveFlag ||
    /(?:◉|\brec\b|catch[-\s]?up|archive|replay|timeshift|dvr)/i.test(title) ||
    isCatchupLiveUrl(streamUrl)
  ) {
    return 'catch-up';
  }
  return 'live';
}

function isProxiedPlaybackUrl(url = '') {
  return /^https?:\/\/(?:127\.0\.0\.1|localhost):\d+\/proxy\?/i.test(String(url || ''));
}

function mustUseProxy(media) {
  return media?.type === 'movie' || media?.type === 'series';
}

function decodeUrlForDetection(url = '') {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
}

function isCatchupLiveUrl(url = '') {
  const decodedUrl = decodeUrlForDetection(url);
  return /(?:catch[-_\s]?up|archive|replay|timeshift|dvr|rec|vod)(?:$|[?#&/])/i.test(decodedUrl);
}

function isHlsUrl(url = '') {
  const decodedUrl = decodeUrlForDetection(url);
  return /\.m3u8(?:$|[?#&])/i.test(decodedUrl)
    || /(?:^|[?&])output=m3u8(?:$|&)/i.test(decodedUrl)
    || /(?:^|[?&])kind=manifest(?:$|&)/i.test(decodedUrl);
}

function isDashUrl(url = '') {
  return /\.mpd(?:$|[?#&])/i.test(decodeUrlForDetection(url));
}

function isMpegTsUrl(url = '') {
  const decodedUrl = decodeUrlForDetection(url);
  return /\.(?:ts|mpegts|m2ts|flv)(?:$|[?#&])/i.test(decodedUrl) || /\/live\/[^?#]+(?:$|[?#&])/i.test(decodedUrl);
}

// Chromecast's DefaultMediaReceiver guesses contentType from the URL's file
// extension (via the `mime` package) when none is supplied. Our stream URL is
// always wrapped as .../proxy?url=<encoded-real-url>, so the real extension
// is hidden inside a query parameter and that guess always misses, silently
// defaulting to video/mp4 — which is why casting an HLS/live stream shows the
// device connecting but never actually plays. Passing the real contentType
// explicitly (derived from the original, unwrapped stream URL) sidesteps the
// guess entirely.
function getCastContentType(media, url = '') {
  if (isDashUrl(url)) return 'application/dash+xml';
  if (isMpegTsUrl(url)) return 'video/mp2t';
  const extension = getMediaExtension(media, url);
  if (extension === 'mp4' || extension === 'm4v') return 'video/mp4';
  if (extension === 'webm') return 'video/webm';
  if (extension === 'mkv') return 'video/x-matroska';
  // IPTV playlists overwhelmingly serve HLS even without a literal .m3u8
  // suffix (e.g. live channel URLs), so default here rather than to mp4.
  return 'application/vnd.apple.mpegurl';
}

function getPlaybackSources(media) {
  const originalUrl = getMediaStreamUrl(media);
  if (!originalUrl) return [];
  return [originalUrl];
}

function buildSeriesVersionFetchTarget(series, version) {
  const source = version?.metadata?.xtreamType === 'series' ? version : series;
  return {
    ...source,
    title: series?.title || source?.title,
    seriesTitle: series?.seriesTitle || series?.title || source?.seriesTitle || source?.title,
    seriesId: series?.id || source?.seriesId,
    logoUrl: getArtwork(series) || getArtwork(source),
    coverUrl: series?.coverUrl || source?.coverUrl || getArtwork(series) || getArtwork(source),
    posterUrl: series?.posterUrl || source?.posterUrl || getArtwork(series) || getArtwork(source),
    metadata: source?.metadata || series?.metadata || {},
  };
}

// Continue Watching stores the selected episode, not the bounded Series
// object that the Series details page already has.  Turn that episode record
// into the smallest safe Xtream Series target before hydration.  In
// particular, an episode's xtreamId is its episode id; the parent id is the
// providerSeriesId.
function canFetchSeriesVersion(series, version) {
  const source = version?.metadata?.xtreamType === 'series' ? version : series;
  return source?.metadata?.xtreamType === 'series';
}

function findMatchingVersionEpisode(episodes, media) {
  const seasonNumber = Number(media.seasonNumber || 1) || 1;
  const episodeNumber = Number(media.episodeNumber || 1) || 1;
  const currentTitle = String(media.episodeTitle || media.title || '').trim().toLowerCase();

  return episodes.find((episode) => (
    Number(episode.seasonNumber || 1) === seasonNumber &&
    Number(episode.episodeNumber || 1) === episodeNumber
  )) || episodes.find((episode) => (
    currentTitle &&
    String(episode.episodeTitle || episode.title || '').trim().toLowerCase() === currentTitle
  )) || null;
}

function getStreamHeaders(media) {
  const metadata = media?.metadata || {};
  const configuredHeaders = media?.headers || metadata.headers || {};
  const headers = { ...configuredHeaders };
  const authorization = media?.authorization || metadata.authorization || metadata.authToken || metadata.token || '';
  const referer = media?.referer || media?.referrer || metadata.referer || metadata.referrer || '';
  const origin = media?.origin || metadata.origin || '';
  const userAgent = media?.userAgent || metadata.userAgent || '';

  if (authorization && !headers.Authorization) {
    headers.Authorization = /^Bearer\s/i.test(authorization) ? authorization : `Bearer ${authorization}`;
  }
  if (referer && !headers.Referer) headers.Referer = referer;
  if (origin && !headers.Origin) headers.Origin = origin;
  if (userAgent && !headers['User-Agent']) headers['User-Agent'] = userAgent;

  return Object.fromEntries(
    Object.entries(headers).filter(([, headerValue]) => typeof headerValue === 'string' && headerValue.trim()),
  );
}

function formatDownloadBytes(value) {
  const bytes = Number(value || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return 'unavailable';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit += 1; }
  return `${size >= 10 || unit === 0 ? size.toFixed(0) : size.toFixed(1)} ${units[unit]}`;
}

function getSafeMediaStreamId(media) {
  return String(
    media?.sourceItem?.metadata?.xtreamId ||
    media?.sourceItem?.metadata?.stream_id ||
    media?.sourceItem?.streamId ||
    media?.sourceItem?.stream_id ||
    media?.metadata?.xtreamId ||
    media?.metadata?.stream_id ||
    media?.streamId ||
    media?.stream_id ||
    media?.id ||
    '',
  ).trim();
}

function getHeaderValue(headers = {}, ...names) {
  for (const name of names) {
    const exact = headers[name];
    if (exact) return String(exact);
    const entry = Object.entries(headers).find(([headerName]) => headerName.toLowerCase() === name.toLowerCase());
    if (entry?.[1]) return String(entry[1]);
  }
  return '';
}

function getEpisodeTitle(episode) {
  return episode?.episodeTitle || episode?.title || 'Untitled episode';
}

function getEpisodeLabel(episode) {
  return `S${String(episode?.seasonNumber || 1).padStart(2, '0')}E${String(episode?.episodeNumber || 1).padStart(2, '0')}`;
}

function getDownloadTitle(media) {
  if (media?.type === 'series') {
    const seriesTitle = media.seriesTitle || media.metadata?.seriesTitle || media.title || 'Episode';
    const episodeLabel = getEpisodeLabel(media);
    const episodeTitle = media.episodeTitle && media.episodeTitle !== media.title ? ` - ${media.episodeTitle}` : '';
    return `${seriesTitle} ${episodeLabel}${episodeTitle}`;
  }
  return media?.title || 'Nexora media';
}

const NEXORA_PLAYER_MISSING_MESSAGE = 'Nexora Player is not included in this build.';
const EMPTY_AUDIO_SELECTIONS = {};

const PlayerOverlayPanel = memo(function PlayerOverlayPanel({ title, eyebrow = 'Player', className = '', children, onClose, ...panelProps }) {
  return (
    <section className={`player-menu-popover player-overlay-panel ${className}`} role="dialog" aria-label={`${title} panel`} {...panelProps}>
      <header>
        <div>
          <small>{eyebrow}</small>
          <strong>{title}</strong>
        </div>
        <button type="button" className="panel-close-button" onClick={onClose} aria-label="Close player panel" data-player-panel-autofocus>
          <X size={18} />
        </button>
      </header>
      {children}
    </section>
  );
});

async function readCurrentSettings() {
  if (window.nexora?.cacheGet) {
    const cache = await window.nexora.cacheGet();
    return cache?.settings || {};
  }

  try {
    return JSON.parse(localStorage.getItem('nexora:user-data') || '{}')?.settings || {};
  } catch {
    return {};
  }
}

function getProviderJsonErrorMessage(bodyPreview = '') {
  if (!bodyPreview) return '';
  try {
    const payload = JSON.parse(String(bodyPreview));
    const code = String(payload.error || payload.code || payload.status || '').trim();
    const message = String(payload.message || payload.error_description || payload.detail || '').trim();
    if (code && message) return `The provider rejected this request (${code}): ${message}.`;
    if (message) return `The provider rejected this request: ${message}.`;
    if (code) return `The provider rejected this request (${code}).`;
  } catch {
    // Non-video text responses are still handled by the caller.
  }
  return '';
}

function getSafePlaybackErrorMessage(value = '', details = {}, hasAlternateSource = true) {
  const bodyPreview = details?.bodyPreview || '';
  const contentType = String(details?.contentType || '').toLowerCase();
  const text = String(value || '').toLowerCase();
  if (text === 'offline_no_connection') {
    return 'No internet connection. Check your Wi-Fi or network settings and try again.';
  }
  const providerJsonMessage = getProviderJsonErrorMessage(bodyPreview);
  if (providerJsonMessage) return providerJsonMessage;

  if (text.includes('advanced player is not included') || text.includes('mpv player is not included') || text.includes('nexora player is not included')) return NEXORA_PLAYER_MISSING_MESSAGE;
  if (text.includes('requires nexora advanced player') || text.includes('unsupported browser codec')) {
    return 'This stream needs Nexora Player compatibility support.';
  }
  if (text.includes('mpv') || text.includes('vlc') || text.includes('enoent') || text.includes('spawn') || text.includes('/applications/') || text.includes('/usr/')) {
    return NEXORA_PLAYER_MISSING_MESSAGE;
  }
  if (text.includes('403') || text.includes('forbidden')) return 'This provider blocked the stream for the current account.';
  if (text.includes('401') || text.includes('unauthorized') || text.includes('ip_ban')) return 'The provider rejected this request. Check account access, IP authorization, or provider limits.';
  if (text.includes('404') || text.includes('not found')) return 'This provider listed the item, but the stream is no longer available.';
  const isHlsBody = String(bodyPreview).trimStart().startsWith('#EXTM3U');
  if (text.includes('non-video response') || contentType.includes('json') || (contentType.startsWith('text/') && !isHlsBody)) {
    return 'The provider returned a non-video response instead of media. Check account access, IP authorization, or provider limits.';
  }
  if (text.includes('timeout') || text.includes('network')) {
    return hasAlternateSource
      ? 'The provider did not respond quickly enough. Try again or choose another stream.'
      : 'The provider did not respond quickly enough. Retry the stream or return to details.';
  }
  if (text.includes('codec') || text.includes('decode')) return 'This stream uses a codec Chromium cannot decode in the in-app player.';
  return hasAlternateSource
    ? 'This stream could not be played. Try another source.'
    : 'This stream could not be played. Retry the stream or return to details.';
}

function EpisodeArtwork({ episode, fallbackArtwork = '' }) {
  const [imageSrc, setImageSrc] = useState('');
  const artwork = getArtwork(episode) || fallbackArtwork;

  useEffect(() => {
    let cancelled = false;
    setImageSrc('');
    proxifyAssetUrl(artwork)
      .then((nextUrl) => {
        if (!cancelled) setImageSrc(nextUrl);
      })
      .catch(() => {
        if (!cancelled) setImageSrc(artwork || '');
      });

    return () => {
      cancelled = true;
    };
  }, [artwork]);

  return imageSrc ? <img src={imageSrc} alt="" onError={() => setImageSrc('')} /> : <span>{getEpisodeLabel(episode)}</span>;
}

// Split out from PlayerControlsPanel (and separately memoized) so opening/
// closing the menu only re-renders this small subtree. It used to hold its
// `open` state inside PlayerControlsPanel itself, which also owns the
// scrubber/volume painting driven by usePlayerControls' currentTime ticks —
// every tick re-rendered the whole ~600-line controls panel, including this
// menu, which is what made it feel slow to open mid-playback.
const PlayerOverflowMenu = memo(function PlayerOverflowMenu({
  downloadStatus,
  onOpenPanel,
  onOpenCast,
  onDownloadMedia,
  onRevealControls,
  hasAudioSelection = false,
  canDownloadMedia = false,
  isMacPlatform = false,
  closeSignal = 0,
}) {
  const [open, setOpen] = useState(false);
  const lastCloseSignalRef = useRef(closeSignal);
  const wrapRef = useRef(null);
  const toggleRef = useRef(null);

  useEffect(() => {
    if (lastCloseSignalRef.current === closeSignal) return;
    lastCloseSignalRef.current = closeSignal;
    setOpen(false);
  }, [closeSignal]);

  useEffect(() => {
    if (!open) return undefined;
    const closeMenu = (restoreFocus = false) => {
      setOpen(false);
      onRevealControls?.();
      if (restoreFocus) window.requestAnimationFrame(() => toggleRef.current?.focus?.({ preventScroll: true }));
    };
    const handleKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    };
    const handlePointerDown = (event) => {
      if (!wrapRef.current?.contains(event.target)) closeMenu(false);
    };
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, [onRevealControls, open]);

  function handleAction(action) {
    setOpen(false);
    if (action === 'download') {
      onDownloadMedia?.();
      return;
    }
    if (action === 'cast') {
      onOpenCast?.(toggleRef.current);
      return;
    }
    onOpenPanel?.(action, toggleRef.current);
  }

  return (
    <div className="player-overflow-wrap" ref={wrapRef}>
      <button
        ref={toggleRef}
        type="button"
        className={`player-icon-button more-options-toggle${open ? ' active' : ''}`}
        onClick={() => {
          setOpen((current) => !current);
          onRevealControls?.(true);
        }}
        aria-label="More player options"
        aria-expanded={open}
      >
        <MoreVertical size={21} />
      </button>
      {open ? (
        <div className="player-overflow-menu" role="menu">
          <button type="button" role="menuitem" onClick={() => handleAction('cast')}>
            <Cast size={16} />
            <span>
              <strong>{isMacPlatform ? 'AirPlay' : 'Cast to TV'}</strong>
              <small>Play on another screen</small>
            </span>
          </button>
          {hasAudioSelection ? (
            <button type="button" role="menuitem" onClick={() => handleAction('audio')}>
              <Languages size={16} />
              <span>
                <strong>Audio</strong>
                <small>Track and language</small>
              </span>
            </button>
          ) : null}
          {canDownloadMedia ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => handleAction('download')}
              disabled={downloadStatus.startsWith('Downloading')}
            >
              <Download size={16} />
              <span>
                <strong>Download</strong>
                <small>Save for offline</small>
              </span>
            </button>
          ) : null}
          <button type="button" role="menuitem" onClick={() => handleAction('info')}>
            <Info size={16} />
            <span>
              <strong>Stream Details</strong>
              <small>Quality, tracks, and version</small>
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
});

const PlayerControlsPanel = memo(function PlayerControlsPanel({
  videoRef,
  mediaDuration = 0,
  isLive = false,
  bufferedEnd = 0,
  downloadStatus = '',
  onRevealControls,
  onDownloadMedia,
  canDownloadMedia = false,
  onOpenPanel,
  onToggleFullscreen,
  onTogglePip,
  onSeekStateChange,
  onOpenStats,
  isMpvActive = false,
  mpvControlsRef = null,
  mpvControlRevision = 0,
  onMpvCommand = null,
  onFlashFeedback = null,
  isMacPlatform = false,
  airplayActive = false,
  airplayStatus = null,
  airplayControlsRef = null,
  onAirplayCommand = null,
  castActive = false,
  castControlsRef = null,
  remoteSeekSyncRef = null,
  onCastCommand = null,
  onOpenCast = null,
  hasSubtitleSelection = false,
  hasAudioSelection = false,
  hasQualitySelection = false,
  audioLabel = '',
  qualityLabel = 'Auto',
  timeOffset = 0,
  isTranscoded = false,
  onTranscodeSeek = null,
}) {
  const controls = usePlayerControls(videoRef);
  const controlAvailability = getPlayerControlAvailability({
    mediaType: isLive ? 'live' : 'vod',
    hasSubtitleSelection,
    hasAudioSelection,
    hasQualitySelection,
    canDownload: canDownloadMedia,
  });
  const scrubFrameRef = useRef(null);
  const scrubUiFrameRef = useRef(null);
  const pendingScrubTimeRef = useRef(0);
  const committedScrubTimeRef = useRef(null);
  const seekUnlockTimerRef = useRef(0);
  const timelineScrubberRef = useRef(null);
  const timelineCurrentLabelRef = useRef(null);
  const timelinePreviewRef = useRef(null);
  const timelinePreviewTimeRef = useRef(null);
	  const timelinePaintCacheRef = useRef({ played: '', buffered: '', label: '' });
	  const volumeRangeRef = useRef(null);
	  const bufferedEndValueRef = useRef(bufferedEnd);
	  const isScrubbingRef = useRef(false);
	  const seekMetricRef = useRef({ startedAt: 0, targetTime: 0, source: 'timeline' });
	  const volumeMetricRef = useRef(0);
	  const [, setLocalControlRevision] = useState(0);
  const [isSeekBuffering, setIsSeekBuffering] = useState(false);
  const [overflowCloseSignal, setOverflowCloseSignal] = useState(0);
  const skipDebounceRef = useRef(null);
  const skipAccumulatorRef = useRef(0);
  const isNativeAirplay = Boolean(airplayActive && airplayStatus?.mode === 'native');
  const isChromecast = Boolean(castActive);
  const isRemoteCast = isNativeAirplay || isChromecast;
  const remoteControlsRef = isNativeAirplay ? airplayControlsRef : castControlsRef;
  const sendRemoteCommand = isNativeAirplay ? onAirplayCommand : onCastCommand;
  const mpvSnapshot = mpvControlRevision >= 0 ? mpvControlsRef?.current : null;
  const engineDuration = (
    isRemoteCast && remoteControlsRef?.current?.duration
      ? remoteControlsRef.current.duration
      : (isMpvActive && mpvSnapshot?.duration
        ? mpvSnapshot.duration
        : (controls.duration > 0 ? controls.duration + timeOffset : 0))
  );
  const duration = getPlayerDuration({
    isLive,
    isTranscoded,
    mediaDuration,
    engineDuration,
  });
  const rawCurrentControlTime = isRemoteCast && remoteControlsRef?.current
    ? remoteControlsRef.current.currentTime || 0
    : (isMpvActive && mpvControlsRef?.current ? mpvControlsRef.current.currentTime || 0 : controls.currentTime);
  const currentControlTime = rawCurrentControlTime + (isRemoteCast || isMpvActive ? 0 : timeOffset);
  const currentVolume = isRemoteCast
    ? (remoteControlsRef?.current?.volume ?? 1)
    : (isMpvActive ? (mpvControlsRef?.current ? (mpvControlsRef.current.volume / 100) : 1) : controls.volume);
  const isTransportPlaying = isRemoteCast
    ? Boolean(remoteControlsRef?.current && !remoteControlsRef.current.paused)
    : (isMpvActive ? Boolean(mpvControlsRef?.current && !mpvControlsRef.current.paused) : controls.isPlaying);
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (currentControlTime / duration) * 100)) : 0;
  const bufferedPercent = duration > 0 ? Math.min(100, Math.max(0, (bufferedEnd / duration) * 100)) : 0;

  useEffect(() => () => {
    window.cancelAnimationFrame(scrubFrameRef.current);
    window.cancelAnimationFrame(scrubUiFrameRef.current);
    window.clearTimeout(seekUnlockTimerRef.current);
  }, []);

  useEffect(() => {
    bufferedEndValueRef.current = bufferedEnd;
  }, [bufferedEnd]);

	  function paintVolume(nextVolume = currentVolume) {
	    const safeVolume = Math.min(1, Math.max(0, Number(nextVolume) || 0));
	    if (volumeRangeRef.current) {
	      volumeRangeRef.current.value = String(safeVolume);
	      volumeRangeRef.current.style.setProperty('--volume', `${safeVolume * 100}%`);
	    }
	  }

	  function logControlLatency(action, startedAt, details = {}) {
	    console.info('NEXORA_PLAYER_CONTROL_LATENCY', {
	      action,
	      elapsedMs: Math.round(getPerfNow() - startedAt),
      engine: isNativeAirplay ? 'airplay' : (isChromecast ? 'chromecast' : (isMpvActive ? 'mpv' : 'primary')),
	      ...details,
	    });
	  }

  useEffect(() => {
    paintVolume(currentVolume);
  }, [currentVolume, isMpvActive, isRemoteCast]);

  useEffect(() => {
    const paintCachedValue = (property, value) => {
      if (timelinePaintCacheRef.current[property] === value) return;
      timelinePaintCacheRef.current[property] = value;
      if (property === 'label') {
        if (timelineCurrentLabelRef.current) timelineCurrentLabelRef.current.textContent = value;
        return;
      }
      timelineScrubberRef.current?.style.setProperty(`--${property}`, value);
    };

    const paintPlaybackPosition = () => {
      const activeDuration = isLive ? 0 : duration || mediaDuration || 0;

      if (isLive) {
        paintCachedValue('played', '100%');
        paintCachedValue('buffered', '100%');
        paintCachedValue('label', 'LIVE');
      } else if ((isRemoteCast && remoteControlsRef?.current) || (isMpvActive && mpvControlsRef?.current)) {
        const current = isRemoteCast
          ? remoteControlsRef.current.currentTime || 0
          : mpvControlsRef.current.currentTime || 0;
        const buffered = Math.min(100, Math.max(0, ((bufferedEndValueRef.current || 0) / activeDuration) * 100));
        const played = activeDuration > 0 ? Math.min(100, Math.max(0, (current / activeDuration) * 100)) : 0;
        paintCachedValue('played', `${played.toFixed(3)}%`);
        paintCachedValue('buffered', `${buffered.toFixed(3)}%`);
        paintCachedValue('label', formatTime(current));
      } else {
        const video = videoRef.current;
        if (
          video &&
          !video.paused &&
          activeDuration > 0 &&
          !isScrubbingRef.current &&
          committedScrubTimeRef.current === null
        ) {
          const current = (video.currentTime || 0) + timeOffset;
          const played = Math.min(100, Math.max(0, (current / activeDuration) * 100));
          const buffered = Math.min(100, Math.max(0, ((bufferedEndValueRef.current || 0) / activeDuration) * 100));
          paintCachedValue('played', `${played.toFixed(3)}%`);
          paintCachedValue('buffered', `${buffered.toFixed(3)}%`);
          paintCachedValue('label', formatTime(current));
        }
      }
    };

    paintPlaybackPosition();
    const shouldTrackPlayback = isRemoteCast || isMpvActive || controls.isPlaying;
    if (!shouldTrackPlayback) return undefined;

    const video = videoRef.current;
    let animationFrame = 0;
    let videoFrame = 0;
    let cancelled = false;

    const schedulePaint = () => {
      if (cancelled) return;
      if (!isRemoteCast && !isMpvActive && video?.requestVideoFrameCallback) {
        videoFrame = video.requestVideoFrameCallback(() => {
          paintPlaybackPosition();
          schedulePaint();
        });
        return;
      }
      animationFrame = window.requestAnimationFrame(() => {
        paintPlaybackPosition();
        schedulePaint();
      });
    };

    schedulePaint();
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(animationFrame);
      if (videoFrame && video?.cancelVideoFrameCallback) video.cancelVideoFrameCallback(videoFrame);
    };
  }, [controls.isPlaying, duration, isLive, isMpvActive, isRemoteCast, mediaDuration, mpvControlsRef, remoteControlsRef, timeOffset, videoRef]);

  useEffect(() => {
    if (isScrubbingRef.current) return;
    if (committedScrubTimeRef.current !== null) {
      paintTimeline(committedScrubTimeRef.current);
      return;
    }
    if (isLive) {
      timelineScrubberRef.current?.style.setProperty('--played', '100%');
      timelineScrubberRef.current?.style.setProperty('--buffered', '100%');
      if (timelineCurrentLabelRef.current) timelineCurrentLabelRef.current.textContent = 'LIVE';
      return;
    }
    timelineScrubberRef.current?.style.setProperty('--played', `${progressPercent}%`);
    timelineScrubberRef.current?.style.setProperty('--buffered', `${bufferedPercent}%`);
    if (timelineCurrentLabelRef.current) {
      timelineCurrentLabelRef.current.textContent = formatTime(currentControlTime);
    }
  }, [bufferedPercent, controls.currentTime, currentControlTime, isLive, progressPercent]);

  function normalizeTimelineTime(nextTime) {
    if (isLive) return null;
    const numericTime = Number(nextTime);
    if (!Number.isFinite(numericTime)) return null;
    return clampVODSeekTarget(numericTime, duration || numericTime);
  }

  function paintTimeline(nextTime) {
    const timelineTime = normalizeTimelineTime(nextTime);
    if (timelineTime === null) return;

    pendingScrubTimeRef.current = timelineTime;
    if (scrubUiFrameRef.current) return;

    scrubUiFrameRef.current = window.requestAnimationFrame(() => {
      scrubUiFrameRef.current = null;
      const activeDuration = duration || controls.duration || mediaDuration || 0;
      const percent = activeDuration > 0
        ? Math.min(100, Math.max(0, (pendingScrubTimeRef.current / activeDuration) * 100))
        : 0;

      timelineScrubberRef.current?.style.setProperty('--played', `${percent}%`);
      if (timelineCurrentLabelRef.current) {
        timelineCurrentLabelRef.current.textContent = formatTime(pendingScrubTimeRef.current);
      }
    });
  }

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;

    const releaseSeekLock = () => {
      window.clearTimeout(seekUnlockTimerRef.current);
      setIsSeekBuffering(false);
      onSeekStateChange?.(false);
      if (seekMetricRef.current.startedAt) {
        console.info('NEXORA_PLAYER_SEEK_LATENCY', {
          engine: isMpvActive ? 'mpv' : 'primary',
          elapsedMs: Math.round(getPerfNow() - seekMetricRef.current.startedAt),
          targetTime: Math.round(seekMetricRef.current.targetTime || 0),
          source: seekMetricRef.current.source,
        });
        seekMetricRef.current = { startedAt: 0, targetTime: 0, source: 'timeline' };
      }
      committedScrubTimeRef.current = null;
      isScrubbingRef.current = false;
      paintTimeline((video.currentTime || 0) + timeOffset || pendingScrubTimeRef.current || 0);
    };

    video.addEventListener('seeked', releaseSeekLock);
    return () => {
      video.removeEventListener('seeked', releaseSeekLock);
    };
  }, [isMpvActive, onSeekStateChange, videoRef]);

  function scheduleSeek(nextTime) {
    const seekTime = normalizeTimelineTime(nextTime);
    if (seekTime === null) return;

    if (isRemoteCast && typeof sendRemoteCommand === 'function') {
      if (remoteSeekSyncRef?.current) remoteSeekSyncRef.current = beginRemoteSeek(remoteSeekSyncRef.current, seekTime);
      if (remoteControlsRef?.current) remoteControlsRef.current.currentTime = seekTime;
      void sendRemoteCommand('seek', seekTime);
      committedScrubTimeRef.current = null;
      isScrubbingRef.current = false;
      return;
    }

    if (isMpvActive && typeof onMpvCommand === 'function') {
	      // MPV expects seconds. `keyframes` (not `exact`, which is mpv's own
	      // default for absolute seeks) jumps straight to the nearest
	      // keyframe instead of decoding forward frame-by-frame to the exact
	      // target — for remote HEVC content specifically, exact seeks were
	      // both CPU-heavy (larger keyframe intervals than H.264) and
	      // network-heavy (every intermediate frame has to be fetched from
	      // the provider too, not just decoded).
	      try {
	        void onMpvCommand(['seek', seekTime, 'absolute+keyframes']);
	        console.info('NEXORA_PLAYER_SEEK_LATENCY', {
	          engine: 'mpv',
	          elapsedMs: Math.round(getPerfNow() - seekMetricRef.current.startedAt),
	          targetTime: Math.round(seekTime),
	          source: seekMetricRef.current.source,
	          dispatched: true,
	        });
	        seekMetricRef.current = { startedAt: 0, targetTime: 0, source: 'timeline' };
	      } catch {
	        // ignore
	      }
	      return;
    }

    window.cancelAnimationFrame(scrubFrameRef.current);
    scrubFrameRef.current = null;
    const video = videoRef.current;
    if (!video) return;

    const localSeekTime = Math.max(0, seekTime - timeOffset);
    if (isTranscoded && typeof onTranscodeSeek === 'function') {
      let seekableEnd = 0;
      for (let index = 0; index < video.seekable.length; index += 1) {
        seekableEnd = Math.max(seekableEnd, video.seekable.end(index));
      }
      const requiresRestart = seekTime < timeOffset || localSeekTime > seekableEnd + 0.25;
      if (requiresRestart) {
        void Promise.resolve(onTranscodeSeek(seekTime)).finally(() => setIsSeekBuffering(false));
        return;
      }
    }
    video.currentTime = localSeekTime;
  }

  function getTimelinePointer(event) {
    if (isLive) return null;
    if (!duration) return null;
    const timeline = timelineScrubberRef.current || event.currentTarget;
    const rect = timeline.getBoundingClientRect();
    return getTimelinePointerTarget(event.clientX ?? 0, rect.left, rect.width, duration);
  }

  function updateTimelinePreview(event) {
    const nextPreview = getTimelinePointer(event);
    if (!nextPreview) return;

    // Applied synchronously (no requestAnimationFrame hop): this is a hover
    // readout that should feel glued to the cursor. Deferring it a frame added
    // up to ~16ms of lag under normal load, and far more if the main thread was
    // busy (e.g. mid-decode), which read as the tooltip trailing the pointer.
    timelineScrubberRef.current?.style.setProperty('--preview', `${nextPreview.percent}%`);
    if (timelinePreviewRef.current) {
      timelinePreviewRef.current.hidden = false;
      timelinePreviewRef.current.style.left = `${nextPreview.percent}%`;
    }
    if (timelinePreviewTimeRef.current) {
      timelinePreviewTimeRef.current.textContent = formatTime(nextPreview.time);
    }
  }

  function hideTimelinePreview(force = false) {
    if (force || !isScrubbingRef.current) {
      if (timelinePreviewRef.current) timelinePreviewRef.current.hidden = true;
    }
  }

  function updateScrubFromPointer(event) {
    const nextPosition = getTimelinePointer(event);
    if (!nextPosition) return;
    updateTimelinePreview(event);
    paintTimeline(nextPosition.time);
  }

  function commitScrub(nextTime = pendingScrubTimeRef.current, source = 'timeline') {
    const seekTime = normalizeTimelineTime(nextTime);
    if (seekTime === null) return;

	    window.cancelAnimationFrame(scrubUiFrameRef.current);
	    scrubUiFrameRef.current = null;
    pendingScrubTimeRef.current = seekTime;
    committedScrubTimeRef.current = seekTime;
    isScrubbingRef.current = true;
    onSeekStateChange?.(true, seekTime);
    seekMetricRef.current = {
      startedAt: getPerfNow(),
      targetTime: seekTime,
      source,
    };
    paintTimeline(seekTime);
    scheduleSeek(seekTime);
    window.clearTimeout(seekUnlockTimerRef.current);
    seekUnlockTimerRef.current = window.setTimeout(() => {
      committedScrubTimeRef.current = null;
      isScrubbingRef.current = false;
      onSeekStateChange?.(false);
      paintTimeline(videoRef.current?.currentTime || seekTime);
    }, 1200);
    hideTimelinePreview(true);
    onRevealControls?.();
  }

  function skipBy(deltaSeconds) {
    if (isLive) return;
    onFlashFeedback?.('skip', { direction: deltaSeconds >= 0 ? 'forward' : 'backward', seconds: Math.abs(deltaSeconds) });
    // Accumulate rapid repeated clicks (e.g. triple-clicking skip-forward)
    // into a single seek instead of discarding all but the last click: the
    // previous version reset skipAccumulatorRef via clearTimeout/setTimeout
    // without carrying the pending delta forward, so 3 quick clicks only
    // skipped 10s instead of 30s. The short 120ms window (down from an
    // unconditional 300ms on every click) just coalesces same-tick clicks;
    // it no longer delays the common single-click case noticeably.
    skipAccumulatorRef.current += deltaSeconds;
    window.clearTimeout(skipDebounceRef.current);
    skipDebounceRef.current = window.setTimeout(() => {
      const totalDelta = skipAccumulatorRef.current;
      skipAccumulatorRef.current = 0;
      if (isRemoteCast && typeof sendRemoteCommand === 'function') {
        const optimisticTime = Math.max(0, (remoteControlsRef?.current?.currentTime || 0) + totalDelta);
        if (remoteSeekSyncRef?.current) remoteSeekSyncRef.current = beginRemoteSeek(remoteSeekSyncRef.current, optimisticTime);
        if (remoteControlsRef?.current) remoteControlsRef.current.currentTime = optimisticTime;
        paintTimeline(optimisticTime);
        void sendRemoteCommand('skip', totalDelta);
        return;
      }
      const baseTime = isRemoteCast && remoteControlsRef?.current
        ? remoteControlsRef.current.currentTime || 0
        : (isMpvActive && mpvControlsRef?.current
          ? mpvControlsRef.current.currentTime || 0
        : ((videoRef.current?.currentTime ?? 0) + timeOffset || currentControlTime || 0));
      commitScrub(baseTime + totalDelta, 'skip-button');
      setIsSeekBuffering(true);
    }, 120);
  }

  function handleTimelinePointerDown(event) {
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // Synthetic accessibility tests and a pointer released during window
      // transitions may not have an active capture target. Scrubbing itself
      // remains valid and must not crash the Player.
    }
    isScrubbingRef.current = true;
    pendingScrubTimeRef.current = currentControlTime || 0;
    onRevealControls?.(true);
    updateScrubFromPointer(event);
  }

  function handleTimelinePointerMove(event) {
    if (isScrubbingRef.current) {
      updateScrubFromPointer(event);
      return;
    }

    updateTimelinePreview(event);
  }

  function handleTimelinePointerUp(event) {
    updateScrubFromPointer(event);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    commitScrub(pendingScrubTimeRef.current);
    isScrubbingRef.current = false;
  }

  function handleTimelinePointerCancel(event) {
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (isScrubbingRef.current) {
      isScrubbingRef.current = false;
      paintTimeline(videoRef.current?.currentTime || currentControlTime || 0);
    }
    hideTimelinePreview(true);
  }

	  function handleMuteToggle() {
	    const startedAt = getPerfNow();
      if (isRemoteCast && typeof sendRemoteCommand === 'function') {
        const nextMuted = !remoteControlsRef?.current?.muted;
        if (remoteControlsRef?.current) remoteControlsRef.current.muted = nextMuted;
        setLocalControlRevision((revision) => revision + 1);
        void sendRemoteCommand('muted', nextMuted);
        onFlashFeedback?.('volume', { percent: currentVolume, muted: nextMuted });
        return;
      }
	    if (isMpvActive && typeof onMpvCommand === 'function') {
	      if (mpvControlsRef?.current) {
	        mpvControlsRef.current.muted = !mpvControlsRef.current.muted;
	      }
	      setLocalControlRevision((revision) => revision + 1);
	      void onMpvCommand(['cycle', 'mute']);
	      logControlLatency('mute', startedAt, { muted: mpvControlsRef?.current?.muted ?? null });
	      onFlashFeedback?.('volume', { percent: mpvControlsRef?.current?.volume ? mpvControlsRef.current.volume / 100 : 0, muted: mpvControlsRef?.current?.muted ?? true });
	      return;
	    }
	    controls.toggleMute();
	    logControlLatency('mute', startedAt);
	    onFlashFeedback?.('volume', { percent: controls.volume, muted: !controls.muted });
	  }

	  function handleVolumeInput(event) {
	    const startedAt = getPerfNow();
	    const nextVolume = Math.min(1, Math.max(0, Number(event.target.value) || 0));
	    paintVolume(nextVolume);
	    onFlashFeedback?.('volume', { percent: nextVolume, muted: nextVolume === 0 });
      if (isRemoteCast && typeof sendRemoteCommand === 'function') {
        if (remoteControlsRef?.current) {
          remoteControlsRef.current.volume = nextVolume;
          remoteControlsRef.current.muted = nextVolume === 0;
        }
        setLocalControlRevision((revision) => revision + 1);
        void sendRemoteCommand('volume', nextVolume);
        return;
      }
	    if (isMpvActive && typeof onMpvCommand === 'function') {
	      if (mpvControlsRef?.current) {
	        mpvControlsRef.current.volume = Math.round(nextVolume * 100);
	        mpvControlsRef.current.muted = nextVolume === 0;
	      }
	      setLocalControlRevision((revision) => revision + 1);
	      void onMpvCommand(['set_property', 'volume', Math.round(nextVolume * 100)]);
	      if (startedAt - volumeMetricRef.current > 350) {
	        volumeMetricRef.current = startedAt;
	        logControlLatency('volume', startedAt, { volume: Math.round(nextVolume * 100) });
	      }
	      return;
	    }
	    controls.setVideoVolume(nextVolume);
	    if (startedAt - volumeMetricRef.current > 350) {
	      volumeMetricRef.current = startedAt;
	      logControlLatency('volume', startedAt, { volume: Math.round(nextVolume * 100) });
	    }
	  }

  function handleTimelineKeyDown(event) {
    const step = event.shiftKey ? 60 : 10;
    let nextTime = null;

    if (event.key === 'ArrowLeft') nextTime = currentControlTime - step;
    if (event.key === 'ArrowRight') nextTime = currentControlTime + step;
    if (event.key === 'Home') nextTime = 0;
    if (event.key === 'End') nextTime = duration;

    if (isLive) return;
    if (nextTime === null) return;
    event.preventDefault();
    paintTimeline(nextTime);
    commitScrub(nextTime, 'keyboard');
  }

  function toggleTransport() {
    const startedAt = getPerfNow();
    if (isRemoteCast && typeof sendRemoteCommand === 'function') {
      const nextPaused = !remoteControlsRef?.current?.paused;
      if (remoteControlsRef?.current) remoteControlsRef.current.paused = nextPaused;
      setLocalControlRevision((revision) => revision + 1);
      void sendRemoteCommand(nextPaused ? 'pause' : 'resume');
      onFlashFeedback?.('play-pause', { playing: !nextPaused });
      return;
    }
    if (isMpvActive && typeof onMpvCommand === 'function') {
      if (mpvControlsRef?.current) {
        mpvControlsRef.current.paused = !mpvControlsRef.current.paused;
        setLocalControlRevision((revision) => revision + 1);
      }
      void onMpvCommand(['cycle', 'pause']);
      logControlLatency('play-pause', startedAt, { dispatched: true });
      onFlashFeedback?.('play-pause', { playing: !mpvControlsRef?.current?.paused });
      return;
    }
    controls.togglePlay();
    logControlLatency('play-pause', startedAt);
    onFlashFeedback?.('play-pause', { playing: !controls.isPlaying });
  }

  return (
    <div className="player-controls">
      {isSeekBuffering ? (
        <div className="seek-buffering-indicator" role="status" aria-live="polite">
          <span className="live-buffering-spinner" aria-hidden="true" />
        </div>
      ) : null}
      <div className="player-center-transport" aria-label="Playback controls">
        {controlAvailability.skip ? (
          <button type="button" className="player-skip-control" onClick={() => skipBy(-10)} aria-label="Back 10 seconds" data-control-action="seek-backward">
            <span>10</span>
          </button>
        ) : null}
        <button
          type="button"
          className="player-center-play"
          onClick={toggleTransport}
          aria-label={isTransportPlaying ? 'Pause' : 'Play'}
          aria-pressed={isTransportPlaying}
          data-control-action="play-pause"
        >
          {isTransportPlaying ? <Pause size={30} fill="currentColor" /> : <Play size={30} fill="currentColor" />}
        </button>
        {controlAvailability.skip ? (
          <button type="button" className="player-skip-control" onClick={() => skipBy(10)} aria-label="Forward 10 seconds" data-control-action="seek-forward">
            <span>10</span>
          </button>
        ) : null}
      </div>
      {isLive ? (
        <div className="player-live-status" role="status" aria-label="Live broadcast">
          <i aria-hidden="true" />
          <strong>LIVE</strong>
          <span>Live broadcast</span>
        </div>
      ) : (
        <div className="timeline-row">
          <span ref={timelineCurrentLabelRef}>{formatTime(currentControlTime)}</span>
          <div
            ref={timelineScrubberRef}
            className="timeline-scrubber"
            style={{
              '--played': `${progressPercent}%`,
              '--buffered': `${bufferedPercent}%`,
              '--preview': '0%',
            }}
            role="slider"
            tabIndex={0}
            aria-label="Playback progress"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration || 0)}
            aria-valuenow={Math.round(currentControlTime || 0)}
            aria-valuetext={`${formatTime(currentControlTime)} of ${formatTime(duration)}`}
            onPointerEnter={updateTimelinePreview}
            onPointerMove={handleTimelinePointerMove}
            onPointerDown={handleTimelinePointerDown}
            onPointerUp={handleTimelinePointerUp}
            onPointerCancel={handleTimelinePointerCancel}
            onPointerLeave={() => hideTimelinePreview()}
            onKeyDown={handleTimelineKeyDown}
          >
            <div className="timeline-preview" ref={timelinePreviewRef} hidden>
              <span ref={timelinePreviewTimeRef}>00:00</span>
            </div>
            <span className="timeline-thumb" aria-hidden="true" />
          </div>
          <span>{formatTime(duration)}</span>
        </div>
      )}

      <div className="controls-row">
        <div className="controls-cluster primary-controls">
          <button
            type="button"
            className={`player-icon-button transport-toggle ${isTransportPlaying ? 'is-playing' : 'is-paused'}`}
            onClick={toggleTransport}
            aria-label={isTransportPlaying ? 'Pause' : 'Play'}
            aria-pressed={isTransportPlaying}
            data-control-action="play-pause"
          >
            {isTransportPlaying ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" />}
          </button>
          <button
            type="button"
            className="player-icon-button volume-toggle"
            onClick={handleMuteToggle}
            aria-label={(isRemoteCast
              ? remoteControlsRef?.current?.muted
              : (isMpvActive ? mpvControlsRef?.current?.muted : controls.muted)) ? 'Unmute' : 'Mute'}
          >
            {(isRemoteCast
              ? remoteControlsRef?.current?.muted
              : (isMpvActive ? mpvControlsRef?.current?.muted : controls.muted))
              ? <VolumeX size={21} />
              : <Volume2 size={21} />}
          </button>
          <input
            ref={volumeRangeRef}
            className="volume-range"
            type="range"
            min="0"
            max="1"
            step="0.01"
            defaultValue={currentVolume}
            onInput={handleVolumeInput}
            aria-label="Volume"
          />
        </div>

        <div className="controls-cluster secondary-controls">
          {downloadStatus ? <span className="download-status">{downloadStatus}</span> : null}
          {controlAvailability.subtitles ? (
            <button type="button" className="player-icon-button" onClick={(event) => onOpenPanel?.('subtitles', event.currentTarget)} aria-label="Subtitles">
              <Captions size={19} />
            </button>
          ) : null}
          {controlAvailability.audio ? (
            <button type="button" className="player-track-control" onClick={(event) => onOpenPanel?.('audio', event.currentTarget)} aria-label={`Audio track${audioLabel ? `: ${audioLabel}` : ''}`}>
              <Languages size={17} />
              <span>{audioLabel || 'Audio'}</span>
            </button>
          ) : null}
          {controlAvailability.quality ? (
            <button type="button" className="player-track-control" onClick={(event) => onOpenPanel?.('settings', event.currentTarget)} aria-label={`Video quality: ${qualityLabel}`}>
              <span>{qualityLabel}</span>
            </button>
          ) : null}
          {controlAvailability.settings ? (
            <button type="button" className="player-icon-button" onClick={(event) => onOpenPanel?.('settings', event.currentTarget)} aria-label="Playback settings">
              <SettingsIcon size={17} />
            </button>
          ) : null}
          <PlayerOverflowMenu
            downloadStatus={downloadStatus}
            onOpenPanel={onOpenPanel}
            onOpenCast={(trigger) => {
              setOverflowCloseSignal((value) => value + 1);
              onOpenCast?.(trigger);
            }}
            onDownloadMedia={onDownloadMedia}
            onRevealControls={onRevealControls}
            hasAudioSelection={controlAvailability.audio}
            canDownloadMedia={controlAvailability.download}
            isMacPlatform={isMacPlatform}
            closeSignal={overflowCloseSignal}
          />
          <button type="button" className="player-icon-button fullscreen-control" onClick={onToggleFullscreen} aria-label="Enter fullscreen" data-control-action="fullscreen">
            <Expand size={17} />
          </button>
          {onTogglePip ? <button type="button" className="player-icon-button" onClick={onTogglePip} aria-label="Picture in Picture" title="Picture in Picture"><PictureInPicture2 size={17} /></button> : null}
          {onOpenStats ? <button type="button" className="player-icon-button" onClick={onOpenStats} aria-label="Stats for Nerds" title="Stats for Nerds"><Info size={17} /></button> : null}
        </div>
      </div>
    </div>
  );
});

export default function HlsPlayer({ user, media, settings = {}, isFavorite = false, exitRequest = null, onBack, onProgress, onChangeMedia, onUpdateSettings, onDownloadComplete, onToggleFavorite, liveChannels = [] }) {
  const isMacPlatform = useMemo(() => getIsMacPlatform(), []);
  const playerKeybinds = useMemo(
    () => normalizePlayerKeybinds(settings?.playerKeybinds),
    [settings?.playerKeybinds],
  );
  const liveHistoryKey = 'nexora:last-live-channels';
  const liveHistoryRef = useRef(() => []);
  if (typeof liveHistoryRef.current === 'function') {
    try { liveHistoryRef.current = JSON.parse(localStorage.getItem(liveHistoryKey) || '[]'); } catch { liveHistoryRef.current = []; }
  }
  const selectSurfChannel = useCallback((channel) => {
    if (!channel || media.type !== 'live' || !onChangeMedia) return;
    const nextHistory = updateLiveHistory(liveHistoryRef.current, media.id);
    liveHistoryRef.current = nextHistory;
    try { localStorage.setItem(liveHistoryKey, JSON.stringify(nextHistory)); } catch { /* ignore persistence failures */ }
    onChangeMedia(channel);
  }, [liveHistoryKey, media.id, media.type, onChangeMedia]);
  const videoRef = useRef(null);
  const skipForwardIndicatorRef = useRef(null);
  const skipBackwardIndicatorRef = useRef(null);
  const centerFeedbackIndicatorRef = useRef(null);
  const hlsRef = useRef(null);
  const dashRef = useRef(null);
  const mpegtsRef = useRef(null);
  const playerRootRef = useRef(null);
  const seekInProgressRef = useRef(false);
  const seekFailureGraceTimerRef = useRef(null);
  const seekRecoveryRef = useRef(null);
  if (!seekRecoveryRef.current) seekRecoveryRef.current = createSeekRecoveryState();
  const pipRequestRef = useRef(null);
  if (!pipRequestRef.current) pipRequestRef.current = createPipRequestGate();
  const fallbackAttempted = useRef(false);
  const startupRecoveryRef = useRef(createStartupRecoveryState());
  const directAttempted = useRef(false);
  const playbackEngineRef = useRef('unassigned');
  const activePlaybackEngineRef = useRef('none');
  const primarySucceededRef = useRef(false);
  const primaryFailedRef = useRef(false);
  const staleFailureLoggedRef = useRef(false);
  const mpvLaunchInFlightRef = useRef(false);
  const streamProbeRef = useRef(null);
  const mpvLaunchKeyRef = useRef('');
  const transcodeActiveRef = useRef(false);
  const transcodeLaunchInFlightRef = useRef(false);
  const transcodeSeekIntentRef = useRef(createLatestSeekIntent());
  const transcodePipelineMetricRef = useRef(null);
  const transcodeStartOffsetRef = useRef(0);
  const mpvUserClosedRef = useRef(false);
  const liveReconnectCountRef = useRef(0);
  const liveWaitingCountRef = useRef(0);
  const liveStalledCountRef = useRef(0);
  const liveSourceResetCountRef = useRef(0);
  const liveLastCurrentTimeRef = useRef(0);
  const liveProgressSampleRef = useRef({ currentTime: 0, wallClock: 0 });
  const liveStuckStartRef = useRef(0);
  const liveStuckReconnectCountRef = useRef(0);
  const liveLastMetricsLogRef = useRef(0);
  const liveLastChaseRef = useRef(0);
  const liveLastRecoveryRef = useRef(0);
  const mpvLastSyncLogRef = useRef(0);
  const resumeAppliedRef = useRef(false);
  const dismissedNextPromptRef = useRef('');
  const chromeTimerRef = useRef(null);
  const playerPanelTriggerRef = useRef(null);
  const playerPanelStateRef = useRef('none');
  const chromeHideDeadlineRef = useRef(0);
  const toggleFullscreenRef = useRef(() => {});
  const controlsVisibleRef = useRef(true);
  const errorRef = useRef('');
  const mpvPlaybackStateRef = useRef('idle');
  const lastChromeRevealRef = useRef(0);
  const nextPromptCheckRef = useRef(0);
  const bufferedEndRef = useRef(0);
  const lastProgressSaveRef = useRef({ mediaId: '', time: 0 });
  const realPlaybackStartedRef = useRef(false);
  const playbackStartedAtRef = useRef('');
  const playbackStartupMetricRef = useRef({ startedAt: 0, logged: new Set(), engine: 'unknown' });
  const renderHealthRef = useRef({ presentedFrames: 0, firstPresentedAt: 0, lastSample: null });
  const longTaskSummaryRef = useRef({ count: 0, totalMs: 0, maxMs: 0, startedAt: 0, lastReportAt: 0 });
  const closingRef = useRef(false);
  const fullscreenTransitionRef = useRef(false);
  const advancedSupportRef = useRef(null);
  const nextEpisodeRef = useRef(null);
  const nextEpisodePromptRef = useRef(null);
  const playerNoticeRef = useRef(null);
  const subscriptionOpenRef = useRef(false);
  const statusRef = useRef('Preparing stream');
  const statusTextRef = useRef(null);
  const infoStatusTextRef = useRef(null);
  const setStatus = useCallback((value) => {
    statusRef.current = value;
    if (statusTextRef.current) statusTextRef.current.textContent = value || '';
    if (infoStatusTextRef.current) infoStatusTextRef.current.textContent = value || 'Ready';
  }, []);
  // Skip/volume/play-pause feedback is painted directly on the DOM (like the
  // scrubber/volume-slider painting above) instead of through React state, so
  // showing it on every button click or keypress never triggers a re-render
  // of the player tree.
  const playFeedbackAnimation = useCallback((el) => {
    if (!el) return;
    el.classList.remove('is-flashing');
    void el.offsetWidth;
    el.classList.add('is-flashing');
  }, []);
  const flashFeedback = useCallback((kind, payload = {}) => {
    if (kind === 'skip') {
      const el = payload.direction === 'forward' ? skipForwardIndicatorRef.current : skipBackwardIndicatorRef.current;
      if (el) el.textContent = getImmediateControlFeedback(kind, payload);
      playFeedbackAnimation(el);
      return;
    }
    const el = centerFeedbackIndicatorRef.current;
    if (!el) return;
    el.textContent = getImmediateControlFeedback(kind, payload);
    playFeedbackAnimation(el);
  }, [playFeedbackAnimation]);
  const [error, setError] = useState('');
  const [recoveryInFlight, setRecoveryInFlight] = useState(false);
  const [playbackFailureDetails, setPlaybackFailureDetails] = useState(null);
  const [offlineRetryNonce, setOfflineRetryNonce] = useState(0);
  const [playbackRetryNonce, setPlaybackRetryNonce] = useState(0);
  const isLiveBufferingRef = useRef(false);
  const liveBufferingElRef = useRef(null);
  const setIsLiveBuffering = useCallback((value) => {
    isLiveBufferingRef.current = value;
    if (liveBufferingElRef.current) liveBufferingElRef.current.hidden = !value;
  }, []);
  const [playerPanel, setPlayerPanel] = useState('none');
  const [statsOpen, setStatsOpen] = useState(false);
  const [playbackStats, setPlaybackStats] = useState(null);
  // Presentation state must be initialized before any effect dependency or
  // callback captures it. Keeping this declaration above the Stats effect
  // avoids a render-time temporal-dead-zone crash when Player mounts.
  const [airplayDevices, setAirplayDevices] = useState([]);
  const [airplayScanning, setAirplayScanning] = useState(false);
  const [airplayConnectingId, setAirplayConnectingId] = useState('');
  const [airplayError, setAirplayError] = useState('');
  const [airplayStatus, setAirplayStatus] = useState(null);
  const airplayActive = Boolean(airplayStatus?.active);
  playerPanelStateRef.current = playerPanel;
  useEffect(() => {
    if (!statsOpen) { setPlaybackStats(null); return undefined; }
    const sample = () => setPlaybackStats(buildPlaybackStats({ mediaType: media.type, playbackEngine: playbackEngineRef.current, video: videoRef.current, rescueState: streamRescueRef.current?.state || 'Idle', recoveryCount: streamRescueRef.current?.attempts || 0, presentation: airplayActive ? 'AirPlay' : (document.pictureInPictureElement ? 'Picture-in-Picture' : 'Local') }));
    sample();
    const timer = window.setInterval(sample, 1000);
    return () => window.clearInterval(timer);
  }, [airplayActive, statsOpen, media.type]);
  const handleSeekStateChange = useCallback((active, target) => {
    seekInProgressRef.current = Boolean(active);
    if (active) {
      seekRecoveryRef.current = beginSeekRecovery(seekRecoveryRef.current, target);
      window.clearTimeout(seekFailureGraceTimerRef.current);
      setIsLiveBuffering(true);
      setStatus('Seeking');
      setError('');
      setPlaybackFailureDetails(null);
    } else if (!errorRef.current) {
      setIsLiveBuffering(false);
    }
  }, [setStatus]);
  const [nextEpisodePrompt, setNextEpisodePrompt] = useState(null);
  const [nextEpisodeCountdown, setNextEpisodeCountdown] = useState(null);
  const [xtreamEpgInfo, setXtreamEpgInfo] = useState(null);
  const [liveOverlayVisible, setLiveOverlayVisible] = useState(false);
  const [liveLogoFailed, setLiveLogoFailed] = useState(false);
  const liveOverlayTimerRef = useRef(null);
  const showLiveOverlay = useCallback(() => {
    if (media.type !== 'live') return;
    setLiveOverlayVisible(true);
    window.clearTimeout(liveOverlayTimerRef.current);
    liveOverlayTimerRef.current = window.setTimeout(() => setLiveOverlayVisible(false), 3000);
  }, [media.type]);
  useEffect(() => {
    setLiveLogoFailed(false);
    if (media.type === 'live') showLiveOverlay();
    else setLiveOverlayVisible(false);
    return () => window.clearTimeout(liveOverlayTimerRef.current);
  }, [media.id, media.type, showLiveOverlay]);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [downloadStatus, setDownloadStatus] = useState('');
  const [subtitleTracks, setSubtitleTracks] = useState([]);
  const [audioTracks, setAudioTracks] = useState([]);
  const [selectedAudioTrack, setSelectedAudioTrack] = useState(-1);
  const [externalStatus, setExternalStatus] = useState('');
  const [streamUrl, setStreamUrl] = useState('');
  const [sourceIndex, setSourceIndex] = useState(0);
  const [castDevices, setCastDevices] = useState([]);
  const playbackGeneration = useRef(null);
  if (!playbackGeneration.current) playbackGeneration.current = createPlaybackGenerationGuard();
  const playbackGenerationRef = playbackGeneration.current;
  const streamRescueRef = useRef(null);
  if (!streamRescueRef.current) streamRescueRef.current = new StreamRescueCoordinator({ maxAttempts: 1, delays: [0], onState: (state) => {
    const metadata = { mediaClass: media.type === 'live' ? 'Live' : media.type === 'movie' ? 'Movie' : 'Series', playbackMethod: playbackEngineRef.current || 'auto' };
    if (state === 'recovering') recordPlaybackHealthEvent(PLAYBACK_HEALTH_EVENTS.RECOVERY_STARTED, metadata);
    if (state === 'fallback') recordPlaybackHealthEvent(PLAYBACK_HEALTH_EVENTS.FALLBACK_USED, metadata);
    if (state === 'idle') recordPlaybackHealthEvent(PLAYBACK_HEALTH_EVENTS.RECOVERY_SUCCEEDED, metadata);
    if (state === 'failed') recordPlaybackHealthEvent(PLAYBACK_HEALTH_EVENTS.TERMINAL_FAILURE, { ...metadata, failureClass: 'PLAYBACK_FAILURE' });
    // The coordinator is the authoritative source for fallback lifecycle.
    // Keep the React render gate in sync so a transient error can never show
    // the terminal card while rescue/fallback is still active.
    if (state === 'issue-detected' || state === 'recovering' || state === 'fallback' || state === 'resuming') setRecoveryInFlight(true);
    if (state === 'idle' || state === 'failed' || state === 'cancelled') setRecoveryInFlight(false);
  } });
  const [castScanning, setCastScanning] = useState(false);
  const [castConnectingId, setCastConnectingId] = useState('');
  const [castStatus, setCastStatus] = useState(null);
  const [castError, setCastError] = useState('');
  const castControlsRef = useRef({ currentTime: 0, duration: 0, paused: true, volume: 1, muted: false });
  const castLocalPlaybackRef = useRef(null);
  const remoteSeekSyncRef = useRef({ seekSequence: 0, pendingSeek: null, currentTime: 0 });
  const airplayControlsRef = useRef({
    currentTime: 0,
    duration: 0,
    paused: true,
    volume: 1,
    muted: false,
  });
  const airplayLocalPlaybackRef = useRef(null);
  const [subscriptionOpen, setSubscriptionOpen] = useState(false);
  const [playerNotice, setPlayerNotice] = useState(null);
  const [playbackRate, setPlaybackRate] = useState(1);
  const playbackRateRef = useRef(1);
  const playbackActiveRef = useRef(false);
  const [showAllAudioLanguages, setShowAllAudioLanguages] = useState(false);
  const [selectedQuality, setSelectedQuality] = useState('Auto');
  const [hlsLevels, setHlsLevels] = useState([]);
  const [advancedSupport, setAdvancedSupport] = useState(null);
  const [primaryFallbackRequested, setPrimaryFallbackRequested] = useState(false);
  const [selectedEpisodeSeason, setSelectedEpisodeSeason] = useState(null);
  const [hydratedSeriesEpisodes, setHydratedSeriesEpisodes] = useState([]);
  const [seriesNavigationStatus, setSeriesNavigationStatus] = useState('idle');
  const [seriesNavigationRetry, setSeriesNavigationRetry] = useState(0);
  const episodeRailRef = useRef(null);
  const mpvActiveRef = useRef(false);
  const mpvControlsRef = useRef({ currentTime: 0, duration: 0, paused: true, muted: false, volume: 100, fullscreen: false });
  const [mpvActive, setMpvActive] = useState(false);
  const [mpvPlaybackState, setMpvPlaybackState] = useState('idle');
  const [mpvTracks, setMpvTracks] = useState([]);
  const [mpvSelectedAudioId, setMpvSelectedAudioId] = useState(null);
  const [mpvSelectedSubtitleId, setMpvSelectedSubtitleId] = useState(null);
  const [mpvControlRevision, setMpvControlRevision] = useState(0);

  useEffect(() => {
    if (!PLAYER_DIAGNOSTICS_ENABLED) return undefined;

    console.info('PLAYER_COMPONENT_MOUNTED', {
      mediaType: media?.type || 'unknown',
      title: media?.seriesTitle || media?.title || 'Nexora',
      streamId: getSafeMediaStreamId(media),
    });

    return () => {
      console.info('PLAYER_COMPONENT_UNMOUNTED', {
        mediaType: media?.type || 'unknown',
        title: media?.seriesTitle || media?.title || 'Nexora',
      });
    };
  }, [media]);

  useEffect(() => {
    if (!PLAYER_DIAGNOSTICS_ENABLED) return undefined;

    const LongTaskObserver = globalThis.PerformanceObserver;
    if (typeof LongTaskObserver === 'undefined') return undefined;
    const supportedTypes = LongTaskObserver.supportedEntryTypes || [];
    if (!supportedTypes.includes('longtask')) return undefined;

    const summary = {
      count: 0,
      totalMs: 0,
      maxMs: 0,
      startedAt: Date.now(),
      lastReportAt: Date.now(),
    };
    longTaskSummaryRef.current = summary;

    const reportSummary = (reason) => {
      const elapsedMs = Math.max(1, Date.now() - summary.startedAt);
      console.info('NEXORA_PLAYER_UI_LONG_TASK_SUMMARY', {
        reason,
        mediaType: media.type || 'unknown',
        title: media.seriesTitle || media.title || 'Nexora',
        count: summary.count,
        totalMs: Math.round(summary.totalMs),
        maxMs: Math.round(summary.maxMs),
        averageMs: summary.count ? Math.round(summary.totalMs / summary.count) : 0,
        elapsedMs,
        tasksPerMinute: Number(((summary.count / elapsedMs) * 60000).toFixed(2)),
      });
    };

    const observer = new LongTaskObserver((list) => {
      for (const entry of list.getEntries()) {
        const duration = Number(entry.duration || 0);
        summary.count += 1;
        summary.totalMs += duration;
        summary.maxMs = Math.max(summary.maxMs, duration);
        console.info('NEXORA_PLAYER_UI_LONG_TASK', {
          mediaType: media.type || 'unknown',
          title: media.seriesTitle || media.title || 'Nexora',
          durationMs: Math.round(duration),
          startTimeMs: Math.round(entry.startTime || 0),
          count: summary.count,
        });
      }
      const now = Date.now();
      if (now - summary.lastReportAt >= UI_LONG_TASK_REPORT_INTERVAL_MS) {
        summary.lastReportAt = now;
        reportSummary('interval');
      }
    });

    try {
      observer.observe({ entryTypes: ['longtask'] });
    } catch {
      return undefined;
    }

    return () => {
      observer.disconnect();
      reportSummary('player-unmount');
    };
  }, [media.id, media.seriesTitle, media.title, media.type]);

  const audioSelections = settings.audioSelections || EMPTY_AUDIO_SELECTIONS;
  // The release uses Desktop mode only. TV mode remains hidden until it has a
  // complete spatial-focus implementation; a stale persisted `tv` preference
  // must not activate the partial legacy behavior.
  const tvModeEnabled = TV_MODE_RELEASE_ENABLED && settings.displayMode === 'tv';
  const playbackEngineMode = 'html5';
  const playbackSources = useMemo(() => getPlaybackSources(media), [media]);
  const sourceUrl = playbackSources[sourceIndex] || '';
  const hasAlternatePlaybackSource = sourceIndex + 1 < playbackSources.length;
  const playerRecovery = getPlayerRecoveryModel({
    offline: error === 'OFFLINE_NO_CONNECTION',
    hasAlternateSource: hasAlternatePlaybackSource,
  });
  const streamHeaders = useMemo(() => getStreamHeaders(media), [media]);
  const streamHeadersKey = useMemo(() => JSON.stringify(streamHeaders), [streamHeaders]);
  const mediaPlaybackKey = useMemo(() => ([
    media.type || '',
    media.id || '',
    media.seriesId || '',
    media.selectedVersionId || '',
    media.activeVersionId || '',
    getSafeMediaStreamId(media),
    getMediaStreamUrl(media),
    media.seasonNumber || '',
    media.episodeNumber || '',
  ].join('|')), [media]);
  useEffect(() => {
    streamRescueRef.current?.cancel();
    playbackGenerationRef.next();
    return () => { playbackGenerationRef.next(); };
  }, [mediaPlaybackKey, playbackGenerationRef]);
  const isHlsStream = useMemo(() => isHlsUrl(streamUrl) || isHlsUrl(sourceUrl), [sourceUrl, streamUrl]);
  const isDashStream = useMemo(() => isDashUrl(streamUrl) || isDashUrl(sourceUrl), [sourceUrl, streamUrl]);
  const isMpegTsStream = useMemo(
    () => !isHlsStream && !isDashStream && (isMpegTsUrl(streamUrl) || isMpegTsUrl(sourceUrl)),
    [isDashStream, isHlsStream, sourceUrl, streamUrl],
  );
  const canPersistProgress = media.type === 'movie' || media.type === 'series';
  const episodeList = useMemo(
    () => mergeSeriesEpisodes(media.seriesEpisodes, hydratedSeriesEpisodes).sort(episodeSort),
    [hydratedSeriesEpisodes, media.seriesEpisodes],
  );
  const currentSeasonNumber = getEpisodeSeasonNumber(
    media.seasonNumber !== null && media.seasonNumber !== undefined
      ? media
      : episodeList.find((episode) => episodesRepresentSameItem(episode, media)) || media,
  );
  const availableSeasonNumbers = useMemo(
    () => getPlayerSeasonNumbers(episodeList),
    [episodeList],
  );
  useEffect(() => {
    setSelectedEpisodeSeason(currentSeasonNumber);
  }, [currentSeasonNumber, media.id]);
  const railSeasonNumber = selectedEpisodeSeason || currentSeasonNumber;
  const currentEpisodeIndex = useMemo(
    () => episodeList.findIndex((episode) => episodesRepresentSameItem(episode, media)),
    [episodeList, media.id],
  );
  const currentSeasonEpisodes = useMemo(() => {
    if (!episodeList.length) return [];
    return episodeList.filter((episode) => getEpisodeSeasonNumber(episode) === railSeasonNumber);
  }, [episodeList, railSeasonNumber]);
  const currentSeasonEpisodeIndex = useMemo(
    () => currentSeasonEpisodes.findIndex((episode) => episodesRepresentSameItem(episode, media)),
    [currentSeasonEpisodes, media.id],
  );
  const episodePanelEpisodes = useMemo(
    () => (currentSeasonEpisodes.length ? currentSeasonEpisodes : episodeList),
    [currentSeasonEpisodes, episodeList],
  );
  useEffect(() => {
    const current = episodeRailRef.current?.querySelector('[aria-current="true"]');
    current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [episodePanelEpisodes.length, media.id, railSeasonNumber]);
  const nextEpisode = currentEpisodeIndex >= 0 ? episodeList[currentEpisodeIndex + 1] : null;
  const previousSeasonEpisode = currentSeasonEpisodeIndex > 0 ? currentSeasonEpisodes[currentSeasonEpisodeIndex - 1] : null;
  const nextSeasonEpisode = currentSeasonEpisodeIndex >= 0 ? currentSeasonEpisodes[currentSeasonEpisodeIndex + 1] : null;
  const isSeriesContent = media.type === 'series';
  const knownMediaDuration = getMediaDuration(media);
  const playerHeaderTitle = isSeriesContent ? (media.seriesTitle || media.title) : media.title;
  const playerHeaderSubtitle = isSeriesContent
    ? `${getEpisodeLabel(media)} · ${getEpisodeTitle(media)}`
    : formatPlayerSubtitle(media.subtitle || media.category);
  const canDownloadMedia = Boolean(sourceUrl && ['movie', 'series'].includes(media.type));
  const providerAudioVersions = useMemo(() => getProviderMediaVersions(media), [media]);
  const selectedProviderAudioVersion = useMemo(() => {
    if (!providerAudioVersions.length) return null;
    const selectionSource = media.sourceSeries || media;
    const rememberedId = audioSelections[getMediaVersionSelectionKey(selectionSource)];
    const selectedId = media.selectedVersionId || media.activeVersionId || media.sourceItem?.id || rememberedId;
    return providerAudioVersions.find((version) => version.id === selectedId) || providerAudioVersions[0];
  }, [audioSelections, media, providerAudioVersions]);
  useEffect(() => {
    let cancelled = false;
    if (media.type !== 'series') {
      setHydratedSeriesEpisodes([]);
      setSeriesNavigationStatus('idle');
      return () => { cancelled = true; };
    }
    const series = getSeriesHydrationTarget(media);
    if (!series) {
      setHydratedSeriesEpisodes([]);
      setSeriesNavigationStatus(media.seriesEpisodes?.length ? 'ready' : 'error');
      return () => { cancelled = true; };
    }
    // Continue Watching and bounded catalog rows can contain only the current
    // season. Fetch the provider's complete episode map unless a prior player
    // switch has explicitly marked the list as hydrated. The video starts
    // independently; this request only enriches the navigation rail.
    if (media.seriesNavigationComplete === true) {
      setSeriesNavigationStatus('ready');
      return () => { cancelled = true; };
    }
    const version = selectedProviderAudioVersion || series;
    if (!canFetchSeriesVersion(series, version)) {
      setSeriesNavigationStatus('error');
      return () => { cancelled = true; };
    }
    setSeriesNavigationStatus('loading');
    fetchXtreamSeriesEpisodes(buildSeriesVersionFetchTarget(series, version))
      .then((episodes) => {
        if (!cancelled) {
          setHydratedSeriesEpisodes(Array.isArray(episodes) ? episodes : []);
          setSeriesNavigationStatus('ready');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHydratedSeriesEpisodes([]);
          setSeriesNavigationStatus('error');
        }
      });
    return () => { cancelled = true; };
  }, [media, selectedProviderAudioVersion, seriesNavigationRetry]);
  const hasProviderAudioVersions = providerAudioVersions.length > 0;
  const audioSelectValue = hasProviderAudioVersions && selectedProviderAudioVersion?.id
    ? `version:${selectedProviderAudioVersion.id}`
    : selectedAudioTrack >= 0
      ? `track:${selectedAudioTrack}`
      : '-1';
  const mpvAudioTracks = useMemo(() => (
    mpvTracks.filter((track) => track?.type === 'audio' && track.id != null)
  ), [mpvTracks]);
  const mpvSubtitleTracks = useMemo(() => (
    mpvTracks.filter((track) => track?.type === 'sub' && track.id != null)
  ), [mpvTracks]);
  const audioMenuItems = useMemo(() => {
    const providerItems = providerAudioVersions.map((version) => ({
      id: `version-${version.id}`,
      value: `version:${version.id}`,
      label: getMediaLanguageLabel(version),
      detail: version.versionDisplayTitle || `${getMediaLanguageCode(version)} | ${media.seriesTitle || media.title}`,
      active: audioSelectValue === `version:${version.id}`,
    }));
    const embeddedItems = audioTracks.map((track, index) => ({
      id: `track-${track.name || track.lang || index}`,
      value: `track:${index}`,
      label: track.name || track.lang || `Track ${index + 1}`,
      detail: track.lang || 'Embedded audio track',
      active: audioSelectValue === `track:${index}`,
    }));
    const mpvItems = mpvActive ? mpvAudioTracks.map((track) => ({
      id: `mpv-audio-${track.id}`,
      value: `mpv-audio:${track.id}`,
      label: track.title || track.lang || `Audio ${track.id}`,
      detail: track.lang || track.codec || 'Audio track',
      active: String(mpvSelectedAudioId) === String(track.id),
    })) : [];

    return [...providerItems, ...embeddedItems, ...mpvItems];
  }, [audioSelectValue, audioTracks, media.seriesTitle, media.title, mpvActive, mpvAudioTracks, mpvSelectedAudioId, providerAudioVersions]);
  const visibleAudioMenuItems = showAllAudioLanguages ? audioMenuItems : audioMenuItems.slice(0, 8);
  const hasMoreAudioLanguages = audioMenuItems.length > 8;
  const audioTrackCount = Math.max(1, providerAudioVersions.length + audioTracks.length + (mpvActive ? mpvAudioTracks.length : 0));
  const infoTitle = media.seriesTitle || media.title || 'Nexora';
  const infoKind = media.type === 'series' ? 'Series' : media.type === 'live' ? 'Live TV' : 'Movie';
  const infoCategory = media.metadata?.displayCategory || media.category || media.subtitle || media.metadata?.genre || infoKind;
  const infoDuration = formatDurationLong(videoRef.current?.duration || media.duration || media.durationSeconds || 0);
  const infoResolution = videoRef.current?.videoWidth && videoRef.current?.videoHeight
    ? `${videoRef.current.videoWidth} × ${videoRef.current.videoHeight}`
    : '';
  const infoStreamType = media.type === 'live'
    ? 'Live stream'
    : (String(streamUrl || sourceUrl || '').toLowerCase().includes('.m3u8') ? 'HLS' : 'On-demand video');
  const qualityOptions = useMemo(() => {
    if (!hlsLevels.length) return [];

    // Try height-based labels first (most user-friendly).
    const uniqueHeights = Array.from(new Set(
      hlsLevels
        .map((level) => Number(level.height || 0))
        .filter((height) => height > 0),
    )).sort((left, right) => right - left);

    if (uniqueHeights.length > 1) {
      const preferredHeights = [1080, 720, 480].filter((h) => uniqueHeights.includes(h));
      const heights = preferredHeights.length ? preferredHeights : uniqueHeights.slice(0, 5);
      return ['Auto', ...heights.map((height) => `${height}p`)];
    }

    // Fall back to bitrate-based labels when height data isn't in the manifest.
    const sortedByBandwidth = [...hlsLevels]
      .filter((level) => Number(level.bitrate || level.bandwidth || 0) > 0)
      .sort((left, right) => (right.bitrate || right.bandwidth || 0) - (left.bitrate || left.bandwidth || 0));

    if (sortedByBandwidth.length > 1) {
      return ['Auto', ...sortedByBandwidth.slice(0, 5).map((level, index) => {
        const kbps = Math.round((level.bitrate || level.bandwidth || 0) / 1000);
        const labels = ['High', 'Medium', 'Low', 'Lower', 'Lowest'];
        return `${labels[index] || `${kbps}k`}${kbps ? ` · ${kbps}k` : ''}`;
      })];
    }

    return [];
  }, [hlsLevels]);
  const hasQualitySelection = qualityOptions.length > 1;

  useEffect(() => {
    advancedSupportRef.current = advancedSupport;
  }, [advancedSupport]);

  useEffect(() => {
    nextEpisodeRef.current = nextEpisode;
  }, [nextEpisode]);

  useEffect(() => {
    nextEpisodePromptRef.current = nextEpisodePrompt;
  }, [nextEpisodePrompt]);

  useEffect(() => {
    playerNoticeRef.current = playerNotice;
  }, [playerNotice]);

  useEffect(() => {
    subscriptionOpenRef.current = subscriptionOpen;
  }, [subscriptionOpen]);

  useEffect(() => {
    let cancelled = false;
    if (!window.nexora?.getAdvancedPlaybackSupport) {
      setAdvancedSupport({
        supported: false,
        message: NEXORA_PLAYER_MISSING_MESSAGE,
      });
      return undefined;
    }

    window.nexora.getAdvancedPlaybackSupport()
      .then((support) => {
        if (!cancelled) setAdvancedSupport(support);
      })
      .catch(() => {
        if (!cancelled) {
          setAdvancedSupport({
            supported: false,
            message: NEXORA_PLAYER_MISSING_MESSAGE,
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setXtreamEpgInfo(null);
    if (media.type !== 'live' || !media.metadata?.xtream) return undefined;

    observeProviderOperation('epg', () => fetchXtreamEpg(media))
      .then((items) => {
        if (cancelled) return;
        setXtreamEpgInfo(getMediaEpgWindow(media, Array.isArray(items) ? items : []));
      })
      .catch(() => {
        if (!cancelled) setXtreamEpgInfo(null);
      });

    return () => {
      cancelled = true;
    };
  }, [media.id, media.type, media.metadata?.xtream]);

  const applyShellVisibilityClass = useCallback(() => {
    const el = playerRootRef.current;
    if (!el) return;
    const isMpvVisible = mpvActiveRef.current || mpvPlaybackStateRef.current === 'launching' || mpvPlaybackStateRef.current === 'playing';
    const videoEl = videoRef.current;
    const hasFrame = Boolean(videoEl?.videoWidth && videoEl?.videoHeight);
    const isPlaying = playbackActiveRef.current || Boolean(videoEl && !videoEl.paused) || isMpvVisible;
    const isBuffering = Boolean(isLiveBufferingRef.current);
    const shouldShow = controlsVisibleRef.current
      || (errorRef.current && !isMpvVisible)
      || (isBuffering && !isMpvVisible)
      || (!hasFrame && !isPlaying && !isMpvVisible);
    el.classList.toggle('controls-visible', shouldShow);
    el.classList.toggle('controls-hidden', !shouldShow);
    el.classList.toggle('is-playing', isPlaying);
    el.classList.toggle('is-paused', !isPlaying);
  }, []);

  const setPlaybackActive = useCallback((value) => {
    const resolved = typeof value === 'function' ? value(playbackActiveRef.current) : value;
    if (playbackActiveRef.current === resolved) return;
    playbackActiveRef.current = resolved;
    applyShellVisibilityClass();
  }, [applyShellVisibilityClass]);

  // Bypasses React re-render entirely: toggling the control chrome on hover used to
  // live in useState, which re-rendered this ~4600-line component (and everything
  // beneath it) on every reveal/auto-hide tick, causing perceptible jank while the
  // mouse moved during playback. Mirroring the ref+direct-DOM pattern already used
  // for the scrubber keeps hover-driven visibility off the React render path.
  const setPlayerChromeVisible = useCallback((visible) => {
    if (controlsVisibleRef.current === visible) return;
    controlsVisibleRef.current = visible;
    applyShellVisibilityClass();
  }, [applyShellVisibilityClass]);

  const clearControlsHideTimer = useCallback(() => {
    window.clearTimeout(chromeTimerRef.current);
    chromeTimerRef.current = null;
    chromeHideDeadlineRef.current = 0;
  }, []);

  const sendMpvCommand = useCallback((command) => {
    return window.nexora?.mpvCommand?.(command);
  }, []);

  // Chromecast discovery + control (non-macOS). The main process runs mDNS
  // discovery via chromecast-api and rewrites the localhost proxy URL to the
  // machine's LAN address so the TV can actually reach the stream.
  useEffect(() => {
    if (isMacPlatform || !window.nexora?.onCastDevices) return undefined;
    return window.nexora.onCastDevices((devices) => setCastDevices(Array.isArray(devices) ? devices : []));
  }, [isMacPlatform]);

  useEffect(() => {
    if (isMacPlatform || !window.nexora?.onCastStatus) return undefined;
    return window.nexora.onCastStatus((status) => {
      if (status?.active) {
        const normalized = normalizeRemotePlaybackStatus({
          ...status,
          state: String(status.playerState || status.state || '').toLowerCase(),
          volume: status.volume?.level ?? status.volume,
          muted: status.volume?.muted ?? status.muted,
        }, castControlsRef.current);
        const reconciled = reconcileRemotePosition(remoteSeekSyncRef.current, normalized.currentTime);
        remoteSeekSyncRef.current = { ...reconciled, currentTime: reconciled.accepted ? reconciled.currentTime : remoteSeekSyncRef.current.currentTime };
        castControlsRef.current = {
          currentTime: remoteSeekSyncRef.current.currentTime,
          duration: normalized.duration,
          paused: normalized.paused,
          volume: normalized.volume,
          muted: normalized.muted,
        };
      }
      setCastStatus(status?.active ? status : null);
      const video = videoRef.current;
      if (status?.active && video) {
        if (!castLocalPlaybackRef.current) {
          castLocalPlaybackRef.current = { muted: video.muted, volume: video.volume, paused: video.paused, currentTime: video.currentTime };
        }
        video.pause();
        video.muted = true;
      } else if (video && castLocalPlaybackRef.current) {
        const handoff = castControlsRef.current;
        if (Number.isFinite(handoff.currentTime) && media.type !== 'live') video.currentTime = Math.max(0, handoff.currentTime);
        video.muted = castLocalPlaybackRef.current.muted;
        video.volume = castLocalPlaybackRef.current.volume;
        if (!castLocalPlaybackRef.current.paused) void video.play().catch(() => {});
        castLocalPlaybackRef.current = null;
      }
    });
  }, [isMacPlatform]);

  const startCastScan = useCallback(() => {
    setCastError('');
    setCastScanning(true);
    window.nexora?.castScan?.();
    window.setTimeout(() => setCastScanning(false), 6000);
  }, []);

  const castToDevice = useCallback(async (device) => {
    if (!device?.id) return;
    setCastError('');
    setCastConnectingId(device.id);
    try {
      const originalStreamUrl = getMediaStreamUrl(media);
      const localCurrentTime = mpvActiveRef.current
        ? mpvControlsRef.current.currentTime || 0
        : videoRef.current?.currentTime || 0;
      const result = await window.nexora?.castPlay?.({
        deviceId: device.id,
        url: streamUrl || originalStreamUrl,
        sourceUrl: originalStreamUrl,
        contentType: getCastContentType(media, originalStreamUrl),
        mediaType: media.type || 'unknown',
        headers: streamHeaders,
        currentTime: localCurrentTime + (transcodeActiveRef.current ? transcodeStartOffsetRef.current : 0),
        duration: media.durationSeconds || media.duration || videoRef.current?.duration || 0,
        volume: videoRef.current?.volume ?? 1,
        muted: videoRef.current?.muted ?? false,
        title: media.seriesTitle || media.title || 'Nexora',
        poster: getArtwork(media),
      });
      if (result?.ok) {
        setCastStatus(result.status || {
          active: true,
          state: 'playing',
          deviceId: device.id,
          deviceName: device.name,
        });
      } else {
        setCastError(result?.error || 'Failed to start casting to this device.');
      }
    } catch (error) {
      setCastError(error?.message || 'Failed to start casting to this device.');
    } finally {
      setCastConnectingId('');
    }
  }, [media, streamHeadersKey, streamUrl]);

  const stopCasting = useCallback(async () => {
    setCastError('');
    try {
      const result = await window.nexora?.castStop?.();
      if (!result?.ok) {
        setCastError(result?.error || 'Failed to stop casting.');
        return;
      }
      setCastStatus(null);
    } catch (error) {
      setCastError(error?.message || 'Failed to stop casting.');
    }
  }, []);

  const sendCastCommand = useCallback((command, value) => {
    if (command === 'seek') return window.nexora?.castSeek?.(value);
    if (command === 'skip') return window.nexora?.castSkip?.(value);
    if (command === 'volume') return window.nexora?.castSetVolume?.(value);
    if (command === 'muted') return window.nexora?.castSetMuted?.(value);
    if (command === 'pause') return window.nexora?.castPause?.();
    if (command === 'resume') return window.nexora?.castResume?.();
    return Promise.resolve({ ok: false });
  }, []);

  const startAirplayScan = useCallback(() => {
    setAirplayError('');
    setAirplayScanning(true);
    window.nexora?.airplayScan?.();
    window.setTimeout(() => setAirplayScanning(false), 6000);
  }, []);

  const startNativeAirplay = useCallback(async () => {
    setAirplayError('');
    setAirplayConnectingId('native');
    try {
      if (document.pictureInPictureElement && document.exitPictureInPicture) {
        await document.exitPictureInPicture().catch(() => {});
      }
      const result = await window.nexora?.airplayNativeOpen?.({
        url: streamUrl || getMediaStreamUrl(media),
        sourceUrl: getMediaStreamUrl(media),
        contentType: getCastContentType(media, getMediaStreamUrl(media)),
        mediaType: media.type || 'unknown',
        headers: streamHeaders,
        title: media.seriesTitle || media.title || 'Nexora',
        currentTime: mpvActiveRef.current
          ? mpvControlsRef.current.currentTime || 0
          : videoRef.current?.currentTime || 0,
      });
      if (result?.ok) {
        setAirplayStatus(result.status || {
          active: true,
          mode: 'native',
          state: 'launching',
          deviceName: 'Apple AirPlay picker',
        });
      } else {
        setAirplayError(result?.error || 'Could not open the native AirPlay picker.');
      }
      return result;
    } catch (error) {
      setAirplayError(error?.message || 'Could not open the native AirPlay picker.');
      return null;
    } finally {
      setAirplayConnectingId('');
    }
  }, [media, streamHeadersKey, streamUrl]);

  const airplayToDevice = useCallback(async (device) => {
    if (!device?.id) return;
    setAirplayError('');
    setAirplayConnectingId(device.id);
    try {
      if (document.pictureInPictureElement && document.exitPictureInPicture) {
        await document.exitPictureInPicture().catch(() => {});
      }
      const result = await window.nexora?.airplayPlay?.({
        deviceId: device.id,
        url: streamUrl || getMediaStreamUrl(media),
        sourceUrl: getMediaStreamUrl(media),
        contentType: getCastContentType(media, getMediaStreamUrl(media)),
        mediaType: media.type || 'unknown',
        headers: streamHeaders,
        currentTime: mpvActiveRef.current
          ? mpvControlsRef.current.currentTime || 0
          : videoRef.current?.currentTime || 0,
        title: media.seriesTitle || media.title || 'Nexora',
      });
      if (result?.ok) {
        setAirplayStatus(result.status || {
          active: true,
          state: 'playing',
          deviceId: device.id,
          deviceName: device.name,
        });
      } else if (result?.code === 'AIRPLAY_PAIRING_REQUIRED') {
        const nativeResult = await startNativeAirplay();
        if (!nativeResult?.ok) {
          setAirplayError(nativeResult?.error || result.error || 'Native AirPlay pairing could not be opened.');
        }
      } else {
        setAirplayError(result?.error || 'Failed to send this stream to the AirPlay device.');
      }
    } catch (error) {
      setAirplayError(error?.message || 'Failed to send this stream to the AirPlay device.');
    } finally {
      setAirplayConnectingId('');
    }
  }, [media, startNativeAirplay, streamHeadersKey, streamUrl]);

  const stopAirplay = useCallback(async () => {
    setAirplayError('');
    try {
      const result = await window.nexora?.airplayStop?.();
      if (!result?.ok) {
        setAirplayError(result?.error || 'Failed to stop AirPlay.');
        return;
      }
      setAirplayStatus(null);
    } catch (error) {
      setAirplayError(error?.message || 'Failed to stop AirPlay.');
    }
  }, []);

  const sendAirplayCommand = useCallback((command, value) => {
    if (command === 'seek') return window.nexora?.airplaySeek?.(value);
    if (command === 'skip') return window.nexora?.airplaySkip?.(value);
    if (command === 'volume') return window.nexora?.airplaySetVolume?.(value);
    if (command === 'muted') return window.nexora?.airplaySetMuted?.(value);
    if (command === 'pause') return window.nexora?.airplayPause?.();
    if (command === 'resume') return window.nexora?.airplayResume?.();
    return Promise.resolve({ ok: false });
  }, []);

  // Kick off a device scan whenever the Cast panel is opened (non-macOS only —
  // macOS uses the native AirPlay picker instead of an in-app device list).
  useEffect(() => {
    if (isMacPlatform || playerPanel !== 'cast' || !window.nexora?.castGetDevices) return undefined;
    let cancelled = false;
    setCastError('');
    setCastScanning(true);
    window.nexora.castGetDevices().then((devices) => {
      if (!cancelled) setCastDevices(Array.isArray(devices) ? devices : []);
    }).catch(() => {});
    window.nexora.castGetStatus?.().then((status) => {
      if (!cancelled) setCastStatus(status?.active ? status : null);
    }).catch(() => {});
    window.nexora.castScan?.();
    const timer = window.setTimeout(() => { if (!cancelled) setCastScanning(false); }, 6000);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [isMacPlatform, playerPanel]);

  // AirPlay (macOS). Electron ships Chromium, so Safari's
  // webkitShowPlaybackTargetPicker is normally undefined. Log the runtime
  // check and use main-process Bonjour discovery for the device list.
  useEffect(() => {
    if (!isMacPlatform) return undefined;
    const video = videoRef.current;
    console.info('NEXORA_AIRPLAY_WEBKIT_PICKER_TYPE', {
      type: typeof video?.webkitShowPlaybackTargetPicker,
    });
    if (!window.nexora?.onAirplayDevices) return undefined;
    return window.nexora.onAirplayDevices((devices) => {
      const nextDevices = Array.isArray(devices) ? devices : [];
      setAirplayDevices(nextDevices);
      if (nextDevices.length) setAirplayError('');
    });
  }, [isMacPlatform]);

  useEffect(() => {
    if (!isMacPlatform || !window.nexora?.onAirplayStatus) return undefined;
    return window.nexora.onAirplayStatus((status) => {
      if (status?.mode === 'native') {
        const normalized = normalizeRemotePlaybackStatus(status, airplayControlsRef.current);
        const reconciled = reconcileRemotePosition(remoteSeekSyncRef.current, normalized.currentTime);
        remoteSeekSyncRef.current = { ...reconciled, currentTime: reconciled.accepted ? reconciled.currentTime : remoteSeekSyncRef.current.currentTime };
        airplayControlsRef.current = { ...normalized, currentTime: remoteSeekSyncRef.current.currentTime };
      }
      setAirplayStatus(status?.active ? status : null);
      if (status?.error) setAirplayError(status.error);
      const video = videoRef.current;
      if (status?.active && status?.mode === 'native' && video) {
        if (!airplayLocalPlaybackRef.current) {
          airplayLocalPlaybackRef.current = {
            muted: video.muted,
            volume: video.volume,
            paused: video.paused,
            currentTime: video.currentTime,
          };
        }
        // The receiver is authoritative. Pause the local element once so two
        // independent playback sessions cannot drift while AirPlay is active.
        video.pause();
        video.muted = true;
      } else if (!status?.active && video && airplayLocalPlaybackRef.current) {
        const handoff = airplayControlsRef.current;
        if (media.type !== 'live' && Number.isFinite(handoff.currentTime)) video.currentTime = Math.max(0, handoff.currentTime);
        video.muted = airplayLocalPlaybackRef.current.muted;
        video.volume = airplayLocalPlaybackRef.current.volume;
        if (handoff.paused || airplayLocalPlaybackRef.current.paused) video.pause();
        else void video.play().catch(() => {});
        airplayLocalPlaybackRef.current = null;
      }
    });
  }, [isMacPlatform]);

  useEffect(() => {
    if (!isMacPlatform || playerPanel !== 'cast' || !window.nexora?.airplayGetDevices) return undefined;
    let cancelled = false;
    setAirplayError('');
    setAirplayScanning(true);
    window.nexora.airplayGetDevices().then((devices) => {
      if (!cancelled) setAirplayDevices(Array.isArray(devices) ? devices : []);
    }).catch((error) => {
      if (!cancelled) setAirplayError(error?.message || 'AirPlay discovery failed.');
    });
    window.nexora.airplayGetStatus?.().then((status) => {
      if (!cancelled) setAirplayStatus(status?.active ? status : null);
    }).catch(() => {});
    window.nexora.airplayScan?.();
    const timer = window.setTimeout(() => { if (!cancelled) setAirplayScanning(false); }, 6000);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [isMacPlatform, playerPanel]);

  const revealControls = useCallback((persist = false) => {
    const now = Date.now();
    const throttled = !persist && controlsVisibleRef.current && now - lastChromeRevealRef.current < 160;

    window.clearTimeout(chromeTimerRef.current);
    chromeTimerRef.current = null;

    const canAutoHide = () => {
      const video = videoRef.current;
      const playbackActive = Boolean(
        mpvActiveRef.current
        || playbackActiveRef.current
        || (video && !video.paused),
      );
      return shouldAutoHidePlayerChrome({
        playing: playbackActive,
        error: Boolean(errorRef.current),
        panelOpen: playerPanelStateRef.current !== 'none',
        promptOpen: Boolean(nextEpisodePromptRef.current),
        noticeOpen: Boolean(playerNoticeRef.current || subscriptionOpenRef.current),
      });
    };

    const hideWhenIdle = () => {
      chromeTimerRef.current = null;
      const remaining = chromeHideDeadlineRef.current - Date.now();
      if (remaining > 0) {
        chromeTimerRef.current = window.setTimeout(hideWhenIdle, remaining);
        return;
      }
      if (!canAutoHide()) {
        chromeHideDeadlineRef.current = 0;
        return;
      }
      const focusedElement = document.activeElement;
      const keyboardFocusInsidePlayer = Boolean(
        focusedElement
        && playerRootRef.current?.contains(focusedElement)
        && focusedElement.matches?.(':focus-visible'),
      );
      if (shouldHoldPlayerControls({
        panelOpen: playerPanelStateRef.current !== 'none',
        keyboardFocusVisible: keyboardFocusInsidePlayer,
      })) {
        chromeHideDeadlineRef.current = Date.now() + 1000;
        chromeTimerRef.current = window.setTimeout(hideWhenIdle, 1000);
        return;
      }
      chromeHideDeadlineRef.current = 0;
      setPlayerChromeVisible(false);
    };

    if (canAutoHide()) {
      chromeHideDeadlineRef.current = now + PLAYER_CONTROLS_HIDE_DELAY_MS;
      chromeTimerRef.current = window.setTimeout(hideWhenIdle, PLAYER_CONTROLS_HIDE_DELAY_MS);
    } else {
      chromeHideDeadlineRef.current = 0;
    }

    if (throttled) return;

    lastChromeRevealRef.current = now;
    setPlayerChromeVisible(true);
  }, [setPlayerChromeVisible]);

  const markRealPlaybackStarted = useCallback(() => {
    if (!canPersistProgress) return;
    realPlaybackStartedRef.current = true;
    if (!playbackStartedAtRef.current) playbackStartedAtRef.current = new Date().toISOString();
  }, [canPersistProgress]);

  const getProgressSnapshot = useCallback(() => {
    if (!canPersistProgress || !realPlaybackStartedRef.current) return null;

    if (airplayStatus?.active && airplayStatus.mode === 'native' || castStatus?.active) {
      const controls = castStatus?.active ? castControlsRef.current : airplayControlsRef.current;
      if (!Number.isFinite(controls.currentTime) || controls.currentTime <= 3) return null;
      return {
        currentTime: controls.currentTime,
        duration: controls.duration || media.durationSeconds || media.duration || 0,
      };
    }

    if (mpvActiveRef.current) {
      const controls = mpvControlsRef.current || {};
      const currentTime = Number(controls.currentTime || 0);
      const duration = Number(controls.duration || media.durationSeconds || media.duration || 0);
      if (!Number.isFinite(currentTime) || currentTime <= 3) return null;
      return { currentTime, duration: Number.isFinite(duration) ? duration : 0 };
    }

    const video = videoRef.current;
    if (!video || video.currentTime <= 3) return null;
    const timeOffset = transcodeActiveRef.current ? transcodeStartOffsetRef.current : 0;
    return {
      currentTime: video.currentTime + timeOffset,
      duration: media.durationSeconds || media.duration || video.duration + timeOffset || 0,
    };
  }, [airplayStatus?.active, airplayStatus?.mode, canPersistProgress, castStatus?.active, media.duration, media.durationSeconds]);

  const persistCurrentProgress = useCallback((currentTime, duration) => {
    onProgress({
      ...media,
      historyKey: getHistoryKey(media),
      playbackStarted: true,
      playbackStartedAt: playbackStartedAtRef.current || new Date().toISOString(),
    }, currentTime, duration || 0);
  }, [media, onProgress]);

  const saveCurrentProgress = useCallback(() => {
    const snapshot = getProgressSnapshot();
    if (!snapshot) return;
    persistCurrentProgress(snapshot.currentTime, snapshot.duration);
  }, [getProgressSnapshot, persistCurrentProgress]);

  const logStartupMetric = useCallback((phase, details = {}) => {
    const metric = playbackStartupMetricRef.current;
    if (!metric.startedAt || metric.logged.has(phase)) return;
    metric.logged.add(phase);
    console.info('NEXORA_PLAYBACK_STARTUP_METRIC', {
      phase,
      elapsedMs: Math.round(getPerfNow() - metric.startedAt),
      engine: details.engine || metric.engine || playbackEngineRef.current || 'unknown',
      mediaType: media.type || 'unknown',
      title: media.seriesTitle || media.title || 'Nexora',
      streamId: getSafeMediaStreamId(media),
      readyState: videoRef.current?.readyState ?? null,
      networkState: videoRef.current?.networkState ?? null,
      ...details,
    });
  }, [media]);

  useEffect(() => {
    const off = window.nexora?.onPlaybackEvent?.((payload) => {
      if (!payload || payload.engine !== 'mpv') return;

	      if (payload.type === 'status' && payload.status === 'starting') {
	        playbackStartupMetricRef.current = {
	          startedAt: getPerfNow(),
	          logged: new Set(),
	          engine: 'mpv',
	        };
	        mpvActiveRef.current = true;
        mpvLaunchInFlightRef.current = false;
        activePlaybackEngineRef.current = 'mpv';
        setMpvActive(true);
        setMpvPlaybackState('launching');
        setRecoveryInFlight(true);
        setError('');
        setExternalStatus('');
        setPlayerNotice(null);
        setStatus('Starting Nexora Player');
	        console.info('MPV_UI_LAUNCHING', {
	          candidateIndex: payload.candidateIndex ?? null,
	        });
        console.info('NEXORA_PLAYER_BACKEND_MPV', {
          state: 'launching',
          candidateIndex: payload.candidateIndex ?? null,
        });
	        logStartupMetric('attempt-start', { engine: 'mpv' });
	        return;
	      }

      if (payload.type === 'loaded') {
        mpvActiveRef.current = true;
        mpvLaunchInFlightRef.current = false;
        activePlaybackEngineRef.current = 'mpv';
        markRealPlaybackStarted();
        setMpvActive(true);
        setMpvPlaybackState('playing');
        setRecoveryInFlight(false);
        setError('');
	        setExternalStatus('');
	        setPlayerNotice(null);
	        setStatus('Playing');
	        logStartupMetric('playing', { engine: 'mpv' });
	        console.info('MPV_UI_PLAYING', {
	          candidateIndex: payload.candidateIndex ?? null,
	        });
        console.info('NEXORA_PLAYER_READY', {
          backend: 'mpv',
          candidateIndex: payload.candidateIndex ?? null,
        });
        return;
      }

      if (payload.type === 'stopped' || payload.type === 'ended') {
        mpvActiveRef.current = false;
        mpvLaunchInFlightRef.current = false;
        mpvLaunchKeyRef.current = '';
        if (payload.userClosed === true) mpvUserClosedRef.current = true;
        if (activePlaybackEngineRef.current === 'mpv') activePlaybackEngineRef.current = 'none';
        setMpvActive(false);
        setMpvPlaybackState('stopped');
        setMpvTracks([]);
        setMpvSelectedAudioId(null);
        setMpvSelectedSubtitleId(null);
        setExternalStatus('');
        setStatus(payload.type === 'ended' ? 'Playback ended' : 'Playback stopped');
        console.info('MPV_UI_STOPPED', {
          reason: payload.type,
        });
        return;
      }

      if (payload.type === 'error') {
        mpvActiveRef.current = false;
        mpvLaunchInFlightRef.current = false;
        mpvLaunchKeyRef.current = '';
        if (activePlaybackEngineRef.current === 'mpv') activePlaybackEngineRef.current = 'none';
        setMpvActive(false);
        setMpvPlaybackState('error');
        setRecoveryInFlight(false);
        const message = payload.message || 'Nexora Player could not start playback.';
        setExternalStatus(message);
        setError(message);
        setStatus('Player error');
        console.warn('MPV_UI_ERROR', {
          exhausted: payload.exhausted === true,
          candidateIndex: payload.candidateIndex ?? null,
          message,
        });
        console.warn('NEXORA_PLAYER_ERROR', {
          backend: 'mpv',
          exhausted: payload.exhausted === true,
          candidateIndex: payload.candidateIndex ?? null,
          message,
        });
        return;
      }

      if (payload.type === 'property') {
        // property events from mpv observe_property
        const { name, value } = payload || {};
        if (!name) return;
        if (name === 'time-pos') mpvControlsRef.current.currentTime = Number(value) || 0;
        if (name === 'duration') {
          mpvControlsRef.current.duration = Number(value) || 0;
          setMpvControlRevision((revision) => revision + 1);
        }
        if (name === 'pause') {
          mpvControlsRef.current.paused = Boolean(value);
          setMpvControlRevision((revision) => revision + 1);
        }
        if (name === 'mute') {
          mpvControlsRef.current.muted = Boolean(value);
          setMpvControlRevision((revision) => revision + 1);
        }
        if (name === 'volume') {
          mpvControlsRef.current.volume = Number(value) || 0;
          setMpvControlRevision((revision) => revision + 1);
        }
        if (name === 'track-list') {
          setMpvTracks(Array.isArray(value) ? value : []);
          setMpvControlRevision((revision) => revision + 1);
        }
        if (name === 'aid') {
          setMpvSelectedAudioId(value ?? null);
          setMpvControlRevision((revision) => revision + 1);
        }
        if (name === 'sid') {
          setMpvSelectedSubtitleId(value ?? null);
          setMpvControlRevision((revision) => revision + 1);
        }
        if (name === 'fullscreen') {
          mpvControlsRef.current.fullscreen = Boolean(value);
          setMpvControlRevision((revision) => revision + 1);
        }
        if (
          media.type === 'live' &&
          ['avsync', 'total-avsync-change', 'demuxer-cache-duration', 'cache-buffering-state'].includes(name)
        ) {
          const now = Date.now();
          if (now - mpvLastSyncLogRef.current > 5000) {
            mpvLastSyncLogRef.current = now;
            logPlaybackDiagnostic('info', 'Live TV MPV sync metric.', {
              playbackState: 'mpv-sync',
              playerEngineAttempted: 'mpv',
              mpvProperty: name,
              mpvValue: Number.isFinite(Number(value)) ? Number(value) : String(value ?? ''),
              reconnectCount: liveReconnectCountRef.current,
              waitingEvents: liveWaitingCountRef.current,
              stalledEvents: liveStalledCountRef.current,
              sourceResetCount: liveSourceResetCountRef.current,
            });
          }
        }
      }
    });
    return typeof off === 'function' ? off : undefined;
	  }, [logStartupMetric, markRealPlaybackStarted]);


  const rememberProviderAudioVersion = useCallback((item, version) => {
    const selectionKey = getMediaVersionSelectionKey(item);
    if (!selectionKey || !version?.id || !onUpdateSettings) return;

    onUpdateSettings({
      audioSelections: {
        ...audioSelections,
        [selectionKey]: version.id,
      },
    });
  }, [audioSelections, onUpdateSettings]);

  const getPlaybackDiagnostics = useCallback((reason, details = {}) => {
    const video = videoRef.current;
    const extension = getMediaExtension(media, sourceUrl);
    const probe = details.probe || streamProbeRef.current || {};
    const liveIdentity = media.type === 'live' ? getLiveChannelIdentity(media) : null;
    const clickedLiveIdentity = media.type === 'live' ? media._liveClickedIdentity || liveIdentity : null;
    const finalLiveIdentity = media.type === 'live' ? media._liveFinalIdentity || liveIdentity : null;
    const liveMetrics = media.type === 'live'
      ? getLivePlaybackMetrics(video, hlsRef.current)
      : {};
    const videoQualityMetrics = media.type === 'live'
      ? getVideoQualityMetrics(video)
      : {};
    return {
      title: media.title,
      type: media.type,
      streamKind: media.type === 'series' ? 'series' : media.type === 'live' ? 'live' : 'movie',
      selectedLanguage: getMediaLanguageLabel(media.sourceItem || media),
      streamId: getSafeMediaStreamId(media),
      extension: extension || 'unknown',
      contentType: details.contentType || probe.contentType || '',
      bodyPreview: details.bodyPreview || probe.bodyPreview || '',
      httpStatus: details.httpStatus || probe.httpStatus || '',
      requestMethod: details.requestMethod || probe.requestMethod || '',
      playerEngineAttempted: details.playerEngineAttempted || playbackEngineRef.current || '',
      sourceUrl,
      playbackUrl: streamUrl,
      urlMode: isProxiedPlaybackUrl(streamUrl) ? 'proxied' : 'direct',
      reason,
      videoErrorCode: getVideoErrorCode(details.mediaError || video?.error),
      videoErrorMessage: details.mediaError?.message || video?.error?.message || '',
      readyState: video?.readyState ?? null,
      networkState: video?.networkState ?? null,
      dimensionsZero: video ? video.videoWidth === 0 && video.videoHeight === 0 : null,
      videoWidth: video?.videoWidth || 0,
      videoHeight: video?.videoHeight || 0,
      hlsErrorType: details.hlsError?.type || '',
      hlsErrorDetail: details.hlsError?.details || '',
      hlsFatal: details.hlsError?.fatal === true,
      hlsResponseCode: details.hlsError?.response?.code || '',
      hlsResponseText: details.hlsError?.response?.text || '',
      hlsUrl: details.hlsError?.url || details.hlsError?.context?.url || '',
      hlsNetworkStatus: details.hlsError?.networkDetails?.status || '',
      hlsNetworkStatusText: details.hlsError?.networkDetails?.statusText || '',
      hlsNetworkUrl: details.hlsError?.networkDetails?.responseURL || '',
      hlsErrorAction: details.hlsErrorAction || '',
      dashError: details.dashError ? 'present' : '',
      mpegtsErrorType: details.errorType || '',
      mpegtsErrorDetail: details.errorDetail || '',
      playbackState: details.playbackState || '',
      currentTime: details.currentTime ?? liveMetrics.currentTime ?? null,
      bufferLength: details.bufferLength ?? liveMetrics.bufferLength ?? null,
      bufferStart: details.bufferStart ?? liveMetrics.bufferStart ?? null,
      bufferEnd: details.bufferEnd ?? liveMetrics.bufferEnd ?? null,
      bufferRangeCount: details.bufferRangeCount ?? liveMetrics.bufferRangeCount ?? null,
      liveEdgeDetected: details.liveEdgeDetected ?? liveMetrics.liveEdgeDetected ?? null,
      liveEdgeLatency: details.liveEdgeLatency ?? liveMetrics.liveEdgeLatency ?? null,
      hlsLatency: details.hlsLatency ?? liveMetrics.hlsLatency ?? null,
      hlsTargetLatency: details.hlsTargetLatency ?? liveMetrics.hlsTargetLatency ?? null,
      latencyDrift: details.latencyDrift ?? liveMetrics.latencyDrift ?? null,
      decodedFrames: details.decodedFrames ?? videoQualityMetrics.decodedFrames ?? null,
      droppedFrames: details.droppedFrames ?? videoQualityMetrics.droppedFrames ?? null,
      corruptedFrames: details.corruptedFrames ?? videoQualityMetrics.corruptedFrames ?? null,
      droppedFrameRatio: details.droppedFrameRatio ?? videoQualityMetrics.droppedFrameRatio ?? null,
      currentTimeBehavior: details.currentTimeBehavior || '',
      waitingEvents: details.waitingEvents ?? (media.type === 'live' ? liveWaitingCountRef.current : null),
      stalledEvents: details.stalledEvents ?? (media.type === 'live' ? liveStalledCountRef.current : null),
      reconnectCount: details.reconnectCount ?? liveReconnectCountRef.current,
      sourceResetCount: details.sourceResetCount ?? (media.type === 'live' ? liveSourceResetCountRef.current : null),
      sourceReset: details.sourceReset === true,
      liveMode: media.type === 'live' ? getLiveCatchupStatus(media) : '',
      proxyFailed: details.proxyFailed === true,
      redirectFollowed: details.redirectFollowed === true,
      rangeSupport: details.rangeSupport || details.acceptRanges || '',
      requiresAdvanced: details.requiresAdvanced === true,
      liveSelectionSource: media._liveSelectionSource || '',
      liveResolvedFrom: media._liveResolvedFrom || '',
      liveClicked: clickedLiveIdentity ? compactLiveIdentity(clickedLiveIdentity) : null,
      liveFinal: finalLiveIdentity ? compactLiveIdentity(finalLiveIdentity) : null,
    };
  }, [media, sourceUrl, streamUrl]);

  const logPlaybackDiagnostic = useCallback((level, reason, details = {}) => {
    const payload = getPlaybackDiagnostics(reason, details);
    logDebugObject(level, 'Nexora playback diagnostic.', payload);
  }, [getPlaybackDiagnostics]);

	  const logStreamError = useCallback((reason, details = {}) => {
	    const payload = getPlaybackDiagnostics(reason, details);
	    logDebugObject('error', 'PLAYBACK_FAILED', payload);
	    logDebugObject('error', 'Nexora playback diagnostic.', payload);
	  }, [getPlaybackDiagnostics]);

	  const probeMoviePlaybackAttempt = useCallback(async (attemptUrl, playerEngineAttempted) => {
	    if (media.type !== 'movie' || !/^https?:\/\//i.test(String(attemptUrl || '')) || !window.nexora?.fetchUrl) {
	      return {};
	    }
	    const cachedProbe = getCachedStreamProbe(`movie:${attemptUrl}`);
	    if (cachedProbe) return { ...cachedProbe, probeCached: true };
	
	    try {
	      const response = await window.nexora.fetchUrl(attemptUrl, {
        method: 'GET',
        timeout: 10000,
        accept: 'video/*,application/vnd.apple.mpegurl,application/x-mpegURL,application/octet-stream,*/*',
        headers: {
          ...streamHeaders,
          Range: 'bytes=0-1023',
        },
      });
	      const probe = {
	        httpStatus: response?.status || '',
	        contentType: getHeaderValue(response?.headers, 'content-type'),
	        rangeSupport: getHeaderValue(response?.headers, 'accept-ranges'),
        contentRange: getHeaderValue(response?.headers, 'content-range'),
        bodyPreview: /json|text/i.test(getHeaderValue(response?.headers, 'content-type'))
          ? String(response?.body || '').slice(0, 240)
          : '',
        requestMethod: 'GET',
        proxied: isProxiedPlaybackUrl(attemptUrl),
	        playerEngineAttempted,
	        probeResult: response?.ok ? 'ok' : 'failed',
	      };
	      setCachedStreamProbe(`movie:${attemptUrl}`, probe);
	      return probe;
	    } catch (error) {
	      return {
        httpStatus: '',
        contentType: '',
        requestMethod: 'GET',
        playerEngineAttempted,
        probeResult: 'error',
        probeError: error?.name || 'probe-error',
      };
    }
  }, [media.type, streamHeaders]);

	  const probeLivePlaybackAttempt = useCallback(async (attemptUrl, playerEngineAttempted) => {
	    if (media.type !== 'live' || !/^https?:\/\//i.test(String(attemptUrl || '')) || !window.nexora?.fetchUrl) {
	      return {};
	    }
	    const cachedProbe = getCachedStreamProbe(`live:${attemptUrl}`);
	    if (cachedProbe) return { ...cachedProbe, probeCached: true };
	
	    try {
	      const response = await window.nexora.fetchUrl(attemptUrl, {
        method: 'GET',
        timeout: 10000,
        accept: 'video/mp2t,video/*,application/vnd.apple.mpegurl,application/x-mpegURL,application/octet-stream,*/*',
        headers: {
          ...streamHeaders,
          Range: 'bytes=0-1023',
        },
      });
	      const probe = {
	        httpStatus: response?.status || '',
	        contentType: getHeaderValue(response?.headers, 'content-type'),
        rangeSupport: getHeaderValue(response?.headers, 'accept-ranges'),
        contentRange: getHeaderValue(response?.headers, 'content-range'),
        bodyPreview: /json|text/i.test(getHeaderValue(response?.headers, 'content-type'))
          ? String(response?.body || '').slice(0, 240)
          : '',
        requestMethod: 'GET',
        proxied: isProxiedPlaybackUrl(attemptUrl),
	        playerEngineAttempted,
	        probeResult: response?.ok ? 'ok' : 'failed',
	      };
	      setCachedStreamProbe(`live:${attemptUrl}`, probe);
	      return probe;
	    } catch (error) {
      return {
        httpStatus: '',
        contentType: '',
        requestMethod: 'GET',
        playerEngineAttempted,
        probeResult: 'error',
        probeError: error?.name || 'probe-error',
      };
    }
  }, [media.type, streamHeaders]);

	  const probeSeriesPlaybackAttempt = useCallback(async (attemptUrl, playerEngineAttempted) => {
	    if (media.type !== 'series' || !/^https?:\/\//i.test(String(attemptUrl || '')) || !window.nexora?.fetchUrl) {
	      return {};
	    }
	    const cachedProbe = getCachedStreamProbe(`series:${attemptUrl}`);
	    if (cachedProbe) return { ...cachedProbe, probeCached: true };
	    try {
	      const response = await window.nexora.fetchUrl(attemptUrl, {
	        method: 'GET',
	        timeout: 10000,
	        accept: 'video/*,application/vnd.apple.mpegurl,application/x-mpegURL,application/octet-stream,*/*',
	        headers: { ...streamHeaders, Range: 'bytes=0-1023' },
	      });
	      const probe = {
	        httpStatus: response?.status || '',
	        contentType: getHeaderValue(response?.headers, 'content-type'),
	        rangeSupport: getHeaderValue(response?.headers, 'accept-ranges'),
	        contentRange: getHeaderValue(response?.headers, 'content-range'),
	        bodyPreview: /json|text/i.test(getHeaderValue(response?.headers, 'content-type'))
	          ? String(response?.body || '').slice(0, 240)
	          : '',
	        requestMethod: 'GET',
	        proxied: isProxiedPlaybackUrl(attemptUrl),
	        playerEngineAttempted,
	        probeResult: response?.ok ? 'ok' : 'failed',
	      };
	      setCachedStreamProbe(`series:${attemptUrl}`, probe);
	      return probe;
	    } catch (error) {
	      return {
	        httpStatus: '',
	        contentType: '',
	        requestMethod: 'GET',
	        playerEngineAttempted,
	        probeResult: 'error',
	        probeError: error?.name || 'probe-error',
	      };
	    }
	  }, [media.type, streamHeaders]);

  const needsAdvancedPlayer = useCallback((reason, details = {}) => {
    // A source that already produced playable output must not be reclassified
    // as a codec incompatibility solely because a near-end seek hit the
    // provider's final range/EOF boundary.
    if (details.nearEndSeekFailure === true) return false;
    const video = videoRef.current;
    const extension = getMediaExtension(media, sourceUrl);
    const errorCode = getVideoErrorCode(details.mediaError || video?.error);
    const noDecodedFrames = video ? video.videoWidth === 0 && video.videoHeight === 0 : false;
    const unsupportedBrowserContainer = isAdvancedPlayerContainer(extension);
    const failureReason = String(reason || '');
    const liveDecodeOrStartupFailure = media.type === 'live' && (
      /no video frames|could not decode|metadata|loading stream|mpeg-ts playback error/i.test(failureReason) ||
      (details.postReadyFailure === true && Number(details.decodedFrames || 0) === 0)
    );
    return (
      details.requiresAdvanced === true ||
      liveDecodeOrStartupFailure ||
      // A filename extension is not a codec guarantee. IPTV providers often
      // serve HEVC, AC-3/E-AC-3, or other Chromium-incompatible media in an
      // MP4 container. Treat a genuine unsupported-source error the same as
      // MKV/AVI so the bundled converter can make an H.264/AAC HLS stream.
      // Do not mask an HTTP failure by attempting conversion for it.
      (errorCode === 4 && (!details.httpStatus || Number(details.httpStatus) < 400)) ||
      (unsupportedBrowserContainer && errorCode === 4) ||
      (unsupportedBrowserContainer && /no video frames|unsupported container|unsupported codec|cannot decode/i.test(failureReason) && noDecodedFrames) ||
      (/metadata|loading stream/i.test(failureReason) && unsupportedBrowserContainer && details.httpStatus && Number(details.httpStatus) < 400)
    );
  }, [media, sourceUrl]);

  const tryNextPlaybackSource = useCallback((reason, details = {}) => {
    void reason;
    void details;
    if (sourceIndex + 1 >= playbackSources.length) return false;
    setStatus('Trying alternate stream format');
    setError('');
    setExternalStatus('');
    setSourceIndex((current) => current + 1);
    return true;
  }, [playbackSources.length, sourceIndex]);

  const playEpisode = useCallback((episode, options = {}) => {
    if (!episode?.streamUrl || !onChangeMedia) return;
    saveCurrentProgress();
    setNextEpisodePrompt(null);
    setNextEpisodeCountdown(null);
    onChangeMedia({
      ...episode,
      seriesTitle: episode.seriesTitle || media.seriesTitle,
      seriesId: episode.seriesId || media.seriesId,
      seriesArtworkUrl: media.seriesArtworkUrl || getArtwork(media),
      seriesEpisodes: episodeList,
      seriesNavigationComplete: media.seriesNavigationComplete === true || hydratedSeriesEpisodes.length > 0,
      resumeTime: options.resumeTime,
    });
  }, [episodeList, media, onChangeMedia, saveCurrentProgress]);

  useEffect(() => {
    if (!nextEpisodePrompt || settings?.autoNextEpisode === false) { setNextEpisodeCountdown(null); return undefined; }
    setNextEpisodeCountdown(10);
    const timer = window.setInterval(() => setNextEpisodeCountdown((value) => {
      if (value == null || value <= 1) { window.clearInterval(timer); playEpisode(nextEpisodePrompt, { resumeTime: 0 }); return null; }
      return value - 1;
    }), 1000);
    return () => window.clearInterval(timer);
  }, [nextEpisodePrompt, settings?.autoNextEpisode, playEpisode]);

  const playPreviousEpisode = useCallback(() => {
    if (previousSeasonEpisode) playEpisode(previousSeasonEpisode, { resumeTime: 0 });
  }, [playEpisode, previousSeasonEpisode]);

  const playNextEpisode = useCallback(() => {
    if (nextSeasonEpisode) playEpisode(nextSeasonEpisode, { resumeTime: 0 });
  }, [nextSeasonEpisode, playEpisode]);

  const applyResumeTime = useCallback(() => {
    if (media.type === 'live') return;
    const video = videoRef.current;
    const resumeTime = Number(media.resumeTime || media.progressSeconds || 0);
    if (!video || resumeAppliedRef.current || !canPersistProgress || resumeTime < 10) return;
    if (transcodeActiveRef.current) {
      resumeAppliedRef.current = true;
      return;
    }
    const duration = video.duration || knownMediaDuration || 0;
    if (duration && resumeTime >= duration - 5) return;

    video.currentTime = resumeTime;
    resumeAppliedRef.current = true;
    setStatus(`Resumed at ${formatTime(resumeTime)}`);
  }, [canPersistProgress, knownMediaDuration, media.progressSeconds, media.resumeTime, media.type]);

  const restartTranscodedPlayback = useCallback(async (logicalTime) => {
    if (!transcodeActiveRef.current || media.type === 'live') return false;
    const targetTime = Math.max(0, Math.min(
      Number(media.durationSeconds || media.duration || logicalTime) || logicalTime,
      Number(logicalTime) || 0,
    ));
    transcodeSeekIntentRef.current.set(targetTime);
    setIsLiveBuffering(true);
    setStatus(`Seeking to ${formatTime(targetTime)}`);
    setError('');
    setPlaybackFailureDetails(null);
    if (transcodeLaunchInFlightRef.current) return true;

    transcodeLaunchInFlightRef.current = true;

    try {
      let completed = false;
      while (transcodeSeekIntentRef.current.peek() && transcodeActiveRef.current) {
        const { targetTime: requestedTime } = transcodeSeekIntentRef.current.take();
        const transcodeSeekStartedAt = getPerfNow();
        renderHealthRef.current = { presentedFrames: 0, firstPresentedAt: 0, lastSample: null };

        // The manager removes the previous HLS session before replacing it.
        // Detach consumers first so they cannot keep requesting stale files.
        if (hlsRef.current) {
          hlsRef.current.stopLoad?.();
          hlsRef.current.detachMedia?.();
          hlsRef.current.destroy();
          hlsRef.current = null;
        }
        if (dashRef.current) {
          dashRef.current.reset();
          dashRef.current = null;
        }
        if (mpegtsRef.current) {
          mpegtsRef.current.pause?.();
          mpegtsRef.current.unload?.();
          mpegtsRef.current.detachMediaElement?.();
          mpegtsRef.current.destroy();
          mpegtsRef.current = null;
        }

        let result;
        try {
          result = await window.nexora?.startTranscodedPlayback?.({
            url: sourceUrl,
            mediaType: media.type || 'unknown',
            headers: streamHeaders,
            startTime: requestedTime,
            audioTrack: Math.max(0, selectedAudioTrack),
          });
        } catch (seekError) {
          result = { ok: false, error: seekError?.message };
        }

        const supersededBy = transcodeSeekIntentRef.current.peek()?.targetTime ?? null;
        console.info('NEXORA_TRANSCODE_METRIC', {
          phase: supersededBy == null ? 'seek-manager-ready' : 'seek-superseded',
          elapsedMs: Math.round(getPerfNow() - transcodeSeekStartedAt),
          mediaType: media.type || 'unknown',
          streamId: getSafeMediaStreamId(media),
          targetTime: requestedTime,
          supersededBy,
          manager: result?.metrics || null,
          ok: Boolean(result?.ok && result?.url),
        });

        // A newer pointer/keyboard seek arrived while FFmpeg was starting.
        // Never attach this stale result; the loop restarts for the last intent.
        if (supersededBy != null) continue;
        if (!result?.ok || !result.url) {
          throw new Error(result?.error || 'Unable to seek this converted stream.');
        }

        transcodeStartOffsetRef.current = Number(result.startTime || requestedTime);
        transcodePipelineMetricRef.current = {
          startedAt: getPerfNow(),
          targetTime: requestedTime,
          manager: result.metrics || null,
          logged: new Set(),
        };
        resumeAppliedRef.current = true;
        setStreamUrl(result.url);
        setStatus('Loading optimized stream');
        completed = true;
      }
      return completed;
    } catch (seekError) {
      if (!transcodeSeekIntentRef.current.peek()) {
        setIsLiveBuffering(false);
        setStatus('Seek failed');
        setError(seekError?.message || 'Unable to seek this converted stream.');
      }
      return false;
    } finally {
      transcodeLaunchInFlightRef.current = false;
    }
  }, [media.duration, media.durationSeconds, media.type, selectedAudioTrack, sourceUrl, streamHeadersKey]);

  const closePlayer = useCallback(async (destination = null) => {
    if (closingRef.current) return;
    closingRef.current = true;
    const video = videoRef.current;

    await runPlayerExitContract({
      destination,
      saveProgress: saveCurrentProgress,
      prepareUiForExit: () => {
        setPlayerChromeVisible(false);
        setNextEpisodePrompt(null);
        setPlayerPanel('none');
      },
      destroyPlaybackAdapters: () => {
        if (hlsRef.current) {
          hlsRef.current.stopLoad?.();
          hlsRef.current.detachMedia?.();
          hlsRef.current.destroy();
          hlsRef.current = null;
        }
        if (dashRef.current) {
          dashRef.current.reset();
          dashRef.current = null;
        }
        if (mpegtsRef.current) {
          mpegtsRef.current.pause?.();
          mpegtsRef.current.unload?.();
          mpegtsRef.current.detachMediaElement?.();
          mpegtsRef.current.destroy();
          mpegtsRef.current = null;
        }
        if (video) {
          video.pause();
          video.removeAttribute('src');
          video.srcObject = null;
        }
      },
      stopExternalResources: async () => {
        const cleanupTasks = [];
        if (mpvActiveRef.current || mpvActive) cleanupTasks.push(window.nexora?.stopMpvPlayback?.());
        if (transcodeActiveRef.current || transcodeLaunchInFlightRef.current) cleanupTasks.push(window.nexora?.stopTranscodedPlayback?.());
        if (castStatus?.active) cleanupTasks.push(window.nexora?.castStop?.());
        if (airplayStatus?.active) cleanupTasks.push(window.nexora?.airplayStop?.());
        const cleanupPromise = Promise.allSettled(cleanupTasks.filter(Boolean));
        await waitForCleanupAcknowledgement(cleanupPromise);
        mpvActiveRef.current = false;
        transcodeActiveRef.current = false;
        transcodeLaunchInFlightRef.current = false;
      },
      clearRuntimeState: () => {
        clearControlsHideTimer();
        transcodeSeekIntentRef.current.clear();
        transcodePipelineMetricRef.current = null;
        transcodeStartOffsetRef.current = 0;
      },
      exitFullscreen: async () => {
        if (document.fullscreenElement) await document.exitFullscreen();
      },
      completeExit: onBack,
    });
  }, [airplayStatus?.active, castStatus?.active, clearControlsHideTimer, mpvActive, onBack, saveCurrentProgress, setPlayerChromeVisible]);

  useEffect(() => {
    if (!exitRequest?.id) return;
    void closePlayer(exitRequest.destination || null);
  }, [closePlayer, exitRequest?.destination, exitRequest?.id]);

  useEffect(() => () => {
    clearControlsHideTimer();
    window.clearTimeout(seekFailureGraceTimerRef.current);
    seekInProgressRef.current = false;
    seekRecoveryRef.current = createSeekRecoveryState();
    if (mpvActiveRef.current) {
      void window.nexora?.stopMpvPlayback?.();
      mpvActiveRef.current = false;
    }
    if (transcodeActiveRef.current || transcodeLaunchInFlightRef.current) {
      void window.nexora?.stopTranscodedPlayback?.();
      transcodeActiveRef.current = false;
      transcodeLaunchInFlightRef.current = false;
      transcodeSeekIntentRef.current.clear();
      transcodePipelineMetricRef.current = null;
    }
  }, [clearControlsHideTimer]);

  useEffect(() => {
    function handleNavigationShortcut(event) {
      const isBackShortcut = event.key === 'BrowserBack' || (event.altKey && event.key === 'ArrowLeft');
      if (!isBackShortcut) return;
      event.preventDefault();
      void closePlayer();
    }

    window.addEventListener('keydown', handleNavigationShortcut);
    return () => window.removeEventListener('keydown', handleNavigationShortcut);
  }, [closePlayer]);

  useEffect(() => {
    function handlePlayerShortcut(event) {
      if (event.key === 'Escape') {
        if (statsOpen) {
          event.preventDefault();
          setStatsOpen(false);
          return;
        }
        if (playerPanel !== 'none') {
          event.preventDefault();
          closePlayerPanel();
          return;
        }
        if (nextEpisodePrompt) {
          event.preventDefault();
          dismissNextEpisodePrompt();
          return;
        }
        if (document.fullscreenElement) {
          event.preventDefault();
          void document.exitFullscreen().catch(() => {});
          revealControls(true);
          return;
        }
        if (mpvActiveRef.current && mpvControlsRef.current?.fullscreen) {
          event.preventDefault();
          void window.nexora?.mpvCommand?.(['cycle', 'fullscreen']);
          revealControls(true);
          return;
        }
        if (mpvActiveRef.current) {
          event.preventDefault();
          void closePlayer();
          return;
        }
        if (tvModeEnabled) {
          event.preventDefault();
          event.stopImmediatePropagation?.();
          void closePlayer();
          return;
        }
      }

      if (isPlayerShortcutEditableTarget(event.target) || event.metaKey || event.altKey) return;

      if (event.ctrlKey && event.key === 'ArrowLeft') {
        event.preventDefault();
        playPreviousEpisode();
        revealControls(true);
        return;
      }

      if (event.ctrlKey && event.key === 'ArrowRight') {
        event.preventDefault();
        playNextEpisode();
        revealControls(true);
        return;
      }

      if (event.ctrlKey || event.shiftKey) return;
      const action = getPlayerKeybindAction(event, playerKeybinds);
      if (!action) return;
      if (action.command === 'togglePip') { event.preventDefault(); void togglePip(); revealControls(); return; }

      if (media.type === 'live' && ['nextChannel', 'previousChannel', 'lastChannel'].includes(action.id)) {
        event.preventDefault();
        const currentId = media.id;
        const target = action.id === 'nextChannel'
          ? getNextLiveChannel(liveChannels, currentId)
          : action.id === 'previousChannel'
            ? getPreviousLiveChannel(liveChannels, currentId)
            : (() => {
              const lastId = toggleLastLiveChannel(liveHistoryRef.current, currentId);
              return liveChannels.find((channel) => channel.id === lastId) || null;
            })();
        if (target && target.id !== currentId) selectSurfChannel(target);
        if (target && target.id !== currentId) showLiveOverlay();
        revealControls();
        return;
      }

      if (mpvActiveRef.current) {
        event.preventDefault();
        if (action.command === 'togglePlayback') {
          void window.nexora?.mpvCommand?.(['cycle', 'pause']);
          flashFeedback('play-pause', { playing: !mpvControlsRef.current?.paused });
        } else if (action.command === 'seekForward' || action.command === 'seekBackward') {
          const delta = action.command === 'seekForward' ? 10 : -10;
          void window.nexora?.mpvCommand?.(['seek', delta, 'relative']);
          flashFeedback('skip', { direction: delta > 0 ? 'forward' : 'backward', seconds: 10 });
        } else if (action.command === 'volumeUp' || action.command === 'volumeDown') {
          const delta = action.command === 'volumeUp' ? 5 : -5;
          void window.nexora?.mpvCommand?.(['add', 'volume', delta]);
          flashFeedback('volume', { percent: Math.min(1, Math.max(0, (mpvControlsRef.current?.volume || 0) + delta) / 100) });
        } else if (action.command === 'toggleMute') {
          void window.nexora?.mpvCommand?.(['cycle', 'mute']);
          flashFeedback('volume', { percent: (mpvControlsRef.current?.volume || 0) / 100, muted: !mpvControlsRef.current?.muted });
        } else if (action.command === 'toggleFullscreen') {
          void window.nexora?.mpvCommand?.(['cycle', 'fullscreen']);
        }
        revealControls();
        return;
      }

      const nativeAirplayActive = airplayStatus?.active && airplayStatus.mode === 'native';
      if (nativeAirplayActive) {
        if (action.command === 'togglePlayback') {
          event.preventDefault();
          const nextPaused = !airplayControlsRef.current.paused;
          airplayControlsRef.current.paused = nextPaused;
          void sendAirplayCommand(nextPaused ? 'pause' : 'resume');
          flashFeedback('play-pause', { playing: !nextPaused });
          revealControls();
          return;
        }
        if ((action.command === 'seekForward' || action.command === 'seekBackward') && media.type !== 'live') {
          event.preventDefault();
          const delta = action.command === 'seekForward' ? 10 : -10;
          airplayControlsRef.current.currentTime = Math.max(0, airplayControlsRef.current.currentTime + delta);
          void sendAirplayCommand('skip', delta);
          flashFeedback('skip', { direction: delta < 0 ? 'backward' : 'forward', seconds: 10 });
          revealControls();
          return;
        }
        if (action.command === 'volumeUp' || action.command === 'volumeDown') {
          event.preventDefault();
          const delta = action.command === 'volumeUp' ? 0.05 : -0.05;
          const nextVolume = Math.min(1, Math.max(0, (airplayControlsRef.current.volume || 0) + delta));
          airplayControlsRef.current.volume = nextVolume;
          airplayControlsRef.current.muted = nextVolume === 0;
          void sendAirplayCommand('volume', nextVolume);
          flashFeedback('volume', { percent: nextVolume, muted: nextVolume === 0 });
          revealControls();
          return;
        }
        if (action.command === 'toggleMute') {
          event.preventDefault();
          const nextMuted = !airplayControlsRef.current.muted;
          airplayControlsRef.current.muted = nextMuted;
          void sendAirplayCommand('muted', nextMuted);
          flashFeedback('volume', { percent: airplayControlsRef.current.volume, muted: nextMuted });
          revealControls();
          return;
        }
        if (action.command === 'toggleFullscreen') {
          event.preventDefault();
          void toggleFullscreenRef.current();
          return;
        }
      }

      const video = videoRef.current;
      if (!video) return;

      event.preventDefault();
      if (action.command === 'togglePlayback') {
        if (video.paused) {
          void video.play().catch(() => {});
          flashFeedback('play-pause', { playing: true });
        } else {
          video.pause();
          flashFeedback('play-pause', { playing: false });
        }
        revealControls();
        return;
      }

      if (action.command === 'seekForward' || action.command === 'seekBackward') {
        if (media.type === 'live') return;
        const timeOffset = transcodeActiveRef.current ? transcodeStartOffsetRef.current : 0;
        const delta = action.command === 'seekForward' ? 10 : -10;
        const currentTime = (video.currentTime || 0) + timeOffset;
        const duration = knownMediaDuration || video.duration + timeOffset || 0;
        if (!Number.isFinite(duration) || duration <= 0) return;
        const target = getSeekTarget(currentTime, delta, duration);
        const localTarget = Math.max(0, target - timeOffset);
        let seekableEnd = 0;
        for (let index = 0; index < video.seekable.length; index += 1) {
          seekableEnd = Math.max(seekableEnd, video.seekable.end(index));
        }
        if (transcodeActiveRef.current && (
          (delta < 0 && target < timeOffset)
          || (delta > 0 && localTarget > seekableEnd + 0.25)
        )) {
          void restartTranscodedPlayback(target);
        } else {
          video.currentTime = localTarget;
        }
        flashFeedback('skip', { direction: delta > 0 ? 'forward' : 'backward', seconds: 10 });
        revealControls();
        return;
      }

      if (action.command === 'volumeUp' || action.command === 'volumeDown') {
        const delta = action.command === 'volumeUp' ? 0.05 : -0.05;
        video.volume = Math.min(1, Math.max(0, video.volume + delta));
        video.muted = video.volume === 0;
        flashFeedback('volume', { percent: video.volume, muted: video.muted });
        revealControls();
        return;
      }

      if (action.command === 'toggleMute') {
        video.muted = !video.muted;
        flashFeedback('volume', { percent: video.volume, muted: video.muted });
        revealControls();
        return;
      }

      if (action.command === 'toggleFullscreen') {
        void toggleFullscreenRef.current();
        revealControls();
      }
    }

    window.addEventListener('keydown', handlePlayerShortcut);
    return () => window.removeEventListener('keydown', handlePlayerShortcut);
  }, [airplayStatus?.active, airplayStatus?.mode, closePlayer, flashFeedback, knownMediaDuration, liveChannels, media.id, media.type, nextEpisodePrompt, playNextEpisode, playPreviousEpisode, playerKeybinds, playerPanel, restartTranscodedPlayback, revealControls, selectSurfChannel, sendAirplayCommand, showLiveOverlay, tvModeEnabled]);

  useEffect(() => () => {
    clearControlsHideTimer();
  }, [clearControlsHideTimer]);

  useEffect(() => {
    setSourceIndex(0);
    setSelectedQuality('Auto');
    setHlsLevels([]);
    clearControlsHideTimer();
    setPlayerChromeVisible(true);
  }, [clearControlsHideTimer, media.id, media.streamUrl, setPlayerChromeVisible]);

  useEffect(() => {
    playbackRateRef.current = playbackRate;
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    if (playerPanel !== 'audio') setShowAllAudioLanguages(false);
  }, [media.id, playerPanel]);

  useEffect(() => {
    seekInProgressRef.current = false;
    seekRecoveryRef.current = createSeekRecoveryState();
    window.clearTimeout(seekFailureGraceTimerRef.current);
    directAttempted.current = false;
    fallbackAttempted.current = false;
    startupRecoveryRef.current = createStartupRecoveryState();
    primarySucceededRef.current = false;
    primaryFailedRef.current = false;
    staleFailureLoggedRef.current = false;
    mpvLaunchInFlightRef.current = false;
    mpvLaunchKeyRef.current = '';
    mpvUserClosedRef.current = false;
    if (transcodeActiveRef.current || transcodeLaunchInFlightRef.current) {
      void window.nexora?.stopTranscodedPlayback?.();
    }
    transcodeActiveRef.current = false;
    transcodeLaunchInFlightRef.current = false;
    transcodeSeekIntentRef.current.clear();
    transcodePipelineMetricRef.current = null;
    transcodeStartOffsetRef.current = 0;
    activePlaybackEngineRef.current = 'none';
    if (mpvActiveRef.current) {
      void window.nexora?.stopMpvPlayback?.();
      mpvActiveRef.current = false;
      setMpvActive(false);
      setMpvPlaybackState('stopped');
      logEngineSwitch('new-stream-stopped-mpv', {
        from: 'mpv',
        to: 'none',
        mode: playbackEngineMode,
        mediaType: media.type || 'unknown',
        title: media.seriesTitle || media.title || 'Nexora',
        streamId: getSafeMediaStreamId(media),
      });
    }
    liveReconnectCountRef.current = 0;
    liveWaitingCountRef.current = 0;
    liveStalledCountRef.current = 0;
    liveSourceResetCountRef.current = 0;
    liveLastCurrentTimeRef.current = 0;
    liveProgressSampleRef.current = { currentTime: 0, wallClock: 0 };
    liveStuckStartRef.current = 0;
    liveStuckReconnectCountRef.current = 0;
    liveLastMetricsLogRef.current = 0;
    liveLastChaseRef.current = 0;
    liveLastRecoveryRef.current = 0;
    mpvLastSyncLogRef.current = 0;
    realPlaybackStartedRef.current = false;
    playbackStartedAtRef.current = '';
    renderHealthRef.current = { presentedFrames: 0, firstPresentedAt: 0, lastSample: null };
    lastProgressSaveRef.current = { mediaId: '', time: 0 };
    setPrimaryFallbackRequested(false);
  }, [mediaPlaybackKey, playbackEngineMode, sourceUrl]);

  useEffect(() => {
    let cancelled = false;
    const generation = playbackGenerationRef.next();
    const isCurrentGeneration = () => !cancelled && playbackGenerationRef.isCurrent(generation);
    setStreamUrl('');
    setStatus('Preparing stream');
    setRecoveryInFlight(false);
    setError('');
    setPlaybackFailureDetails(null);
    setExternalStatus('');
    setPlaybackActive(false);
    setPlayerChromeVisible(true);
    setNextEpisodePrompt(null);
    dismissedNextPromptRef.current = '';
    resumeAppliedRef.current = false;
    closingRef.current = false;

    if (!sourceUrl) {
      setError('Stream could not be loaded.');
      console.error('Nexora playback diagnostic.', {
        title: media.title,
        type: media.type,
        streamKind: media.type === 'series' ? 'series' : media.type === 'live' ? 'live' : 'movie',
        selectedLanguage: getMediaLanguageLabel(media.sourceItem || media),
        extension: getMediaExtension(media, sourceUrl) || 'unknown',
        urlMode: 'none',
        reason: 'Missing stream URL on media item.',
        playbackState: 'providerUnavailable',
      });
      return () => {
        cancelled = true;
      };
    }

    if (isLocalPlaybackUrl(sourceUrl) || media?.metadata?.offline) {
      // Downloaded media is already served directly by the local proxy
      // server (see DownloadsSection.jsx); routing it through getProxyUrl
      // again would double-wrap the URL.
      setStreamUrl(sourceUrl);
      return () => {
        cancelled = true;
      };
    }

    if (!getIsOnline()) {
      setStatus('Offline');
      setError('OFFLINE_NO_CONNECTION');
      checkConnectivityNow();
      console.warn('Nexora playback diagnostic.', {
        title: media.title,
        type: media.type,
        reason: 'Device appears offline; skipped stream load attempt.',
        playbackState: 'offline',
      });
      return () => {
        cancelled = true;
      };
    }

    if (media.type === 'live') {
      const clickedIdentity = media._liveClickedIdentity || getLiveChannelIdentity(media);
      const finalIdentity = media._liveFinalIdentity || getLiveChannelIdentity(media);
      const livePayload = {
        source: media._liveSelectionSource || 'unknown',
        resolvedFrom: media._liveResolvedFrom || 'clicked-object',
        clicked: compactLiveIdentity(clickedIdentity),
        final: compactLiveIdentity(finalIdentity),
        extension: getMediaExtension(media, sourceUrl) || 'unknown',
        liveMode: getLiveCatchupStatus(media),
      };
      const matches = (
        (clickedIdentity.id && finalIdentity.id && clickedIdentity.id === finalIdentity.id) ||
        (clickedIdentity.streamId && finalIdentity.streamId && clickedIdentity.streamId === finalIdentity.streamId) ||
        (clickedIdentity.tvgId && finalIdentity.tvgId && clickedIdentity.tvgId === finalIdentity.tvgId)
      );
      if (!matches) console.warn('LIVE_TV_MAPPING_MISMATCH', livePayload);
      else console.info('LIVE_TV_PLAYBACK_TARGET', livePayload);
    }

    getProxyUrl(sourceUrl, { headers: streamHeaders })
      .then((proxiedUrl) => {
        if (isCurrentGeneration()) {
          setStreamUrl(proxiedUrl);
        }
      })
      .catch(() => {
        if (isCurrentGeneration()) {
          console.warn('Nexora playback diagnostic.', {
            title: media.title,
            type: media.type,
            streamKind: media.type === 'series' ? 'series' : media.type === 'live' ? 'live' : 'movie',
            selectedLanguage: getMediaLanguageLabel(media.sourceItem || media),
            extension: getMediaExtension(media, sourceUrl) || 'unknown',
            urlMode: mustUseProxy(media) ? 'proxy-required' : 'direct',
            reason: mustUseProxy(media) ? 'Proxy URL creation failed. Direct playback blocked for VOD.' : 'Proxy URL creation failed. Trying direct stream.',
            proxyFailed: true,
          });
          if (mustUseProxy(media)) {
            setStatus('Proxy failed');
            setError('Nexora could not route this stream through the local proxy.');
            return;
          }
          directAttempted.current = true;
          setStatus('Trying direct stream');
          setStreamUrl(sourceUrl);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [mediaPlaybackKey, offlineRetryNonce, playbackRetryNonce, setPlayerChromeVisible, sourceUrl, streamHeadersKey]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return undefined;
    const isCurrentGeneration = (generation) => playbackGenerationRef.isCurrent(generation);
    console.info('ENGINE_SELECTION_STARTED', {
      engine: 'primary',
      mode: playbackEngineMode,
      mediaType: media.type || 'unknown',
      title: media.seriesTitle || media.title || 'Nexora',
      streamId: getSafeMediaStreamId(media),
    });
    activePlaybackEngineRef.current = 'primary';
    primarySucceededRef.current = false;
    primaryFailedRef.current = false;
    staleFailureLoggedRef.current = false;
    logEngineSwitch(primaryFallbackRequested ? `${playbackEngineMode}-mpv-unavailable-primary-fallback` : 'primary-selected', {
      from: mpvActiveRef.current ? 'mpv' : 'none',
      to: 'primary',
      mode: playbackEngineMode,
      mediaType: media.type || 'unknown',
      title: media.seriesTitle || media.title || 'Nexora',
      streamId: getSafeMediaStreamId(media),
    });
    video.pause();
    video.removeAttribute('src');
    video.src = '';
    video.load();

    fallbackAttempted.current = false;
    startupRecoveryRef.current = createStartupRecoveryState();
    setError('');
    setPlaybackFailureDetails(null);
    setExternalStatus('');
    setStatus('Loading stream');
    resumeAppliedRef.current = false;
    setSubtitleTracks([]);
    setAudioTracks([]);
    setHlsLevels([]);
    setSelectedAudioTrack(-1);

    if (hlsRef.current) {
      hlsRef.current.stopLoad?.();
      hlsRef.current.detachMedia?.();
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    if (dashRef.current) {
      dashRef.current.reset();
      dashRef.current = null;
    }
    if (mpegtsRef.current) {
      mpegtsRef.current.pause?.();
      mpegtsRef.current.unload?.();
      mpegtsRef.current.detachMediaElement?.();
      mpegtsRef.current.destroy();
      mpegtsRef.current = null;
    }

    const extension = getMediaExtension(media, sourceUrl);
    const isTrueLive = media.type === 'live' && getLiveCatchupStatus(media) === 'live';
	    const playbackEngineAttempted = (() => {
      if (isHlsStream && Hls.isSupported()) return 'hls.js';
      if (isDashStream) return 'dash.js';
      if (isMpegTsStream) return extension === 'flv' ? 'mpegts.js:flv' : 'mpegts.js:mpegts';
      if (isHlsStream && video.canPlayType('application/vnd.apple.mpegurl')) return 'native-hls';
      return 'native-video';
    })();
	    playbackEngineRef.current = playbackEngineAttempted;
    logDebugObject('info', 'NEXORA_HTML5_PLAYBACK_ATTEMPT', {
      title: media.seriesTitle || media.title || 'Nexora',
      mediaType: media.type || 'unknown',
      streamId: getSafeMediaStreamId(media),
      sourceUrl,
      playbackUrl: streamUrl,
      urlMode: isProxiedPlaybackUrl(streamUrl) ? 'proxied' : 'direct',
      extension: extension || 'unknown',
      detectedFormat: isHlsStream ? 'hls' : isDashStream ? 'dash' : isMpegTsStream ? 'mpeg-ts' : extension || 'native',
      engine: playbackEngineAttempted,
      headers: getRedactedHeaders(streamHeaders),
    });
	    console.info('ENGINE_SELECTION_DONE', {
	      engine: playbackEngineAttempted,
	      mode: playbackEngineMode,
	      mediaType: media.type || 'unknown',
	      title: media.seriesTitle || media.title || 'Nexora',
	      streamId: getSafeMediaStreamId(media),
	    });
	    playbackStartupMetricRef.current = {
	      startedAt: getPerfNow(),
	      logged: new Set(),
	      engine: playbackEngineAttempted,
	    };
	    logStartupMetric('attempt-start', { engine: playbackEngineAttempted });
	    streamProbeRef.current = null;

    let attemptActive = true;
    let readyHandled = false;
    let frameWatchdog = 0;
    let audioWatchdog = 0;
    let frameCallbackId = 0;
    let renderSampleTimer = 0;
    let delayedBlackLogged = false;
    let probePromise = null;
    let audioRecoveryAttempted = false;
    setIsLiveBuffering(false);

    const logTranscodePipelinePhase = (phase, details = {}) => {
      const metric = transcodePipelineMetricRef.current;
      if (!transcodeActiveRef.current || !metric?.startedAt || metric.logged.has(phase)) return;
      metric.logged.add(phase);
      const rendererElapsedMs = Math.round(getPerfNow() - metric.startedAt);
      console.info('NEXORA_TRANSCODE_METRIC', {
        phase,
        mediaType: media.type || 'unknown',
        streamId: getSafeMediaStreamId(media),
        targetTime: metric.targetTime,
        rendererElapsedMs,
        totalElapsedMs: Math.round(Number(metric.manager?.totalReadyMs || 0) + rendererElapsedMs),
        manager: metric.manager,
        ...details,
      });
    };

    if (media.type === 'movie') {
      console.info('NEXORA_MOVIE_PLAYBACK_ATTEMPT', {
        mediaType: media.type || 'movie',
        title: media.seriesTitle || media.title || 'Nexora',
        streamId: getSafeMediaStreamId(media),
        engine: playbackEngineAttempted,
        urlMode: isProxiedPlaybackUrl(streamUrl) ? 'proxied' : 'direct',
      });
	    } else if (media.type === 'series') {
	      probePromise = probeSeriesPlaybackAttempt(streamUrl, playbackEngineAttempted).then((probe) => {
	        if (!attemptActive) return probe;
        streamProbeRef.current = probe;
        logPlaybackDiagnostic('info', 'Series stream probe completed.', {
          ...probe,
          playbackState: 'probing',
          playerEngineAttempted: playbackEngineAttempted,
        });
        return probe;
      });
    } else if (media.type === 'live') {
      logPlaybackDiagnostic('info', 'Live TV playback attempt started.', {
        playbackState: 'loading',
        playerEngineAttempted: playbackEngineAttempted,
        liveMode: getLiveCatchupStatus(media),
      });
      probePromise = probeLivePlaybackAttempt(streamUrl, playbackEngineAttempted).then((probe) => {
        if (!attemptActive) return probe;
        streamProbeRef.current = probe;
        logPlaybackDiagnostic('info', 'Live TV stream probe completed.', {
          ...probe,
          playbackState: 'probing',
          playerEngineAttempted: playbackEngineAttempted,
          liveMode: getLiveCatchupStatus(media),
        });
        return probe;
      });
    }

    const getProbeDetails = async () => {
      if (!['movie', 'series', 'live'].includes(media.type)) return {};
      if (media.type === 'movie') {
        const probe = await probeMoviePlaybackAttempt(streamUrl, playbackEngineAttempted);
        if (attemptActive) streamProbeRef.current = probe;
        return probe;
      }
      if (media.type === 'series') {
        const probe = await probeSeriesPlaybackAttempt(streamUrl, playbackEngineAttempted);
        if (attemptActive) streamProbeRef.current = probe;
        return probe;
      }
      if (!probePromise) return {};
      return Promise.race([
        probePromise,
        new Promise((resolve) => {
          window.setTimeout(() => resolve(streamProbeRef.current || {}), 750);
        }),
      ]);
    };

    const logMovieVideoEvent = (eventName, details = {}) => {
      if (media.type !== 'movie') return;
      if (!details?.force) return;
      logPlaybackDiagnostic('info', `Movie video event: ${eventName}`, {
        playerEngineAttempted: playbackEngineAttempted,
        playbackState: eventName,
        ...details,
      });
    };

    const logLiveVideoEvent = (eventName, details = {}) => {
      if (media.type !== 'live') return;
      const metrics = getLivePlaybackMetrics(video, hlsRef.current);
      const qualityMetrics = getVideoQualityMetrics(video);
      const previousTime = liveLastCurrentTimeRef.current;
      liveLastCurrentTimeRef.current = metrics.currentTime;
      logPlaybackDiagnostic('info', `Live TV video event: ${eventName}`, {
        playerEngineAttempted: playbackEngineAttempted,
        playbackState: eventName,
        ...metrics,
        ...qualityMetrics,
        currentTimeBehavior: getLiveCurrentTimeBehavior(previousTime, metrics.currentTime),
        waitingEvents: liveWaitingCountRef.current,
        stalledEvents: liveStalledCountRef.current,
        reconnectCount: liveReconnectCountRef.current,
        sourceResetCount: liveSourceResetCountRef.current,
        liveMode: getLiveCatchupStatus(media),
        ...details,
      });
    };

    const logLiveMetricsSnapshot = (eventName = 'metrics') => {
      if (media.type !== 'live') return;
      const now = Date.now();
      if (now - liveLastMetricsLogRef.current < 5000) return;
      liveLastMetricsLogRef.current = now;
      logLiveVideoEvent(eventName);
    };

    const chaseLiveEdgeIfNeeded = () => {
      if (!isTrueLive) return;
      const now = Date.now();
      if (now - liveLastChaseRef.current < LIVE_HLS_SYNC_CONFIG.correctionCooldownMs) return;
      const metrics = getLivePlaybackMetrics(video, hlsRef.current);
      if (!metrics.liveEdgeDetected || !Number.isFinite(metrics.liveEdgeLatency)) return;

      if (playbackEngineAttempted === 'hls.js' && hlsRef.current) {
        const drift = Number(metrics.latencyDrift ?? metrics.liveEdgeLatency ?? 0);
        const desiredRate = playbackRateRef.current || 1;
        if (Number.isFinite(drift) && drift > LIVE_HLS_SYNC_CONFIG.hardLatencyDriftSeconds) {
          const targetTime = Number(hlsRef.current.liveSyncPosition || 0)
            || Math.max(0, metrics.bufferEnd - LIVE_HLS_SYNC_CONFIG.seekBehindLiveEdgeSeconds);
          if (targetTime > 0 && Math.abs(targetTime - video.currentTime) > 1.5) {
            liveLastChaseRef.current = now;
            video.currentTime = targetTime;
            video.playbackRate = desiredRate;
            logPlaybackDiagnostic('warn', 'Live TV HLS corrected severe latency drift.', {
              playbackState: 'hls-latency-hard-correction',
              playerEngineAttempted: playbackEngineAttempted,
              ...metrics,
              targetTime,
              desiredRate,
              waitingEvents: liveWaitingCountRef.current,
              stalledEvents: liveStalledCountRef.current,
              reconnectCount: liveReconnectCountRef.current,
              sourceResetCount: liveSourceResetCountRef.current,
            });
          }
          return;
        }

        if (Number.isFinite(drift) && drift > LIVE_HLS_SYNC_CONFIG.softLatencyDriftSeconds && !video.paused) {
          liveLastChaseRef.current = now;
          video.playbackRate = Math.max(desiredRate, LIVE_HLS_SYNC_CONFIG.maxLiveSyncPlaybackRate);
          logPlaybackDiagnostic('info', 'Live TV HLS gently correcting latency drift.', {
            playbackState: 'hls-latency-soft-correction',
            playerEngineAttempted: playbackEngineAttempted,
            ...metrics,
            desiredRate,
            correctionRate: video.playbackRate,
            waitingEvents: liveWaitingCountRef.current,
            stalledEvents: liveStalledCountRef.current,
            reconnectCount: liveReconnectCountRef.current,
            sourceResetCount: liveSourceResetCountRef.current,
          });
          return;
        }

        if (video.playbackRate > desiredRate && drift < 1.5) {
          video.playbackRate = desiredRate;
        }
        return;
      }

      if (metrics.liveEdgeLatency < LIVE_HLS_SYNC_CONFIG.mpegTsMaxLatencySeconds) return;

      if (playbackEngineAttempted.startsWith('mpegts.js')) {
        if (metrics.bufferEnd <= 0 || metrics.bufferLength < LIVE_HLS_SYNC_CONFIG.mpegTsMinBufferForChaseSeconds) return;
        const targetTime = Math.max(0, metrics.bufferEnd - LIVE_HLS_SYNC_CONFIG.seekBehindLiveEdgeSeconds);
        if (targetTime <= 0 || Math.abs(targetTime - video.currentTime) < 2) return;
        liveLastChaseRef.current = now;
        video.currentTime = targetTime;
        if (!video.paused && video.playbackRate < 1.05) video.playbackRate = Math.max(playbackRateRef.current || 1, 1.05);
        logPlaybackDiagnostic('warn', 'Live TV MPEG-TS chased buffered live edge.', {
          playbackState: 'live-edge-chase',
          playerEngineAttempted: playbackEngineAttempted,
          ...metrics,
          targetTime,
          waitingEvents: liveWaitingCountRef.current,
          stalledEvents: liveStalledCountRef.current,
          reconnectCount: liveReconnectCountRef.current,
          sourceResetCount: liveSourceResetCountRef.current,
        });
        return;
      }

      const targetTime = Math.max(0, metrics.liveEdge - 3);
      if (targetTime <= 0 || Math.abs(targetTime - video.currentTime) < 3) return;
      liveLastChaseRef.current = now;
      video.currentTime = targetTime;
      logPlaybackDiagnostic('warn', 'Live TV chased live edge.', {
        playbackState: 'live-edge-chase',
        playerEngineAttempted: playbackEngineAttempted,
        ...metrics,
        targetTime,
        waitingEvents: liveWaitingCountRef.current,
        stalledEvents: liveStalledCountRef.current,
        reconnectCount: liveReconnectCountRef.current,
        sourceResetCount: liveSourceResetCountRef.current,
      });
    };

    const resetLiveEdgePlayback = (reason = 'dead-stream') => {
      if (!isTrueLive) return false;
      const now = Date.now();
      if (now - liveLastRecoveryRef.current < 25000) return false;
      const metrics = getLivePlaybackMetrics(video, hlsRef.current);
      if (metrics.bufferLength > 0.75 && video.readyState >= 2) {
        logPlaybackDiagnostic('info', 'Live TV restart skipped because buffered playback is still available.', {
          playbackState: 'restart-skipped',
          playerEngineAttempted: playbackEngineAttempted,
          reason,
          ...metrics,
          waitingEvents: liveWaitingCountRef.current,
          stalledEvents: liveStalledCountRef.current,
          reconnectCount: liveReconnectCountRef.current,
          sourceResetCount: liveSourceResetCountRef.current,
        });
        return false;
      }
      if (hlsRef.current) {
        liveReconnectCountRef.current += 1;
        liveLastRecoveryRef.current = now;
        liveLastChaseRef.current = 0;
        logPlaybackDiagnostic('warn', 'Live TV resetting HLS playback to live edge.', {
          playbackState: 'live-edge-reset',
          playerEngineAttempted: playbackEngineAttempted,
          reason,
          ...metrics,
          waitingEvents: liveWaitingCountRef.current,
          stalledEvents: liveStalledCountRef.current,
          reconnectCount: liveReconnectCountRef.current,
          sourceResetCount: liveSourceResetCountRef.current,
        });
        hlsRef.current.startLoad(-1);
        return true;
      }
      if (mpegtsRef.current) {
        liveReconnectCountRef.current += 1;
        liveLastRecoveryRef.current = now;
        liveLastChaseRef.current = 0;
        logPlaybackDiagnostic('warn', 'Live TV resetting MPEG-TS playback to live edge.', {
          playbackState: 'live-edge-reset',
          playerEngineAttempted: playbackEngineAttempted,
          reason,
          ...metrics,
          waitingEvents: liveWaitingCountRef.current,
          stalledEvents: liveStalledCountRef.current,
          reconnectCount: liveReconnectCountRef.current,
          sourceResetCount: liveSourceResetCountRef.current,
        });
        liveSourceResetCountRef.current += 1;
        mpegtsRef.current.pause?.();
        mpegtsRef.current.unload?.();
        mpegtsRef.current.load?.();
        mpegtsRef.current.play?.().catch?.(() => {});
        return true;
      }
      return false;
    };

    const playWhenReady = () => {
      window.clearTimeout(loadTimeout);
      applyResumeTime();
      video.play().catch((playError) => {
        logPlaybackDiagnostic('warn', 'Stream is ready but autoplay was blocked or delayed.', {
          playbackState: 'ready',
          error: playError?.message || '',
        });
        const unsupportedContainer = isAdvancedPlayerContainer(getMediaExtension(media, sourceUrl));
        if (unsupportedContainer) {
          void failPlayback('Chromium rejected this media container after reporting it ready.', {
            mediaError: playError,
            readyState: video.readyState,
            networkState: video.networkState,
            requiresAdvanced: true,
            postReadyFailure: true,
          });
          return;
        }
        setStatus('Ready to play');
      });
      revealControls();
    };

    const recoverVODStartup = (reason, details = {}) => {
      const mediaErrorCode = getVideoErrorCode(details.mediaError || video.error);
      if (!shouldRecoverVODStartup({
        mediaType: media.type,
        realPlaybackStarted: realPlaybackStartedRef.current,
        mediaErrorCode,
        state: startupRecoveryRef.current,
      })) return false;

      startupRecoveryRef.current = consumeStartupRecovery(startupRecoveryRef.current);
      setRecoveryInFlight(true);
      setError('');
      setPlaybackFailureDetails(null);
      setStatus('Recovering stream');
      setIsLiveBuffering(true);
      logPlaybackDiagnostic('warn', 'Recovering VOD startup after transient media decode failure.', {
        playbackState: 'startup-recovering',
        startupRecoveryAttempt: startupRecoveryRef.current.attempts,
        startupRecoveryReason: reason,
        mediaErrorCode,
        readyState: video.readyState,
        networkState: video.networkState,
      });

      // Preserve the current adapter and source whenever possible. A single
      // reload lets providers with a malformed/empty byte-zero response
      // satisfy a fresh range request, which is the same condition that made
      // a later user seek recover these streams in the field.
      const hls = hlsRef.current;
      if (hls) {
        hls.stopLoad?.();
        hls.recoverMediaError?.();
        hls.startLoad?.(media.type === 'live' ? -1 : Math.max(0, Number(video.currentTime) || 0));
      } else {
        video.load();
      }
      video.play().catch(() => {});
      return true;
    };

    const restorePendingSeekTarget = () => {
      const pending = seekRecoveryRef.current;
      if (!pending?.recovering || pending.target === null || media.type === 'live') return false;
      const target = Math.max(0, Number(pending.target) || 0);
      if (video.readyState < 1) return false;
      const duration = Number(video.duration || media.durationSeconds || media.duration || 0);
      const boundedTarget = clampVODSeekTarget(target, duration || target);
      try {
        if (Math.abs(Number(video.currentTime || 0) - boundedTarget) > 0.75) video.currentTime = boundedTarget;
        if (video.paused) video.play().catch(() => {});
      } catch {
        return false;
      }
      return true;
    };

    const recoverVODSeek = (reason, details = {}) => {
      if (!shouldRecoverPostSeekFailure(seekRecoveryRef.current, {
        mediaType: media.type,
        realPlaybackStarted: realPlaybackStartedRef.current,
        details,
      })) return false;
      const nextState = consumeSeekRecovery(seekRecoveryRef.current);
      if (!nextState) return false;
      seekRecoveryRef.current = nextState;
      const recoveryGeneration = playbackGenerationRef.current();
      setRecoveryInFlight(true);
      setError('');
      setPlaybackFailureDetails(null);
      setIsLiveBuffering(true);
      setStatus('Recovering seek');
      logPlaybackDiagnostic('warn', 'Recovering VOD playback after a post-seek media failure.', {
        playbackState: 'seek-recovering',
        seekRecoveryAttempt: nextState.attempts,
        seekTarget: nextState.target,
        seekRecoveryReason: reason,
        mediaErrorCode: getVideoErrorCode(details.mediaError || video.error),
      });
      const hls = hlsRef.current;
      if (hls) {
        hls.stopLoad?.();
        hls.recoverMediaError?.();
        hls.startLoad?.(Math.max(0, nextState.target || 0));
      } else {
        video.load();
      }
      restorePendingSeekTarget();
      window.setTimeout(() => {
        if (!attemptActive || !playbackGenerationRef.isCurrent(recoveryGeneration)) return;
        restorePendingSeekTarget();
        video.play().catch(() => {});
      }, 350);
      return true;
    };

    const failPlayback = async (reason, details = {}) => {
      if (recoverVODSeek(reason, details)) return;
      const seekGraceRemaining = getSeekGraceRemaining(seekRecoveryRef.current);
      if (shouldDeferSeekFailure(seekRecoveryRef.current, Date.now(), details)) {
        window.clearTimeout(seekFailureGraceTimerRef.current);
        setIsLiveBuffering(true);
        setStatus('Seeking');
        setError('');
        setPlaybackFailureDetails(null);
        const seekId = seekRecoveryRef.current.id;
        seekFailureGraceTimerRef.current = window.setTimeout(() => {
          if (seekRecoveryRef.current.id !== seekId) return;
          void failPlayback(reason, { ...details, seekGraceExpired: true });
        }, seekGraceRemaining);
        return;
      }
      const startupRecoveryAllowed = details.terminal !== true
        && Number(details.httpStatus || details.hlsError?.response?.code || 0) < 400;
      if (startupRecoveryAllowed && recoverVODStartup(reason, details)) return;
      if (details.terminal || details.postReadyFailure || details.requiresAdvanced) recordPlaybackHealthEvent(PLAYBACK_HEALTH_EVENTS.PLAYBACK_START_FAILURE, { mediaClass: media.type === 'live' ? 'Live' : media.type === 'movie' ? 'Movie' : 'Series', playbackMethod: playbackEngineRef.current || 'auto', error: reason });
      if (fallbackAttempted.current) return;
      if (!details.coordinated) {
        await streamRescueRef.current?.recover({
          reason,
          retryPrimary: async () => {
            await failPlayback(reason, { ...details, coordinated: true });
            return true;
          },
          fallback: async () => false,
        });
        return;
      }
      const allowPostReadyFailure = details.postReadyFailure === true;
      if ((activePlaybackEngineRef.current !== 'primary' || primarySucceededRef.current) && !allowPostReadyFailure) {
        // The target engine is the same as the current one (from === to) —
        // this is a no-op by definition, never something to act on. Log it
        // once per attempt instead of on every call: a stale error source
        // (e.g. a late/non-fatal hls.js event firing after primary already
        // succeeded) can otherwise re-enter here on every occurrence and
        // flood the console without ever actually switching anything.
        if (!staleFailureLoggedRef.current) {
          staleFailureLoggedRef.current = true;
          logEngineSwitch('ignored-stale-primary-failure', {
            from: activePlaybackEngineRef.current,
            to: activePlaybackEngineRef.current,
            mode: playbackEngineMode,
            mediaType: media.type || 'unknown',
            title: media.seriesTitle || media.title || 'Nexora',
            streamId: getSafeMediaStreamId(media),
          });
        }
        return;
      }
      const probe = await getProbeDetails();
      const diagnosticDetails = {
        ...probe,
        ...details,
        playerEngineAttempted: playbackEngineAttempted,
      };
      logStreamError(reason, diagnosticDetails);
      setPlaybackFailureDetails(diagnosticDetails);
      const videoErrorCode = getVideoErrorCode(diagnosticDetails.mediaError || video.error);
      const hlsHttpStatus = Number(
        diagnosticDetails.hlsError?.response?.code ||
        diagnosticDetails.hlsError?.networkDetails?.status ||
        0,
      );
      const nearEndSeekFailure = media.type !== 'live'
        && isNearVODEndTarget(seekRecoveryRef.current.target, video.duration || media.durationSeconds || media.duration || 0);
      const requiresAdvancedFallback = needsAdvancedPlayer(reason, { ...diagnosticDetails, nearEndSeekFailure });
      if (!requiresAdvancedFallback && !mustUseProxy(media) && !directAttempted.current && streamUrl !== sourceUrl) {
        directAttempted.current = true;
        setStatus('Trying direct stream');
        setError('');
        setPlaybackFailureDetails(null);
        setExternalStatus('');
        setStreamUrl(sourceUrl);
        return;
      }
      if (tryNextPlaybackSource(reason, diagnosticDetails)) return;
      fallbackAttempted.current = true;
      primaryFailedRef.current = true;
      setRecoveryInFlight(true);
      if (requiresAdvancedFallback) {
        const showAdvancedFailureMessage = (mpvError) => {
          const hlsType = diagnosticDetails.hlsError?.type || '';
          const hlsDetail = diagnosticDetails.hlsError?.details || '';
          if (diagnosticDetails.audioDecodedByteCount === 0 || /no audio|audio codec/i.test(String(reason || ''))) {
            setError('Video is playing, but Chromium could not decode the audio track. Try another audio track or another version of this stream.');
          } else if (hlsType === 'networkError' || [2].includes(videoErrorCode)) {
            setError('This stream could not be fetched. The provider may require headers, authentication, or a reachable proxy URL.');
          } else if ([401, 403].includes(Number(diagnosticDetails.httpStatus || diagnosticDetails.hlsError?.response?.code || 0))) {
            setError('This provider blocked the stream for the current account or request headers.');
          } else if (String(hlsDetail).includes('manifest')) {
            setError('This stream manifest could not be parsed by the in-app player.');
          } else if (diagnosticDetails.contentType?.includes('json') || diagnosticDetails.contentType?.startsWith('text/')) {
            setError('The provider returned a non-video response instead of media. Check account access, IP authorization, or provider limits.');
          } else {
            setError(mpvError || 'This stream reached the in-app player, but Chromium did not decode video frames.');
          }
          setStatus('Playback failed');
          setExternalStatus('');
        };

        // Both failure modes this branch covers (hard codec failure and
        // silent no-decoded-audio) are exactly what Nexora Player (mpv) is
        // for. Try it instead of just reporting an error — the frame/audio
        // watchdogs above can both land here close together for the same
        // source, so dedupe on a launch key rather than firing twice.
        const launchKey = `${sourceIndex}:${sourceUrl}`;
        if (mpvLaunchInFlightRef.current && mpvLaunchKeyRef.current === launchKey) {
          return;
        }
        mpvLaunchInFlightRef.current = true;
        mpvLaunchKeyRef.current = launchKey;
        const fallbackGeneration = playbackGenerationRef.current();

        const transcodeResumeTime = media.type === 'live'
          ? 0
          : Math.max(0, Number(video.currentTime || media.resumeTime || media.progressSeconds || 0));

        // Hand off fully to the fallback — leaving Chromium's current engine running here
        // meant both engines decoded and played the same stream at once
        // (duplicate/silent-vs-audible audio, wasted decode). Same teardown
        // closePlayer() uses, minus onBack()/saveCurrentProgress() since the
        // player itself is staying open, just switching engines.
        if (hlsRef.current) {
          hlsRef.current.stopLoad?.();
          hlsRef.current.detachMedia?.();
          hlsRef.current.destroy();
          hlsRef.current = null;
        }
        if (dashRef.current) {
          dashRef.current.reset();
          dashRef.current = null;
        }
        if (mpegtsRef.current) {
          mpegtsRef.current.pause?.();
          mpegtsRef.current.unload?.();
          mpegtsRef.current.detachMediaElement?.();
          mpegtsRef.current.destroy();
          mpegtsRef.current = null;
        }
        video.pause();
        video.removeAttribute('src');
        video.srcObject = null;

        setStatus(transcodeActiveRef.current ? 'Loading' : 'Buffering');
        setIsLiveBuffering(!transcodeActiveRef.current);
        setExternalStatus('');

        const candidates = playbackSources
          .map((url) => ({ url, headers: streamHeaders }))
          .filter((candidate) => candidate.url);

        void (async () => {
          if (!playbackGenerationRef.isCurrent(fallbackGeneration)) {
            mpvLaunchInFlightRef.current = false;
            return;
          }
          let result;
          if (!transcodeActiveRef.current && !transcodeLaunchInFlightRef.current && window.nexora?.startTranscodedPlayback) {
            const transcodeStartedAt = getPerfNow();
            transcodeLaunchInFlightRef.current = true;
            try {
              result = await window.nexora.startTranscodedPlayback({
                url: sourceUrl,
                title: media.seriesTitle || media.title || 'Nexora',
                mediaType: media.type || 'unknown',
                headers: streamHeaders,
                startTime: transcodeResumeTime,
                audioTrack: Math.max(0, selectedAudioTrack),
              });
            } catch {
              result = { ok: false };
            }
            transcodeLaunchInFlightRef.current = false;
            if (!playbackGenerationRef.isCurrent(fallbackGeneration)) {
              await window.nexora?.stopTranscodedPlayback?.();
              mpvLaunchInFlightRef.current = false;
              return;
            }
            console.info('NEXORA_TRANSCODE_METRIC', {
              phase: 'startup-ready',
              elapsedMs: Math.round(getPerfNow() - transcodeStartedAt),
              mediaType: media.type || 'unknown',
              streamId: getSafeMediaStreamId(media),
              startTime: transcodeResumeTime,
              manager: result?.metrics || null,
              ok: Boolean(result?.ok && result?.url),
            });
            if (result?.ok && result.url) {
              transcodeActiveRef.current = true;
              transcodeStartOffsetRef.current = Number(result.startTime || 0);
              transcodePipelineMetricRef.current = {
                startedAt: getPerfNow(),
                targetTime: transcodeResumeTime,
                manager: result.metrics || null,
                logged: new Set(),
              };
              mpvLaunchInFlightRef.current = false;
              activePlaybackEngineRef.current = 'none';
              setStatus('Loading optimized stream');
              setRecoveryInFlight(false);
              setError('');
              setPlaybackFailureDetails(null);
              setStreamUrl(result.url);
              return;
            }
          }

          try {
            result = await window.nexora?.startMpvPlayback?.({
              url: sourceUrl,
              title: media.seriesTitle || media.title || 'Nexora',
              mediaType: media.type || 'unknown',
              headers: streamHeaders,
              candidates: candidates.length ? candidates : [{ url: sourceUrl, headers: streamHeaders }],
            });
            if (!playbackGenerationRef.isCurrent(fallbackGeneration)) {
              await window.nexora?.stopMpvPlayback?.();
              mpvLaunchInFlightRef.current = false;
              return;
            }
          } catch {
            result = { ok: false };
          }
          if (!result?.ok) {
            mpvLaunchInFlightRef.current = false;
            setRecoveryInFlight(false);
            showAdvancedFailureMessage(result?.error);
          }
          // On success, onPlaybackEvent's 'status'/'starting' -> 'loaded'/
          // 'error' handlers (already implemented above) own all subsequent
          // UI state transitions.
        })();
        return;
      }
      const httpStatus = Number(diagnosticDetails.httpStatus || hlsHttpStatus || 0);
      const contentType = String(diagnosticDetails.contentType || '').toLowerCase();
      if ([401, 403].includes(httpStatus)) {
        setError('This provider blocked the stream for the current account or request headers.');
      } else if (httpStatus === 404) {
        setError('This provider listed the item, but the stream is no longer available.');
      } else if (contentType.includes('json') || contentType.startsWith('text/')) {
        setError('The provider returned a non-video response for this stream. Check the playback diagnostics for the response body preview.');
      } else if (videoErrorCode === 2 || diagnosticDetails.hlsError?.type === 'networkError') {
        setError('This stream could not be fetched. The provider may require headers, authentication, or a reachable proxy URL.');
      } else if (videoErrorCode === 4) {
        setError('The browser could not use this stream URL or manifest. Check the logged MIME type, extension, and manifest details.');
      } else if (videoErrorCode === 3) {
        setError('Chromium reported a decode error for this stream. The logged media details should confirm whether it is a codec issue.');
      } else {
        setError('Stream could not be loaded. Check the playback diagnostics for the exact network, manifest, or media error.');
      }
      setRecoveryInFlight(false);
      setStatus('Playback failed');
      setExternalStatus('');
    };

    const loadGeneration = playbackGenerationRef.current();
    const loadTimeout = window.setTimeout(() => {
      if (!playbackGenerationRef.isCurrent(loadGeneration)) return;
      if (video.readyState >= 1) {
        handleStreamReady('readyState-timeout-recovery');
        return;
      }
      void failPlayback('Timed out while loading stream metadata.', {
        readyState: video.readyState,
        networkState: video.networkState,
        requiresAdvanced: media.type === 'live' || isAdvancedPlayerContainer(getMediaExtension(media, sourceUrl)),
        postReadyFailure: primarySucceededRef.current,
      });
    }, media.type === 'movie' ? 15000 : media.type === 'live' ? 14000 : 20000);

    const startFrameWatchdog = () => {
      window.clearTimeout(frameWatchdog);
      window.clearTimeout(audioWatchdog);
      if (!['movie', 'series', 'live'].includes(media.type)) return;
      const requiresAdvancedContainer = isAdvancedPlayerContainer(getMediaExtension(media, sourceUrl));
      if (media.type !== 'live' && !requiresAdvancedContainer) return;
      const watchdogGeneration = playbackGenerationRef.current();
      frameWatchdog = window.setTimeout(() => {
        if (!playbackGenerationRef.isCurrent(watchdogGeneration)) return;
        if (video.ended) return;
        if (video.paused && !requiresAdvancedContainer) return;
        const qualityMetrics = getVideoQualityMetrics(video);
        const frameSample = sampleVideoFrameAppearance(video);
        renderHealthRef.current.lastSample = frameSample;
        const health = classifyPlaybackHealth({
          paused: video.paused,
          ended: video.ended,
          readyState: video.readyState,
          videoWidth: video.videoWidth,
          videoHeight: video.videoHeight,
          decodedFrames: qualityMetrics.decodedFrames,
          presentedFrames: renderHealthRef.current.presentedFrames,
          audioDecodedBytes: typeof video.webkitAudioDecodedByteCount === 'number'
            ? video.webkitAudioDecodedByteCount
            : null,
          frameSample,
        });
        console.info('NEXORA_VIDEO_RENDER_HEALTH', {
          phase: 'watchdog',
          engine: playbackEngineAttempted,
          mediaType: media.type || 'unknown',
          streamId: getSafeMediaStreamId(media),
          readyState: video.readyState,
          networkState: video.networkState,
          videoWidth: video.videoWidth,
          videoHeight: video.videoHeight,
          ...qualityMetrics,
          presentedFrames: renderHealthRef.current.presentedFrames,
          firstPresentedElapsedMs: renderHealthRef.current.firstPresentedAt
            ? Math.round(renderHealthRef.current.firstPresentedAt - playbackStartupMetricRef.current.startedAt)
            : null,
          frameSample,
          ...health,
        });
        const hasDimensions = video.videoWidth > 0 && video.videoHeight > 0;
        const hasDecodedFrames = !Number.isFinite(qualityMetrics.decodedFrames) || qualityMetrics.decodedFrames > 0;
        if (hasDimensions && (media.type !== 'live' || hasDecodedFrames)) return;
        const reason = media.type === 'live'
          ? 'Live stream is playing audio but no video frames were decoded by Chromium.'
          : 'Stream started but no video frames were decoded. The file may use an unsupported container or codec.';
        void failPlayback(reason, {
          readyState: video.readyState,
          networkState: video.networkState,
          videoWidth: video.videoWidth,
          videoHeight: video.videoHeight,
          decodedFrames: qualityMetrics.decodedFrames,
          droppedFrames: qualityMetrics.droppedFrames,
          audioDecodedByteCount: typeof video.webkitAudioDecodedByteCount === 'number'
            ? video.webkitAudioDecodedByteCount
            : null,
          requiresAdvanced: true,
          postReadyFailure: true,
        });
      }, media.type === 'live' ? 6500 : 4500);
    };

    const observeFirstPresentedFrame = () => {
      if (renderHealthRef.current.firstPresentedAt || frameCallbackId) return;
      if (typeof video.requestVideoFrameCallback !== 'function') return;
      frameCallbackId = video.requestVideoFrameCallback((_now, metadata = {}) => {
        frameCallbackId = 0;
        if (!attemptActive || renderHealthRef.current.firstPresentedAt) return;
        const firstPresentedAt = getPerfNow();
        const presentedFrames = Math.max(1, Number(metadata.presentedFrames || 1));
        const qualityMetrics = getVideoQualityMetrics(video);
        const frameSample = sampleVideoFrameAppearance(video);
        renderHealthRef.current = { presentedFrames, firstPresentedAt, lastSample: frameSample };
        const health = classifyPlaybackHealth({
          paused: video.paused,
          ended: video.ended,
          readyState: video.readyState,
          videoWidth: video.videoWidth,
          videoHeight: video.videoHeight,
          decodedFrames: qualityMetrics.decodedFrames,
          presentedFrames,
          audioDecodedBytes: typeof video.webkitAudioDecodedByteCount === 'number'
            ? video.webkitAudioDecodedByteCount
            : null,
          frameSample,
        });
        logStartupMetric('first-video-frame', {
          engine: playbackEngineAttempted,
          mediaTime: Number(metadata.mediaTime || video.currentTime || 0),
          presentedFrames,
        });
        logTranscodePipelinePhase('first-presented-frame', {
          mediaTime: Number(metadata.mediaTime || video.currentTime || 0),
          logicalMediaTime: transcodeStartOffsetRef.current + Number(metadata.mediaTime || video.currentTime || 0),
          positionErrorMs: Math.round(1000 * (
            transcodeStartOffsetRef.current
            + Number(metadata.mediaTime || video.currentTime || 0)
            - Number(transcodePipelineMetricRef.current?.targetTime || 0)
          )),
          presentedFrames,
        });
        console.info('NEXORA_VIDEO_RENDER_HEALTH', {
          phase: 'first-presented-frame',
          engine: playbackEngineAttempted,
          mediaType: media.type || 'unknown',
          streamId: getSafeMediaStreamId(media),
          readyState: video.readyState,
          networkState: video.networkState,
          videoWidth: video.videoWidth,
          videoHeight: video.videoHeight,
          ...qualityMetrics,
          presentedFrames,
          firstPresentedElapsedMs: Math.round(firstPresentedAt - playbackStartupMetricRef.current.startedAt),
          frameSample,
          ...health,
        });
      });
    };

    // Chromium can successfully decode and display video while silently
    // failing to decode the audio track (common with AC3/EAC3 audio muxed
    // into MP4/TS by IPTV providers) — no error event fires, so the frame
    // watchdog above never catches it. Fall back to the native advanced
    // player (which decodes audio itself) whenever video is clearly playing
    // but zero audio bytes have been decoded. Live channels hit this just as
    // often as VOD (IPTV providers commonly mux AC3/EAC3 into live TS feeds
    // too), so this previously excluded 'live' for no functional reason —
    // that gap is exactly why audio would silently drop on some channels
    // with no way to recover short of manually switching sources.
    const startAudioWatchdog = () => {
      window.clearTimeout(audioWatchdog);
      if (!['movie', 'series', 'live'].includes(media.type)) return;
      if (typeof video.webkitAudioDecodedByteCount !== 'number') return;
      const watchdogGeneration = playbackGenerationRef.current();
      audioWatchdog = window.setTimeout(() => {
        if (!playbackGenerationRef.isCurrent(watchdogGeneration)) return;
        if (video.paused || video.ended) return;
        if (video.videoWidth === 0 || video.videoHeight === 0) return;
        if (video.webkitAudioDecodedByteCount > 0) return;
        const hls = hlsRef.current;
        const hlsAudioTracks = Array.isArray(hls?.audioTracks) ? hls.audioTracks : [];
        if (hls && hlsAudioTracks.length > 1 && !audioRecoveryAttempted) {
          audioRecoveryAttempted = true;
          const currentTrack = Number.isInteger(hls.audioTrack) && hls.audioTrack >= 0 ? hls.audioTrack : 0;
          const nextTrack = hlsAudioTracks.findIndex((_track, index) => index !== currentTrack);
          if (nextTrack >= 0) {
            hls.audioTrack = nextTrack;
            setSelectedAudioTrack(nextTrack);
            setStatus('Trying another audio track');
            logPlaybackDiagnostic('warn', 'No decoded audio; switching HLS audio track.', {
              playbackState: 'audio-track-recovery',
              playerEngineAttempted: playbackEngineAttempted,
              audioDecodedByteCount: video.webkitAudioDecodedByteCount,
              fromAudioTrack: currentTrack,
              toAudioTrack: nextTrack,
              audioTrackCount: hlsAudioTracks.length,
            });
            startAudioWatchdog();
            return;
          }
        }
        void failPlayback('Stream is playing video but no audio was decoded by the browser. The audio codec may be unsupported.', {
          readyState: video.readyState,
          networkState: video.networkState,
          audioDecodedByteCount: video.webkitAudioDecodedByteCount,
          requiresAdvanced: true,
          postReadyFailure: true,
        });
      }, 6000);
    };

    function handleStreamReady(reason = 'media-ready') {
      if (readyHandled) return;
      if (activePlaybackEngineRef.current !== 'primary') return;
      readyHandled = true;
      primarySucceededRef.current = true;
      primaryFailedRef.current = false;
      mpvLaunchKeyRef.current = '';
      setStatus('Ready');
      logPlaybackDiagnostic('info', 'Stream ready.', {
        reason,
        playbackState: 'ready',
      });
      logEngineSwitch('primary-succeeded', {
        from: 'primary',
        to: 'primary',
        mode: playbackEngineMode,
        mediaType: media.type || 'unknown',
        title: media.seriesTitle || media.title || 'Nexora',
        streamId: getSafeMediaStreamId(media),
      });
      playWhenReady();
    }

	    const onLoadedMetadata = () => {
	      restorePendingSeekTarget();
	      logMovieVideoEvent('loadedmetadata');
	      logLiveVideoEvent('loadedmetadata');
	      logStartupMetric('loadedmetadata', { engine: playbackEngineAttempted });
	      logTranscodePipelinePhase('hls-loadedmetadata');
	      handleStreamReady('loadedmetadata');
	    };
	    const onLoadedData = () => {
	      logMovieVideoEvent('loadeddata');
	      logLiveVideoEvent('loadeddata');
	      logStartupMetric('loadeddata', { engine: playbackEngineAttempted });
	      logTranscodePipelinePhase('first-decoded-frame');
	      handleStreamReady('loadeddata');
	    };
    const onCanPlay = () => {
	      restorePendingSeekTarget();
	      logMovieVideoEvent('canplay');
	      logLiveVideoEvent('canplay');
	      logStartupMetric('canplay', { engine: playbackEngineAttempted });
	      logTranscodePipelinePhase('hls-canplay');
	      handleStreamReady('canplay');
	      setIsLiveBuffering(false);
	      revealControls();
	    };
    const onVideoError = async () => {
      logDebugObject('error', 'NEXORA_VIDEO_ELEMENT_ERROR', {
        title: media.seriesTitle || media.title || 'Nexora',
        mediaType: media.type || 'unknown',
        streamId: getSafeMediaStreamId(media),
        sourceUrl,
        playbackUrl: streamUrl,
        urlMode: isProxiedPlaybackUrl(streamUrl) ? 'proxied' : 'direct',
        extension: extension || 'unknown',
        detectedFormat: isHlsStream ? 'hls' : isDashStream ? 'dash' : isMpegTsStream ? 'mpeg-ts' : extension || 'native',
        engine: playbackEngineAttempted,
        mediaError: getVideoErrorDiagnostics(video.error),
        readyState: video.readyState,
        networkState: video.networkState,
      });
      await failPlayback('HTML video element failed to load stream.', { mediaError: video.error });
    };
    const onVideoPlay = () => {
      logMovieVideoEvent('play');
      logLiveVideoEvent('play');
      setPlaybackActive(true);
      revealControls();
    };
    const onVideoPlaying = () => {
	      logMovieVideoEvent('playing');
	      logLiveVideoEvent('playing');
	      window.clearTimeout(loadTimeout);
	      logStartupMetric('playing', { engine: playbackEngineAttempted });
	      logTranscodePipelinePhase('hls-playing');
      markRealPlaybackStarted();
      if (seekRecoveryRef.current.recovering) {
        const pendingTarget = Number(seekRecoveryRef.current.target);
        const targetReached = !Number.isFinite(pendingTarget)
          || Math.abs((Number(video.currentTime) || 0) - pendingTarget) <= 3;
        if (targetReached) seekRecoveryRef.current = completeSeekRecovery(seekRecoveryRef.current);
      }
      recordPlaybackHealthEvent(PLAYBACK_HEALTH_EVENTS.PLAYBACK_START_SUCCESS, { mediaClass: media.type === 'live' ? 'Live' : media.type === 'movie' ? 'Movie' : 'Series', playbackMethod: playbackEngineRef.current || 'auto' });
      setPlaybackActive(true);
      setIsLiveBuffering(false);
      setRecoveryInFlight(false);
      setStatus('Playing');
      if (media.type === 'live' && video.playbackRate > 1 && video.playbackRate <= 1.1) {
        const metrics = getLivePlaybackMetrics(video, hlsRef.current);
        if (!Number.isFinite(metrics.liveEdgeLatency) || metrics.liveEdgeLatency < 6) {
          video.playbackRate = playbackRateRef.current || 1;
        }
      }
      revealControls();
      startFrameWatchdog();
      startAudioWatchdog();
      observeFirstPresentedFrame();
      window.clearTimeout(renderSampleTimer);
      renderSampleTimer = window.setTimeout(() => {
        if (!attemptActive || delayedBlackLogged || !renderHealthRef.current.firstPresentedAt) return;
        const frameSample = sampleVideoFrameAppearance(video);
        renderHealthRef.current.lastSample = frameSample;
        if (!frameSample.available || !frameSample.likelyBlack) return;
        delayedBlackLogged = true;
        console.warn('NEXORA_VIDEO_RENDER_HEALTH', {
          phase: 'delayed-black-frame-check',
          engine: playbackEngineAttempted,
          mediaType: media.type || 'unknown',
          streamId: getSafeMediaStreamId(media),
          presentedFrames: renderHealthRef.current.presentedFrames,
          frameSample,
          visualState: 'presented-likely-black',
          note: 'A frame reached the Chromium video element, but the sampled pixels remained nearly black.',
        });
      }, 2500);
    };
    const onVideoPause = () => {
      setPlaybackActive(false);
      revealControls(true);
    };
    const onVideoStalled = () => {
      logMovieVideoEvent('stalled');
      if (media.type === 'live') liveStalledCountRef.current += 1;
      logLiveVideoEvent('stalled');
      setIsLiveBuffering(true);
      setStatus('Buffering');
      revealControls(true);
    };
    const onVideoWaiting = () => {
      logMovieVideoEvent('waiting');
      if (media.type === 'live') liveWaitingCountRef.current += 1;
      logLiveVideoEvent('waiting');
      setIsLiveBuffering(true);
      setStatus('Buffering');
      revealControls(true);
    };
    const onVideoAbort = () => {
      logMovieVideoEvent('abort');
      logLiveVideoEvent('abort');
    };
    const onVideoEmptied = () => {
      logMovieVideoEvent('emptied');
      if (media.type === 'live') liveSourceResetCountRef.current += 1;
      logLiveVideoEvent('emptied', { sourceReset: true });
    };
    const onVideoEnded = () => {
      if (media.type === 'live') {
        liveReconnectCountRef.current += 1;
        logPlaybackDiagnostic('warn', 'Live TV media element emitted ended; reconnecting instead of stopping.', {
          playbackState: 'live-ended-reconnect',
          playerEngineAttempted: playbackEngineAttempted,
          ...getLivePlaybackMetrics(video, hlsRef.current),
          reconnectCount: liveReconnectCountRef.current,
          waitingEvents: liveWaitingCountRef.current,
          stalledEvents: liveStalledCountRef.current,
          sourceResetCount: liveSourceResetCountRef.current,
        });
        setPlaybackActive(false);
        setStatus('Reconnecting live stream');
        if (!resetLiveEdgePlayback('media-ended')) {
          if (hlsRef.current) {
            hlsRef.current.startLoad(-1);
          } else if (mpegtsRef.current) {
            mpegtsRef.current.pause?.();
            mpegtsRef.current.unload?.();
            mpegtsRef.current.load?.();
            mpegtsRef.current.play?.().catch?.(() => {});
          } else {
            video.load();
            video.play().catch(() => {});
          }
        }
        revealControls();
        return;
      }
      const duration = video.duration || media.durationSeconds || media.duration || video.currentTime || 0;
      if (canPersistProgress && realPlaybackStartedRef.current && duration > 0) {
        persistCurrentProgress(duration, duration);
      }
      setPlaybackActive(false);
      setStatus('Playback ended');
      revealControls(true);
    };
    const onVideoTimeUpdate = () => {
      logLiveMetricsSnapshot('timeupdate');
      chaseLiveEdgeIfNeeded();
      if (media.type === 'live') {
        const metrics = getLivePlaybackMetrics(video, hlsRef.current);
        const currentTime = metrics.currentTime;
        const previousSample = liveProgressSampleRef.current;
        const now = Date.now();
        const isAdvancing = Number.isFinite(previousSample.currentTime) && currentTime > previousSample.currentTime + 0.3;
        if (isAdvancing) {
          liveProgressSampleRef.current = { currentTime, wallClock: now };
          liveStuckStartRef.current = 0;
          if (video.playbackRate > 1 && video.playbackRate <= 1.1 && (!Number.isFinite(metrics.liveEdgeLatency) || metrics.liveEdgeLatency < 6)) {
            video.playbackRate = playbackRateRef.current || 1;
          }
        } else if (!video.paused && metrics.bufferLength < 0.5 && video.readyState < 2) {
          if (!liveStuckStartRef.current) {
            liveStuckStartRef.current = now;
          }
          if (now - liveStuckStartRef.current > 16000) {
            if (liveStuckReconnectCountRef.current < 1) {
              liveStuckReconnectCountRef.current += 1;
              resetLiveEdgePlayback('no-live-progress');
            }
          }
        } else {
          liveStuckStartRef.current = 0;
        }
      }
      const now = Date.now();
      if (now - nextPromptCheckRef.current < 750) return;
      nextPromptCheckRef.current = now;

      const nextEpisodeCandidate = nextEpisodeRef.current;
      if (!nextEpisodeCandidate || nextEpisodePromptRef.current || dismissedNextPromptRef.current === media.id) return;
      const duration = video.duration || knownMediaDuration || 0;
      if (!Number.isFinite(duration) || duration <= 0) return;
      const remainingSeconds = duration - (video.currentTime || 0);
      if (remainingSeconds > 20 || remainingSeconds < 0) return;
      setNextEpisodePrompt(nextEpisodeCandidate);
      revealControls(true);
    };
    video.addEventListener('error', onVideoError);
    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('loadeddata', onLoadedData);
    video.addEventListener('canplay', onCanPlay);
    video.addEventListener('play', onVideoPlay);
    video.addEventListener('playing', onVideoPlaying);
    video.addEventListener('pause', onVideoPause);
    video.addEventListener('stalled', onVideoStalled);
    video.addEventListener('waiting', onVideoWaiting);
    video.addEventListener('abort', onVideoAbort);
    video.addEventListener('emptied', onVideoEmptied);
    video.addEventListener('ended', onVideoEnded);
    video.addEventListener('timeupdate', onVideoTimeUpdate);

    const requiresImmediateAdvancedPlayback = !transcodeActiveRef.current && isAdvancedPlayerContainer(extension);
    if (requiresImmediateAdvancedPlayback) {
      void failPlayback('This container requires Nexora in-app conversion.', {
        readyState: video.readyState,
        networkState: video.networkState,
        requiresAdvanced: true,
        postReadyFailure: true,
      });
    } else if (isHlsStream && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: isTrueLive,
        backBufferLength: isTrueLive ? LIVE_HLS_SYNC_CONFIG.backBufferLength : 90,
        maxBufferLength: isTrueLive ? LIVE_HLS_SYNC_CONFIG.maxBufferLength : 60,
        maxMaxBufferLength: isTrueLive ? LIVE_HLS_SYNC_CONFIG.maxMaxBufferLength : 120,
        maxBufferSize: isTrueLive ? LIVE_HLS_SYNC_CONFIG.maxBufferSize : 60 * 1000 * 1000,
        liveSyncDurationCount: isTrueLive ? LIVE_HLS_SYNC_CONFIG.liveSyncDurationCount : undefined,
        liveMaxLatencyDurationCount: isTrueLive ? LIVE_HLS_SYNC_CONFIG.liveMaxLatencyDurationCount : undefined,
        maxLiveSyncPlaybackRate: isTrueLive ? LIVE_HLS_SYNC_CONFIG.maxLiveSyncPlaybackRate : 1,
        abrEwmaDefaultEstimate: isTrueLive ? LIVE_HLS_SYNC_CONFIG.abrEwmaDefaultEstimate : undefined,
        startLevel: isTrueLive ? LIVE_HLS_SYNC_CONFIG.startLevel : undefined,
        startPosition: isTrueLive ? -1 : undefined,
        capLevelToPlayerSize: true,
        testBandwidth: true,
        nudgeOffset: isTrueLive ? 0.2 : 0.1,
        nudgeMaxRetry: isTrueLive ? 5 : 3,
        maxAudioFramesDrift: 1,
        fragLoadingMaxRetry: media.type === 'live' ? 6 : 3,
        manifestLoadingMaxRetry: media.type === 'live' ? 6 : 3,
        levelLoadingMaxRetry: media.type === 'live' ? 6 : 3,
        liveDurationInfinity: true,
        xhrSetup: (xhr) => {
          if (transcodeActiveRef.current) return;
          for (const [headerName, headerValue] of Object.entries(streamHeaders)) {
            xhr.setRequestHeader(headerName, headerValue);
          }
        },
      });
      hlsRef.current = hls;

      hls.loadSource(streamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        logTranscodePipelinePhase('hls-manifest-parsed');
        setHlsLevels(data?.levels?.length ? data.levels : hls.levels || []);
        if (isTrueLive) {
          hls.currentLevel = -1;
          hls.nextLevel = -1;
          hls.loadLevel = -1;
          hls.startLoad(-1);
          logPlaybackDiagnostic('info', 'Live TV HLS sync configuration applied.', {
            playbackState: 'hls-live-config',
            playerEngineAttempted: playbackEngineAttempted,
            liveSyncDurationCount: LIVE_HLS_SYNC_CONFIG.liveSyncDurationCount,
            liveMaxLatencyDurationCount: LIVE_HLS_SYNC_CONFIG.liveMaxLatencyDurationCount,
            maxLiveSyncPlaybackRate: LIVE_HLS_SYNC_CONFIG.maxLiveSyncPlaybackRate,
            maxBufferLength: LIVE_HLS_SYNC_CONFIG.maxBufferLength,
            maxMaxBufferLength: LIVE_HLS_SYNC_CONFIG.maxMaxBufferLength,
            maxBufferSize: LIVE_HLS_SYNC_CONFIG.maxBufferSize,
            backBufferLength: LIVE_HLS_SYNC_CONFIG.backBufferLength,
            abrEwmaDefaultEstimate: LIVE_HLS_SYNC_CONFIG.abrEwmaDefaultEstimate,
            startLevel: LIVE_HLS_SYNC_CONFIG.startLevel,
          });
        }
        handleStreamReady('hls-manifest-parsed');
      });

      hls.on(Hls.Events.LEVEL_LOADED, (_event, data) => {
        if (media.type !== 'live') return;
        const metrics = getLivePlaybackMetrics(video, hls);
        const qualityMetrics = getVideoQualityMetrics(video);
        logPlaybackDiagnostic('info', 'Live TV HLS playlist loaded.', {
          playbackState: 'hls-playlist-loaded',
          playerEngineAttempted: playbackEngineAttempted,
          targetDuration: data?.details?.targetduration || null,
          playlistLive: data?.details?.live === true,
          playlistType: data?.details?.type || '',
          playlistEndList: data?.details?.endList === true,
          fragmentCount: Array.isArray(data?.details?.fragments) ? data.details.fragments.length : null,
          liveSyncPosition: hls.liveSyncPosition || null,
          ...metrics,
          ...qualityMetrics,
          waitingEvents: liveWaitingCountRef.current,
          stalledEvents: liveStalledCountRef.current,
          reconnectCount: liveReconnectCountRef.current,
          sourceResetCount: liveSourceResetCountRef.current,
        });
        chaseLiveEdgeIfNeeded();
      });

      hls.on(Hls.Events.FRAG_BUFFERED, () => {
        logTranscodePipelinePhase('first-hls-fragment-buffered');
        if (media.type !== 'live') return;
        const metrics = getLivePlaybackMetrics(video, hls);
        const qualityMetrics = getVideoQualityMetrics(video);
        logPlaybackDiagnostic('info', 'Live TV fragment buffered.', {
          playbackState: 'buffered',
          ...metrics,
          ...qualityMetrics,
          waitingEvents: liveWaitingCountRef.current,
          stalledEvents: liveStalledCountRef.current,
          reconnectCount: liveReconnectCountRef.current,
          sourceResetCount: liveSourceResetCountRef.current,
          playerEngineAttempted: playbackEngineAttempted,
        });
        chaseLiveEdgeIfNeeded();
      });

      hls.on(Hls.Events.LEVELS_UPDATED, (_event, data) => {
        setHlsLevels(data?.levels || hls.levels || []);
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_event, data) => {
        const tracks = data.audioTracks || [];
        setAudioTracks(tracks);
        // hls.js doesn't always assign a default audio track index on its
        // own for every manifest shape, which can leave playback silent
        // even though video decodes fine. Force a valid selection whenever
        // tracks exist but the controller hasn't picked one.
        if (tracks.length && (hls.audioTrack < 0 || hls.audioTrack >= tracks.length)) {
          hls.audioTrack = 0;
        }
      });

      hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_event, data) => {
        setSelectedAudioTrack(data.id);
      });

      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_event, data) => {
        setSubtitleTracks(data.subtitleTracks || []);
      });

      hls.on(Hls.Events.ERROR, async (_event, data) => {
        logDebugObject('error', data.fatal ? 'NEXORA_HLS_FATAL_ERROR' : 'NEXORA_HLS_NON_FATAL_ERROR', {
          title: media.seriesTitle || media.title || 'Nexora',
          mediaType: media.type || 'unknown',
          streamId: getSafeMediaStreamId(media),
          sourceUrl,
          playbackUrl: streamUrl,
          urlMode: isProxiedPlaybackUrl(streamUrl) ? 'proxied' : 'direct',
          extension: extension || 'unknown',
          engine: playbackEngineAttempted,
          hlsError: getHlsErrorDiagnostics(data),
        });
        if (!data.fatal) {
          const bufferingDetails = new Set([
            Hls.ErrorDetails.BUFFER_STALLED_ERROR,
            Hls.ErrorDetails.BUFFER_NUDGE_ON_STALL,
            Hls.ErrorDetails.BUFFER_SEEK_OVER_HOLE,
          ]);
          if (bufferingDetails.has(data.details)) {
            const metrics = getLivePlaybackMetrics(video, hls);
            setIsLiveBuffering(true);
            setStatus('Buffering');
            logPlaybackDiagnostic('warn', 'HLS buffering event.', {
              playbackState: 'hls-buffering',
              hlsError: getHlsErrorDiagnostics(data),
              hlsErrorAction: metrics.bufferLength > 0.75 ? 'wait-for-buffer' : 'delayed-startLoad',
              ...metrics,
              reconnectCount: liveReconnectCountRef.current,
              waitingEvents: liveWaitingCountRef.current,
              stalledEvents: liveStalledCountRef.current,
              sourceResetCount: liveSourceResetCountRef.current,
              playerEngineAttempted: playbackEngineAttempted,
            });
            if (metrics.bufferLength <= 0.75) {
              const generation = playbackGenerationRef.current();
              window.setTimeout(() => {
                if (!attemptActive || !isCurrentGeneration(generation) || hlsRef.current !== hls) return;
                const nextMetrics = getLivePlaybackMetrics(video, hls);
                if (nextMetrics.bufferLength > 0.75 && video.readyState >= 2) return;
                hls.startLoad(isTrueLive ? -1 : video.currentTime || -1);
                video.play().catch(() => {});
              }, isTrueLive ? LIVE_HLS_SYNC_CONFIG.liveStallRecoveryDelayMs : 900);
            }
          }
          return;
        }
        if (media.type === 'live' && data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          const metrics = getLivePlaybackMetrics(video, hls);
          const hasPlayableBuffer = metrics.bufferLength > 2 && video.readyState >= 2;
          logPlaybackDiagnostic(hasPlayableBuffer ? 'info' : 'warn', 'Live TV HLS network event.', {
            hlsError: data,
            hlsErrorAction: hasPlayableBuffer ? 'hold-buffered-playback' : 'startLoad',
            ...metrics,
            reconnectCount: liveReconnectCountRef.current,
            waitingEvents: liveWaitingCountRef.current,
            stalledEvents: liveStalledCountRef.current,
            sourceResetCount: liveSourceResetCountRef.current,
            playerEngineAttempted: playbackEngineAttempted,
          });
          if (hasPlayableBuffer) {
            const generation = playbackGenerationRef.current();
            window.setTimeout(() => {
              if (!attemptActive || !isCurrentGeneration(generation) || hlsRef.current !== hls) return;
              const nextMetrics = getLivePlaybackMetrics(video, hls);
              if (nextMetrics.bufferLength > 0.75 && video.readyState >= 2) return;
              liveReconnectCountRef.current += 1;
              logPlaybackDiagnostic('warn', 'Live TV HLS delayed recovery.', {
                hlsError: data,
                hlsErrorAction: 'delayed-startLoad',
                ...nextMetrics,
                reconnectCount: liveReconnectCountRef.current,
                waitingEvents: liveWaitingCountRef.current,
                stalledEvents: liveStalledCountRef.current,
                sourceResetCount: liveSourceResetCountRef.current,
                playerEngineAttempted: playbackEngineAttempted,
              });
              hls.startLoad();
            }, 3000);
            return;
          }
          liveReconnectCountRef.current += 1;
          hls.startLoad();
          return;
        }
        await failPlayback('Fatal HLS playback error.', { hlsError: data });
      });
    } else if (isDashStream) {
      void loadDashjs().then((dashjs) => {
        if (!attemptActive) return;
        const dashPlayer = dashjs.MediaPlayer().create();
        dashRef.current = dashPlayer;
        dashPlayer.extend('RequestModifier', () => ({
          modifyRequestHeader: (xhr) => {
            for (const [headerName, headerValue] of Object.entries(streamHeaders)) {
              xhr.setRequestHeader(headerName, headerValue);
            }
            return xhr;
          },
          modifyRequestURL: (url) => url,
        }), true);
        dashPlayer.updateSettings({
          streaming: {
            buffer: {
              fastSwitchEnabled: true,
              stableBufferTime: media.type === 'live' ? 8 : 18,
              bufferTimeAtTopQuality: media.type === 'live' ? 12 : 30,
            },
            delay: {
              liveDelay: 5,
            },
          },
        });
        dashPlayer.on(dashjs.MediaPlayer.events.ERROR, (dashError) => {
          logDebugObject('error', 'NEXORA_DASH_ERROR', {
            title: media.seriesTitle || media.title || 'Nexora',
            mediaType: media.type || 'unknown',
            streamId: getSafeMediaStreamId(media),
            sourceUrl,
            playbackUrl: streamUrl,
            urlMode: isProxiedPlaybackUrl(streamUrl) ? 'proxied' : 'direct',
            extension: extension || 'unknown',
            engine: playbackEngineAttempted,
            dashError,
          });
          void failPlayback('DASH playback error.', { dashError });
        });
        dashPlayer.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED, () => {
          handleStreamReady('dash-stream-initialized');
        });
        dashPlayer.initialize(video, streamUrl, true);
      }).catch((dashError) => {
        if (!attemptActive) return;
        void failPlayback('DASH initialization failed.', { dashError });
      });
    } else if (isMpegTsStream) {
      void loadMpegts().then((mpegts) => {
        if (!attemptActive) return;
        if (!mpegts.isSupported()) {
          void failPlayback('MPEG-TS playback is not supported on this device.');
          return;
        }
        const mpegtsType = extension === 'flv' ? 'flv' : 'mpegts';
        const player = mpegts.createPlayer({
          type: mpegtsType,
          isLive: isTrueLive,
          url: streamUrl,
        }, {
          enableWorker: true,
          enableStashBuffer: true,
          liveBufferLatencyChasing: isTrueLive,
          liveBufferLatencyChasingOnPaused: false,
          liveBufferLatencyMaxLatency: isTrueLive ? LIVE_HLS_SYNC_CONFIG.mpegTsMaxLatencySeconds : 1.5,
          liveBufferLatencyMinRemain: isTrueLive ? LIVE_HLS_SYNC_CONFIG.mpegTsMinBufferForChaseSeconds : 0.5,
          lazyLoad: !isTrueLive,
          lazyLoadMaxDuration: isTrueLive ? LIVE_HLS_SYNC_CONFIG.maxBufferLength : undefined,
          lazyLoadRecoverDuration: isTrueLive ? LIVE_HLS_SYNC_CONFIG.seekBehindLiveEdgeSeconds : undefined,
          stashInitialSize: isTrueLive ? 1024 * 1024 : undefined,
          autoCleanupSourceBuffer: isTrueLive,
          autoCleanupMaxBackwardDuration: isTrueLive ? LIVE_HLS_SYNC_CONFIG.backBufferLength : undefined,
          autoCleanupMinBackwardDuration: isTrueLive ? Math.max(6, LIVE_HLS_SYNC_CONFIG.backBufferLength / 2) : undefined,
          statisticsInfoReportInterval: isTrueLive ? 2000 : undefined,
          headers: streamHeaders,
        });
        mpegtsRef.current = player;
        player.attachMediaElement(video);
        player.load();
        player.play().catch(() => {});
        if (media.type === 'live') {
          player.on(mpegts.Events.MEDIA_INFO, (mediaInfo) => {
            logPlaybackDiagnostic('info', 'Live TV MPEG-TS media info.', {
              playbackState: 'media-info',
              playerEngineAttempted: playbackEngineAttempted,
              mediaInfo: mediaInfo ? 'present' : '',
              ...getLivePlaybackMetrics(video),
              waitingEvents: liveWaitingCountRef.current,
              stalledEvents: liveStalledCountRef.current,
              reconnectCount: liveReconnectCountRef.current,
              sourceResetCount: liveSourceResetCountRef.current,
            });
          });
          player.on(mpegts.Events.STATISTICS_INFO, (statisticsInfo) => {
            const metrics = getLivePlaybackMetrics(video);
            const qualityMetrics = getVideoQualityMetrics(video);
            logPlaybackDiagnostic('info', 'Live TV MPEG-TS statistics.', {
              playbackState: 'statistics',
              playerEngineAttempted: playbackEngineAttempted,
              loaderStatus: statisticsInfo?.loaderStatus || '',
              speed: statisticsInfo?.speed || '',
              ...metrics,
              ...qualityMetrics,
              waitingEvents: liveWaitingCountRef.current,
              stalledEvents: liveStalledCountRef.current,
              reconnectCount: liveReconnectCountRef.current,
              sourceResetCount: liveSourceResetCountRef.current,
            });
            chaseLiveEdgeIfNeeded();
          });
        }
        player.on(mpegts.Events.ERROR, (errorType, errorDetail, errorInfo) => {
          logDebugObject('error', 'NEXORA_MPEGTS_ERROR', {
            title: media.seriesTitle || media.title || 'Nexora',
            mediaType: media.type || 'unknown',
            streamId: getSafeMediaStreamId(media),
            sourceUrl,
            playbackUrl: streamUrl,
            urlMode: isProxiedPlaybackUrl(streamUrl) ? 'proxied' : 'direct',
            extension: extension || 'unknown',
            engine: playbackEngineAttempted,
            errorType,
            errorDetail,
            errorInfo,
          });
          if (media.type === 'live') {
            const metrics = getLivePlaybackMetrics(video);
            const hasPlayableBuffer = metrics.bufferLength > 0.75 && video.readyState >= 2;
            setIsLiveBuffering(!hasPlayableBuffer);
            logPlaybackDiagnostic('warn', 'Live TV MPEG-TS error.', {
              errorType,
              errorDetail,
              errorInfo: errorInfo ? 'present' : '',
              playerEngineAttempted: playbackEngineAttempted,
              mpegtsErrorAction: hasPlayableBuffer ? 'hold-buffered-playback' : 'delayed-recovery',
              ...metrics,
              waitingEvents: liveWaitingCountRef.current,
              stalledEvents: liveStalledCountRef.current,
              reconnectCount: liveReconnectCountRef.current,
              sourceResetCount: liveSourceResetCountRef.current,
            });
            if (hasPlayableBuffer) return;
            const generation = playbackGenerationRef.current();
            window.setTimeout(() => {
              if (!attemptActive || !isCurrentGeneration(generation) || mpegtsRef.current !== player) return;
              const nextMetrics = getLivePlaybackMetrics(video);
              if (nextMetrics.bufferLength > 0.75 && video.readyState >= 2) return;
              resetLiveEdgePlayback('mpegts-error-empty-buffer');
            }, 3000);
            return;
          }
          void failPlayback('MPEG-TS playback error.', { errorType, errorDetail, errorInfo });
        });
      }).catch((mpegtsError) => {
        if (!attemptActive) return;
        void failPlayback('MPEG-TS initialization failed.', { mpegtsError });
      });
    } else if (isHlsStream && video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = streamUrl;
      video.load();
    } else {
      video.src = streamUrl;
      video.load();
      if (video.readyState >= 1) handleStreamReady('readyState-after-load');
    }

    return () => {
      attemptActive = false;
      if (activePlaybackEngineRef.current === 'primary') {
        activePlaybackEngineRef.current = 'none';
      }
      window.clearTimeout(loadTimeout);
      window.clearTimeout(frameWatchdog);
      window.clearTimeout(audioWatchdog);
      window.clearTimeout(renderSampleTimer);
      if (frameCallbackId && typeof video.cancelVideoFrameCallback === 'function') {
        video.cancelVideoFrameCallback(frameCallbackId);
      }
      video.removeEventListener('error', onVideoError);
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('loadeddata', onLoadedData);
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('play', onVideoPlay);
      video.removeEventListener('playing', onVideoPlaying);
      video.removeEventListener('pause', onVideoPause);
      video.removeEventListener('stalled', onVideoStalled);
      video.removeEventListener('waiting', onVideoWaiting);
      video.removeEventListener('abort', onVideoAbort);
      video.removeEventListener('emptied', onVideoEmptied);
      video.removeEventListener('ended', onVideoEnded);
      video.removeEventListener('timeupdate', onVideoTimeUpdate);
      if (hlsRef.current) {
        hlsRef.current.stopLoad?.();
        hlsRef.current.detachMedia?.();
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      if (dashRef.current) {
        dashRef.current.reset();
        dashRef.current = null;
      }
      if (mpegtsRef.current) {
        mpegtsRef.current.pause?.();
        mpegtsRef.current.unload?.();
        mpegtsRef.current.detachMediaElement?.();
        mpegtsRef.current.destroy();
        mpegtsRef.current = null;
      }
    };
  }, [isDashStream, isHlsStream, isMpegTsStream, mediaPlaybackKey, playbackEngineMode, playbackRetryNonce, primaryFallbackRequested, sourceUrl, streamHeadersKey, streamUrl]);

  useEffect(() => {
    if (!nextEpisodePrompt) return undefined;
    const dismissTimer = window.setTimeout(() => {
      dismissedNextPromptRef.current = media.id;
      setNextEpisodePrompt(null);
    }, 12000);
    return () => window.clearTimeout(dismissTimer);
  }, [media.id, nextEpisodePrompt]);

  useEffect(() => {
    if (!nextEpisode?.streamUrl) return undefined;
    let cancelled = false;
    window.setTimeout(() => {
      if (!cancelled) getProxyUrl(nextEpisode.streamUrl).catch(() => {});
    }, 1500);
    return () => {
      cancelled = true;
    };
  }, [nextEpisode?.streamUrl]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      const snapshot = getProgressSnapshot();
      if (!snapshot) return;
      const currentTime = snapshot.currentTime || 0;
      const historyKey = getHistoryKey(media);
      const lastSave = lastProgressSaveRef.current;
      if (lastSave.mediaId !== historyKey || Math.abs(currentTime - lastSave.time) >= 4) {
        lastProgressSaveRef.current = { mediaId: historyKey, time: currentTime };
        persistCurrentProgress(currentTime, snapshot.duration);
      }
    }, 5000);

    const handleBeforeUnload = () => saveCurrentProgress();
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      saveCurrentProgress();
      window.clearInterval(interval);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [getProgressSnapshot, media, persistCurrentProgress, saveCurrentProgress]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;

    function commitBufferedEnd(nextBufferedEnd) {
      if (Math.abs(nextBufferedEnd - bufferedEndRef.current) < 1.25) return;
      bufferedEndRef.current = nextBufferedEnd;
      setBufferedEnd(nextBufferedEnd);
    }

    function syncBufferedEnd() {
      if (!video.buffered?.length) {
        commitBufferedEnd(0);
        return;
      }

      let furthestBufferedTime = 0;
      for (let index = 0; index < video.buffered.length; index += 1) {
        try {
          furthestBufferedTime = Math.max(furthestBufferedTime, video.buffered.end(index));
        } catch {
          // Ignore transient TimeRanges errors while the media element swaps sources.
        }
      }
      commitBufferedEnd(furthestBufferedTime);
    }

    bufferedEndRef.current = 0;
    setBufferedEnd(0);
    syncBufferedEnd();
    video.addEventListener('progress', syncBufferedEnd);
    video.addEventListener('durationchange', syncBufferedEnd);
    video.addEventListener('loadedmetadata', syncBufferedEnd);
    video.addEventListener('canplay', syncBufferedEnd);

    return () => {
      video.removeEventListener('progress', syncBufferedEnd);
      video.removeEventListener('durationchange', syncBufferedEnd);
      video.removeEventListener('loadedmetadata', syncBufferedEnd);
      video.removeEventListener('canplay', syncBufferedEnd);
    };
  }, [media.id]);

  useEffect(() => {
    if (!window.nexora?.onDownloadProgress) return undefined;
    return window.nexora.onDownloadProgress((event) => {
      if (event?.mediaId && event.mediaId !== media.id) return;

      if (event.status === 'downloading' || event.status === 'resuming') {
        const progress = Number.isFinite(event.percent) ? ` ${event.percent}%` : '';
        setDownloadStatus(`${event.status === 'resuming' ? 'Resuming' : 'Downloading'}${progress}`);
      } else if (event.status === 'completed') {
        setDownloadStatus('Downloaded');
        if (event.downloadRecord) onDownloadComplete?.(event.downloadRecord);
      } else if (event.status === 'failed') {
        setDownloadStatus(event.error || 'Download failed');
        if (event.downloadRecord) onDownloadComplete?.(event.downloadRecord);
      }
    });
  }, [media.id, onDownloadComplete]);

  useEffect(() => {
    const preferred = chooseSubtitleTrack(subtitleTracks, settings?.subtitleLanguage || settings?.subtitlePreferences?.language);
    if (!preferred) return;
    const index = subtitleTracks.indexOf(preferred);
    if (index >= 0) switchSubtitle(index);
  }, [subtitleTracks, settings?.subtitleLanguage, settings?.subtitlePreferences?.language]);

  function switchSubtitle(trackIndex) {
    if (mpvActiveRef.current) {
      const nextSubtitle = trackIndex === -1 ? 'no' : trackIndex;
      void window.nexora?.mpvCommand?.(['set_property', 'sid', nextSubtitle]);
      setMpvSelectedSubtitleId(nextSubtitle);
      setStatus(trackIndex === -1 ? 'Subtitles off' : 'Subtitle track selected');
      return;
    }

    const video = videoRef.current;
    if (!video) return;
    const numericTrackIndex = Number(trackIndex);
    const hls = hlsRef.current;
    if (hls) {
      hls.subtitleDisplay = numericTrackIndex >= 0;
      hls.subtitleTrack = numericTrackIndex;
    }
    Array.from(video.textTracks || []).forEach((track, index) => {
      track.mode = index === numericTrackIndex ? 'showing' : 'disabled';
    });
  }

  async function switchProviderAudioVersion(versionId) {
    const version = providerAudioVersions.find((candidate) => candidate.id === versionId);
    if (!version || version.id === selectedProviderAudioVersion?.id) return;

    const languageCode = getMediaLanguageCode(version);
    const languageName = getMediaLanguageLabel(version);
    setStatus(`Switching to ${languageName}`);

    if (media.type === 'movie') {
      const streamUrl = version.streamUrl || version.sourceItem?.streamUrl || version.metadata?.streamUrl || '';
      if (!streamUrl || !onChangeMedia) {
        setStatus('This audio version is not playable.');
        return;
      }

      rememberProviderAudioVersion(media, version);
      saveCurrentProgress();
      onChangeMedia({
        ...media,
        ...version,
        title: media.title,
        type: 'movie',
        streamUrl,
        versions: providerAudioVersions,
        sourceItem: version,
        selectedVersionId: version.id,
        activeVersionId: version.id,
        languageCode,
        languageName,
        resumeTime: 0,
        metadata: {
          ...(media.metadata || {}),
          ...(version.metadata || {}),
          languageCode,
          languageName,
        },
      });
      return;
    }

    if (media.type !== 'series' || !onChangeMedia) {
      setStatus(providerAudioVersions.length ? 'This provider version cannot be switched for the current item.' : 'No provider audio versions are available.');
      return;
    }

    const series = media.sourceSeries || {
      ...media,
      id: media.seriesId || media.id,
      title: media.seriesTitle || media.title,
      seriesTitle: media.seriesTitle || media.title,
      episodes: media.seriesEpisodes || [],
      versions: providerAudioVersions,
    };
    let versionEpisodes = getMediaVersionEpisodes(series, version);

    if (!versionEpisodes.length && canFetchSeriesVersion(series, version)) {
      try {
        versionEpisodes = (await fetchXtreamSeriesEpisodes(buildSeriesVersionFetchTarget(series, version))).map((episode) => ({
          ...episode,
          sourceItem: version,
          selectedVersionId: version.id,
          activeVersionId: version.id,
          languageCode,
          languageName,
          metadata: {
            ...(episode.metadata || {}),
            languageCode,
            languageName,
          },
        }));
      } catch (error) {
        setStatus(error.message || 'Could not load this audio version.');
        return;
      }
    }

    const nextEpisode = findMatchingVersionEpisode(versionEpisodes, media);
    if (!nextEpisode?.streamUrl) {
      setStatus('This audio version does not include the current episode.');
      return;
    }

    rememberProviderAudioVersion(series, version);
    saveCurrentProgress();
    const nextProviderAudioVersions = providerAudioVersions.map((candidate) => (
      candidate.id === version.id
        ? {
          ...candidate,
          episodes: versionEpisodes,
        }
        : candidate
    ));
    onChangeMedia({
      ...nextEpisode,
      seriesTitle: series.seriesTitle || series.title || media.seriesTitle,
      seriesId: series.id || nextEpisode.seriesId || media.seriesId,
      seriesArtworkUrl: media.seriesArtworkUrl || getArtwork(series),
      seriesEpisodes: versionEpisodes,
      sourceSeries: {
        ...series,
        episodes: versionEpisodes,
        versions: nextProviderAudioVersions,
        sourceItem: version,
        selectedVersionId: version.id,
        activeVersionId: version.id,
        languageCode,
        languageName,
      },
      seriesVersions: nextProviderAudioVersions,
      sourceItem: version,
      selectedVersionId: version.id,
      activeVersionId: version.id,
      languageCode,
      languageName,
      resumeTime: 0,
      metadata: {
        ...(nextEpisode.metadata || {}),
        languageCode,
        languageName,
      },
    });
  }

  function switchAudio(trackIndex) {
    const selectedValue = String(trackIndex);
    if (selectedValue.startsWith('version:')) {
      void switchProviderAudioVersion(selectedValue.slice('version:'.length));
      return;
    }

    if (selectedValue.startsWith('mpv-audio:')) {
      const audioId = selectedValue.slice('mpv-audio:'.length);
      void window.nexora?.mpvCommand?.(['set_property', 'aid', Number(audioId) || audioId]);
      setMpvSelectedAudioId(audioId);
      setStatus('Audio track selected');
      return;
    }

    const hls = hlsRef.current;
    const numericTrackIndex = Number(selectedValue.replace(/^track:/, ''));
    if (hls) {
      hls.audioTrack = numericTrackIndex;
      setSelectedAudioTrack(numericTrackIndex);
    }
  }

  function tryAnotherSourceFromError() {
    if (tryNextPlaybackSource('Manual alternate source request from failed playback card.')) return;
    showPlayerNotice({
      eyebrow: 'Playback Source',
      title: 'No alternate source is available',
      message: 'This provider only supplied one playable source for the selected item. Choose another version or return to details.',
      actionLabel: 'Close',
    });
  }

  function retryCurrentSourceFromError() {
    const generation = playbackGenerationRef.current();
    void streamRescueRef.current?.manualRetry({
      retryPrimary: async () => {
        if (!playbackGenerationRef.isCurrent(generation)) return false;
        setStatus('Retrying stream');
        setError('');
        setPlaybackFailureDetails(null);
        setExternalStatus('');
        setPlaybackRetryNonce((current) => current + 1);
        return true;
      },
    });
  }

  const showPlayerNotice = useCallback((notice) => {
    playerNoticeRef.current = notice;
    setPlayerPanel('none');
    playerPanelStateRef.current = 'none';
    setPlayerNotice(notice);
    revealControls(true);
  }, [revealControls]);

  function closePlayerNotice() {
    playerNoticeRef.current = null;
    setPlayerNotice(null);
    revealControls(true);
  }

  const openDownloadPaywall = useCallback(() => {
    setDownloadStatus('');
    subscriptionOpenRef.current = true;
    setSubscriptionOpen(true);
    revealControls(true);
  }, [revealControls]);

  function closeSubscriptionPackages() {
    subscriptionOpenRef.current = false;
    setSubscriptionOpen(false);
    revealControls();
  }

  const startDownloadFlow = useCallback(async (downloadUrl) => {
    if (!window.nexora?.downloadMedia) {
      showPlayerNotice({
        eyebrow: 'Offline Downloads',
        title: 'Downloads need the desktop app',
        message: 'Run Nexora in Electron to save this item for offline playback.',
        actionLabel: 'Close',
      });
      return;
    }

    try {
      const estimate = await window.nexora.estimateDownload?.({ url: downloadUrl, headers: streamHeaders });
      const estimatedBytes = Number(estimate?.contentBytes || 0) || 0;
      const storage = await window.nexora.getDownloadStorageInfo?.();
      const availableBytes = Number(storage?.freeBytes || estimate?.freeBytes || 0) || 0;
      const hasKnownShortfall = estimatedBytes > 0 && availableBytes > 0 && availableBytes < estimatedBytes;
      const confirmation = await window.nexora.confirmDialog?.({
        title: 'Download for offline playback?',
        message: hasKnownShortfall
          ? `Media size: ${formatDownloadBytes(estimatedBytes)}. Free space: ${formatDownloadBytes(availableBytes)}. Free ${formatDownloadBytes(estimatedBytes - availableBytes)} before downloading.`
          : `Media size: ${formatDownloadBytes(estimatedBytes)}. Free space: ${formatDownloadBytes(availableBytes)}.`,
        confirmLabel: hasKnownShortfall ? 'Cancel' : 'Download',
        cancelLabel: hasKnownShortfall ? 'Close' : 'Cancel',
        type: hasKnownShortfall ? 'warning' : 'info',
      });
      if (hasKnownShortfall || !confirmation?.confirmed) {
        setDownloadStatus('');
        return;
      }
      setDownloadStatus('Starting download');
      const result = await scheduleDownload({
        mediaId: media.id,
        downloadId: `${user?.id || 'account'}-${settings?.activeProfileId || 'default'}-${media.id}`,
        accountId: user?.id || '',
        profileId: settings?.activeProfileId || 'default',
        ownerId: user?.id || '',
        sourceId: getDownloadSourceId(media),
        url: downloadUrl,
        title: getDownloadTitle(media),
        type: media.type === 'series' ? 'episode' : 'movie',
        seriesTitle: media.seriesTitle || media.metadata?.seriesTitle || '',
        cleanTitle: media.seriesTitle || media.metadata?.cleanTitle || media.title || '',
        language: getMediaLanguageLabel(media.sourceItem || media),
        languageName: getMediaLanguageLabel(media.sourceItem || media),
        languageCode: getMediaLanguageCode(media.sourceItem || media),
        version: media.sourceItem?.versionDisplayTitle || media.versionDisplayTitle || media.languageCode || '',
        seasonNumber: media.seasonNumber || null,
        episodeNumber: media.episodeNumber || null,
        poster: media.seriesArtworkUrl || getArtwork(media.sourceSeries) || getArtwork(media.sourceItem) || getArtwork(media),
        contentType: media.contentType || media.metadata?.contentType || '',
        headers: streamHeaders,
      });

      if (result?.requiresPlus) {
        openDownloadPaywall();
        return;
      }

      if (result?.cancelled) {
        setDownloadStatus('');
        return;
      }

      if (result?.ok && result.downloadRecord) {
        onDownloadComplete?.(result.downloadRecord);
      }
      setDownloadStatus(result?.ok ? 'Downloaded' : result?.error || 'Download failed');
    } catch (downloadError) {
      setDownloadStatus(downloadError?.message || 'Download failed');
    }
  }, [media, onDownloadComplete, openDownloadPaywall, settings?.activeProfileId, showPlayerNotice, streamHeaders, user?.id]);

  const handleDownloadMedia = useCallback(async () => {
    const downloadUrl = sourceUrl || getMediaStreamUrl(media);
    if (!canDownloadMedia) {
      showPlayerNotice({
        eyebrow: 'Offline Downloads',
        title: 'Download is not available for this item',
        message: media.type === 'live'
          ? 'Live channels cannot be downloaded. Movies and series episodes can use offline downloads.'
          : 'This item does not expose a downloadable movie or episode stream.',
        actionLabel: 'Close',
      });
      return;
    }

    if (!downloadUrl) {
      showPlayerNotice({
        eyebrow: 'Offline Downloads',
        title: 'No download source found',
        message: 'Nexora could not find a download URL for the selected movie or episode.',
        actionLabel: 'Close',
      });
      return;
    }

    let currentSettings = {};
    try {
      const cachedSettings = await readCurrentSettings();
      currentSettings = { ...cachedSettings, ...(settings || {}) };
    } catch {
      openDownloadPaywall();
      return;
    }

    if (!hasActiveNexoraPlusPackage(currentSettings) && !isDevPremiumBypassEnabled()) {
      openDownloadPaywall();
      return;
    }

    try {
      await startDownloadFlow(downloadUrl);
    } catch (downloadError) {
      setDownloadStatus(downloadError?.message || 'Download failed');
    }
  }, [canDownloadMedia, media, openDownloadPaywall, settings, showPlayerNotice, sourceUrl, startDownloadFlow, user?.id]);

  function handleBackClick(event) {
    event.preventDefault();
    event.stopPropagation();
    void closePlayer();
  }

  const toggleFullscreen = useCallback(async () => {
    if (mpvActiveRef.current) {
      void window.nexora?.mpvCommand?.(['cycle', 'fullscreen']);
      revealControls(true);
      return;
    }

    const shell = playerRootRef.current;
    if (!shell) {
      showPlayerNotice({
        eyebrow: 'Fullscreen',
        title: 'Fullscreen is not available',
        message: 'The player surface is not ready for fullscreen yet. Try again after the video loads.',
        actionLabel: 'Close',
      });
      return;
    }

    if (fullscreenTransitionRef.current) return;
    fullscreenTransitionRef.current = true;
    const entering = !document.fullscreenElement;
    console.info('NEXORA_FULLSCREEN_REQUEST', {
      action: entering ? 'enter' : 'exit',
      mediaType: media.type || 'unknown',
      engine: transcodeActiveRef.current ? 'ffmpeg-hls' : (playbackEngineRef.current || 'primary'),
      mpvActive: Boolean(mpvActiveRef.current),
    });

    try {
      if (entering && document.pictureInPictureElement && document.exitPictureInPicture) {
        await document.exitPictureInPicture();
      }
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await shell.requestFullscreen();
      }
    } catch (error) {
      console.warn('NEXORA_FULLSCREEN_FAILED', {
        action: entering ? 'enter' : 'exit',
        mediaType: media.type || 'unknown',
        name: error?.name || 'Error',
      });
      showPlayerNotice({
        eyebrow: 'Fullscreen',
        title: 'Fullscreen could not start',
        message: 'Your system blocked fullscreen for this attempt. Try again from the player controls.',
        actionLabel: 'Close',
      });
    } finally {
      fullscreenTransitionRef.current = false;
    }
  }, [media.type, revealControls, showPlayerNotice]);

  // The keyboard listener is declared before this callback to keep its
  // lifecycle stable; route calls through a ref to avoid a render-time TDZ.
  toggleFullscreenRef.current = toggleFullscreen;

  useEffect(() => {
    const handleFullscreenChange = () => {
      fullscreenTransitionRef.current = false;
      console.info('NEXORA_FULLSCREEN_CHANGED', {
        active: Boolean(document.fullscreenElement),
        mediaType: media.type || 'unknown',
        engine: transcodeActiveRef.current ? 'ffmpeg-hls' : (playbackEngineRef.current || 'primary'),
        mpvActive: Boolean(mpvActiveRef.current),
      });
      revealControls(true);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, [media.type, revealControls]);

  const openPlayerPanel = useCallback((panel, trigger = null) => {
    if (trigger && typeof trigger.focus === 'function') playerPanelTriggerRef.current = trigger;
    playerPanelStateRef.current = panel;
    setPlayerPanel(panel);
    setPlayerNotice(null);
    setNextEpisodePrompt(null);
    revealControls(true);
  }, [revealControls]);

  useEffect(() => {
    if (playerPanel === 'none') return undefined;
    const frame = window.requestAnimationFrame(() => {
      playerRootRef.current
        ?.querySelector('[data-player-panel-autofocus]')
        ?.focus?.({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [playerPanel]);

  // Cast button handler: macOS opens the AirPlay panel backed by Bonjour
  // discovery. If this code ever runs in Safari/WebKit, the native picker is
  // still allowed, but Electron/Chromium reports it as undefined.
  const openCastOrAirplay = useCallback((trigger = null) => {
    if (isMacPlatform) {
      const video = videoRef.current;
      if (typeof video?.webkitShowPlaybackTargetPicker === 'function') {
        try {
          video.webkitShowPlaybackTargetPicker();
          return;
        } catch {
          // Fall through to the discovered-device panel.
        }
      }
    }
    openPlayerPanel('cast', trigger);
  }, [isMacPlatform, openPlayerPanel]);

  function closePlayerPanel() {
    const trigger = playerPanelTriggerRef.current;
    playerPanelStateRef.current = 'none';
    setPlayerPanel('none');
    revealControls();
    window.requestAnimationFrame(() => trigger?.isConnected && trigger.focus?.({ preventScroll: true }));
  }

  function playerPanelTitle() {
    if (playerPanel === 'info') return 'Stream Details';
    if (playerPanel === 'subtitles') return 'Subtitles';
    if (playerPanel === 'audio') return 'Audio Track';
    if (playerPanel === 'cast') return isMacPlatform ? 'AirPlay' : 'Cast';
    if (playerPanel === 'settings') return 'Settings';
    return '';
  }

  function setPlaybackSpeed(rate) {
    if (videoRef.current) videoRef.current.playbackRate = rate;
    setPlaybackRate(rate);
    setStatus(`Playback speed ${rate}x`);
  }

  function setPlaybackQuality(label) {
    const hls = hlsRef.current;
    if (!hls || !hasQualitySelection) {
      setStatus('Quality selection unavailable for this stream.');
      return;
    }

    if (label === 'Auto') {
      hls.currentLevel = -1;
      setSelectedQuality(label);
      setStatus('Quality: Auto');
      return;
    }

    // Try height-based matching (e.g. "1080p" → height 1080).
    const heightMatch = label.match(/^(\d+)p/);
    if (heightMatch) {
      const targetHeight = Number(heightMatch[1]);
      const levelIndex = hls.levels?.findIndex((level) => Number(level.height) === targetHeight) ?? -1;
      if (levelIndex >= 0) {
        hls.currentLevel = levelIndex;
        setSelectedQuality(label);
        setStatus(`Quality: ${label}`);
        return;
      }
    }

    // Fall back to bandwidth-based matching (e.g. "High · 8000k").
    const kbpsMatch = label.match(/(\d+)k/);
    if (kbpsMatch) {
      const targetKbps = Number(kbpsMatch[1]);
      const levelIndex = hls.levels?.findIndex((level) => {
        const kbps = Math.round((level.bitrate || level.bandwidth || 0) / 1000);
        return kbps === targetKbps;
      }) ?? -1;
      if (levelIndex >= 0) {
        hls.currentLevel = levelIndex;
        setSelectedQuality(label);
        setStatus(`Quality: ${label}`);
        return;
      }
    }

    setStatus('Quality selection unavailable for this stream.');
  }

  function dismissNextEpisodePrompt() {
    dismissedNextPromptRef.current = media.id;
    setNextEpisodePrompt(null);
    setNextEpisodeCountdown(null);
  }

  const handlePlayerPointerMove = useCallback(() => {
    revealControls();
  }, [revealControls]);

  const handlePlayerPointerDown = useCallback(() => {
    revealControls();
  }, [revealControls]);

  const handlePlayerFocus = useCallback(() => {
    revealControls();
  }, [revealControls]);

  useEffect(() => {
    if (!tvModeEnabled) return undefined;
    const shell = playerRootRef.current;
    window.requestAnimationFrame(() => {
      shell?.focus?.({ preventScroll: true });
      if (!document.fullscreenElement && shell?.requestFullscreen) {
        shell.requestFullscreen().catch(() => {});
      }
    });
    return undefined;
  }, [tvModeEnabled, mediaPlaybackKey]);

  const isMpvPlaybackVisible = mpvActive || mpvPlaybackState === 'launching' || mpvPlaybackState === 'playing';
  const togglePip = useCallback(async () => {
    const video = videoRef.current;
    if (!isPipSupported({ video, airplayActive })) return;
    return pipRequestRef.current(async () => {
    try {
      if (!document.pictureInPictureElement && document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch { setStatus('Picture in Picture unavailable'); }
    });
  }, [airplayActive]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return undefined;
    const video = videoRef.current;
    const artwork = getArtwork(media);
    const title = media.type === 'series'
      ? `${media.seriesTitle || media.title || 'Series'} · ${getEpisodeLabel(media)}`
      : (media.title || media.name || 'Nexora');
    const album = media.type === 'live' ? 'Live TV' : 'Nexora';
    try {
      if (typeof globalThis.MediaMetadata !== 'function') return undefined;
      navigator.mediaSession.metadata = new globalThis.MediaMetadata({
        title,
        artist: media.type === 'live' ? 'Live TV' : 'Nexora',
        album,
        artwork: /^https?:\/\//i.test(String(artwork || '')) ? [{ src: artwork }] : [],
      });
      const setAction = (action, handler) => {
        try { navigator.mediaSession.setActionHandler(action, handler); } catch { /* unsupported action */ }
      };
      setAction('play', () => video?.play?.().catch?.(() => {}));
      setAction('pause', () => video?.pause?.());
      if (media.type !== 'live') {
        setAction('seekto', (details) => {
          if (video && Number.isFinite(details?.seekTime)) video.currentTime = Math.max(0, details.seekTime);
        });
        setAction('seekforward', () => { if (video) video.currentTime = Math.min(video.duration || Infinity, video.currentTime + 10); });
        setAction('seekbackward', () => { if (video) video.currentTime = Math.max(0, video.currentTime - 10); });
      }
    } catch { /* diagnostics metadata must never affect playback */ }
    return () => {
      for (const action of ['play', 'pause', 'seekto', 'seekforward', 'seekbackward']) {
        try { navigator.mediaSession.setActionHandler(action, null); } catch { /* ignore */ }
      }
      try { navigator.mediaSession.metadata = null; } catch { /* ignore */ }
    };
  }, [media]);

  // Player teardown is also used for profile switches and navigation. Keep
  // browser-owned presentation state out of the next Player instance.
  useEffect(() => () => {
    const video = videoRef.current;
    if (video) video.pause();
    streamRescueRef.current?.cancel();
    playbackGenerationRef.next();
    if (document.pictureInPictureElement === video && document.exitPictureInPicture) {
      void document.exitPictureInPicture().catch(() => {});
    }
    if (document.fullscreenElement && playerRootRef.current?.contains(document.fullscreenElement) && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => {});
    }
  }, [playbackGenerationRef]);

  errorRef.current = error;
  mpvPlaybackStateRef.current = mpvPlaybackState;

  // controls-visible/controls-hidden is applied imperatively (see
  // applyShellVisibilityClass/setPlayerChromeVisible) so hover doesn't force a
  // React re-render. React fully replaces the `section`'s className string on
  // any unrelated re-render (tv-mode/is-playing toggles etc.), which would wipe
  // that imperative class, so this effect re-applies it after every render
  // rather than only when error/mpv state change.
  useEffect(() => {
    applyShellVisibilityClass();
  });

  useEffect(() => {
    if (!PLAYER_DIAGNOSTICS_ENABLED) return;

    console.info('PLAYER_SHELL_RENDERED', {
      mediaType: media?.type || 'unknown',
      title: media?.seriesTitle || media?.title || 'Nexora',
      status: statusRef.current,
      hasError: Boolean(error),
      mpvState: mpvPlaybackState,
    });
  }, [error, media, mpvPlaybackState]);

  return (
    <section
      ref={playerRootRef}
      tabIndex={-1}
      className={`hls-player subtitle-size-${['small', 'medium', 'large'].includes(settings?.subtitleSize) ? settings.subtitleSize : 'medium'} content-${isSeriesContent ? 'series' : media.type === 'live' ? 'live' : 'movie'} ${isMpvPlaybackVisible ? 'engine-mpv' : 'engine-html5'} ${tvModeEnabled ? 'tv-mode' : 'desktop-mode'}`}
      onPointerMove={handlePlayerPointerMove}
      onPointerDown={handlePlayerPointerDown}
      onFocus={handlePlayerFocus}
    >
      <video
        ref={videoRef}
        className={`video-surface${isMpvPlaybackVisible ? ' native-hidden' : ''}`}
        playsInline
        x-webkit-airplay="allow"
        airplay="allow"
      />
      {media.type === 'live' && liveOverlayVisible ? (
        <aside className="live-channel-overlay" aria-live="polite">
          {(media.logoUrl || media.coverUrl || media.metadata?.epgIconUrl) && !liveLogoFailed
            ? <img src={media.logoUrl || media.coverUrl || media.metadata?.epgIconUrl} alt="" onError={() => setLiveLogoFailed(true)} />
            : <span className="live-channel-overlay-fallback" aria-hidden="true"><Tv size={22} /></span>}
          <div>
            <strong>{media.title || media.name || 'Live channel'}</strong>
            {xtreamEpgInfo?.current?.title || media.metadata?.epgNow ? <p>Now · {xtreamEpgInfo?.current?.title || media.metadata.epgNow} {formatEpgTimeRange(xtreamEpgInfo?.current)}</p> : null}
            {Number.isFinite(xtreamEpgInfo?.progress) ? <div className="live-channel-overlay-progress"><span style={{ width: `${xtreamEpgInfo.progress}%` }} /></div> : null}
            {xtreamEpgInfo?.next?.title || media.metadata?.epgNext ? <p>Next · {xtreamEpgInfo?.next?.title || media.metadata.epgNext}{formatEpgTimeRange(xtreamEpgInfo?.next) ? ` · ${formatEpgTimeRange(xtreamEpgInfo.next).split(' – ')[0]}` : ''}</p> : null}
          </div>
        </aside>
      ) : null}

      <div className="player-feedback-layer" aria-hidden="true">
        <span ref={skipBackwardIndicatorRef} className="player-feedback-badge player-feedback-badge-left" />
        <span ref={centerFeedbackIndicatorRef} className="player-feedback-badge player-feedback-badge-center" />
        <span ref={skipForwardIndicatorRef} className="player-feedback-badge player-feedback-badge-right" />
      </div>

      <div className="player-overlay-layer">
        {isSeriesContent && nextEpisodePrompt ? (
          <section className="next-episode-popover" role="dialog" aria-label="Next episode">
            <button type="button" className="next-episode-close" onClick={dismissNextEpisodePrompt} aria-label="Dismiss next episode">
              <X size={16} />
            </button>
            <div className="next-episode-thumb">
              <EpisodeArtwork episode={nextEpisodePrompt} fallbackArtwork={media.seriesArtworkUrl || getArtwork(media)} />
            </div>
            <div>
              <span className="eyebrow">Up next</span>
              <h2>{getEpisodeTitle(nextEpisodePrompt)}</h2>
              <p>{getEpisodeLabel(nextEpisodePrompt)} · {getEpisodeTitle(nextEpisodePrompt)}</p>
              {nextEpisodeCountdown != null ? <small role="status">Playing next episode in {nextEpisodeCountdown}…</small> : null}
              <div className="next-episode-actions">
                <button type="button" className="tool-button" onClick={() => playEpisode(nextEpisodePrompt, { resumeTime: 0 })}>
                  <Play size={17} fill="currentColor" />
                  Continue
                </button>
                <button type="button" className="ghost-button" onClick={() => { setNextEpisodePrompt(null); setNextEpisodeCountdown(null); }} aria-label="Cancel next episode">Cancel</button>
              </div>
            </div>
          </section>
        ) : null}

        {playerPanel !== 'none' ? (
          <div className="player-panel-backdrop" role="presentation" onPointerDown={closePlayerPanel}>
          <PlayerOverlayPanel title={playerPanelTitle()} onClose={closePlayerPanel} className={`player-${playerPanel}-overlay`} onPointerDown={(event) => event.stopPropagation()}>
            {playerPanel === 'info' ? (
              <div className="player-menu-content player-info-panel">
                <div className="player-info-heading">
                  <small>{infoKind}</small>
                  <h2>{infoTitle}</h2>
                  <div className="player-metadata-chips">
                    <span>{infoStreamType}</span>
                    {infoResolution ? <span>{infoResolution}</span> : null}
                    {infoCategory && infoCategory !== infoKind ? <span>{infoCategory}</span> : null}
                  </div>
                </div>
                <div className="player-info-grid">
                  {[
                    ['Version', getMediaLanguageLabel(selectedProviderAudioVersion || media)],
                    ['Quality', infoResolution || selectedQuality || 'Automatic'],
                    ['Audio', audioTrackCount > 1 ? `${audioTrackCount} tracks` : 'Included'],
                    ['Subtitles', (mpvActive ? mpvSubtitleTracks : subtitleTracks).length ? `${(mpvActive ? mpvSubtitleTracks : subtitleTracks).length} available` : 'Not supplied'],
                    ...(media.type !== 'live' && infoDuration !== 'Unknown' ? [['Duration', infoDuration]] : []),
                  ].filter(([, value]) => value).map(([label, value]) => (
                    <div className="player-info-card" key={label}>
                      <span>{label}</span>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {playerPanel === 'subtitles' ? (
              (mpvActive ? mpvSubtitleTracks.length : subtitleTracks.length) ? (
                <div className="player-menu-list">
                  <button type="button" onClick={() => { switchSubtitle(-1); closePlayerPanel(); }}>
                    <strong>Off</strong>
                    <span>No subtitles</span>
                  </button>
                  {(mpvActive ? mpvSubtitleTracks : subtitleTracks).map((track, index) => (
                    <button
                      type="button"
                      key={mpvActive ? `mpv-sub-${track.id}` : `${track.name || track.lang}-${index}`}
                      className={mpvActive && String(mpvSelectedSubtitleId) === String(track.id) ? 'active' : ''}
                      onClick={() => { switchSubtitle(mpvActive ? track.id : index); closePlayerPanel(); }}
                    >
                      <strong>{track.title || track.name || track.lang || `Track ${index + 1}`}</strong>
                      <span>{track.lang || track.codec || 'Subtitle track'}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="player-empty-state player-subtitle-empty">
                  <Captions size={34} />
                  <strong>No subtitles available</strong>
                  <p>This version currently does not provide subtitle tracks.</p>
                </div>
              )
            ) : null}

            {playerPanel === 'audio' ? (
              <div className={`player-scroll-shell ${hasMoreAudioLanguages && !showAllAudioLanguages ? 'has-fade' : ''}`}>
                {audioMenuItems.length ? (
                  <div className="player-menu-list player-audio-list">
                    {visibleAudioMenuItems.map((item, index) => (
                      <button
                        type="button"
                        key={item.id}
                        className={item.active || (audioSelectValue === '-1' && index === 0) ? 'active' : ''}
                        onClick={() => switchAudio(item.value)}
                      >
                        <strong>{item.label}</strong>
                        <span>{item.detail}</span>
                      </button>
                    ))}
                    {hasMoreAudioLanguages ? (
                      <button
                        type="button"
                        className="player-show-more-languages"
                        onClick={() => setShowAllAudioLanguages((current) => !current)}
                      >
                        <strong>{showAllAudioLanguages ? 'Show Less Languages' : 'Show More Languages'}</strong>
                        <span>{showAllAudioLanguages ? 'Collapse list' : `${audioMenuItems.length - 8} more available`}</span>
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <div className="player-empty-state">
                    <Languages size={34} />
                    <strong>No audio versions found</strong>
                    <p>This stream does not expose selectable provider versions or embedded audio tracks.</p>
                  </div>
                )}
              </div>
            ) : null}

            {playerPanel === 'cast' ? (
              <div className="player-menu-content player-cast-panel">
                {isMacPlatform ? (
                  airplayActive ? (
                    <div className="player-cast-active">
                      <Cast size={30} />
                      <h2>
                        {airplayStatus?.mode === 'native' && ['launching', 'choosing'].includes(airplayStatus?.state)
                          ? 'Choose your TV in the Apple picker'
                          : (airplayStatus?.deviceName && airplayStatus.deviceName !== 'Apple AirPlay picker'
                            ? `Playing on ${airplayStatus.deviceName}`
                            : 'Playing via AirPlay')}
                      </h2>
                      <p>
                        {airplayStatus?.mode === 'native' && ['launching', 'choosing'].includes(airplayStatus?.state)
                          ? 'Use the native window to select your Samsung TV and enter its pairing code.'
                          : (media.seriesTitle || media.title || 'Now playing on your TV')}
                      </p>
                      <button type="button" className="player-cast-stop" onClick={stopAirplay}>
                        Stop AirPlay
                      </button>
                      {airplayError ? <p className="player-cast-error">{airplayError}</p> : null}
                    </div>
                  ) : (
                    <>
                      <div className="player-cast-scan">
                        <Cast size={30} />
                        <h2>AirPlay</h2>
                        <p>
                          {airplayDevices.length
                            ? 'Choose an AirPlay device discovered on your Wi-Fi network.'
                            : 'No AirPlay devices found yet. Make sure your Apple TV or AirPlay-capable TV is on the same Wi-Fi network.'}
                        </p>
                        <button type="button" className="player-cast-scan-button" onClick={startAirplayScan} disabled={airplayScanning}>
                          <RotateCw size={16} className={airplayScanning ? 'player-cast-spin' : ''} />
                          {airplayScanning ? 'Scanning...' : 'Scan for AirPlay'}
                        </button>
                        <button
                          type="button"
                          className="player-cast-scan-button"
                          onClick={startNativeAirplay}
                          disabled={Boolean(airplayConnectingId)}
                        >
                          <Cast size={16} />
                          {airplayConnectingId === 'native' ? 'Opening Apple picker...' : 'Use Apple AirPlay pairing'}
                        </button>
                      </div>

                      {airplayDevices.length ? (
                        <div className="player-cast-devices">
                          {airplayDevices.map((device) => (
                            <button
                              type="button"
                              key={device.id}
                              className="player-cast-device"
                              onClick={() => airplayToDevice(device)}
                              disabled={Boolean(airplayConnectingId)}
                            >
                              <Cast size={18} />
                              <span>{device.name}</span>
                              <small>{airplayConnectingId === device.id ? 'Connecting...' : `${device.host || ''}${device.port ? `:${device.port}` : ''}`}</small>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="player-cast-empty">
                          {airplayScanning
                            ? 'Looking for AirPlay devices...'
                            : 'Discovery uses Bonjour/mDNS because Electron does not provide Safari AirPlay picker support.'}
                        </p>
                      )}

                      {airplayError ? <p className="player-cast-error">{airplayError}</p> : null}
                    </>
                  )
                ) : castStatus ? (
                  <div className="player-cast-active">
                    <Cast size={30} />
                    <h2>Casting to {castStatus.deviceName || 'your TV'}</h2>
                    <p>{media.seriesTitle || media.title || 'Now playing on your TV'}</p>
                    <button type="button" className="player-cast-stop" onClick={stopCasting}>
                      Stop casting
                    </button>
                    {castError ? <p className="player-cast-error">{castError}</p> : null}
                  </div>
                ) : (
                  <>
                    <div className="player-cast-scan">
                      <Cast size={30} />
                      <h2>Cast to a device</h2>
                      <p>Play this stream on a Chromecast on your Wi-Fi network.</p>
                      <button type="button" className="player-cast-scan-button" onClick={startCastScan} disabled={castScanning}>
                        <RotateCw size={16} className={castScanning ? 'player-cast-spin' : ''} />
                        {castScanning ? 'Scanning…' : 'Scan for devices'}
                      </button>
                    </div>

                    {castDevices.length ? (
                      <div className="player-cast-devices">
                        {castDevices.map((device) => (
                          <button
                            type="button"
                            key={device.id}
                            className="player-cast-device"
                            onClick={() => castToDevice(device)}
                            disabled={Boolean(castConnectingId)}
                          >
                            <Cast size={18} />
                            <span>{device.name}</span>
                            <small>{castConnectingId === device.id ? 'Connecting…' : device.host || ''}</small>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="player-cast-empty">
                        {castScanning
                          ? 'Looking for devices…'
                          : 'No Chromecast devices found yet. Make sure your TV and this computer are on the same Wi-Fi network, then scan again.'}
                      </p>
                    )}

                    {castError ? <p className="player-cast-error">{castError}</p> : null}
                  </>
                )}
              </div>
            ) : null}

            {playerPanel === 'settings' ? (
              <div className="player-menu-content player-settings-panel">
                {media.type !== 'live' ? (
                  <section className="player-settings-group">
                    <div className="player-settings-heading">
                      <span className="player-settings-icon"><Gauge size={18} /></span>
                      <span>
                        <strong>Playback speed</strong>
                        <small>Applies to this video only</small>
                      </span>
                    </div>
                    <div className="player-settings-row player-speed-options">
                      {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                        <button
                          type="button"
                          key={rate}
                          className={playbackRate === rate ? 'active' : ''}
                          aria-pressed={playbackRate === rate}
                          onClick={() => setPlaybackSpeed(rate)}
                        >
                          <strong>{rate}x</strong>
                          {rate === 1 ? <small>Normal</small> : null}
                        </button>
                      ))}
                    </div>
                  </section>
                ) : null}
                {hasQualitySelection ? <section className="player-settings-group">
                  <div className="player-settings-heading">
                    <span className="player-settings-icon"><SlidersHorizontal size={18} /></span>
                    <span>
                      <strong>Video quality</strong>
                      <small>Choose a level supplied by this stream</small>
                    </span>
                  </div>
                  <div className="player-settings-row player-quality-options">
                    {qualityOptions.map((quality) => (
                      <button
                        type="button"
                        key={quality}
                        className={selectedQuality === quality ? 'active' : ''}
                        aria-pressed={selectedQuality === quality}
                        onClick={() => setPlaybackQuality(quality)}
                      >
                        {quality}
                      </button>
                    ))}
                  </div>
                </section> : null}
              </div>
            ) : null}

          </PlayerOverlayPanel>
          </div>
        ) : null}
        {statsOpen ? <div className="player-stats-overlay" role="dialog" aria-modal="true" aria-label="Stats for Nerds" onPointerDown={(event) => event.stopPropagation()}><button type="button" className="player-stats-close" onPointerDown={(event) => event.stopPropagation()} onClick={() => setStatsOpen(false)} aria-label="Close Stats for Nerds"><X size={17} /></button><h3>Stats for Nerds</h3>{playbackStats ? Object.entries(playbackStats).filter(([, value]) => value !== null && value !== undefined && value !== '').map(([label, value]) => <div key={label}><span>{label}</span><strong>{String(value)}</strong></div>) : null}</div> : null}

        {playerNotice ? (
          <div className="player-notice-backdrop" role="presentation" onClick={closePlayerNotice}>
            <section
              className="player-notice-modal"
              role="dialog"
              aria-label={playerNotice.title}
              aria-modal="true"
              onClick={(event) => event.stopPropagation()}
            >
              <button type="button" className="player-notice-close" onClick={closePlayerNotice} aria-label="Close">
                <X size={18} />
              </button>
              <span className="eyebrow">{playerNotice.eyebrow || 'Nexora Player'}</span>
              <h2>{playerNotice.title}</h2>
              <p>{playerNotice.message}</p>
              <button type="button" className="player-menu-primary" onClick={closePlayerNotice}>
                {playerNotice.actionLabel || 'Close'}
              </button>
            </section>
          </div>
        ) : null}
      </div>

      {subscriptionOpen ? (
        <PremiumUpgradeModal
          user={user}
          settings={settings}
          onClose={closeSubscriptionPackages}
          onUpdateSettings={onUpdateSettings}
        />
      ) : null}

      <div className="player-chrome">
        <div className="player-topbar">
          <button type="button" className="player-icon-button" onClick={handleBackClick} aria-label="Back to library">
            <ChevronLeft size={22} />
          </button>
          <div>
            <h1>{playerHeaderTitle}</h1>
            <p>{playerHeaderSubtitle}{playerHeaderSubtitle ? ' · ' : ''}<span ref={statusTextRef}>{statusRef.current}</span></p>
            {media.type === 'live' && (xtreamEpgInfo?.current || media.metadata?.epgNow) ? (
              <p className="player-epg-line">
                <strong>{xtreamEpgInfo?.current?.title || media.metadata.epgNow}</strong>
                {formatEpgTimeRange(xtreamEpgInfo?.current) ? ` · ${formatEpgTimeRange(xtreamEpgInfo.current)}` : ''}
                {(xtreamEpgInfo?.next?.title || media.metadata.epgNext) ? ` · Next: ${xtreamEpgInfo?.next?.title || media.metadata.epgNext}` : ''}
              </p>
            ) : null}
          </div>
        </div>

        <div className="player-center">
          {!error || recoveryInFlight ? (
            <div className="live-buffering-indicator nexora-player-state-card is-loading" ref={liveBufferingElRef} hidden={!isLiveBufferingRef.current} role="status" aria-live="polite">
              <span className="live-buffering-spinner" aria-hidden="true" />
              <span className="eyebrow">Nexora Playback</span>
              <strong>{transcodeLaunchInFlightRef.current ? 'Loading' : 'Buffering'}</strong>
              <small>{media.type === 'live' ? 'Holding a little more video to smooth playback' : 'Playback will continue automatically'}</small>
            </div>
          ) : null}

          {shouldShowTerminalPlaybackError({ error, recoveryInFlight }) && !isMpvPlaybackVisible ? (
            <PlayerStateCard
              kind={error === 'OFFLINE_NO_CONNECTION' ? 'offline' : 'error'}
              title={error === 'OFFLINE_NO_CONNECTION' ? "You're offline" : 'This stream could not be played.'}
              message={getSafePlaybackErrorMessage(
                externalStatus || error,
                playbackFailureDetails,
                hasAlternatePlaybackSource,
              )}
              mediaType={media.type}
              onBack={() => void closePlayer()}
              onRetry={error === 'OFFLINE_NO_CONNECTION'
                ? () => setOfflineRetryNonce((current) => current + 1)
                : playerRecovery.primaryAction === 'alternate'
                  ? tryAnotherSourceFromError
                  : retryCurrentSourceFromError}
              retryLabel={playerRecovery.retryLabel}
              onSettings={error === 'OFFLINE_NO_CONNECTION' || (media.type === 'live' && !hasQualitySelection)
                ? undefined
                : (event) => openPlayerPanel('settings', event?.currentTarget)}
              onFullscreen={playerRecovery.showFullscreen ? toggleFullscreen : undefined}
            />
          ) : null}
        </div>

        {shouldShowTerminalPlaybackError({ error, recoveryInFlight }) && !isMpvPlaybackVisible ? (
          <footer className="nexora-player-state-footer" aria-label="Playback state">
            <span className={media.type === 'live' ? 'is-live' : ''}>{media.type === 'live' ? 'LIVE' : media.type}</span>
            <strong>Playback unavailable</strong>
            <small>{playerRecovery.footerMessage}</small>
          </footer>
        ) : null}

        {(!shouldShowTerminalPlaybackError({ error, recoveryInFlight })) && !isMpvPlaybackVisible ? (
          <PlayerControlsPanel
            videoRef={videoRef}
            mediaDuration={knownMediaDuration}
            isLive={media.type === 'live'}
            bufferedEnd={bufferedEnd + transcodeStartOffsetRef.current}
            downloadStatus={downloadStatus}
            onRevealControls={revealControls}
            onDownloadMedia={handleDownloadMedia}
            canDownloadMedia={canDownloadMedia}
            onOpenPanel={openPlayerPanel}
            onToggleFullscreen={toggleFullscreen}
            onTogglePip={togglePip}
            onSeekStateChange={handleSeekStateChange}
            onOpenStats={() => setStatsOpen(true)}
            isMpvActive={mpvActive}
            mpvControlsRef={mpvControlsRef}
            mpvControlRevision={mpvControlRevision}
            onMpvCommand={sendMpvCommand}
            onFlashFeedback={flashFeedback}
            isMacPlatform={isMacPlatform}
            airplayActive={airplayActive}
            airplayStatus={airplayStatus}
            airplayControlsRef={airplayControlsRef}
            onAirplayCommand={sendAirplayCommand}
            castActive={Boolean(castStatus?.active)}
            castControlsRef={castControlsRef}
            remoteSeekSyncRef={remoteSeekSyncRef}
            onCastCommand={sendCastCommand}
            onOpenCast={openCastOrAirplay}
            hasSubtitleSelection={(mpvActive ? mpvSubtitleTracks.length : subtitleTracks.length) > 0}
            hasAudioSelection={audioMenuItems.length > 1}
            hasQualitySelection={hasQualitySelection}
            audioLabel={selectedProviderAudioVersion ? getMediaLanguageLabel(selectedProviderAudioVersion) : ''}
            qualityLabel={selectedQuality}
            timeOffset={transcodeStartOffsetRef.current}
            isTranscoded={transcodeActiveRef.current}
            onTranscodeSeek={restartTranscodedPlayback}
          />
        ) : null}
      </div>

      {!isMpvPlaybackVisible ? (
        <>
          {shouldShowSeriesQueue(media.type, episodePanelEpisodes.length) ? <aside ref={episodeRailRef} className="reference-player-rail" aria-label="Series episodes">
            <header>
              <h2>Up Next</h2>
              {availableSeasonNumbers.length > 1 ? (
                <label className="reference-player-season-select">
                  <span className="sr-only">Select season</span>
                  <select
                    aria-label="Select season"
                    value={String(railSeasonNumber)}
                    onChange={(event) => setSelectedEpisodeSeason(Number(event.target.value) || currentSeasonNumber)}
                  >
                    {availableSeasonNumbers.map((season) => (
                      <option key={season} value={season}>{season === 0 ? 'Specials' : `Season ${season}`}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <span>{railSeasonNumber === 0 ? 'Specials' : `Season ${railSeasonNumber}`}</span>
              )}
            </header>
            <div className="reference-player-episodes">
              {(episodePanelEpisodes.length ? episodePanelEpisodes : [media]).map((episode, index) => {
                const active = episodesRepresentSameItem(episode, media);
                const progressPercent = getEpisodeProgressPercent(active ? {
                  ...episode,
                  progressSeconds: media.progressSeconds || media.resumeTime || episode.progressSeconds,
                } : episode);
                const completed = progressPercent >= 99.5;
                return (
                  <button
                    type="button"
                    key={episode.id || `${getEpisodeLabel(episode)}-${index}`}
                    className={active ? 'active' : ''}
                    aria-current={active ? 'true' : undefined}
                    onClick={() => (active ? revealControls() : playEpisode(episode, { resumeTime: 0 }))}
                  >
                    <span className="reference-episode-art">
                      <EpisodeArtwork episode={episode} fallbackArtwork={media.seriesArtworkUrl || getArtwork(media)} />
                      <i><Play size={13} fill="currentColor" /></i>
                    </span>
                    <span>
                      <strong>{index + 1}. {getEpisodeTitle(episode)}</strong>
                      <small>
                        {getEpisodeLabel(episode)}
                        {getMediaDuration(episode) ? ` · ${Math.round(getMediaDuration(episode) / 60)}m` : ''}
                        {active ? ' · Playing' : completed ? ' · Watched' : ''}
                      </small>
                      {progressPercent > 0 ? <em aria-label={`${Math.round(progressPercent)}% watched`}><b style={{ width: `${progressPercent}%` }} /></em> : null}
                    </span>
                    {active ? <MoreVertical size={16} /> : completed ? <CheckCircle2 size={16} /> : <span aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </aside> : null}

          {isSeriesContent && !episodePanelEpisodes.length && seriesNavigationStatus !== 'idle' ? (
            <div className="reference-player-navigation-status" role="status">
              {seriesNavigationStatus === 'loading' ? 'Loading episodes…' : 'Could not load episodes'}
              {seriesNavigationStatus === 'error' ? <button type="button" onClick={() => setSeriesNavigationRetry((value) => value + 1)}>Retry</button> : null}
            </div>
          ) : null}

          {media.type !== 'live' ? <section className="reference-player-metadata">
            <h2>{media.seriesTitle || media.title}</h2>
            <p>{[media.category, media.year || media.metadata?.year, media.type === 'series' ? `Season ${media.seasonNumber || 1}` : media.type].filter(Boolean).join(' • ')}</p>
            {media.description || media.plot || media.metadata?.plot ? (
              <small>{media.description || media.plot || media.metadata?.plot}</small>
            ) : null}
            <div>
              <button
                type="button"
                className={isFavorite ? 'active' : ''}
                onClick={() => onToggleFavorite?.(media)}
                aria-pressed={isFavorite}
              >
                <Plus size={17} /> {isFavorite ? 'In Watchlist' : 'Watchlist'}
              </button>
            </div>
          </section> : null}
        </>
      ) : null}

      {isMpvPlaybackVisible ? (
        // Deliberately a SIBLING of .player-chrome, not nested inside it —
        // .player-chrome is opacity:0 by default and only fades to 1 on
        // hover/focus (an ancestor's opacity can't be undone by a child in
        // CSS), which would make this strip invisible by default too. This
        // has to stay visible unconditionally: mpv's window is sized to sit
        // only above this strip (see getMpvWindowBounds), and mouse
        // movement over that region never reaches this window's DOM at all,
        // so there's no hover signal to reveal it even if it could.
        <div className="mpv-control-strip">
          <button
            type="button"
            className="player-icon-button mpv-strip-back-button"
            onClick={handleBackClick}
            aria-label="Back to library"
          >
            <ChevronLeft size={22} />
          </button>
          <PlayerControlsPanel
            videoRef={videoRef}
            mediaDuration={knownMediaDuration}
            isLive={media.type === 'live'}
            bufferedEnd={bufferedEnd + transcodeStartOffsetRef.current}
            downloadStatus={downloadStatus}
            onRevealControls={revealControls}
            onDownloadMedia={handleDownloadMedia}
            canDownloadMedia={canDownloadMedia}
            onOpenPanel={openPlayerPanel}
            onToggleFullscreen={toggleFullscreen}
            onTogglePip={togglePip}
            onSeekStateChange={handleSeekStateChange}
            onOpenStats={() => setStatsOpen(true)}
            isMpvActive={mpvActive}
            mpvControlsRef={mpvControlsRef}
            mpvControlRevision={mpvControlRevision}
            onMpvCommand={sendMpvCommand}
            onFlashFeedback={flashFeedback}
            isMacPlatform={isMacPlatform}
            airplayActive={airplayActive}
            airplayStatus={airplayStatus}
            airplayControlsRef={airplayControlsRef}
            onAirplayCommand={sendAirplayCommand}
            castActive={Boolean(castStatus?.active)}
            castControlsRef={castControlsRef}
            remoteSeekSyncRef={remoteSeekSyncRef}
            onCastCommand={sendCastCommand}
            onOpenCast={openCastOrAirplay}
            hasSubtitleSelection={(mpvActive ? mpvSubtitleTracks.length : subtitleTracks.length) > 0}
            hasAudioSelection={audioMenuItems.length > 1}
            hasQualitySelection={hasQualitySelection}
            audioLabel={selectedProviderAudioVersion ? getMediaLanguageLabel(selectedProviderAudioVersion) : ''}
            qualityLabel={selectedQuality}
            timeOffset={transcodeStartOffsetRef.current}
            isTranscoded={transcodeActiveRef.current}
            onTranscodeSeek={restartTranscodedPlayback}
          />
        </div>
      ) : null}
    </section>
  );
}
