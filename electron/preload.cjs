const { contextBridge, ipcRenderer } = require('electron');

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function safeString(value, maxLength = 4096) {
  if (value === undefined || value === null) return '';
  return Array.from(String(value))
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code > 31 && code !== 127;
    })
    .join('')
    .trim()
    .slice(0, maxLength);
}

function safeHttpUrl(value) {
  const candidate = safeString(value, 12000);
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate);
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function safeNumber(value, fallback = 0, min = 0, max = 120000) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function sanitizeHeaders(headers = {}) {
  if (!isPlainObject(headers)) return {};
  const safeHeaders = {};
  for (const [key, value] of Object.entries(headers)) {
    const headerName = safeString(key, 80);
    const headerValue = safeString(value, 2048);
    if (!headerName || !headerValue) continue;
    if (!/^[A-Za-z0-9][A-Za-z0-9._ -]{0,79}$/.test(headerName)) continue;
    if (/^(host|content-length|transfer-encoding|connection)$/i.test(headerName)) continue;
    safeHeaders[headerName] = headerValue;
  }
  return safeHeaders;
}

function sanitizePayload(payload = {}) {
  if (!isPlainObject(payload)) return {};
  return JSON.parse(JSON.stringify(payload));
}

function sanitizeFetchOptions(options = {}) {
  if (!isPlainObject(options)) return {};
  const method = safeString(options.method || 'GET', 12).toUpperCase();
  return {
    method: ['GET', 'HEAD'].includes(method) ? method : 'GET',
    timeout: safeNumber(options.timeout, 45000, 1000, 120000),
    accept: safeString(options.accept || '*/*', 160) || '*/*',
    headers: sanitizeHeaders(options.headers),
  };
}

function sanitizeProxyOptions(options = {}) {
  if (!isPlainObject(options)) return {};
  return {
    rewriteManifest: options.rewriteManifest !== false,
    headers: sanitizeHeaders(options.headers),
  };
}

function sanitizeDownloadPayload(payload = {}) {
  const safePayload = sanitizePayload(payload);
  return {
    ...safePayload,
    profileId: safeString(safePayload.profileId, 240),
    accountId: safeString(safePayload.accountId, 240),
    sourceId: safeString(safePayload.sourceId, 240),
    ownerId: safeString(safePayload.ownerId, 240),
    url: safeHttpUrl(safePayload.url),
    contentType: safeString(safePayload.contentType, 120),
    poster: safeHttpUrl(safePayload.poster),
    headers: sanitizeHeaders(safePayload.headers),
  };
}

function safeListener(callback) {
  return typeof callback === 'function' ? callback : null;
}

