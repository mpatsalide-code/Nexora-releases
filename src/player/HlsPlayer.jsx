import Hls from 'hls.js';
import dashjs from 'dashjs';
import mpegts from 'mpegts.js';
import {
  Captions,
  CheckCircle2,
  ChevronLeft,
  Cast,
  Download,
  Expand,
  Info,
  Languages,
  MoreVertical,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings as SettingsIcon,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import NexoraLogo from '../components/NexoraLogo.jsx';
import { usePlayerControls } from '../hooks/usePlayerControls.js';
import { getProxyUrl } from '../services/playlistService.js';
import { PREMIUM_PLANS } from '../services/premiumPlans.js';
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
import { getStoredNexoraTheme } from '../services/themeService.js';
import { fetchXtreamEpg } from '../services/xtreamService.js';
import { fetchXtreamSeriesEpisodes } from '../services/xtreamService.js';
import { getHistoryKey, hasActiveNexoraPlusPackage } from '../services/userDataService.js';
import { isDevPremiumBypassEnabled } from '../services/isDevPremiumBypass.js';

const STREAM_PROBE_CACHE_LIMIT = 80;
const UI_LONG_TASK_REPORT_INTERVAL_MS = 15000;
const streamProbeCache = new Map();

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
    (a.seasonNumber || 1) - (b.seasonNumber || 1) ||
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
  return Object.fromEntries(
    Object.entries(headers).map(([name, value]) => {
      if (/authorization|token|cookie|key|password/i.test(name)) return [name, '<redacted>'];
      return [name, value];
    }),
  );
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
  logger(label, payload);
  try {
    logger(`${label}_JSON`, JSON.stringify(payload));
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
  return /\.m3u8(?:$|[?#&])/i.test(decodedUrl) || /(?:^|[?&])output=m3u8(?:$|&)/i.test(decodedUrl);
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
        <button type="button" className="player-icon-button panel-close-button" onClick={onClose} aria-label="Close player panel">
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

function hasRealNexoraPlusPackage(settings = {}) {
  const activeStates = new Set(['active', 'trialing', 'paid', 'valid']);
  const entitlement = String(settings.nexoraPlusEntitlement || settings.subscriptionStatus || '').toLowerCase();
  const packageStatus = String(
    settings.nexoraPlusPackage?.status ||
    settings.plusPackage?.status ||
    settings.activePackage?.status ||
    '',
  ).toLowerCase();

  return (
    settings.plusActive === true ||
    settings.nexoraPlusActive === true ||
    activeStates.has(entitlement) ||
    activeStates.has(packageStatus)
  );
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

function getSafePlaybackErrorMessage(value = '', details = {}) {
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
  if (text.includes('non-video response') || contentType.includes('json') || contentType.startsWith('text/')) {
    return 'The provider returned a non-video response instead of media. Check account access, IP authorization, or provider limits.';
  }
  if (text.includes('timeout') || text.includes('network')) return 'The provider did not respond quickly enough. Try again or choose another stream.';
  if (text.includes('codec') || text.includes('decode')) return 'This stream uses a codec Chromium cannot decode in the in-app player.';
  return 'This stream could not be played. Try another source.';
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
  onDownloadMedia,
  onRevealControls,
  closeSignal = 0,
}) {
  const [open, setOpen] = useState(false);
  const lastCloseSignalRef = useRef(closeSignal);

  useEffect(() => {
    if (lastCloseSignalRef.current === closeSignal) return;
    lastCloseSignalRef.current = closeSignal;
    setOpen(false);
  }, [closeSignal]);

  function handleAction(action) {
    setOpen(false);
    if (action === 'download') {
      onDownloadMedia?.();
      return;
    }
    onOpenPanel?.(action);
  }

  return (
    <div className="player-overflow-wrap">
      <button
        type="button"
        className="player-icon-button"
        onClick={() => {
          setOpen((current) => !current);
          onRevealControls?.(true);
        }}
        title="More options"
        aria-label="More player options"
        aria-expanded={open}
      >
        <MoreVertical size={21} />
      </button>
      {open ? (
        <div className="player-overflow-menu" role="menu">
          <button type="button" role="menuitem" onClick={() => handleAction('settings')}>
            <SettingsIcon size={16} />
            <span>Player Settings</span>
          </button>
          <button type="button" role="menuitem" onClick={() => handleAction('audio')}>
            <Languages size={16} />
            <span>Audio Track</span>
          </button>
          <button type="button" role="menuitem" onClick={() => handleAction('subtitles')}>
            <Captions size={16} />
            <span>Subtitles</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => handleAction('download')}
            disabled={downloadStatus.startsWith('Downloading')}
          >
            <Download size={16} />
            <span>Download</span>
          </button>
          <button type="button" role="menuitem" onClick={() => handleAction('info')}>
            <Info size={16} />
            <span>Stream Info</span>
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
  hasEpisodeNavigation = false,
  previousSeasonEpisode = null,
  nextSeasonEpisode = null,
  onRevealControls,
  onPreviousEpisode,
  onNextEpisode,
  onDownloadMedia,
  onOpenPanel,
  onToggleFullscreen,
  isMpvActive = false,
  mpvControlsRef = null,
  onMpvCommand = null,
  onFlashFeedback = null,
  isMacPlatform = false,
  airplayActive = false,
  onOpenCast = null,
}) {
  const controls = usePlayerControls(videoRef);
  const scrubFrameRef = useRef(null);
  const scrubUiFrameRef = useRef(null);
  const playbackUiFrameRef = useRef(null);
  const pendingScrubTimeRef = useRef(0);
  const committedScrubTimeRef = useRef(null);
  const seekUnlockTimerRef = useRef(0);
  const timelineScrubberRef = useRef(null);
  const timelineCurrentLabelRef = useRef(null);
  const timelinePreviewRef = useRef(null);
  const timelinePreviewTimeRef = useRef(null);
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
	  const rawDuration = (isMpvActive && mpvControlsRef?.current?.duration ? mpvControlsRef.current.duration : controls.duration) || mediaDuration || 0;
  const duration = isLive ? 0 : rawDuration;
  const currentControlTime = isMpvActive && mpvControlsRef?.current ? mpvControlsRef.current.currentTime || 0 : controls.currentTime;
  const currentVolume = isMpvActive ? (mpvControlsRef?.current ? (mpvControlsRef.current.volume / 100) : 1) : controls.volume;
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (currentControlTime / duration) * 100)) : 0;
  const bufferedPercent = duration > 0 ? Math.min(100, Math.max(0, (bufferedEnd / duration) * 100)) : 0;

  useEffect(() => () => {
    window.cancelAnimationFrame(scrubFrameRef.current);
    window.cancelAnimationFrame(scrubUiFrameRef.current);
    window.cancelAnimationFrame(playbackUiFrameRef.current);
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
	      engine: isMpvActive ? 'mpv' : 'primary',
	      ...details,
	    });
	  }

  useEffect(() => {
    paintVolume(currentVolume);
  }, [currentVolume, isMpvActive]);

  useEffect(() => {
    let cancelled = false;

    const paintPlaybackPosition = () => {
      if (cancelled) return false;

      const activeDuration = isLive ? 0 : duration || mediaDuration || 0;

      if (isLive) {
        timelineScrubberRef.current?.style.setProperty('--played', '100%');
        timelineScrubberRef.current?.style.setProperty('--buffered', '100%');
        if (timelineCurrentLabelRef.current) timelineCurrentLabelRef.current.textContent = 'LIVE';
      } else if (isMpvActive && mpvControlsRef && mpvControlsRef.current) {
        const current = mpvControlsRef.current.currentTime || 0;
        const buffered = Math.min(100, Math.max(0, ((bufferedEndValueRef.current || 0) / activeDuration) * 100));
        const played = activeDuration > 0 ? Math.min(100, Math.max(0, (current / activeDuration) * 100)) : 0;
        timelineScrubberRef.current?.style.setProperty('--played', `${played}%`);
        timelineScrubberRef.current?.style.setProperty('--buffered', `${buffered}%`);
        if (timelineCurrentLabelRef.current) timelineCurrentLabelRef.current.textContent = formatTime(current);
      } else {
        const video = videoRef.current;
        if (
          video &&
          !video.paused &&
          activeDuration > 0 &&
          !isScrubbingRef.current &&
          committedScrubTimeRef.current === null
        ) {
          const current = video.currentTime || 0;
          const played = Math.min(100, Math.max(0, (current / activeDuration) * 100));
          const buffered = Math.min(100, Math.max(0, ((bufferedEndValueRef.current || 0) / activeDuration) * 100));
          timelineScrubberRef.current?.style.setProperty('--played', `${played}%`);
          timelineScrubberRef.current?.style.setProperty('--buffered', `${buffered}%`);
          if (timelineCurrentLabelRef.current) timelineCurrentLabelRef.current.textContent = formatTime(current);
        }
      }

      return isMpvActive || Boolean(videoRef.current && !videoRef.current.paused);
    };

    const renderPlaybackPosition = () => {
      if (paintPlaybackPosition()) {
        playbackUiFrameRef.current = window.requestAnimationFrame(renderPlaybackPosition);
      }
    };

    playbackUiFrameRef.current = window.requestAnimationFrame(renderPlaybackPosition);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(playbackUiFrameRef.current);
    };
  }, [controls.isPlaying, duration, isLive, isMpvActive, mediaDuration, mpvControlsRef, videoRef]);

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
    return Math.min(duration || numericTime, Math.max(0, numericTime));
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
      paintTimeline(video.currentTime || pendingScrubTimeRef.current || 0);
    };

    video.addEventListener('seeked', releaseSeekLock);
    return () => {
      video.removeEventListener('seeked', releaseSeekLock);
    };
	  }, [isMpvActive, videoRef]);

  function scheduleSeek(nextTime) {
    const seekTime = normalizeTimelineTime(nextTime);
    if (seekTime === null) return;

    if (isMpvActive && typeof onMpvCommand === 'function') {
	      // MPV expects seconds and an absolute+exact seek for precise navigation.
	      try {
	        void onMpvCommand(['seek', seekTime, 'absolute+exact']);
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
    if (video) video.currentTime = seekTime;
  }

  function getTimelinePointer(event) {
    if (isLive) return null;
    if (!duration) return null;
    const timeline = timelineScrubberRef.current || event.currentTarget;
    const rect = timeline.getBoundingClientRect();
    const pointerX = event.clientX ?? 0;
    const ratio = Math.min(1, Math.max(0, (pointerX - rect.left) / rect.width));
    return {
      time: ratio * duration,
      percent: ratio * 100,
    };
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
      const baseTime = isMpvActive && mpvControlsRef?.current
        ? mpvControlsRef.current.currentTime || 0
        : (videoRef.current?.currentTime ?? currentControlTime ?? 0);
      commitScrub(baseTime + totalDelta, 'skip-button');
      setIsSeekBuffering(true);
    }, 120);
  }

  function handleTimelinePointerDown(event) {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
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
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    commitScrub(pendingScrubTimeRef.current);
    isScrubbingRef.current = false;
  }

  function handleTimelinePointerCancel(event) {
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    if (isScrubbingRef.current) {
      isScrubbingRef.current = false;
      paintTimeline(videoRef.current?.currentTime || currentControlTime || 0);
    }
    hideTimelinePreview(true);
  }

	  function handleMuteToggle() {
	    const startedAt = getPerfNow();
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

    if (event.key === 'ArrowLeft') nextTime = (videoRef.current?.currentTime || 0) - step;
    if (event.key === 'ArrowRight') nextTime = (videoRef.current?.currentTime || 0) + step;
    if (event.key === 'Home') nextTime = 0;
    if (event.key === 'End') nextTime = duration;

    if (isLive) return;
    if (nextTime === null) return;
    event.preventDefault();
    paintTimeline(nextTime);
    commitScrub(nextTime, 'keyboard');
  }

  return (
    <div className="player-controls">
      {isSeekBuffering ? (
        <div className="seek-buffering-indicator" role="status" aria-live="polite">
          <span className="live-buffering-spinner" aria-hidden="true" />
        </div>
      ) : null}
      <div className="timeline-row">
        <span ref={timelineCurrentLabelRef}>{isLive ? 'LIVE' : formatTime(currentControlTime)}</span>
        <div
          ref={timelineScrubberRef}
          className={`timeline-scrubber${isLive ? ' live-timeline' : ''}`}
          style={{
            '--played': `${progressPercent}%`,
            '--buffered': `${bufferedPercent}%`,
            '--preview': '0%',
          }}
          role={isLive ? 'progressbar' : 'slider'}
          tabIndex={isLive ? -1 : 0}
          aria-label={isLive ? 'Live playback' : 'Playback progress'}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || 0)}
          aria-valuenow={Math.round(currentControlTime || 0)}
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
        <span>{isLive ? 'LIVE' : formatTime(duration)}</span>
      </div>

      <div className="controls-row">
        <div className="controls-cluster primary-controls">
          {!isLive ? (
            <button
              type="button"
              className="player-icon-button"
              onClick={() => skipBy(-10)}
              title="Back 10 seconds (Left Arrow)"
              aria-label="Back 10 seconds"
            >
              <RotateCcw size={19} />
            </button>
          ) : null}
	          <button
	            type="button"
	            className="player-icon-button primary"
	            onClick={() => {
	              const startedAt = getPerfNow();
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
	            }}
            title="Play or pause"
          >
            {(isMpvActive ? (mpvControlsRef?.current && !mpvControlsRef.current.paused) : controls.isPlaying)
              ? <Pause size={22} fill="currentColor" />
              : <Play size={22} fill="currentColor" />}
          </button>
          {!isLive ? (
            <button
              type="button"
              className="player-icon-button"
              onClick={() => skipBy(10)}
              title="Forward 10 seconds (Right Arrow)"
              aria-label="Forward 10 seconds"
            >
              <RotateCw size={19} />
            </button>
          ) : null}
          {hasEpisodeNavigation ? (
            <>
              <button
                type="button"
                className="player-icon-button"
                onClick={onPreviousEpisode}
                title="Previous episode (Ctrl + Left Arrow)"
                disabled={!previousSeasonEpisode}
              >
                <SkipBack size={19} />
              </button>
              <button
                type="button"
                className="player-icon-button"
                onClick={onNextEpisode}
                title="Next episode (Ctrl + Right Arrow)"
                disabled={!nextSeasonEpisode}
              >
                <SkipForward size={19} />
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="player-icon-button"
            onClick={handleMuteToggle}
            title="Mute"
          >
            {(isMpvActive ? (mpvControlsRef?.current?.muted) : controls.muted) ? <VolumeX size={21} /> : <Volume2 size={21} />}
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
          <button
            type="button"
            className={`player-icon-button${isMacPlatform && airplayActive ? ' active' : ''}`}
            onClick={() => {
              setOverflowCloseSignal((value) => value + 1);
              onOpenCast?.();
            }}
            title={isMacPlatform ? 'AirPlay' : 'Cast to TV'}
            aria-label={isMacPlatform ? 'AirPlay' : 'Cast to TV'}
          >
            <Cast size={19} />
          </button>
          <PlayerOverflowMenu
            downloadStatus={downloadStatus}
            onOpenPanel={onOpenPanel}
            onDownloadMedia={onDownloadMedia}
            onRevealControls={onRevealControls}
            closeSignal={overflowCloseSignal}
          />
          <button type="button" className="player-icon-button" onClick={onToggleFullscreen} title="Fullscreen" aria-label="Fullscreen">
            <Expand size={17} />
          </button>
        </div>
      </div>
    </div>
  );
});

