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
    url: safeHttpUrl(safePayload.url),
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
  cacheGet: () => ipcRenderer.invoke('nexora:cache:get'),
  cacheSet: (payload) => ipcRenderer.invoke('nexora:cache:set', sanitizePayload(payload)),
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
  setDevPremiumBypass: (enabled) => ipcRenderer.invoke('nexora:dev-premium-bypass:set', Boolean(enabled)),
  downloadMedia: (payload) => ipcRenderer.invoke('nexora:download-media', sanitizeDownloadPayload(payload)),
  cancelDownload: (mediaId) => ipcRenderer.invoke('nexora:download-cancel', safeString(mediaId, 256)),
  getDownloadStorageInfo: () => ipcRenderer.invoke('nexora:downloads:storage'),
  getLogPath: () => ipcRenderer.invoke('nexora:get-log-path'),
  logRendererError: (detail) => ipcRenderer.invoke('nexora:log-renderer-error', safeString(detail, 8000)),
  confirmDialog: (payload) => ipcRenderer.invoke('nexora:dialog:confirm', sanitizePayload(payload)),
  revealPath: (filePath) => ipcRenderer.invoke('nexora:reveal-path', safeString(filePath, 4096)),
  deleteDownloadFile: (filePath) => ipcRenderer.invoke('nexora:delete-download-file', safeString(filePath, 4096)),
  fetchUrl: (url, options) => ipcRenderer.invoke('nexora:fetch-url', safeHttpUrl(url), sanitizeFetchOptions(options)),
  proxyUrl: (url, options) => ipcRenderer.invoke('nexora:proxy-url', safeHttpUrl(url), sanitizeProxyOptions(options)),
  getLocalPlaybackUrl: (filePath) => ipcRenderer.invoke('nexora:local-playback-url', safeString(filePath, 4096)),
  castGetDevices: () => ipcRenderer.invoke('nexora:cast:get-devices'),
  castScan: () => ipcRenderer.invoke('nexora:cast:scan'),
  castPlay: (payload) => ipcRenderer.invoke('nexora:cast:play', sanitizePayload(payload)),
  castStop: () => ipcRenderer.invoke('nexora:cast:stop'),
  castPause: () => ipcRenderer.invoke('nexora:cast:pause'),
  castResume: () => ipcRenderer.invoke('nexora:cast:resume'),
  airplayGetDevices: () => ipcRenderer.invoke('nexora:airplay:get-devices'),
  airplayScan: () => ipcRenderer.invoke('nexora:airplay:scan'),
  airplayPlay: (payload) => ipcRenderer.invoke('nexora:airplay:play', sanitizePayload(payload)),
  createStripeCheckoutSession: (planId, accessToken) => ipcRenderer.invoke('nexora:stripe:create-checkout-session', {
    planId: safeString(planId, 32),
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
  getUpdateState: () => ipcRenderer.invoke('nexora:updates:state'),
  checkForUpdates: () => ipcRenderer.invoke('nexora:updates:check'),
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