const nexoraApi = Object.freeze({
  // Synchronous — the renderer needs this at first render (e.g. to pick
  // AirPlay vs Chromecast casting) without waiting on an IPC round trip.
  platform: process.platform,
  getAppInfo: () => ipcRenderer.invoke('nexora:app-info'),
  relaunchApp: () => ipcRenderer.invoke('nexora:relaunch-app'),
  cacheGet: () => ipcRenderer.invoke('nexora:cache:get'),
  // Return the user cache with catalog records projected to the compact fields
  // needed by the renderer. The main process owns the legacy cache parse so
  // the renderer never receives the vault/raw cache graph.
  cacheGetUserData: () => ipcRenderer.invoke('nexora:cache:get-user-data'),
  catalog: Object.freeze({
    refresh: (payload) => ipcRenderer.invoke('nexora:catalog:refresh', payload || {}),
    getManifest: (identity) => ipcRenderer.invoke('nexora:catalog:manifest', identity || {}),
    getCategories: (query) => ipcRenderer.invoke('nexora:catalog:categories', query || {}),
    getItems: (query) => ipcRenderer.invoke('nexora:catalog:items', query || {}),
    getItemById: (query) => ipcRenderer.invoke('nexora:catalog:item', query || {}),
    dispose: (identity) => ipcRenderer.invoke('nexora:catalog:dispose', identity || {}),
  }),
  cacheSet: (payload) => ipcRenderer.invoke('nexora:cache:set', sanitizePayload(payload)),
  // The structured-clone boundary removes prototypes. Catalog fields are
  // allow-listed and compacted again in main; avoiding JSON cloning here is
  // material for production catalogs with hundreds of thousands of records.
  cacheSetPlaylists: (playlists) => ipcRenderer.invoke(
    'nexora:cache:set-playlists',
    Array.isArray(playlists) ? playlists : [],
  ),
  cacheSetSettings: (settings) => ipcRenderer.invoke('nexora:cache:set-settings', sanitizePayload(settings)),
  cacheSetFavorites: (favorites) => ipcRenderer.invoke(
    'nexora:cache:set-favorites',
    Array.isArray(favorites) ? JSON.parse(JSON.stringify(favorites)) : [],
  ),
  cacheSetHistory: (history) => ipcRenderer.invoke(
    'nexora:cache:set-history',
    Array.isArray(history) ? JSON.parse(JSON.stringify(history)) : [],
  ),
  getAdvancedPlaybackSupport: () => ipcRenderer.invoke('nexora:playback:advanced:support'),
  startMpvPlayback: (payload = {}) => {
    const safePayload = sanitizePayload(payload);
    const rawCandidates = Array.isArray(payload?.candidates) ? payload.candidates : [];
    return ipcRenderer.invoke('nexora:playback:mpv:start', {
      ...safePayload,
      url: safeHttpUrl(payload?.url),
      title: safeString(payload?.title, 200),
      mediaType: safeString(payload?.mediaType, 32),
      headers: sanitizeHeaders(payload?.headers),
      userAgent: safeString(payload?.userAgent, 512),
      candidates: rawCandidates.slice(0, 10).map((candidate) => ({
        url: safeHttpUrl(candidate?.url),
        headers: sanitizeHeaders(candidate?.headers),
        userAgent: safeString(candidate?.userAgent, 512),
      })).filter((candidate) => candidate.url),
    });
  },
  stopMpvPlayback: () => ipcRenderer.invoke('nexora:playback:mpv:stop'),
  mpvCommand: (command) => {
    if (!Array.isArray(command)) return Promise.resolve({ ok: false, error: 'Invalid mpv command.' });
    // mpv commands are short, fixed-shape arrays (e.g. ['cycle','pause'])
    // consumed by mpv's own JSON IPC parser, not a shell — the JSON
    // round-trip here is just to strip anything non-serializable, mirroring
    // how contextBridge would structured-clone it anyway.
    return ipcRenderer.invoke('nexora:playback:mpv:command', JSON.parse(JSON.stringify(command)));
  },
  startTranscodedPlayback: (payload = {}) => ipcRenderer.invoke('nexora:playback:transcode:start', {
    url: safeHttpUrl(payload?.url),
    headers: sanitizeHeaders(payload?.headers),
    mediaType: safeString(payload?.mediaType, 32),
    startTime: safeNumber(payload?.startTime, 0, 0, 86400),
    audioTrack: safeNumber(payload?.audioTrack, 0, 0, 64),
  }),
  stopTranscodedPlayback: () => ipcRenderer.invoke('nexora:playback:transcode:stop'),
  benchmarkLastTranscode: (profileNames = []) => ipcRenderer.invoke(
    'nexora:playback:transcode:benchmark-last',
    Array.isArray(profileNames) ? profileNames.slice(0, 8).map((name) => safeString(name, 48)) : [],
  ),
  startLastTranscodeProfile: (profileName = '') => ipcRenderer.invoke(
    'nexora:playback:transcode:start-last-profile',
    safeString(profileName, 48),
  ),
  setDevPremiumBypass: (enabled) => ipcRenderer.invoke('nexora:dev-premium-bypass:set', Boolean(enabled)),
  downloadMedia: (payload) => ipcRenderer.invoke('nexora:download-media', sanitizeDownloadPayload(payload)),
  retryDownload: (downloadId, ownerId) => ipcRenderer.invoke(
    'nexora:download-retry',
    safeString(downloadId, 240),
    safeString(ownerId, 240),
    0,
    '',
  ),
  retryDownloadWithGeneration: (downloadId, ownerId, generation = 0, profileId = '') => ipcRenderer.invoke(
    'nexora:download-retry',
    safeString(downloadId, 240),
    safeString(ownerId, 240),
    safeNumber(generation, 0, 0, Number.MAX_SAFE_INTEGER),
    safeString(profileId, 240),
  ),
  cancelDownload: (mediaId, generation = 0) => ipcRenderer.invoke('nexora:download-cancel', safeString(mediaId, 256), safeNumber(generation, 0, 0, Number.MAX_SAFE_INTEGER)),
  pauseDownload: (mediaId, generation = 0) => ipcRenderer.invoke('nexora:download-pause', safeString(mediaId, 256), safeNumber(generation, 0, 0, Number.MAX_SAFE_INTEGER)),
  getDownloadStorageInfo: () => ipcRenderer.invoke('nexora:downloads:storage'),
  estimateDownload: (payload = {}) => ipcRenderer.invoke('nexora:downloads:estimate', sanitizeDownloadPayload(payload)),
  inspectDownloadFiles: (downloadIds = []) => ipcRenderer.invoke(
    'nexora:downloads:inspect',
    (Array.isArray(downloadIds) ? downloadIds : []).slice(0, 500).map((downloadId) => safeString(downloadId, 240)),
  ),
  getDownloadsPurgeNotice: () => ipcRenderer.invoke('nexora:downloads:purge-notice'),
  getLogPath: () => ipcRenderer.invoke('nexora:get-log-path'),
  logRendererError: (detail) => ipcRenderer.invoke('nexora:log-renderer-error', safeString(detail, 8000)),
  confirmDialog: (payload) => ipcRenderer.invoke('nexora:dialog:confirm', sanitizePayload(payload)),
  revealPath: (filePath) => ipcRenderer.invoke('nexora:reveal-path', safeString(filePath, 4096)),
  deleteDownloadFile: (downloadId, scope = {}) => ipcRenderer.invoke(
    'nexora:delete-download-file',
    safeString(downloadId, 240),
    safeString(scope.accountId || scope.ownerId, 240),
    safeString(scope.profileId, 240),
  ),
  deleteAllDownloads: (scope = {}) => ipcRenderer.invoke(
    'nexora:delete-all-downloads',
    safeString(scope.accountId || scope.ownerId, 240),
    safeString(scope.profileId, 240),
  ),
  fetchUrl: (url, options) => ipcRenderer.invoke('nexora:fetch-url', safeHttpUrl(url), sanitizeFetchOptions(options)),
  proxyUrl: (url, options) => ipcRenderer.invoke('nexora:proxy-url', safeHttpUrl(url), sanitizeProxyOptions(options)),
  getLocalPlaybackUrl: (downloadId, ownerId) => ipcRenderer.invoke(
    'nexora:local-playback-url',
    safeString(downloadId, 240),
    safeString(ownerId, 240),
  ),
  castGetDevices: () => ipcRenderer.invoke('nexora:cast:get-devices'),
  castGetStatus: () => ipcRenderer.invoke('nexora:cast:get-status'),
  castScan: () => ipcRenderer.invoke('nexora:cast:scan'),
  castPlay: (payload) => ipcRenderer.invoke('nexora:cast:play', sanitizePayload(payload)),
  castStop: () => ipcRenderer.invoke('nexora:cast:stop'),
  castPause: () => ipcRenderer.invoke('nexora:cast:pause'),
  castResume: () => ipcRenderer.invoke('nexora:cast:resume'),
  castSeek: (seconds) => ipcRenderer.invoke('nexora:cast:seek', safeNumber(seconds, 0, 0, 86400)),
  castSkip: (seconds) => ipcRenderer.invoke('nexora:cast:skip', safeNumber(seconds, 0, -3600, 3600)),
  castSetVolume: (volume) => ipcRenderer.invoke('nexora:cast:volume', safeNumber(volume, 1, 0, 1)),
  castSetMuted: (muted) => ipcRenderer.invoke('nexora:cast:muted', Boolean(muted)),
  airplayGetDevices: () => ipcRenderer.invoke('nexora:airplay:get-devices'),
  airplayGetStatus: () => ipcRenderer.invoke('nexora:airplay:get-status'),
  airplayScan: () => ipcRenderer.invoke('nexora:airplay:scan'),
  airplayPlay: (payload) => ipcRenderer.invoke('nexora:airplay:play', sanitizePayload(payload)),
  airplayNativeOpen: (payload) => ipcRenderer.invoke('nexora:airplay:native:open', sanitizePayload(payload)),
  airplayStop: () => ipcRenderer.invoke('nexora:airplay:stop'),
  airplayPause: () => ipcRenderer.invoke('nexora:airplay:pause'),
  airplayResume: () => ipcRenderer.invoke('nexora:airplay:resume'),
  airplaySeek: (seconds) => ipcRenderer.invoke('nexora:airplay:seek', safeNumber(seconds, 0, 0, 86400)),
  airplaySkip: (seconds) => ipcRenderer.invoke('nexora:airplay:skip', safeNumber(seconds, 0, -3600, 3600)),
  airplaySetVolume: (volume) => ipcRenderer.invoke('nexora:airplay:volume', safeNumber(volume, 1, 0, 1)),
  airplaySetMuted: (muted) => ipcRenderer.invoke('nexora:airplay:muted', Boolean(muted)),
  createStripeCheckoutSession: (planId, accessToken) => ipcRenderer.invoke('nexora:stripe:create-checkout-session', {
    planId: safeString(planId, 32),
    accessToken: safeString(accessToken, 4096),
  }),
  openStripeCustomerPortal: (accessToken) => ipcRenderer.invoke('nexora:stripe:open-customer-portal', {
    accessToken: safeString(accessToken, 4096),
  }),
  onCastDevices: (callback) => {
    const safeCallback = safeListener(callback);
    if (!safeCallback) return () => {};
    const listener = (_event, payload) => safeCallback(payload);
    ipcRenderer.on('nexora:cast:devices', listener);
    return () => ipcRenderer.removeListener('nexora:cast:devices', listener);
  },
  onCastStatus: (callback) => {
    const safeCallback = safeListener(callback);
    if (!safeCallback) return () => {};
    const listener = (_event, payload) => safeCallback(payload);
    ipcRenderer.on('nexora:cast:status', listener);
    return () => ipcRenderer.removeListener('nexora:cast:status', listener);
  },
  onAirplayDevices: (callback) => {
    const safeCallback = safeListener(callback);
    if (!safeCallback) return () => {};
    const listener = (_event, payload) => safeCallback(payload);
    ipcRenderer.on('nexora:airplay:devices', listener);
    return () => ipcRenderer.removeListener('nexora:airplay:devices', listener);
  },
  onAirplayStatus: (callback) => {
    const safeCallback = safeListener(callback);
    if (!safeCallback) return () => {};
    const listener = (_event, payload) => safeCallback(payload);
    ipcRenderer.on('nexora:airplay:status', listener);
    return () => ipcRenderer.removeListener('nexora:airplay:status', listener);
  },
  getUpdateState: () => ipcRenderer.invoke('nexora:updates:state'),
  checkForUpdates: () => ipcRenderer.invoke('nexora:updates:check'),
  openUpdateDownload: () => ipcRenderer.invoke('nexora:updates:open-download'),
  downloadUpdate: () => ipcRenderer.invoke('nexora:updates:download'),
  installUpdate: () => ipcRenderer.invoke('nexora:updates:install'),
  onUpdateStatus: (callback) => {
    const safeCallback = safeListener(callback);
    if (!safeCallback) return () => {};
    const listener = (_event, payload) => safeCallback(payload);
    ipcRenderer.on('nexora:updates:status', listener);
    return () => ipcRenderer.removeListener('nexora:updates:status', listener);
  },
  onDownloadProgress: (callback) => {
    const safeCallback = safeListener(callback);
    if (!safeCallback) return () => {};
    const listener = (_event, payload) => safeCallback(payload);
    ipcRenderer.on('nexora:download-progress', listener);
    return () => ipcRenderer.removeListener('nexora:download-progress', listener);
  },
  onPlaybackEvent: (callback) => {
    const safeCallback = safeListener(callback);
    if (!safeCallback) return () => {};
    const listener = (_event, payload) => safeCallback(payload);
    ipcRenderer.on('nexora:playback:event', listener);
    return () => ipcRenderer.removeListener('nexora:playback:event', listener);
  },
});

contextBridge.exposeInMainWorld('nexora', nexoraApi);