export default function HlsPlayer({ media, settings = {}, onBack, onProgress, onChangeMedia, onUpdateSettings, onDownloadComplete }) {
  const isMacPlatform = useMemo(() => getIsMacPlatform(), []);
  const videoRef = useRef(null);
  const skipForwardIndicatorRef = useRef(null);
  const skipBackwardIndicatorRef = useRef(null);
  const centerFeedbackIndicatorRef = useRef(null);
  const hlsRef = useRef(null);
  const dashRef = useRef(null);
  const mpegtsRef = useRef(null);
  const playerRootRef = useRef(null);
  const fallbackAttempted = useRef(false);
  const directAttempted = useRef(false);
  const playbackEngineRef = useRef('unassigned');
  const activePlaybackEngineRef = useRef('none');
  const primarySucceededRef = useRef(false);
  const primaryFailedRef = useRef(false);
  const staleFailureLoggedRef = useRef(false);
  const mpvLaunchInFlightRef = useRef(false);
  const streamProbeRef = useRef(null);
  const mpvLaunchKeyRef = useRef('');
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
  const longTaskSummaryRef = useRef({ count: 0, totalMs: 0, maxMs: 0, startedAt: 0, lastReportAt: 0 });
  const closingRef = useRef(false);
  const advancedSupportRef = useRef(null);
  const nextEpisodeRef = useRef(null);
  const nextEpisodePromptRef = useRef(null);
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
      if (el) el.textContent = `${payload.direction === 'forward' ? '▶▶' : '◀◀'} ${Math.round(payload.seconds || 10)}s`;
      playFeedbackAnimation(el);
      return;
    }
    const el = centerFeedbackIndicatorRef.current;
    if (!el) return;
    if (kind === 'volume') {
      const muted = Boolean(payload.muted);
      const percent = Math.round((payload.percent || 0) * 100);
      el.textContent = muted ? '🔇 Muted' : `🔊 ${percent}%`;
    } else if (kind === 'play-pause') {
      el.textContent = payload.playing ? '⏸' : '▶';
    }
    playFeedbackAnimation(el);
  }, [playFeedbackAnimation]);
  const [error, setError] = useState('');
  const [playbackFailureDetails, setPlaybackFailureDetails] = useState(null);
  const [offlineRetryNonce, setOfflineRetryNonce] = useState(0);
  const isLiveBufferingRef = useRef(false);
  const liveBufferingElRef = useRef(null);
  const setIsLiveBuffering = useCallback((value) => {
    isLiveBufferingRef.current = value;
    if (liveBufferingElRef.current) liveBufferingElRef.current.hidden = !value;
  }, []);
  const [playerPanel, setPlayerPanel] = useState('none');
  const [nextEpisodePrompt, setNextEpisodePrompt] = useState(null);
  const [xtreamEpgInfo, setXtreamEpgInfo] = useState(null);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [downloadStatus, setDownloadStatus] = useState('');
  const [subtitleTracks, setSubtitleTracks] = useState([]);
  const [audioTracks, setAudioTracks] = useState([]);
  const [selectedAudioTrack, setSelectedAudioTrack] = useState(-1);
  const [externalStatus, setExternalStatus] = useState('');
  const [streamUrl, setStreamUrl] = useState('');
  const [sourceIndex, setSourceIndex] = useState(0);
  const [castDevices, setCastDevices] = useState([]);
  const [castScanning, setCastScanning] = useState(false);
  const [castConnectingId, setCastConnectingId] = useState('');
  const [castStatus, setCastStatus] = useState(null);
  const [castError, setCastError] = useState('');
  const [airplayDevices, setAirplayDevices] = useState([]);
  const [airplayScanning, setAirplayScanning] = useState(false);
  const [airplayConnectingId, setAirplayConnectingId] = useState('');
  const [airplayError, setAirplayError] = useState('');
  const [airplayActive, setAirplayActive] = useState(false);
  const [downloadPaywallOpen, setDownloadPaywallOpen] = useState(false);
  const [subscriptionOpen, setSubscriptionOpen] = useState(false);
  const [subscriptionBusy, setSubscriptionBusy] = useState(false);
  const [subscriptionStatus, setSubscriptionStatus] = useState('');
  const [selectedPlanId, setSelectedPlanId] = useState('annual');
  const [purchasePlaceholderPlan, setPurchasePlaceholderPlan] = useState(null);
  const [playerNotice, setPlayerNotice] = useState(null);
  const [playbackRate, setPlaybackRate] = useState(1);
  const playbackRateRef = useRef(1);
  const playbackActiveRef = useRef(false);
  const [showAllAudioLanguages, setShowAllAudioLanguages] = useState(false);
  const [selectedQuality, setSelectedQuality] = useState('Auto');
  const [hlsLevels, setHlsLevels] = useState([]);
  const [advancedSupport, setAdvancedSupport] = useState(null);
  const [primaryFallbackRequested, setPrimaryFallbackRequested] = useState(false);
  const mpvActiveRef = useRef(false);
  const mpvControlsRef = useRef({ currentTime: 0, duration: 0, paused: true, muted: false, volume: 100, fullscreen: false });
  const [mpvActive, setMpvActive] = useState(false);
  const [mpvPlaybackState, setMpvPlaybackState] = useState('idle');
  const [mpvTracks, setMpvTracks] = useState([]);
  const [mpvSelectedAudioId, setMpvSelectedAudioId] = useState(null);
  const [mpvSelectedSubtitleId, setMpvSelectedSubtitleId] = useState(null);
  const [, setMpvControlRevision] = useState(0);

  useEffect(() => {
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
  const tvModeEnabled = settings.displayMode === 'tv';
  const playbackEngineMode = 'html5';
  const playbackSources = useMemo(() => getPlaybackSources(media), [media]);
  const sourceUrl = playbackSources[sourceIndex] || '';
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
  const isHlsStream = useMemo(() => isHlsUrl(streamUrl) || isHlsUrl(sourceUrl), [sourceUrl, streamUrl]);
  const isDashStream = useMemo(() => isDashUrl(streamUrl) || isDashUrl(sourceUrl), [sourceUrl, streamUrl]);
  const isMpegTsStream = useMemo(
    () => !isHlsStream && !isDashStream && (isMpegTsUrl(streamUrl) || isMpegTsUrl(sourceUrl)),
    [isDashStream, isHlsStream, sourceUrl, streamUrl],
  );
  const canPersistProgress = media.type === 'movie' || media.type === 'series';
  const episodeList = useMemo(
    () => (Array.isArray(media.seriesEpisodes) ? [...media.seriesEpisodes].sort(episodeSort) : []),
    [media.seriesEpisodes],
  );
  const currentEpisodeIndex = useMemo(
    () => episodeList.findIndex((episode) => episode.id === media.id),
    [episodeList, media.id],
  );
  const currentSeasonEpisodes = useMemo(() => {
    if (!episodeList.length) return [];
    const currentSeason = media.seasonNumber || episodeList[currentEpisodeIndex]?.seasonNumber || 1;
    return episodeList.filter((episode) => (episode.seasonNumber || 1) === currentSeason);
  }, [currentEpisodeIndex, episodeList, media.seasonNumber]);
  const currentSeasonEpisodeIndex = useMemo(
    () => currentSeasonEpisodes.findIndex((episode) => episode.id === media.id),
    [currentSeasonEpisodes, media.id],
  );
  const episodePanelEpisodes = useMemo(
    () => (currentSeasonEpisodes.length ? currentSeasonEpisodes : episodeList),
    [currentSeasonEpisodes, episodeList],
  );
  const nextEpisode = currentEpisodeIndex >= 0 ? episodeList[currentEpisodeIndex + 1] : null;
  const previousSeasonEpisode = currentSeasonEpisodeIndex > 0 ? currentSeasonEpisodes[currentSeasonEpisodeIndex - 1] : null;
  const nextSeasonEpisode = currentSeasonEpisodeIndex >= 0 ? currentSeasonEpisodes[currentSeasonEpisodeIndex + 1] : null;
  const hasEpisodeNavigation = media.type === 'series' && episodePanelEpisodes.length > 1;
  const canDownloadMedia = Boolean(sourceUrl && ['movie', 'series'].includes(media.type));
  const providerAudioVersions = useMemo(() => getProviderMediaVersions(media), [media]);
  const selectedProviderAudioVersion = useMemo(() => {
    if (!providerAudioVersions.length) return null;
    const selectionSource = media.sourceSeries || media;
    const rememberedId = audioSelections[getMediaVersionSelectionKey(selectionSource)];
    const selectedId = media.selectedVersionId || media.activeVersionId || media.sourceItem?.id || rememberedId;
    return providerAudioVersions.find((version) => version.id === selectedId) || providerAudioVersions[0];
  }, [audioSelections, media, providerAudioVersions]);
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
  const infoCategory = media.metadata?.displayCategory || media.category || media.subtitle || media.metadata?.genre || 'Cinema Movies';
  const infoDuration = formatDurationLong(videoRef.current?.duration || media.duration || media.durationSeconds || 0);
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

    fetchXtreamEpg(media)
      .then((items) => {
        if (cancelled) return;
        const [now, next] = Array.isArray(items) ? items : [];
        setXtreamEpgInfo(now ? { now: now.title, next: next?.title || '' } : null);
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
    const shouldShow = controlsVisibleRef.current || (errorRef.current && !isMpvVisible) || (!hasFrame && !isMpvVisible);
    el.classList.toggle('controls-visible', shouldShow);
    el.classList.toggle('controls-hidden', !shouldShow);
    const isPlaying = playbackActiveRef.current || isMpvVisible;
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
    return window.nexora.onCastStatus((status) => setCastStatus(status || null));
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
      const result = await window.nexora?.castPlay?.({
        deviceId: device.id,
        url: streamUrl || originalStreamUrl,
        contentType: getCastContentType(media, originalStreamUrl),
        title: media.seriesTitle || media.title || 'Nexora',
        poster: getArtwork(media),
      });
      if (!result?.ok) setCastError(result?.error || 'Failed to start casting to this device.');
    } catch (error) {
      setCastError(error?.message || 'Failed to start casting to this device.');
    } finally {
      setCastConnectingId('');
    }
  }, [media, streamUrl]);

  const stopCasting = useCallback(async () => {
    await window.nexora?.castStop?.().catch(() => {});
    setCastStatus(null);
  }, []);

  const startAirplayScan = useCallback(() => {
    setAirplayError('');
    setAirplayScanning(true);
    window.nexora?.airplayScan?.();
    window.setTimeout(() => setAirplayScanning(false), 6000);
  }, []);

  const airplayToDevice = useCallback(async (device) => {
    if (!device?.id) return;
    setAirplayError('');
    setAirplayConnectingId(device.id);
    try {
      const result = await window.nexora?.airplayPlay?.({
        deviceId: device.id,
        url: streamUrl || getMediaStreamUrl(media),
        title: media.seriesTitle || media.title || 'Nexora',
      });
      if (result?.ok) {
        setAirplayActive(true);
      } else {
        setAirplayError(result?.error || 'Failed to send this stream to the AirPlay device.');
      }
    } catch (error) {
      setAirplayError(error?.message || 'Failed to send this stream to the AirPlay device.');
    } finally {
      setAirplayConnectingId('');
    }
  }, [media, streamUrl]);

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
    if (!isMacPlatform || playerPanel !== 'cast' || !window.nexora?.airplayGetDevices) return undefined;
    let cancelled = false;
    setAirplayError('');
    setAirplayScanning(true);
    window.nexora.airplayGetDevices().then((devices) => {
      if (!cancelled) setAirplayDevices(Array.isArray(devices) ? devices : []);
    }).catch((error) => {
      if (!cancelled) setAirplayError(error?.message || 'AirPlay discovery failed.');
    });
    window.nexora.airplayScan?.();
    const timer = window.setTimeout(() => { if (!cancelled) setAirplayScanning(false); }, 6000);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [isMacPlatform, playerPanel]);

  const revealControls = useCallback((persist = false) => {
    const now = Date.now();
    const throttled = !persist && controlsVisibleRef.current && now - lastChromeRevealRef.current < 160;

    // Even when the visible-state write is throttled below, the auto-hide
    // countdown must still restart on every real pointer move. Previously the
    // whole function bailed out when throttled, so the timer kept counting
    // down from whichever move last slipped through the 160ms gate — on
    // continuous hover that could hide the chrome (and this tooltip) out from
    // under an actively moving cursor instead of only after real inactivity.
    window.clearTimeout(chromeTimerRef.current);
    if (!persist && !error) {
      chromeTimerRef.current = window.setTimeout(() => {
        const video = videoRef.current;
        if (mpvActiveRef.current || (video && !video.paused)) setPlayerChromeVisible(false);
      }, 3000);
    }

    if (throttled) return;

    lastChromeRevealRef.current = now;
    setPlayerChromeVisible(true);
  }, [error, setPlayerChromeVisible]);

  const markRealPlaybackStarted = useCallback(() => {
    if (!canPersistProgress) return;
    realPlaybackStartedRef.current = true;
    if (!playbackStartedAtRef.current) playbackStartedAtRef.current = new Date().toISOString();
  }, [canPersistProgress]);

  const getProgressSnapshot = useCallback(() => {
    if (!canPersistProgress || !realPlaybackStartedRef.current) return null;

    if (mpvActiveRef.current) {
      const controls = mpvControlsRef.current || {};
      const currentTime = Number(controls.currentTime || 0);
      const duration = Number(controls.duration || media.durationSeconds || media.duration || 0);
      if (!Number.isFinite(currentTime) || currentTime <= 3) return null;
      return { currentTime, duration: Number.isFinite(duration) ? duration : 0 };
    }

    const video = videoRef.current;
    if (!video || video.currentTime <= 3) return null;
    return {
      currentTime: video.currentTime,
      duration: video.duration || media.durationSeconds || media.duration || 0,
    };
  }, [canPersistProgress, media.duration, media.durationSeconds]);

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

  const setDisplayMode = useCallback((mode) => {
    const nextMode = mode === 'tv' ? 'tv' : 'desktop';
    onUpdateSettings?.({ displayMode: nextMode });
    setStatus(nextMode === 'tv' ? 'TV Mode enabled' : 'Desktop Mode enabled');
  }, [onUpdateSettings]);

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

  const needsAdvancedPlayer = useCallback((reason, details = {}) => {
    const video = videoRef.current;
    const extension = getMediaExtension(media, sourceUrl);
    const errorCode = getVideoErrorCode(details.mediaError || video?.error);
    const noDecodedFrames = video ? video.videoWidth === 0 && video.videoHeight === 0 : false;
    const unsupportedBrowserContainer = isAdvancedPlayerContainer(extension);
    return (
      details.requiresAdvanced === true ||
      (unsupportedBrowserContainer && errorCode === 4) ||
      (unsupportedBrowserContainer && /no video frames|unsupported container|unsupported codec|cannot decode/i.test(String(reason || '')) && noDecodedFrames) ||
      (/metadata|loading stream/i.test(String(reason || '')) && unsupportedBrowserContainer && details.httpStatus && Number(details.httpStatus) < 400)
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
    onChangeMedia({
      ...episode,
      seriesTitle: episode.seriesTitle || media.seriesTitle,
      seriesId: episode.seriesId || media.seriesId,
      seriesArtworkUrl: media.seriesArtworkUrl || getArtwork(media),
      seriesEpisodes: episodeList,
      resumeTime: options.resumeTime,
    });
  }, [episodeList, media, onChangeMedia, saveCurrentProgress]);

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
    const duration = video.duration || media.duration || 0;
    if (duration && resumeTime >= duration - 5) return;

    video.currentTime = resumeTime;
    resumeAppliedRef.current = true;
    setStatus(`Resumed at ${formatTime(resumeTime)}`);
  }, [canPersistProgress, media.duration, media.progressSeconds, media.resumeTime, media.type]);

  const closePlayer = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    const video = videoRef.current;
    saveCurrentProgress();

    setPlayerChromeVisible(false);
    setNextEpisodePrompt(null);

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
    if (mpvActiveRef.current || mpvActive) {
      void window.nexora?.stopMpvPlayback?.();
      mpvActiveRef.current = false;
      setMpvActive(false);
    }

    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.srcObject = null;
    }

    if (document.fullscreenElement) {
      window.requestAnimationFrame(() => {
        document.exitFullscreen().catch(() => {});
      });
    }

    onBack();
  }, [mpvActive, onBack, saveCurrentProgress, setPlayerChromeVisible]);

  useEffect(() => () => {
    if (mpvActiveRef.current) {
      void window.nexora?.stopMpvPlayback?.();
      mpvActiveRef.current = false;
    }
  }, []);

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
    function isTextEntryTarget(target) {
      if (!target) return false;
      const tagName = target.tagName?.toLowerCase();
      return target.isContentEditable || ['button', 'input', 'textarea', 'select', 'a'].includes(tagName);
    }

    function handlePlayerShortcut(event) {
      if (event.key === 'Escape') {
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
        if (tvModeEnabled) {
          event.preventDefault();
          event.stopImmediatePropagation?.();
          void closePlayer();
          return;
        }
      }

      if (isTextEntryTarget(event.target) || event.metaKey || event.altKey) return;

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

      if (event.ctrlKey) return;
      if (tvModeEnabled || mpvActiveRef.current) return;
      const video = videoRef.current;
      if (!video) return;

      const seekStepSeconds = event.shiftKey ? 60 : 10;
      const volumeStep = 0.1;

      if (event.key === 'Backspace' || event.code === 'Space') {
        event.preventDefault();
        if (video.paused) {
          video.play().catch(console.error);
          flashFeedback('play-pause', { playing: true });
        } else {
          video.pause();
          flashFeedback('play-pause', { playing: false });
        }
        revealControls();
        return;
      }

      if (event.key.toLowerCase() === 'f') {
        event.preventDefault();
        const shell = video.parentElement;
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else if (shell?.requestFullscreen) {
          shell.requestFullscreen().catch(() => {});
        }
        revealControls(true);
        return;
      }

      if (event.key.toLowerCase() === 'm') {
        event.preventDefault();
        video.muted = !video.muted;
        flashFeedback('volume', { percent: video.volume, muted: video.muted });
        revealControls();
        return;
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (media.type === 'live') return;
        video.currentTime = Math.max(0, (video.currentTime || 0) - seekStepSeconds);
        flashFeedback('skip', { direction: 'backward', seconds: seekStepSeconds });
        revealControls();
        return;
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (media.type === 'live') return;
        const duration = video.duration || media.duration || 0;
        if (!Number.isFinite(duration) || duration <= 0) return;
        video.currentTime = Math.min(duration, (video.currentTime || 0) + seekStepSeconds);
        flashFeedback('skip', { direction: 'forward', seconds: seekStepSeconds });
        revealControls();
        return;
      }

      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        const direction = event.key === 'ArrowUp' ? 1 : -1;
        video.volume = Math.min(1, Math.max(0, video.volume + direction * volumeStep));
        video.muted = video.volume === 0;
        flashFeedback('volume', { percent: video.volume, muted: video.muted });
        revealControls();
      }
    }

    window.addEventListener('keydown', handlePlayerShortcut);
    return () => window.removeEventListener('keydown', handlePlayerShortcut);
  }, [closePlayer, flashFeedback, media.duration, media.type, nextEpisodePrompt, playNextEpisode, playPreviousEpisode, playerPanel, revealControls, tvModeEnabled]);

  useEffect(() => () => {
    window.clearTimeout(chromeTimerRef.current);
  }, []);

  useEffect(() => {
    setSourceIndex(0);
    setSelectedQuality('Auto');
    setHlsLevels([]);
  }, [media.id, media.streamUrl]);

  useEffect(() => {
    playbackRateRef.current = playbackRate;
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    if (playerPanel !== 'audio') setShowAllAudioLanguages(false);
  }, [media.id, playerPanel]);

  useEffect(() => {
    directAttempted.current = false;
    fallbackAttempted.current = false;
    primarySucceededRef.current = false;
    primaryFailedRef.current = false;
    staleFailureLoggedRef.current = false;
    mpvLaunchInFlightRef.current = false;
    mpvLaunchKeyRef.current = '';
    mpvUserClosedRef.current = false;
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
    lastProgressSaveRef.current = { mediaId: '', time: 0 };
    setPrimaryFallbackRequested(false);
  }, [mediaPlaybackKey, playbackEngineMode, sourceUrl]);

  useEffect(() => {
    let cancelled = false;
    setStreamUrl('');
    setStatus('Preparing stream');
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
        if (!cancelled) {
          setStreamUrl(proxiedUrl);
        }
      })
      .catch(() => {
        if (!cancelled) {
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
  }, [mediaPlaybackKey, offlineRetryNonce, setPlayerChromeVisible, sourceUrl, streamHeadersKey]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return undefined;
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
      if (isMpegTsStream && mpegts.isSupported()) return extension === 'flv' ? 'mpegts.js:flv' : 'mpegts.js:mpegts';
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
    let probePromise = null;
    let audioRecoveryAttempted = false;
    setIsLiveBuffering(false);

    if (media.type === 'movie') {
      console.info('NEXORA_MOVIE_PLAYBACK_ATTEMPT', {
        mediaType: media.type || 'movie',
        title: media.seriesTitle || media.title || 'Nexora',
        streamId: getSafeMediaStreamId(media),
        engine: playbackEngineAttempted,
        urlMode: isProxiedPlaybackUrl(streamUrl) ? 'proxied' : 'direct',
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
      if (!['movie', 'live'].includes(media.type)) return {};
      if (media.type === 'movie') {
        const probe = await probeMoviePlaybackAttempt(streamUrl, playbackEngineAttempted);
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
        setStatus('Ready to play');
      });
      revealControls();
    };

    const failPlayback = async (reason, details = {}) => {
      if (fallbackAttempted.current) return;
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
      if (!mustUseProxy(media) && !directAttempted.current && streamUrl !== sourceUrl) {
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
      if (needsAdvancedPlayer(reason, diagnosticDetails)) {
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
        } else {
          setError('This stream reached the in-app player, but Chromium did not decode video frames.');
        }
        setStatus('Playback failed');
        setExternalStatus('');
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
      setStatus('Playback failed');
      setExternalStatus('');
    };

    const loadTimeout = window.setTimeout(() => {
      if (video.readyState >= 1) {
        handleStreamReady('readyState-timeout-recovery');
        return;
      }
      void failPlayback('Timed out while loading stream metadata.', {
        readyState: video.readyState,
        networkState: video.networkState,
      });
    }, media.type === 'movie' ? 15000 : media.type === 'live' ? 14000 : 20000);

    const startFrameWatchdog = () => {
      window.clearTimeout(frameWatchdog);
      window.clearTimeout(audioWatchdog);
      if (!['movie', 'series'].includes(media.type)) return;
      if (!isAdvancedPlayerContainer(getMediaExtension(media, sourceUrl))) return;
      frameWatchdog = window.setTimeout(() => {
        if (video.paused || video.ended) return;
        if (video.videoWidth > 0 && video.videoHeight > 0) return;
        void failPlayback('Stream started but no video frames were decoded. The file may use an unsupported container or codec.', {
          readyState: video.readyState,
          networkState: video.networkState,
          videoWidth: video.videoWidth,
          videoHeight: video.videoHeight,
          requiresAdvanced: isAdvancedPlayerContainer(getMediaExtension(media, sourceUrl)),
        });
      }, 4500);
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
      audioWatchdog = window.setTimeout(() => {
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
      startFrameWatchdog();
      startAudioWatchdog();
    }

	    const onLoadedMetadata = () => {
	      logMovieVideoEvent('loadedmetadata');
	      logLiveVideoEvent('loadedmetadata');
	      logStartupMetric('loadedmetadata', { engine: playbackEngineAttempted });
	      handleStreamReady('loadedmetadata');
	    };
	    const onLoadedData = () => {
	      logMovieVideoEvent('loadeddata');
	      logLiveVideoEvent('loadeddata');
	      logStartupMetric('loadeddata', { engine: playbackEngineAttempted });
	      handleStreamReady('loadeddata');
	    };
	    const onCanPlay = () => {
	      logMovieVideoEvent('canplay');
	      logLiveVideoEvent('canplay');
	      logStartupMetric('canplay', { engine: playbackEngineAttempted });
	      handleStreamReady('canplay');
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
	      markRealPlaybackStarted();
      setPlaybackActive(true);
      setIsLiveBuffering(false);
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
    };
    const onVideoPause = () => {
      setPlaybackActive(false);
      revealControls(true);
    };
    const onVideoStalled = () => {
      logMovieVideoEvent('stalled');
      if (media.type === 'live') liveStalledCountRef.current += 1;
      logLiveVideoEvent('stalled');
      if (media.type === 'live') setIsLiveBuffering(true);
      setStatus('Buffering');
    };
    const onVideoWaiting = () => {
      logMovieVideoEvent('waiting');
      if (media.type === 'live') liveWaitingCountRef.current += 1;
      logLiveVideoEvent('waiting');
      if (media.type === 'live') setIsLiveBuffering(true);
      setStatus('Buffering');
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
      const duration = video.duration || media.duration || 0;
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

    if (isHlsStream && Hls.isSupported()) {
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
          for (const [headerName, headerValue] of Object.entries(streamHeaders)) {
            xhr.setRequestHeader(headerName, headerValue);
          }
        },
      });
      hlsRef.current = hls;

      hls.loadSource(streamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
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
          if (media.type === 'live' && bufferingDetails.has(data.details)) {
            const metrics = getLivePlaybackMetrics(video, hls);
            setIsLiveBuffering(true);
            setStatus('Buffering');
            logPlaybackDiagnostic('warn', 'Live TV HLS buffering event.', {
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
              window.setTimeout(() => {
                if (!attemptActive || hlsRef.current !== hls) return;
                const nextMetrics = getLivePlaybackMetrics(video, hls);
                if (nextMetrics.bufferLength > 0.75 && video.readyState >= 2) return;
                hls.startLoad(-1);
                video.play().catch(() => {});
              }, LIVE_HLS_SYNC_CONFIG.liveStallRecoveryDelayMs);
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
            window.setTimeout(() => {
              if (!attemptActive || hlsRef.current !== hls) return;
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
      try {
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
      } catch (dashError) {
        void failPlayback('DASH initialization failed.', { dashError });
      }
    } else if (isMpegTsStream && mpegts.isSupported()) {
      try {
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
            window.setTimeout(() => {
              if (!attemptActive || mpegtsRef.current !== player) return;
              const nextMetrics = getLivePlaybackMetrics(video);
              if (nextMetrics.bufferLength > 0.75 && video.readyState >= 2) return;
              resetLiveEdgePlayback('mpegts-error-empty-buffer');
            }, 3000);
            return;
          }
          void failPlayback('MPEG-TS playback error.', { errorType, errorDetail, errorInfo });
        });
      } catch (mpegtsError) {
        void failPlayback('MPEG-TS initialization failed.', { mpegtsError });
      }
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
  }, [isDashStream, isHlsStream, isMpegTsStream, mediaPlaybackKey, playbackEngineMode, primaryFallbackRequested, sourceUrl, streamHeadersKey, streamUrl]);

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

  const showPlayerNotice = useCallback((notice) => {
    setPlayerPanel('none');
    setPlayerNotice(notice);
    revealControls(true);
  }, [revealControls]);

  function closePlayerNotice() {
    setPlayerNotice(null);
    revealControls(true);
  }

  const openDownloadPaywall = useCallback(() => {
    setDownloadStatus('');
    setSubscriptionOpen(false);
    setDownloadPaywallOpen(true);
    revealControls(true);
  }, [revealControls]);

  function openSubscriptionPackages() {
    setDownloadPaywallOpen(false);
    setSubscriptionOpen(true);
    setSubscriptionStatus('');
    setSubscriptionBusy(false);
    setPurchasePlaceholderPlan(null);
    revealControls(true);
  }

  function closeSubscriptionPackages() {
    setSubscriptionBusy(false);
    setPurchasePlaceholderPlan(null);
    setSubscriptionOpen(false);
  }

  function handleSubscribe() {
    const selectedPlan = PREMIUM_PLANS.find((plan) => plan.id === selectedPlanId);
    setPurchasePlaceholderPlan(null);
    setSubscriptionBusy(true);
    setSubscriptionStatus('Preparing secure purchase flow...');
    window.setTimeout(() => {
      setSubscriptionBusy(false);
      setSubscriptionStatus('');
      setPurchasePlaceholderPlan(selectedPlan || null);
    }, 520);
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
      setDownloadStatus('Starting download');
      const result = await window.nexora.downloadMedia({
        mediaId: media.id,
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
  }, [media, onDownloadComplete, openDownloadPaywall, showPlayerNotice, streamHeaders]);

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
      currentSettings = await readCurrentSettings();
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
  }, [canDownloadMedia, media, openDownloadPaywall, showPlayerNotice, sourceUrl, startDownloadFlow]);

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

    const shell = videoRef.current?.parentElement;
    if (!shell) {
      showPlayerNotice({
        eyebrow: 'Fullscreen',
        title: 'Fullscreen is not available',
        message: 'The player surface is not ready for fullscreen yet. Try again after the video loads.',
        actionLabel: 'Close',
      });
      return;
    }

    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await shell.requestFullscreen();
      }
    } catch {
      showPlayerNotice({
        eyebrow: 'Fullscreen',
        title: 'Fullscreen could not start',
        message: 'Your system blocked fullscreen for this attempt. Try again from the player controls.',
        actionLabel: 'Close',
      });
    }
  }, [revealControls, showPlayerNotice]);

  const openPlayerPanel = useCallback((panel) => {
    setPlayerPanel(panel);
    setPlayerNotice(null);
    setNextEpisodePrompt(null);
    revealControls(true);
  }, [revealControls]);

  // Cast button handler: macOS opens the AirPlay panel backed by Bonjour
  // discovery. If this code ever runs in Safari/WebKit, the native picker is
  // still allowed, but Electron/Chromium reports it as undefined.
  const openCastOrAirplay = useCallback(() => {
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
    openPlayerPanel('cast');
  }, [isMacPlatform, openPlayerPanel]);

  function closePlayerPanel() {
    setPlayerPanel('none');
    revealControls(true);
  }

  function playerPanelTitle() {
    if (playerPanel === 'info') return 'Stream Info';
    if (playerPanel === 'subtitles') return 'Subtitles';
    if (playerPanel === 'audio') return 'Audio Track';
    if (playerPanel === 'cast') return isMacPlatform ? 'AirPlay' : 'Cast';
    if (playerPanel === 'settings') return 'Settings';
    return '';
  }

  useEffect(() => {
    const handler = (event) => {
      if (!videoRef.current) return;
      const tag = (event.target && event.target.tagName) || '';
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;

      const isMpv = mpvActiveRef.current;
      if (!isMpv && !tvModeEnabled) return;

      if (event.key === 'Enter') {
        const target = event.target;
        if (target && typeof target.click === 'function' && ['BUTTON', 'A'].includes(tag)) {
          event.preventDefault();
          target.click();
        } else {
          event.preventDefault();
          if (videoRef.current.paused) {
            void videoRef.current.play().catch(() => {});
          } else {
            videoRef.current.pause();
          }
        }
        revealControls(true);
        return;
      }

      if (event.key === 'BrowserBack' || event.key === 'Backspace' || event.key === 'Escape') {
        event.preventDefault();
        if (playerPanel && playerPanel !== 'none') {
          setPlayerPanel('none');
        } else {
          void closePlayer();
        }
        return;
      }

      if (event.key === ' ' || event.code === 'Space') {
        event.preventDefault();
        if (isMpv) {
          void window.nexora?.mpvCommand?.(['cycle', 'pause']);
        } else if (videoRef.current.paused) {
          void videoRef.current.play().catch(() => {});
        } else {
          videoRef.current.pause();
        }
        revealControls(true);
        return;
      }

      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const step = event.shiftKey ? 60 : 10;
        const delta = event.key === 'ArrowLeft' ? -step : step;
        if (isMpv) {
          void window.nexora?.mpvCommand?.(['seek', delta, 'relative']);
        } else {
          try {
            const next = Math.max(0, (videoRef.current.currentTime || 0) + delta);
            videoRef.current.currentTime = next;
          } catch {
            // ignore
          }
        }
        revealControls(true);
        return;
      }

      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        const delta = event.key === 'ArrowUp' ? 5 : -5;
        if (isMpv) {
          void window.nexora?.mpvCommand?.(['add', 'volume', delta]);
        } else if (videoRef.current) {
          const direction = event.key === 'ArrowUp' ? 1 : -1;
          videoRef.current.volume = Math.min(1, Math.max(0, videoRef.current.volume + direction * 0.08));
          videoRef.current.muted = videoRef.current.volume === 0;
        }
        revealControls(true);
        return;
      }

      if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        toggleFullscreen();
        return;
      }

      if (event.key === 'm' || event.key === 'M') {
        event.preventDefault();
        if (isMpv) {
          void window.nexora?.mpvCommand?.(['cycle', 'mute']);
        } else if (videoRef.current) {
          videoRef.current.muted = !videoRef.current.muted;
        }
        revealControls(true);
        return;
      }

      if (event.key === 'Escape') {
        if (playerPanel && playerPanel !== 'none') {
          setPlayerPanel('none');
        } else {
          void closePlayer();
        }
      }
    };

    window.addEventListener('keydown', handler, { passive: false });
    return () => window.removeEventListener('keydown', handler);
  }, [closePlayer, playerPanel, revealControls, toggleFullscreen, tvModeEnabled]);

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
  }

  const handlePlayerPointerMove = useCallback(() => {
    revealControls();
  }, [revealControls]);

  const handlePlayerFocus = useCallback(() => {
    revealControls(true);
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
      className={`hls-player ${tvModeEnabled ? 'tv-mode' : 'desktop-mode'}`}
      onPointerMove={handlePlayerPointerMove}
      onFocus={handlePlayerFocus}
    >
      <video
        ref={videoRef}
        className="video-surface"
        playsInline
        x-webkit-airplay="allow"
        airplay="allow"
      />

      <div className="player-feedback-layer" aria-hidden="true">
        <span ref={skipBackwardIndicatorRef} className="player-feedback-badge player-feedback-badge-left" />
        <span ref={centerFeedbackIndicatorRef} className="player-feedback-badge player-feedback-badge-center" />
        <span ref={skipForwardIndicatorRef} className="player-feedback-badge player-feedback-badge-right" />
      </div>

      <div className="player-overlay-layer">
        {nextEpisodePrompt ? (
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
              <div className="next-episode-actions">
                <button type="button" className="tool-button" onClick={() => playEpisode(nextEpisodePrompt, { resumeTime: 0 })}>
                  <Play size={17} fill="currentColor" />
                  Continue
                </button>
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
                    <span ref={infoStatusTextRef}>{statusRef.current || 'Ready'}</span>
                    <span>{getMediaLanguageLabel(selectedProviderAudioVersion || media)}</span>
                    <span>{infoCategory}</span>
                  </div>
                </div>
                <div className="player-info-grid">
                  {[
                    ['Language', getMediaLanguageLabel(selectedProviderAudioVersion || media)],
                    ['Category', infoCategory],
                    ['Status', error ? 'Needs attention' : 'Ready'],
                    ['Audio Tracks', audioTrackCount],
                    ['Duration', infoDuration],
                  ].map(([label, value]) => (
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
                      <h2>Casting via AirPlay</h2>
                      <p>{media.seriesTitle || media.title || 'Now playing on your TV'}</p>
                      <button type="button" className="player-cast-stop" onClick={() => setAirplayActive(false)}>
                        Done
                      </button>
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
                <section className="player-settings-group">
                  <strong>Playback</strong>
                  <div className="player-settings-row">
                    {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                      <button
                        type="button"
                        key={rate}
                        className={playbackRate === rate ? 'active' : ''}
                        onClick={() => setPlaybackSpeed(rate)}
                      >
                        {rate}x
                      </button>
                    ))}
                  </div>
                </section>
                <section className="player-settings-group">
                  <strong>Display Mode</strong>
                  <div className="player-settings-row">
                    <button
                      type="button"
                      className={!tvModeEnabled ? 'active' : ''}
                      onClick={() => setDisplayMode('desktop')}
                    >
                      Desktop
                    </button>
                    <button
                      type="button"
                      className={tvModeEnabled ? 'active' : ''}
                      onClick={() => setDisplayMode('tv')}
                    >
                      TV Mode
                    </button>
                  </div>
                  <p className="player-settings-note">TV Mode uses fullscreen playback, larger controls and remote-friendly keys.</p>
                </section>
                <section className="player-settings-group">
                  <strong>Quality</strong>
                  {hasQualitySelection ? (
                    <div className="player-settings-row">
                      {qualityOptions.map((quality) => (
                        <button
                          type="button"
                          key={quality}
                          className={selectedQuality === quality ? 'active' : ''}
                          onClick={() => setPlaybackQuality(quality)}
                        >
                          {quality}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="player-settings-note">Quality selection unavailable for this stream.</p>
                  )}
                </section>
              </div>
            ) : null}

          </PlayerOverlayPanel>
          </div>
        ) : null}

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

      {downloadPaywallOpen ? (
        <div className="subscription-backdrop download-paywall-backdrop" onClick={() => setDownloadPaywallOpen(false)}>
          <section className="subscription-modal download-paywall-modal" onClick={(event) => event.stopPropagation()} aria-label="Downloads require Nexora Plus">
            <button type="button" className="subscription-close" onClick={() => setDownloadPaywallOpen(false)} aria-label="Close download paywall">
              <X size={18} />
            </button>
            <header className="subscription-hero">
              <div className="subscription-logo-frame">
                <NexoraLogo theme={settings.nexoraTheme || getStoredNexoraTheme()} />
              </div>
              <span className="eyebrow">Offline Downloads</span>
              <h2>Downloads are available with Nexora Plus.</h2>
              <p>Choose a package to unlock offline downloads. Playback stays available without Plus.</p>
            </header>
            <div className="download-paywall-actions">
              <button type="button" className="primary-button subscription-continue" onClick={openSubscriptionPackages}>
                View Packages
              </button>
              <button type="button" className="ghost-button" onClick={() => setDownloadPaywallOpen(false)}>
                Maybe Later
              </button>
            </div>
            <p className="subscription-note">The download will use the currently selected movie or episode language/version.</p>
          </section>
        </div>
      ) : null}

      {subscriptionOpen ? (
        <div className="subscription-backdrop" onClick={closeSubscriptionPackages}>
          <section className="subscription-modal" onClick={(event) => event.stopPropagation()} aria-label="Nexora Plus plans">
            <button type="button" className="subscription-close" onClick={closeSubscriptionPackages} aria-label="Close subscription plans">
              <X size={18} />
            </button>
            <header className="subscription-hero">
              <div className="subscription-logo-frame">
                <NexoraLogo theme={settings.nexoraTheme || getStoredNexoraTheme()} />
              </div>
              <span className={hasRealNexoraPlusPackage(settings) ? 'plan-badge premium' : 'plan-badge'}>
                {hasRealNexoraPlusPackage(settings) ? 'PREMIUM' : 'FREE'}
              </span>
              <h2>Choose a Nexora plan</h2>
              <p>Premium unlocks app convenience features only. Nexora does not sell or include channels, movies or TV content.</p>
            </header>

            {purchasePlaceholderPlan ? (
              <section className="purchase-placeholder-panel" aria-label="Purchase coming soon">
                <span className="purchase-placeholder-icon" aria-hidden="true" />
                <h3>Purchase flow coming soon.</h3>
                <p>{purchasePlaceholderPlan.name} will unlock offline downloads and premium tools when checkout is connected.</p>
                <div className="purchase-placeholder-actions">
                  <button type="button" className="primary-button subscription-continue" onClick={() => setPurchasePlaceholderPlan(null)}>
                    Back to Packages
                  </button>
                  <button type="button" className="ghost-button" onClick={closeSubscriptionPackages}>
                    Maybe Later
                  </button>
                </div>
              </section>
            ) : (
              <>
                <div className="account-plan-cards">
                  {PREMIUM_PLANS.map((plan) => (
                    <button
                      type="button"
                      key={plan.id}
                      className={`account-plan-card${selectedPlanId === plan.id ? ' selected' : ''}${plan.recommended ? ' recommended' : ''}`}
                      onClick={() => setSelectedPlanId(plan.id)}
                      aria-pressed={selectedPlanId === plan.id}
                    >
                      <span className="account-plan-card-top">
                        <span>
                          <strong>{plan.name}</strong>
                          <small>{plan.period}</small>
                        </span>
                        {plan.badge ? <em>{plan.badge}</em> : null}
                      </span>
                      <span className="account-plan-price">{plan.price}</span>
                      {plan.subtitle ? <span className="account-plan-subtitle">{plan.subtitle}</span> : null}
                      <span className="account-plan-features">
                        {plan.features.map((feature) => (
                          <span key={feature}>
                            <CheckCircle2 size={15} />
                            {feature}
                          </span>
                        ))}
                      </span>
                    </button>
                  ))}
                </div>

                {subscriptionStatus ? <p className="subscription-status">{subscriptionStatus}</p> : null}

                <div className="subscription-actions">
                  <button type="button" className="primary-button subscription-continue" onClick={handleSubscribe} disabled={subscriptionBusy}>
                    {subscriptionBusy ? 'Preparing...' : 'Continue'}
                  </button>
                  <button type="button" className="ghost-button" onClick={closeSubscriptionPackages}>
                    Not now
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      ) : null}

      <div className="player-chrome">
        <div className="player-topbar">
          <button type="button" className="player-icon-button" onClick={handleBackClick} title="Back to library">
            <ChevronLeft size={22} />
          </button>
          <div>
            <h1>{media.title}</h1>
            <p>{formatPlayerSubtitle(media.subtitle || media.category)} · <span ref={statusTextRef}>{statusRef.current}</span></p>
            {media.type === 'live' && (xtreamEpgInfo?.now || media.metadata?.epgNow) ? (
              <p className="player-epg-line">
                Now: {xtreamEpgInfo?.now || media.metadata.epgNow}
                {(xtreamEpgInfo?.next || media.metadata.epgNext) ? ` · Next: ${xtreamEpgInfo?.next || media.metadata.epgNext}` : ''}
              </p>
            ) : null}
          </div>
        </div>

        <div className="player-center">
          {media.type === 'live' && !error ? (
            <div className="live-buffering-indicator" ref={liveBufferingElRef} hidden={!isLiveBufferingRef.current} role="status" aria-live="polite">
              <span className="live-buffering-spinner" aria-hidden="true" />
              <strong>Buffering live stream</strong>
              <small>Holding a little more video to smooth playback</small>
            </div>
          ) : null}

          {error && !isMpvPlaybackVisible ? (
            <div className="player-error premium-player-error player-failed-card">
              <span className="eyebrow">Nexora Playback</span>
              <strong>{error === 'OFFLINE_NO_CONNECTION' ? "You're offline" : 'This stream could not be played.'}</strong>
              <span>{getSafePlaybackErrorMessage(externalStatus || error, playbackFailureDetails)}</span>
              <div className="player-error-actions">
                <button type="button" className="tool-button" onClick={() => void closePlayer()}>
                  <ChevronLeft size={17} />
                  Back to details
                </button>
                {error === 'OFFLINE_NO_CONNECTION' ? (
                  <button type="button" className="tool-button" onClick={() => setOfflineRetryNonce((current) => current + 1)}>
                    <RotateCcw size={17} />
                    Retry
                  </button>
                ) : (
                  <>
                    <button type="button" className="tool-button" onClick={tryAnotherSourceFromError}>
                      <RotateCcw size={17} />
                      Try another source
                    </button>
                    <button type="button" className="tool-button" onClick={() => openPlayerPanel('settings')}>
                      <SettingsIcon size={17} />
                      Settings
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : null}
        </div>

        {!error || isMpvPlaybackVisible ? (
          <PlayerControlsPanel
              videoRef={videoRef}
              mediaDuration={media.duration || 0}
              isLive={media.type === 'live'}
              bufferedEnd={bufferedEnd}
              downloadStatus={downloadStatus}
              hasEpisodeNavigation={hasEpisodeNavigation}
              previousSeasonEpisode={previousSeasonEpisode}
              nextSeasonEpisode={nextSeasonEpisode}
              onRevealControls={revealControls}
              onPreviousEpisode={playPreviousEpisode}
              onNextEpisode={playNextEpisode}
              onDownloadMedia={handleDownloadMedia}
              onOpenPanel={openPlayerPanel}
              onToggleFullscreen={toggleFullscreen}
              isMpvActive={mpvActive}
              mpvControlsRef={mpvControlsRef}
              onMpvCommand={sendMpvCommand}
              onFlashFeedback={flashFeedback}
              isMacPlatform={isMacPlatform}
              airplayActive={airplayActive}
              onOpenCast={openCastOrAirplay}
            />
        ) : null}
      </div>
    </section>
  );
}
