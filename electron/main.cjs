const { app, BrowserWindow, dialog, ipcMain, nativeImage, shell } = require('electron');
const { Buffer } = require('node:buffer');
const fs = require('node:fs/promises');
const { appendFileSync, createWriteStream, existsSync, mkdirSync, statSync, unlinkSync } = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { PlaybackManager } = require('./playback-manager.cjs');
const { startProxyServer } = require('../backend/proxy/proxy-server.cjs');

// Loads NEXORA_CHECKOUT_ENDPOINT_URL (and any other main-process-only config)
// from a root .env file. Vite's import.meta.env only covers the renderer
// build, not this separately-running Node process, so it needs its own
// loader. No secrets belong here — this process ships inside the packaged
// app on every user's machine, so anything read from process.env is
// extractable. Stripe's secret key lives only on the remote checkout
// backend, never in this app.
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

// Do not disable hardware acceleration. Disabling GPU on macOS/Electron can cause the renderer to show a black screen.
// Hardware acceleration is enabled by default. Do not add flags like
// --ignore-gpu-blocklist or --disable-gpu — they cause software rendering
// fallback on Apple Silicon, making the entire app extremely laggy.
// This file is CommonJS (not ESM) because this Electron/Node build has a bug
// where importing the native 'electron' module (or other CJS) from an ESM
// entry point crashes in node:internal/modules/esm/translators (cjsPreparseModuleExports).

const DEV_SERVER_URL = 'http://localhost:3000';
const isDev = process.env.NODE_ENV === 'development';
const proxyPort = Number(process.env.NEXORA_PROXY_PORT || 4873);
const PROVIDER_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
const runtimeAppIconPath = path.join(__dirname, '../build-resources/nexora-app-icon-master.png');
const fallbackRuntimeAppIconPath = path.join(__dirname, '../build-resources/icon.png');
const localDevIconPath = path.join(__dirname, '../public/assets/logos/nexora-app-icon.png');
const packagedMacIconPath = path.join(process.resourcesPath, 'icon.icns');
const packagedFallbackMacIconPath = path.join(process.resourcesPath, 'icon.png');

let mainWindow;
let proxyServer;
let playbackManager;
let autoUpdater;
let updateState = {
  status: 'idle',
  message: 'Updates have not been checked yet.',
};

const MAX_LOG_FILE_BYTES = 2 * 1024 * 1024;

function getLogFilePath() {
  const logsDir = path.join(app.getPath('userData'), 'logs');
  mkdirSync(logsDir, { recursive: true });
  return path.join(logsDir, 'nexora.log');
}

function writeCrashLog(label, detail) {
  try {
    const logFilePath = getLogFilePath();
    if (existsSync(logFilePath) && statSync(logFilePath).size > MAX_LOG_FILE_BYTES) {
      unlinkSync(logFilePath);
    }
    const line = `[${new Date().toISOString()}] ${label}: ${detail}\n`;
    appendFileSync(logFilePath, line);
  } catch {
    // Logging must never crash the app it is trying to record a crash for.
  }
}

process.on('uncaughtException', (error) => {
  console.error('Nexora main process uncaught exception:', error);
  writeCrashLog('uncaughtException', error?.stack || error?.message || String(error));
});

process.on('unhandledRejection', (reason) => {
  console.error('Nexora main process unhandled rejection:', reason);
  writeCrashLog('unhandledRejection', reason?.stack || reason?.message || String(reason));
});

function applyAppIcon() {
  if (process.platform !== 'darwin' || !app.dock) return;
  const iconPath = getElectronWindowIconPath();
  if (!iconPath || !existsSync(iconPath)) return;
  const icon = nativeImage.createFromPath(iconPath);
  if (!icon.isEmpty()) app.dock.setIcon(icon);
}

function getElectronWindowIconPath() {
  if (app.isPackaged) {
    if (existsSync(packagedMacIconPath)) return packagedMacIconPath;
    if (existsSync(packagedFallbackMacIconPath)) return packagedFallbackMacIconPath;
  }
  if (existsSync(localDevIconPath)) return localDevIconPath;
  if (existsSync(runtimeAppIconPath)) return runtimeAppIconPath;
  return fallbackRuntimeAppIconPath;
}

function getDialogIcon() {
  const iconPath = getElectronWindowIconPath();
  if (!iconPath || !existsSync(iconPath)) return undefined;
  const icon = nativeImage.createFromPath(iconPath);
  return icon.isEmpty() ? undefined : icon;
}

function publishUpdateStatus(nextState) {
  updateState = {
    ...updateState,
    ...nextState,
    checkedAt: new Date().toISOString(),
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('nexora:updates:status', updateState);
  }
  return updateState;
}

function configureUpdaterEvents() {
  // electron-updater reads app.getVersion() when it's required, so it must not
  // be required until after app.whenReady() resolves.
  ({ autoUpdater } = require('electron-updater'));
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    publishUpdateStatus({ status: 'checking', message: 'Checking for updates...' });
  });

  autoUpdater.on('update-available', (info) => {
    publishUpdateStatus({
      status: 'available',
      version: info.version,
      message: `Version ${info.version} is available.`,
    });
  });

  autoUpdater.on('update-not-available', () => {
    publishUpdateStatus({ status: 'current', message: 'Nexora is already up to date.' });
  });

  autoUpdater.on('download-progress', (progress) => {
    publishUpdateStatus({
      status: 'downloading',
      progress: Math.round(progress.percent || 0),
      message: `Downloading update ${Math.round(progress.percent || 0)}%`,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    publishUpdateStatus({
      status: 'downloaded',
      version: info.version,
      progress: 100,
      message: 'Update downloaded. Restart Nexora to install it.',
    });
  });

  autoUpdater.on('error', (error) => {
    publishUpdateStatus({
      status: 'error',
      message: `Update check failed: ${error.message}`,
    });
  });
}

function getCachePath() {
  const cacheDir = path.join(app.getPath('userData'), 'database');
  if (!existsSync(cacheDir)) {
    mkdirSync(cacheDir, { recursive: true });
  }
  return path.join(cacheDir, 'local-cache.json');
}

// Settings (theme, display mode, etc.) live in their own small file so that
// changing them never requires reading/writing the main cache file, which
// holds every playlist item and can grow into the hundreds of megabytes.
// A read-modify-write of that file for a one-field settings change is
// slow enough (multi-second, in practice) to make theme switching feel
// broken, so settings get a dedicated fast path instead.
function getSettingsPath() {
  const cacheDir = path.join(app.getPath('userData'), 'database');
  if (!existsSync(cacheDir)) {
    mkdirSync(cacheDir, { recursive: true });
  }
  return path.join(cacheDir, 'settings.json');
}

async function readSettingsOverride() {
  try {
    const payload = await fs.readFile(getSettingsPath(), 'utf8');
    const parsed = JSON.parse(payload);
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function readCache() {
  const cachePath = getCachePath();
  try {
    const payload = await fs.readFile(cachePath, 'utf8');
    const cache = JSON.parse(payload);
    const settingsOverride = await readSettingsOverride();
    if (settingsOverride) {
      cache.settings = { ...(cache.settings || {}), ...settingsOverride };
    }
    return cache;
  } catch {
    const seed = {
      favorites: [],
      history: [],
      playlists: [],
      settings: {
        theme: 'dark',
        displayMode: 'desktop',
        playbackEngine: 'auto',
        playbackEngineUserSelected: false,
      },
    };
    await fs.writeFile(cachePath, JSON.stringify(seed, null, 2));
    return seed;
  }
}

const COMPACT_ITEM_FIELDS = [
  'id',
  'title',
  'subtitle',
  'type',
  'category',
  'logoUrl',
  'coverUrl',
  'posterUrl',
  'streamUrl',
  'streamId',
  'userAgent',
  'referer',
  'origin',
  'durationSeconds',
  'seriesId',
  'seriesTitle',
  'seasonNumber',
  'episodeNumber',
  'episodeTitle',
  'languageCode',
  'languageName',
  'selectedVersionId',
  'activeVersionId',
  'liveStatus',
  'accent',
  'metadata',
];

const COMPACT_METADATA_FIELDS = [
  'provider',
  'parser',
  'sourceType',
  'xtreamType',
  'xtreamId',
  'xtreamEpisodeId',
  'categoryId',
  'genre',
  'groupTitle',
  'extension',
  'epgChannelId',
  'liveStatus',
  'added',
  'rating',
  'releaseDate',
  'plot',
  'cast',
  'actors',
  'actor',
  'director',
  'movie_data',
  'backdrop',
  'youtubeTrailer',
  'tvgId',
  'tvgName',
  'tvgUrl',
  'tvgRec',
  'catchup',
  'timeshift',
  'radio',
  'line',
  'rawTitle',
  'cleanTitle',
  'liveStreamId',
  'liveSourceKey',
  'livePlaylistIndex',
  'country',
  'region',
  'regionSource',
  'providerApiTitle',
  'providerApiArtworkUrl',
  'epgIconUrl',
  'xtream',
  'languageCode',
  'languageName',
];

const COMPACT_XTREAM_METADATA_FIELDS = [
  'xtreamType',
  'xtreamId',
  'xtreamEpisodeId',
  'groupTitle',
  'genre',
  'extension',
  'epgChannelId',
  'tvgId',
  'liveStatus',
  'rawTitle',
  'liveStreamId',
  'liveSourceKey',
  'livePlaylistIndex',
  'plot',
  'cast',
  'actors',
  'actor',
  'director',
  'rating',
  'releaseDate',
  'backdrop',
  'youtubeTrailer',
];

function isPresent(value) {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function mediaCategoryForType(type) {
  if (type === 'movie') return 'Movies';
  if (type === 'series') return 'Series';
  return 'Live TV';
}

function normalizeXtreamRef(xtream = {}) {
  if (!xtream?.serverUrl || !xtream?.username || !xtream?.password) return null;
  return {
    serverUrl: String(xtream.serverUrl).replace(/\/+$/g, ''),
    username: String(xtream.username),
    password: String(xtream.password),
    streamFormat: xtream.streamFormat || 'ts',
    userAgent: xtream.userAgent || '',
    referrer: xtream.referrer || xtream.referer || '',
    origin: xtream.origin || '',
  };
}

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

function safeNumber(value, fallback = 0, min = 0, max = 120000) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function safeHttpUrl(value) {
  const candidate = safeString(value, 12000);
  if (!candidate) return '';
  try {
    const parsed = new globalThis.URL(candidate);
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    return parsed.toString();
  } catch {
    return '';
  }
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

function sanitizeCachePayload(payload = {}) {
  if (!isPlainObject(payload)) return {};
  const safeCache = {};
  if (Array.isArray(payload.favorites)) safeCache.favorites = payload.favorites;
  if (Array.isArray(payload.history)) safeCache.history = payload.history;
  if (Array.isArray(payload.playlists)) safeCache.playlists = payload.playlists;
  if (Array.isArray(payload.downloads)) safeCache.downloads = payload.downloads;
  if (isPlainObject(payload.settings)) safeCache.settings = payload.settings;
  return JSON.parse(JSON.stringify(safeCache));
}

function sanitizeDownloadPayload(payload = {}) {
  if (!isPlainObject(payload)) return {};
  return {
    mediaId: safeString(payload.mediaId, 240),
    downloadId: safeString(payload.downloadId, 240),
    url: safeHttpUrl(payload.url),
    title: safeString(payload.title || 'Nexora download', 240),
    type: safeString(payload.type, 40),
    seriesTitle: safeString(payload.seriesTitle, 240),
    cleanTitle: safeString(payload.cleanTitle, 240),
    language: safeString(payload.language, 80),
    languageName: safeString(payload.languageName, 80),
    languageCode: safeString(payload.languageCode, 40),
    version: safeString(payload.version, 160),
    versionLabel: safeString(payload.versionLabel, 160),
    seasonNumber: payload.seasonNumber ? safeNumber(payload.seasonNumber, 0, 0, 10000) : null,
    episodeNumber: payload.episodeNumber ? safeNumber(payload.episodeNumber, 0, 0, 10000) : null,
    poster: safeHttpUrl(payload.poster),
    headers: sanitizeHeaders(payload.headers),
  };
}

function buildXtreamStreamUrl(xtream, item = {}) {
  const metadata = item.metadata || {};
  const streamId = metadata.xtreamEpisodeId || metadata.xtreamId;
  if (!xtream || !streamId) return '';
  if (metadata.xtreamType === 'series') return '';
  if (metadata.xtreamType === 'movie' || item.type === 'movie') {
    return `${xtream.serverUrl}/movie/${xtream.username}/${xtream.password}/${streamId}.${metadata.extension || 'mp4'}`;
  }
  if (metadata.xtreamType === 'seriesEpisode') {
    return `${xtream.serverUrl}/series/${xtream.username}/${xtream.password}/${streamId}.${metadata.extension || 'mp4'}`;
  }
  return `${xtream.serverUrl}/live/${xtream.username}/${xtream.password}/${streamId}.${xtream.streamFormat || 'ts'}`;
}

function compactMetadata(metadata = {}, keepXtream = true, xtreamPlaylistItem = false) {
  const compact = {};
  const fields = xtreamPlaylistItem ? COMPACT_XTREAM_METADATA_FIELDS : COMPACT_METADATA_FIELDS;
  for (const field of fields) {
    if (field === 'xtream' && !keepXtream) continue;
    if (xtreamPlaylistItem && field === 'groupTitle' && metadata.groupTitle === mediaCategoryForType(metadata.xtreamType)) continue;
    if (isPresent(metadata[field])) compact[field] = metadata[field];
  }
  return compact;
}

function compactPlaylistItem(item, playlist) {
  const playlistXtream = playlist?.sourceType === 'xtream' ? normalizeXtreamRef(playlist.xtream) : null;
  const isPlaylistXtreamItem = Boolean(
    playlistXtream && (item.metadata?.sourceType === 'xtream' || item.metadata?.xtreamType || item.metadata?.xtreamId),
  );
  const compact = {};

  for (const field of COMPACT_ITEM_FIELDS) {
    if (field === 'metadata') {
      const metadata = compactMetadata(item.metadata || {}, !isPlaylistXtreamItem, isPlaylistXtreamItem);
      if (Object.keys(metadata).length) compact.metadata = metadata;
      continue;
    }

    if ((field === 'coverUrl' || field === 'posterUrl') && item[field] === item.logoUrl) continue;
    if (field === 'subtitle' && isPlaylistXtreamItem && item.subtitle === (item.metadata?.groupTitle || item.metadata?.genre)) continue;
    if (field === 'category' && isPlaylistXtreamItem && item.category === mediaCategoryForType(item.type)) continue;
    if (field === 'accent' && item.accent === '#00BFFF') continue;

    if (field === 'streamUrl' && isPlaylistXtreamItem) {
      const rebuiltUrl = buildXtreamStreamUrl(playlistXtream, item);
      if (!rebuiltUrl || item.streamUrl !== rebuiltUrl) compact.streamUrl = item.streamUrl;
      continue;
    }

    if (field === 'userAgent' && isPlaylistXtreamItem && item.userAgent === playlistXtream.userAgent) continue;
    if (field === 'referer' && isPlaylistXtreamItem && item.referer === playlistXtream.referrer) continue;
    if (field === 'origin' && isPlaylistXtreamItem && item.origin === playlistXtream.origin) continue;
    if (isPresent(item[field])) compact[field] = item[field];
  }

  return compact;
}

async function writeCache(nextCache) {
  const cachePath = getCachePath();
  const safeCache = {
    ...nextCache,
    playlists: (nextCache.playlists || []).map((playlist) => ({
      ...playlist,
      xtream: normalizeXtreamRef(playlist.xtream) || playlist.xtream,
      itemCount: Array.isArray(playlist.items) ? playlist.items.length : playlist.itemCount || 0,
      items: Array.isArray(playlist.items) ? playlist.items.map((item) => compactPlaylistItem(item, playlist)) : [],
    })),
  };
  await fs.writeFile(cachePath, JSON.stringify(safeCache, null, 2));
  // Keep the fast-path settings file in sync so it never goes stale relative
  // to a full save (e.g. importing a playlist alongside a recent settings change).
  if (isPlainObject(safeCache.settings)) {
    await fs.writeFile(getSettingsPath(), JSON.stringify(safeCache.settings, null, 2));
  }
  return safeCache;
}

async function waitForDevServer(url, retries = 60) {
  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      const response = await fetch(url, { method: 'HEAD' });
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

function getProductionIndexPath() {
  return path.join(app.getAppPath(), 'dist', 'index.html');
}

async function showStartupError(title, detail) {
  const safeTitle = String(title).replace(/[<>&]/g, '');
  const safeDetail = String(detail).replace(/[<>&]/g, '');
  await mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Nexora Startup Error</title>
        <style>
          body {
            margin: 0;
            min-height: 100vh;
            display: grid;
            place-items: center;
            background: #0d0d0d;
            color: #f7fbff;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          }
          main {
            width: min(760px, calc(100vw - 48px));
            padding: 28px;
            border: 1px solid rgba(168, 85, 247, 0.34);
            border-radius: 10px;
            background: rgba(255, 255, 255, 0.06);
            box-shadow: 0 0 38px rgba(168, 85, 247, 0.18);
          }
          h1 { margin: 0 0 10px; font-size: 28px; }
          p { color: #b8c2d6; line-height: 1.55; }
          code { color: #c084fc; overflow-wrap: anywhere; }
        </style>
      </head>
      <body>
        <main>
          <h1>${safeTitle}</h1>
          <p>${safeDetail}</p>
          <p>Try rebuilding Nexora, then open the latest DMG again.</p>
        </main>
      </body>
    </html>
  `)}`);
  showMainWindow();
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 720,
    backgroundColor: '#050505',
    show: false,
    icon: getElectronWindowIconPath(),
    title: 'Nexora',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      backgroundThrottling: false,
    },
  });
  playbackManager = new PlaybackManager({ getWindow: () => mainWindow });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`Nexora failed to load ${validatedURL}: ${errorCode} ${errorDescription}`);
    showMainWindow();
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error(`Nexora renderer process exited: ${details.reason}`);
    writeCrashLog('render-process-gone', `${details.reason} (exitCode ${details.exitCode})`);
  });

  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    if (level >= 2) {
      console.error(`[Nexora renderer] ${sourceId}:${line} ${message}`);
      writeCrashLog('renderer-console-error', `${sourceId}:${line} ${message}`);
    }
  });

  app.on('child-process-gone', (_event, details) => {
    console.error(`Nexora child process gone: ${details.type} ${details.reason}`);
    writeCrashLog('child-process-gone', `${details.type} ${details.reason}`);
  });

  mainWindow.once('ready-to-show', () => {
    console.log('Nexora main: ready-to-show');
    showMainWindow();
  });

  mainWindow.webContents.once('did-finish-load', () => {
    console.log('Nexora main: did-finish-load', mainWindow.webContents.getURL());
    showMainWindow();
  });

  const showFallbackTimer = setTimeout(showMainWindow, 2500);

  if (isDev) {
    // Development loads the React dev server so Vite hot reload and source maps
    // work inside Electron. Start it with `npm run dev`.
    await waitForDevServer(DEV_SERVER_URL);
    await mainWindow.loadURL(DEV_SERVER_URL);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    // Production loads the static React build from dist/index.html. Vite is
    // configured with `base: "./"` so CSS, JS, and public assets resolve from
    // the file system correctly after packaging.
    const productionIndex = getProductionIndexPath();
    console.log(`Nexora loading production renderer from ${productionIndex}`);
    if (!existsSync(productionIndex)) {
      await showStartupError('Nexora could not find its React build.', `Missing file: ${productionIndex}`);
    } else {
      await mainWindow.loadFile(productionIndex).catch(async (error) => {
        console.error(`Nexora production renderer failed: ${error.message}`);
        await showStartupError('Nexora could not load its interface.', error.message);
      });
    }
  }

  clearTimeout(showFallbackTimer);
  showMainWindow();

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // The renderer is a single-page app: its own window must never navigate to
  // another origin (e.g. a payment provider's post-checkout return_url). If
  // that ever happens the raw response body (HTML/XML/whatever the remote
  // server returns) would replace the whole app UI. Block it here and open
  // external links in the system browser instead.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const appOrigin = isDev ? DEV_SERVER_URL : 'file://';
    if (url.startsWith(appOrigin)) return;
    event.preventDefault();
    console.warn(`Nexora blocked an in-app navigation to ${url}`);
    shell.openExternal(url).catch(() => {});
  });
}

async function showConfirmDialog(payload = {}) {
  if (!mainWindow || mainWindow.isDestroyed()) return { confirmed: false };
  const result = await dialog.showMessageBox(mainWindow, {
    type: payload.type || 'question',
    buttons: [payload.confirmLabel || 'OK', payload.cancelLabel || 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
    title: payload.title || 'Nexora',
    message: payload.message || 'Are you sure?',
    detail: payload.detail || '',
    normalizeAccessKeys: true,
    icon: getDialogIcon(),
  });
  return { confirmed: result.response === 0 };
}

function fetchProviderUrl(url, options = {}, redirectCount = 0) {
  if (!url) {
    return Promise.resolve({ ok: false, status: 400, statusText: 'Missing URL', body: '' });
  }

  let parsed;
  try {
    parsed = new globalThis.URL(url);
  } catch {
    return Promise.resolve({ ok: false, status: 400, statusText: 'Invalid URL', body: '' });
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return Promise.resolve({ ok: false, status: 400, statusText: 'Only HTTP and HTTPS URLs are supported', body: '' });
  }

  return new Promise((resolve) => {
    const client = parsed.protocol === 'https:' ? https : http;
    const safeHeaders = Object.fromEntries(
      Object.entries(options.headers || {}).filter(([, headerValue]) => typeof headerValue === 'string' && headerValue.trim()),
    );
    const timeoutMs = Number(options.timeout || 45000);
    let settled = false;

    const req = client.request(
      parsed,
      {
        method: options.method || 'GET',
        timeout: timeoutMs,
        rejectUnauthorized: false,
        headers: {
          'User-Agent': PROVIDER_USER_AGENT,
          Accept: options.accept || '*/*',
          'Accept-Encoding': 'identity',
          ...safeHeaders,
        },
      },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode || 0) && res.headers.location) {
          res.resume();
          if (redirectCount >= 5) {
            settled = true;
            clearTimeout(hardTimeout);
            resolve({ ok: false, status: 508, statusText: 'Too many redirects', body: '' });
            return;
          }
          settled = true;
          clearTimeout(hardTimeout);
          fetchProviderUrl(new globalThis.URL(res.headers.location, parsed).toString(), options, redirectCount + 1).then(resolve);
          return;
        }

        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          if (settled) return;
          settled = true;
          clearTimeout(hardTimeout);
          const status = res.statusCode || 0;
          resolve({
            ok: status >= 200 && status < 300,
            status,
            statusText: res.statusMessage || '',
            body: Buffer.concat(chunks).toString('utf8'),
            headers: res.headers,
          });
        });
      },
    );

    // client.request's own `timeout` option only guards socket *inactivity*,
    // and that timer doesn't even start until a socket is assigned to the
    // request. If the hang happens earlier — DNS resolution stalling, or a
    // TCP connect() that never gets a SYN-ACK/RST ("black hole" network
    // conditions some providers exhibit) — no socket exists yet, so
    // req.on('timeout') never fires and this can hang indefinitely
    // regardless of the configured timeout. This independent timer is a hard
    // backstop: it fires on a wall-clock deadline no matter what phase the
    // request is stuck in, and destroys it directly rather than relying on
    // the socket-level timeout event at all.
    const hardTimeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      req.destroy();
      resolve({ ok: false, status: 408, statusText: 'Request Timeout', body: '' });
    }, timeoutMs);

    req.on('timeout', () => req.destroy(new Error('Request Timeout')));
    req.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(hardTimeout);
      resolve({ ok: false, status: error.message === 'Request Timeout' ? 408 : 502, statusText: error.message, body: '' });
    });
    req.end();
  });
}

function sanitizeDownloadFilename(name = 'Nexora media') {
  return String(name)
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160) || 'Nexora media';
}

function getDownloadsRoot() {
  const downloadsDir = path.join(app.getPath('userData'), 'downloads');
  if (!existsSync(downloadsDir)) {
    mkdirSync(downloadsDir, { recursive: true });
  }
  return downloadsDir;
}

function getManagedDownloadPath(payload = {}, url = '') {
  const extension = isHlsUrl(url) ? '' : getDownloadExtension(url);
  const baseName = sanitizeDownloadFilename(payload.title || payload.mediaId || 'Nexora media');
  const suffix = sanitizeDownloadFilename(payload.downloadId || payload.mediaId || String(Date.now())).slice(-48);
  const itemDir = path.join(getDownloadsRoot(), `${baseName}-${suffix}`);
  mkdirSync(itemDir, { recursive: true });
  return isHlsUrl(url) ? path.join(itemDir, 'index.m3u8') : path.join(itemDir, `${baseName}${extension}`);
}

function isHlsUrl(url = '') {
  try {
    const parsed = new globalThis.URL(url);
    return /\.m3u8$/i.test(parsed.pathname) || parsed.searchParams.get('output')?.toLowerCase() === 'm3u8';
  } catch {
    return /\.m3u8(?:$|[?#&])/i.test(String(url || ''));
  }
}

function getDownloadExtension(url = '') {
  try {
    const extension = path.extname(new globalThis.URL(url).pathname);
    if (extension && extension.length <= 10 && /^[.\w-]+$/.test(extension)) return extension;
  } catch {
    // Fall through to the default container.
  }
  return '.mp4';
}

function getDownloadHeaders(headers = {}) {
  return Object.fromEntries(
    Object.entries(headers).filter(([, headerValue]) => typeof headerValue === 'string' && headerValue.trim()),
  );
}

async function getStorageInfo() {
  const downloadsDir = getDownloadsRoot();
  let freeBytes = null;
  let totalBytes = null;
  try {
    if (typeof fs.statfs === 'function') {
      const stats = await fs.statfs(downloadsDir);
      freeBytes = Number(stats.bavail || stats.bfree || 0) * Number(stats.bsize || 0);
      totalBytes = Number(stats.blocks || 0) * Number(stats.bsize || 0);
    }
  } catch {
    // Older platforms may not expose statfs through fs/promises.
  }
  return { downloadsDir, freeBytes, totalBytes };
}

const ACTIVE_PACKAGE_STATES = new Set(['active', 'trialing', 'paid', 'valid']);

// Mirrors the renderer's "Force Dev Plus" toggle (src/services/isDevPremiumBypass.js),
// which lives in localStorage and is invisible to this process otherwise.
let devPremiumBypassEnabled = false;

function hasActiveNexoraPlusPackage(settings = {}) {
  // Development bypass: mirror the renderer's explicit local override. This is
  // intentionally not gated by app.isPackaged so a packaged local test build
  // can still exercise Plus-only desktop IPC paths.
  try {
    if (process.env.VITE_NEXORA_DEV_PREMIUM === 'true' || devPremiumBypassEnabled) return true;
  } catch {
    // ignore
  }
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
    ACTIVE_PACKAGE_STATES.has(entitlement) ||
    ACTIVE_PACKAGE_STATES.has(packageStatus)
  );
}

const activeDownloads = new Map();

function isDownloadCancelled(mediaId) {
  return Boolean(activeDownloads.get(mediaId)?.cancelled);
}

function makeDownloadCancelledError() {
  const error = new Error('Download cancelled.');
  error.cancelled = true;
  return error;
}

function normalizeDownloadRecord(payload = {}, filePath = '', result = {}) {
  const downloadType = payload.type === 'series' || payload.type === 'episode' ? 'episode' : 'movie';
  const status = result.status || 'downloaded';
  return {
    id: payload.downloadId || `download-${payload.mediaId || Date.now()}-${Date.now()}`,
    mediaId: payload.mediaId || '',
    type: downloadType,
    title: payload.title || 'Nexora download',
    seriesTitle: payload.seriesTitle || '',
    cleanTitle: payload.cleanTitle || payload.seriesTitle || payload.title || 'Nexora download',
    language: payload.language || payload.languageName || '',
    version: payload.version || payload.versionLabel || payload.languageCode || '',
    seasonNumber: payload.seasonNumber || null,
    episodeNumber: payload.episodeNumber || null,
    poster: payload.poster || '',
    sourceUrl: payload.url || '',
    headers: payload.headers || {},
    localFilePath: filePath,
    downloadedAt: result.downloadedAt || new Date().toISOString(),
    fileSize: result.bytesDownloaded || result.totalBytes || 0,
    percent: Number.isFinite(result.percent) ? result.percent : (status === 'downloaded' ? 100 : 0),
    status,
  };
}

function makeDownloadProgressRecord(baseRecord = {}, status = 'downloading', progress = {}) {
  const bytesDownloaded = Number(progress.bytesDownloaded || 0) || 0;
  const totalBytes = Number(progress.totalBytes || 0) || 0;
  const normalizedStatus = status === 'completed' ? 'downloaded' : status;
  return {
    ...baseRecord,
    status: normalizedStatus,
    fileSize: bytesDownloaded || totalBytes || baseRecord.fileSize || 0,
    percent: Number.isFinite(progress.percent)
      ? progress.percent
      : totalBytes
        ? Math.round((bytesDownloaded / totalBytes) * 100)
        : normalizedStatus === 'downloaded'
          ? 100
          : baseRecord.percent || 0,
    downloadedAt: baseRecord.downloadedAt || new Date().toISOString(),
    localFilePath: progress.filePath || baseRecord.localFilePath || '',
  };
}

async function persistDownloadRecord(record) {
  const cache = await readCache();
  const downloads = Array.isArray(cache.downloads) ? cache.downloads : [];
  await writeCache({
    ...cache,
    downloads: [record, ...downloads.filter((download) => download.id !== record.id)],
  });
}

async function unpersistDownloadRecord(recordId) {
  const cache = await readCache();
  const downloads = Array.isArray(cache.downloads) ? cache.downloads : [];
  await writeCache({
    ...cache,
    downloads: downloads.filter((download) => download.id !== recordId),
  });
}

function sendDownloadProgress(sender, payload) {
  if (sender && !sender.isDestroyed()) {
    sender.send('nexora:download-progress', payload);
  }
}

function getPartialDownloadSize(filePath = '') {
  try {
    if (!filePath || !existsSync(filePath)) return 0;
    const stats = statSync(filePath);
    return stats.isFile() ? stats.size : 0;
  } catch {
    return 0;
  }
}

function fetchDownloadBuffer(url, headers = {}, redirectCount = 0) {
  if (!url) return Promise.reject(new Error('Missing download URL.'));
  let parsed;
  try {
    parsed = new globalThis.URL(url);
  } catch {
    return Promise.reject(new Error('Invalid download URL.'));
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return Promise.reject(new Error('Only HTTP and HTTPS downloads are supported.'));
  }

  return new Promise((resolve, reject) => {
    const client = parsed.protocol === 'https:' ? https : http;
    const request = client.get(parsed, {
      timeout: 60000,
      rejectUnauthorized: false,
      headers: {
        'User-Agent': PROVIDER_USER_AGENT,
        Accept: '*/*',
        'Accept-Encoding': 'identity',
        ...getDownloadHeaders(headers),
      },
    }, (response) => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode || 0) && response.headers.location) {
        response.resume();
        if (redirectCount >= 5) {
          reject(new Error('Too many redirects while downloading.'));
          return;
        }
        fetchDownloadBuffer(new globalThis.URL(response.headers.location, parsed).toString(), headers, redirectCount + 1).then(resolve, reject);
        return;
      }

      const status = response.statusCode || 0;
      if (status < 200 || status >= 300) {
        response.resume();
        reject(new Error(`Download failed with ${status} ${response.statusMessage || ''}`.trim()));
        return;
      }

      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve({
        buffer: Buffer.concat(chunks),
        url: parsed.toString(),
        headers: response.headers,
      }));
      response.on('error', reject);
    });
    request.on('timeout', () => request.destroy(new Error('Download timed out.')));
    request.on('error', reject);
  });
}

function resolveManifestUrl(baseUrl, uri = '') {
  return new globalThis.URL(String(uri || '').trim(), baseUrl).toString();
}

function getHlsUri(line = '', attributeName = 'URI') {
  const pattern = new RegExp(`${attributeName}="([^"]+)"`);
  return line.match(pattern)?.[1] || '';
}

function replaceHlsUri(line = '', oldUri = '', nextUri = '') {
  return oldUri ? line.replace(`"${oldUri}"`, `"${nextUri}"`) : line;
}

function sanitizeSegmentFilename(uri = '', index = 0) {
  let extension = '.ts';
  try {
    const parsed = new globalThis.URL(uri);
    const ext = path.extname(parsed.pathname);
    if (ext && ext.length <= 10) extension = ext;
  } catch {
    const ext = path.extname(String(uri).split(/[?#]/)[0]);
    if (ext && ext.length <= 10) extension = ext;
  }
  return `segment-${String(index).padStart(5, '0')}${extension}`;
}

function pickVariantManifest(manifestText = '') {
  const lines = manifestText.split(/\r?\n/);
  let pendingStream = null;
  const variants = [];
  for (const line of lines) {
    if (line.startsWith('#EXT-X-STREAM-INF')) {
      const bandwidth = Number(line.match(/BANDWIDTH=(\d+)/)?.[1] || 0) || 0;
      pendingStream = { bandwidth };
      continue;
    }
    if (pendingStream && line.trim() && !line.startsWith('#')) {
      variants.push({ ...pendingStream, uri: line.trim() });
      pendingStream = null;
    }
  }
  return variants.sort((left, right) => right.bandwidth - left.bandwidth)[0] || null;
}

async function downloadHlsToFolder({ url, filePath, headers = {}, mediaId, sender, downloadRecord }) {
  if (isDownloadCancelled(mediaId)) throw makeDownloadCancelledError();
  const folder = path.dirname(filePath);
  mkdirSync(folder, { recursive: true });
  const manifestResponse = await fetchDownloadBuffer(url, headers);
  let manifestUrl = manifestResponse.url;
  let manifestText = manifestResponse.buffer.toString('utf8');
  const variant = pickVariantManifest(manifestText);
  if (variant?.uri) {
    manifestUrl = resolveManifestUrl(manifestUrl, variant.uri);
    manifestText = (await fetchDownloadBuffer(manifestUrl, headers)).buffer.toString('utf8');
  }

  const lines = manifestText.split(/\r?\n/);
  const rewritten = [];
  const assets = [];
  let assetIndex = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      rewritten.push(line);
      continue;
    }

    if (trimmed.startsWith('#EXT-X-KEY') || trimmed.startsWith('#EXT-X-MAP')) {
      const uri = getHlsUri(trimmed);
      if (uri && !/^data:/i.test(uri)) {
        const filename = sanitizeSegmentFilename(uri, assetIndex);
        assetIndex += 1;
        assets.push({ url: resolveManifestUrl(manifestUrl, uri), filename });
        rewritten.push(replaceHlsUri(line, uri, filename));
        continue;
      }
      rewritten.push(line);
      continue;
    }

    if (trimmed.startsWith('#')) {
      rewritten.push(line);
      continue;
    }

    const filename = sanitizeSegmentFilename(trimmed, assetIndex);
    assetIndex += 1;
    assets.push({ url: resolveManifestUrl(manifestUrl, trimmed), filename });
    rewritten.push(filename);
  }

  let bytesDownloaded = 0;
  const totalItems = assets.length + 1;
  await fs.writeFile(filePath, rewritten.join('\n'));
  bytesDownloaded += Buffer.byteLength(rewritten.join('\n'));

  for (let index = 0; index < assets.length; index += 1) {
    if (isDownloadCancelled(mediaId)) throw makeDownloadCancelledError();
    const asset = assets[index];
    const assetPath = path.join(folder, asset.filename);
    if (!existsSync(assetPath)) {
      const response = await fetchDownloadBuffer(asset.url, headers);
      await fs.writeFile(assetPath, response.buffer);
      bytesDownloaded += response.buffer.length;
    } else {
      bytesDownloaded += getPartialDownloadSize(assetPath);
    }
    const percent = Math.round(((index + 2) / totalItems) * 100);
    sendDownloadProgress(sender, {
      mediaId,
      status: 'downloading',
      bytesDownloaded,
      totalBytes: 0,
      percent,
      filePath,
      downloadRecord: makeDownloadProgressRecord(downloadRecord, 'downloading', {
        bytesDownloaded,
        totalBytes: 0,
        percent,
        filePath,
      }),
    });
  }

  return { bytesDownloaded, totalBytes: bytesDownloaded, percent: 100 };
}

function downloadStreamToFile({ url, filePath, headers = {}, mediaId, sender, downloadRecord = null }, redirectCount = 0) {
  if (!url) {
    return Promise.reject(new Error('Missing download URL.'));
  }
  if (isDownloadCancelled(mediaId)) {
    return Promise.reject(makeDownloadCancelledError());
  }

  let parsed;
  try {
    parsed = new globalThis.URL(url);
  } catch {
    return Promise.reject(new Error('Invalid download URL.'));
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return Promise.reject(new Error('Only HTTP and HTTPS downloads are supported.'));
  }

  return new Promise((resolve, reject) => {
    const client = parsed.protocol === 'https:' ? https : http;
    const partialBytes = getPartialDownloadSize(filePath);
    const requestHeaders = {
      'User-Agent': PROVIDER_USER_AGENT,
      Accept: '*/*',
      'Accept-Encoding': 'identity',
      ...getDownloadHeaders(headers),
    };
    if (partialBytes > 0) {
      requestHeaders.Range = `bytes=${partialBytes}-`;
    }

    const request = client.get(
      parsed,
      {
        timeout: 60000,
        rejectUnauthorized: false,
        headers: requestHeaders,
      },
      (response) => {
        if ([301, 302, 303, 307, 308].includes(response.statusCode || 0) && response.headers.location) {
          response.resume();
          if (redirectCount >= 5) {
            reject(new Error('Too many redirects while downloading.'));
            return;
          }
          downloadStreamToFile({
            url: new globalThis.URL(response.headers.location, parsed).toString(),
            filePath,
            headers,
            mediaId,
            sender,
            downloadRecord,
          }, redirectCount + 1).then(resolve, reject);
          return;
        }

        const status = response.statusCode || 0;
        if (status === 416 && partialBytes > 0) {
          response.resume();
          sendDownloadProgress(sender, {
            mediaId,
            status: 'completed',
            bytesDownloaded: partialBytes,
            totalBytes: partialBytes,
            percent: 100,
            filePath,
            downloadRecord: downloadRecord
              ? makeDownloadProgressRecord(downloadRecord, 'completed', {
                bytesDownloaded: partialBytes,
                totalBytes: partialBytes,
                percent: 100,
                filePath,
              })
              : null,
          });
          resolve({ bytesDownloaded: partialBytes, totalBytes: partialBytes });
          return;
        }

        if (status < 200 || status >= 300) {
          response.resume();
          reject(new Error(`Download failed with ${status} ${response.statusMessage || ''}`.trim()));
          return;
        }

        const isResume = partialBytes > 0 && status === 206;
        const responseBytes = Number(response.headers['content-length'] || 0) || 0;
        const totalBytes = isResume ? partialBytes + responseBytes : responseBytes;
        let bytesDownloaded = isResume ? partialBytes : 0;
        let lastProgressAt = 0;
        const file = createWriteStream(filePath, { flags: isResume ? 'a' : 'w' });

        sendDownloadProgress(sender, {
          mediaId,
          status: isResume ? 'resuming' : 'downloading',
          bytesDownloaded,
          totalBytes,
          percent: totalBytes ? Math.round((bytesDownloaded / totalBytes) * 100) : null,
          filePath,
          downloadRecord: downloadRecord
            ? makeDownloadProgressRecord(downloadRecord, isResume ? 'resuming' : 'downloading', {
              bytesDownloaded,
              totalBytes,
              percent: totalBytes ? Math.round((bytesDownloaded / totalBytes) * 100) : 0,
              filePath,
            })
            : null,
        });

        response.on('data', (chunk) => {
          if (isDownloadCancelled(mediaId)) {
            response.destroy();
            file.close(() => reject(makeDownloadCancelledError()));
            return;
          }
          bytesDownloaded += chunk.length;
          const now = Date.now();
          if (now - lastProgressAt < 250) return;
          lastProgressAt = now;
          sendDownloadProgress(sender, {
            mediaId,
            status: 'downloading',
            bytesDownloaded,
            totalBytes,
            percent: totalBytes ? Math.round((bytesDownloaded / totalBytes) * 100) : null,
            filePath,
            downloadRecord: downloadRecord
              ? makeDownloadProgressRecord(downloadRecord, 'downloading', {
                bytesDownloaded,
                totalBytes,
                percent: totalBytes ? Math.round((bytesDownloaded / totalBytes) * 100) : 0,
                filePath,
              })
              : null,
          });
        });

        file.on('finish', () => {
          file.close(() => {
            sendDownloadProgress(sender, {
              mediaId,
              status: 'completed',
              bytesDownloaded,
              totalBytes: totalBytes || bytesDownloaded,
              percent: 100,
              filePath,
              downloadRecord: downloadRecord
                ? makeDownloadProgressRecord(downloadRecord, 'completed', {
                  bytesDownloaded,
                  totalBytes: totalBytes || bytesDownloaded,
                  percent: 100,
                  filePath,
                })
                : null,
            });
            resolve({ bytesDownloaded, totalBytes: totalBytes || bytesDownloaded });
          });
        });

        file.on('error', reject);
        response.on('error', reject);
        response.pipe(file);
      },
    );

    request.on('timeout', () => request.destroy(new Error('Download timed out.')));
    request.on('error', reject);
  });
}

async function downloadMedia(event, payload = {}) {
  const downloadUrl = String(payload.url || '').trim();
  if (!downloadUrl) {
    return { ok: false, error: 'Missing download URL.' };
  }
  const downloadPayload = {
    ...payload,
    downloadId: payload.downloadId || `download-${payload.mediaId || Date.now()}-${Date.now()}`,
  };

  const cache = await readCache();
  const hasActivePackage = hasActiveNexoraPlusPackage(cache.settings || {});
  if (!hasActivePackage) {
    return {
      ok: false,
      requiresPlus: true,
      code: 'NEXORA_PLUS_REQUIRED',
      error: 'Downloads require Nexora Plus.',
    };
  }

  const filePath = getManagedDownloadPath(downloadPayload, downloadUrl);
  const mediaId = downloadPayload.mediaId;
  activeDownloads.set(mediaId, { cancelled: false });

  try {
    const pendingRecord = normalizeDownloadRecord(downloadPayload, filePath, {
      status: 'downloading',
      bytesDownloaded: getPartialDownloadSize(filePath),
      totalBytes: 0,
      percent: 0,
    });
    await persistDownloadRecord(pendingRecord);
    sendDownloadProgress(event.sender, {
      mediaId: downloadPayload.mediaId,
      status: 'downloading',
      bytesDownloaded: pendingRecord.fileSize || 0,
      totalBytes: 0,
      percent: 0,
      filePath,
      downloadRecord: pendingRecord,
    });

    const result = isHlsUrl(downloadUrl)
      ? await downloadHlsToFolder({
        url: downloadUrl,
        filePath,
        headers: downloadPayload.headers || {},
        mediaId: downloadPayload.mediaId,
        sender: event.sender,
        downloadRecord: pendingRecord,
      })
      : await downloadStreamToFile({
        url: downloadUrl,
        filePath,
        headers: downloadPayload.headers || {},
        mediaId: downloadPayload.mediaId,
        sender: event.sender,
        downloadRecord: pendingRecord,
      });
    const downloadRecord = normalizeDownloadRecord(downloadPayload, filePath, result);
    await persistDownloadRecord(downloadRecord);

    return { ok: true, filePath, downloadRecord, ...result };
  } catch (error) {
    if (error.cancelled) {
      await unpersistDownloadRecord(downloadPayload.downloadId);
      try {
        const cleanupPath = isHlsUrl(downloadUrl) ? path.dirname(filePath) : filePath;
        if (existsSync(cleanupPath)) {
          await fs.rm(cleanupPath, { recursive: true, force: true });
        }
      } catch { /* best-effort cleanup */ }
      sendDownloadProgress(event.sender, {
        mediaId: downloadPayload.mediaId,
        status: 'cancelled',
      });
      return { ok: false, cancelled: true };
    }

    const failedRecord = normalizeDownloadRecord(downloadPayload, filePath, {
      status: 'failed',
      bytesDownloaded: getPartialDownloadSize(filePath),
      totalBytes: getPartialDownloadSize(filePath),
      percent: 0,
    });
    await persistDownloadRecord(failedRecord);
    sendDownloadProgress(event.sender, {
      mediaId: downloadPayload.mediaId,
      status: 'failed',
      error: error.message,
      filePath,
      downloadRecord: failedRecord,
    });
    return { ok: false, error: error.message };
  } finally {
    activeDownloads.delete(mediaId);
  }
}

let castClient = null;
const castDevicesByName = new Map();
let activeCastDevice = null;
let activeCastDeviceName = '';
let airplayBonjour = null;
let airplayBrowser = null;
const airplayDevicesById = new Map();

function broadcastCastDevices() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const devices = Array.from(castDevicesByName.values()).map((device) => ({
    id: device.name,
    name: device.friendlyName || device.name,
    host: device.host,
  }));
  mainWindow.webContents.send('nexora:cast:devices', devices);
}

function getCastClient() {
  if (castClient) return castClient;
  // Lazily required: this opens mDNS/SSDP sockets on instantiation, which
  // should only happen once a user actually opens the Cast panel.
  const ChromecastAPI = require('chromecast-api');
  castClient = new ChromecastAPI();
  castClient.on('device', (device) => {
    castDevicesByName.set(device.name, device);
    broadcastCastDevices();
  });
  return castClient;
}

function normalizeAirplayDevice(service = {}) {
  const addresses = Array.isArray(service.addresses) ? service.addresses : [];
  const host = addresses.find((address) => /^\d{1,3}(?:\.\d{1,3}){3}$/.test(address)) || addresses[0] || service.host || '';
  const port = Number(service.port || 7000);
  const id = `${service.name || service.fqdn || host}:${port}`;
  return {
    id,
    name: service.name || service.fqdn || host || 'AirPlay device',
    host,
    port,
    fqdn: service.fqdn || '',
    txt: isPlainObject(service.txt) ? service.txt : {},
  };
}

function broadcastAirplayDevices() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('nexora:airplay:devices', Array.from(airplayDevicesById.values()).filter((device) => !isLocalAirplayHost(device.host)));
}

function getAirplayBrowser() {
  if (airplayBrowser) return airplayBrowser;
  const { Bonjour } = require('bonjour-service');
  airplayBonjour = new Bonjour(undefined, (error) => {
    writeCrashLog('airplay-mdns-error', error?.message || String(error));
  });
  airplayBrowser = airplayBonjour.find({ type: 'airplay', protocol: 'tcp' });
  airplayBrowser.on('up', (service) => {
    const device = normalizeAirplayDevice(service);
    if (!device.host || !device.port || isLocalAirplayHost(device.host)) return;
    airplayDevicesById.set(device.id, device);
    broadcastAirplayDevices();
  });
  airplayBrowser.on('down', (service) => {
    const device = normalizeAirplayDevice(service);
    airplayDevicesById.delete(device.id);
    broadcastAirplayDevices();
  });
  airplayBrowser.on('error', (error) => {
    writeCrashLog('airplay-browser-error', error?.message || String(error));
  });
  airplayBrowser.start?.();
  return airplayBrowser;
}

function scanAirplayDevices() {
  const browser = getAirplayBrowser();
  browser.update?.();
  return Array.from(airplayDevicesById.values()).filter((device) => !isLocalAirplayHost(device.host));
}

function postAirplayPlay(device, url) {
  const castUrl = resolveCastableUrl(url);
  if (!device?.host || !device?.port) return Promise.resolve({ ok: false, error: 'No AirPlay device selected.' });
  if (!castUrl) return Promise.resolve({ ok: false, error: 'This stream cannot be sent to AirPlay (no reachable network address found).' });

  const body = `Content-Location: ${castUrl}\r\nStart-Position: 0\r\n\r\n`;
  const requestOptions = {
    host: device.host,
    port: device.port,
    path: '/play',
    method: 'POST',
    timeout: 8000,
    headers: {
      'Content-Type': 'text/parameters',
      'Content-Length': Buffer.byteLength(body),
      'User-Agent': 'MediaControl/1.0',
      'X-Apple-Session-ID': `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      Connection: 'close',
    },
  };

  return new Promise((resolve) => {
    const request = http.request(requestOptions, (response) => {
      response.resume();
      if (response.statusCode >= 200 && response.statusCode < 300) {
        resolve({ ok: true, deviceName: device.name });
      } else if (response.statusCode === 401 || response.statusCode === 403) {
        resolve({
          ok: false,
          code: 'AIRPLAY_PAIRING_REQUIRED',
          statusCode: response.statusCode,
          error: 'This AirPlay device was found, but it rejected direct app playback. Many Samsung TVs and AirPlay 2 receivers require native AirPlay pairing, which Electron cannot perform. Use macOS Screen Mirroring for this device, or try an Apple TV that accepts direct URL playback.',
        });
      } else {
        resolve({ ok: false, statusCode: response.statusCode, error: `AirPlay device rejected playback (${response.statusCode}).` });
      }
    });
    request.on('timeout', () => request.destroy(new Error('AirPlay request timed out.')));
    request.on('error', (error) => resolve({ ok: false, error: error.message || 'Failed to contact AirPlay device.' }));
    request.end(body);
  });
}

function isLocalAirplayHost(host = '') {
  const value = String(host || '').trim().toLowerCase();
  if (!value) return false;
  if (value === 'localhost' || value === '::1' || value.startsWith('127.')) return true;
  const lanAddress = getLanAddress();
  if (lanAddress && value === lanAddress) return true;
  const hostname = os.hostname().toLowerCase();
  return Boolean(hostname && (value === hostname || value === `${hostname}.local`));
}

function getLanAddress() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) return iface.address;
    }
  }
  return '';
}

function resolveCastableUrl(url) {
  const safeUrl = safeHttpUrl(url);
  if (!safeUrl) return '';
  try {
    const parsed = new globalThis.URL(safeUrl);
    if (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') {
      const lanAddress = getLanAddress();
      if (!lanAddress) return '';
      parsed.hostname = lanAddress;
      parsed.port = String(proxyPort);
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

// Checkout sessions are created by the Nexora backend (Lovable), which holds
// the Stripe secret key server-side. This app never sees that key or talks
// to Stripe's API directly — it authenticates the request with the user's
// Supabase access token and opens the returned hosted checkout URL in the
// system browser. Keep in sync with PREMIUM_PLANS in
// src/services/premiumPlans.js (the UI-facing plan ids on the left below).
//
// .env is not shipped in packaged builds (see CLAUDE.md — it's excluded
// from electron-builder's files allowlist so secrets never ship), so
// process.env.NEXORA_CHECKOUT_ENDPOINT_URL is only set in dev. Packaged
// builds fall back to runtime-config.generated.cjs, a small file written by
// scripts/generate-runtime-config.cjs (run as part of `npm run build`) that
// explicitly allowlists only this non-secret URL for bundling.
let generatedRuntimeConfig = {};
try {
  generatedRuntimeConfig = require('./runtime-config.generated.cjs');
} catch {
  // Not generated yet (e.g. first checkout in a fresh dev checkout before
  // any `npm run build` has run) — process.env below still covers dev.
}
const CHECKOUT_ENDPOINT_URL = process.env.NEXORA_CHECKOUT_ENDPOINT_URL || generatedRuntimeConfig.NEXORA_CHECKOUT_ENDPOINT_URL;
const LOVABLE_PLAN_IDS = {
  weekly: 'premium_weekly',
  monthly: 'premium_monthly',
  annual: 'premium_annual',
};

// Decodes a JWT's payload for diagnostics only (no signature verification —
// this never gates access, it just logs claims to help debug 401s: is the
// token actually a JWT, is it expired, does its issuer match the Supabase
// project this checkout endpoint expects).
function decodeJwtPayloadForLogging(token) {
  try {
    const payloadSegment = token.split('.')[1];
    const json = Buffer.from(payloadSegment, 'base64url').toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

ipcMain.handle('nexora:stripe:create-checkout-session', async (_event, payload = {}) => {
  if (!CHECKOUT_ENDPOINT_URL) {
    return { ok: false, error: 'Payments are not configured on this build (missing NEXORA_CHECKOUT_ENDPOINT_URL).' };
  }

  const planId = LOVABLE_PLAN_IDS[safeString(payload?.planId, 32)];
  if (!planId) {
    return { ok: false, error: 'Unknown plan selected.' };
  }

  const accessToken = safeString(payload?.accessToken, 4096);
  if (!accessToken) {
    return { ok: false, error: 'You must be signed in to upgrade.' };
  }

  const claims = decodeJwtPayloadForLogging(accessToken);
  console.log('[checkout] sending request', {
    endpoint: CHECKOUT_ENDPOINT_URL,
    planId,
    tokenLength: accessToken.length,
    tokenPrefix: `${accessToken.slice(0, 12)}…`,
    claimsDecoded: Boolean(claims),
    iss: claims?.iss,
    aud: claims?.aud,
    sub: claims?.sub,
    exp: claims?.exp ? new Date(claims.exp * 1000).toISOString() : null,
    expiredAlready: claims?.exp ? claims.exp * 1000 < Date.now() : null,
  });

  const requestHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${accessToken}`,
  };
  console.log('[checkout] actual headers:', JSON.stringify(requestHeaders));

  let response;
  try {
    response = await fetch(CHECKOUT_ENDPOINT_URL, {
      method: 'POST',
      headers: requestHeaders,
      body: JSON.stringify({ planId }),
    });
  } catch (error) {
    return { ok: false, error: 'Could not reach the payments server. Check your internet connection and try again.' };
  }

  const data = await response.json().catch(() => null);
  console.log('[checkout] endpoint response', { status: response.status, body: data });

  if (response.status === 401) {
    return { ok: false, error: 'Your session expired, please log in again.' };
  }
  if (response.status === 500) {
    return { ok: false, error: 'Something went wrong, try again.' };
  }
  if (!response.ok || !data?.url) {
    return { ok: false, error: data?.error || `Checkout endpoint returned ${response.status}.` };
  }

  return { ok: true, url: data.url };
});

app.whenReady().then(async () => {
  applyAppIcon();
  configureUpdaterEvents();

  try {
    // Bound to all interfaces (not just 127.0.0.1) so Chromecast devices on the
    // same local network can fetch proxied/local stream URLs directly.
    proxyServer = await startProxyServer({ port: proxyPort, host: '0.0.0.0', quiet: true, allowedLocalRoot: getDownloadsRoot() });
  } catch (error) {
    console.warn(`Nexora proxy did not start: ${error.message}`);
  }

  await createWindow();

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  void playbackManager?.stopMpv({ silent: true });
  if (proxyServer) {
    proxyServer.close();
  }
  if (activeCastDevice) {
    try {
      activeCastDevice.close();
    } catch {
      // ignore
    }
  }
  try {
    airplayBrowser?.stop?.();
    airplayBonjour?.destroy?.();
  } catch {
    // ignore
  }
});

ipcMain.handle('nexora:cache:get', async () => readCache());

ipcMain.handle('nexora:cache:set', async (_event, nextCache) => {
  const currentCache = await readCache();
  return writeCache({ ...currentCache, ...sanitizeCachePayload(nextCache) });
});

ipcMain.handle('nexora:cache:set-settings', async (_event, settings) => {
  // Settings changes (e.g. theme) must feel instant. Reading/writing only the
  // small dedicated settings file avoids touching local-cache.json, which
  // holds every playlist item and can be hundreds of megabytes — a
  // read-modify-write of that file for a one-field change is multi-second.
  const currentSettings = (await readSettingsOverride()) || (await readCache()).settings || {};
  const nextSettings = {
    ...currentSettings,
    ...(isPlainObject(settings) ? settings : {}),
  };
  await fs.writeFile(getSettingsPath(), JSON.stringify(nextSettings, null, 2));
  return nextSettings;
});

ipcMain.handle('nexora:cache:set-favorites', async (_event, favorites) => {
  const currentCache = await readCache();
  return writeCache({
    ...currentCache,
    favorites: Array.isArray(favorites) ? JSON.parse(JSON.stringify(favorites)) : [],
  });
});

ipcMain.handle('nexora:cache:set-history', async (_event, history) => {
  // Continue Watching / progress writes. The heavy read-modify-write of
  // local-cache.json happens here in the main process, so the renderer never
  // serializes the full catalog on its UI thread — the renderer only sends the
  // small history array. Mirrors the favorites channel above.
  const currentCache = await readCache();
  return writeCache({
    ...currentCache,
    history: Array.isArray(history) ? JSON.parse(JSON.stringify(history)) : [],
  });
});

ipcMain.handle('nexora:playback:advanced:support', async () => {
  // Dev override: allow Nexora Player checks when running in development and
  // either the VITE_NEXORA_DEV_PREMIUM env var or the renderer's "Force Dev
  // Plus" toggle is enabled. This permits local player testing without
  // changing production behavior.
  if (!app.isPackaged && (process.env.VITE_NEXORA_DEV_PREMIUM === 'true' || devPremiumBypassEnabled)) {
    return {
      ok: true,
      supported: true,
      engine: 'mpv',
      mode: 'bundled',
      platform: process.platform,
      message: 'DEV: Nexora Player enabled by Force Dev Plus',
    };
  }

  return playbackManager?.getAdvancedSupport() || {
    ok: false,
    supported: false,
    engine: 'mpv',
    mode: 'bundled',
    platform: process.platform,
    message: 'Nexora Player is not included in this build.',
  };
});

ipcMain.handle('nexora:dev-premium-bypass:set', async (_event, enabled) => {
  devPremiumBypassEnabled = Boolean(enabled);
  return devPremiumBypassEnabled;
});

ipcMain.handle('nexora:fetch-url', async (_event, url, options = {}) => fetchProviderUrl(safeHttpUrl(url), sanitizeFetchOptions(options)));

ipcMain.handle('nexora:download-media', async (event, payload) => downloadMedia(event, sanitizeDownloadPayload(payload)));

ipcMain.handle('nexora:download-cancel', async (_event, mediaId) => {
  const entry = activeDownloads.get(mediaId);
  if (!entry) return false;
  entry.cancelled = true;
  return true;
});

ipcMain.handle('nexora:downloads:storage', async () => getStorageInfo());

ipcMain.handle('nexora:cast:get-devices', async () => {
  getCastClient();
  return Array.from(castDevicesByName.values()).map((device) => ({
    id: device.name,
    name: device.friendlyName || device.name,
    host: device.host,
  }));
});

ipcMain.handle('nexora:cast:scan', async () => {
  getCastClient().update();
  return true;
});

ipcMain.handle('nexora:cast:play', async (_event, payload = {}) => {
  const deviceId = safeString(payload.deviceId, 512);
  const castUrl = resolveCastableUrl(payload.url);
  const title = safeString(payload.title, 300);
  const poster = safeHttpUrl(payload.poster);
  // chromecast-api guesses contentType from the URL's file extension when
  // this is omitted, but our stream URL is always .../proxy?url=<encoded>,
  // so the real extension is hidden inside the query string and that guess
  // always misses (silently defaulting to video/mp4). The renderer already
  // knows the real stream kind, so it sends it explicitly here.
  const contentType = safeString(payload.contentType, 100) || 'application/vnd.apple.mpegurl';

  if (!deviceId) return { ok: false, error: 'No Chromecast device selected.' };
  if (!castUrl) return { ok: false, error: 'This stream cannot be cast (no reachable network address found).' };

  const client = getCastClient();
  const device = client.devices.find((candidate) => candidate.name === deviceId) || castDevicesByName.get(deviceId);
  if (!device) return { ok: false, error: 'That Chromecast device is no longer available. Try scanning again.' };

  const media = poster
    ? { url: castUrl, contentType, cover: { title, url: poster } }
    : { url: castUrl, contentType };

  return new Promise((resolve) => {
    device.play(media, (error) => {
      if (error) {
        resolve({ ok: false, error: error.message || 'Failed to start casting.' });
        return;
      }
      activeCastDevice = device;
      activeCastDeviceName = device.friendlyName || device.name;
      device.removeAllListeners('status');
      device.on('status', (status) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('nexora:cast:status', { deviceId: device.name, deviceName: activeCastDeviceName, ...status });
        }
      });
      resolve({ ok: true, deviceName: activeCastDeviceName });
    });
  });
});

ipcMain.handle('nexora:cast:stop', async () => {
  if (!activeCastDevice) return { ok: true };
  return new Promise((resolve) => {
    activeCastDevice.stop(() => {
      activeCastDevice = null;
      activeCastDeviceName = '';
      resolve({ ok: true });
    });
  });
});

ipcMain.handle('nexora:cast:pause', async () => {
  if (!activeCastDevice) return { ok: false };
  return new Promise((resolve) => activeCastDevice.pause(() => resolve({ ok: true })));
});

ipcMain.handle('nexora:cast:resume', async () => {
  if (!activeCastDevice) return { ok: false };
  return new Promise((resolve) => activeCastDevice.resume(() => resolve({ ok: true })));
});

ipcMain.handle('nexora:airplay:get-devices', async () => scanAirplayDevices());

ipcMain.handle('nexora:airplay:scan', async () => {
  scanAirplayDevices();
  return true;
});

ipcMain.handle('nexora:airplay:play', async (_event, payload = {}) => {
  const deviceId = safeString(payload.deviceId, 512);
  const device = airplayDevicesById.get(deviceId);
  if (!device) return { ok: false, error: 'That AirPlay device is no longer available. Try scanning again.' };
  return postAirplayPlay(device, payload.url);
});

ipcMain.handle('nexora:get-log-path', async () => {
  try {
    return getLogFilePath();
  } catch {
    return '';
  }
});

ipcMain.handle('nexora:log-renderer-error', async (_event, detail) => {
  writeCrashLog('renderer-error', safeString(detail, 8000));
  return true;
});

ipcMain.handle('nexora:dialog:confirm', async (_event, payload = {}) => showConfirmDialog(payload));

ipcMain.handle('nexora:reveal-path', async (_event, filePath) => {
  const safePath = safeString(filePath, 4096);
  if (safePath) shell.showItemInFolder(safePath);
  return { ok: Boolean(safePath) };
});

ipcMain.handle('nexora:delete-download-file', async (_event, filePath) => {
  const safePath = safeString(filePath, 4096);
  if (!safePath) return { ok: true };
  try {
    const targetPath = existsSync(safePath) && statSync(safePath).isDirectory()
      ? safePath
      : path.dirname(safePath);
    if (shell.trashItem) {
      await shell.trashItem(targetPath);
    } else if (existsSync(targetPath)) {
      const stats = statSync(targetPath);
      if (stats.isDirectory()) {
        await fs.rm(targetPath, { recursive: true, force: true });
      } else {
        unlinkSync(targetPath);
      }
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('nexora:updates:state', async () => updateState);

ipcMain.handle('nexora:updates:check', async () => {
  if (!app.isPackaged) {
    return publishUpdateStatus({
      status: 'disabled',
      message: 'App updates are available after Nexora is packaged and published.',
    });
  }

  try {
    publishUpdateStatus({ status: 'checking', message: 'Checking for updates...' });
    await autoUpdater.checkForUpdates();
    return updateState;
  } catch (error) {
    return publishUpdateStatus({
      status: 'error',
      message: `Update check failed: ${error.message}`,
    });
  }
});

ipcMain.handle('nexora:updates:download', async () => {
  if (!app.isPackaged) {
    return publishUpdateStatus({
      status: 'disabled',
      message: 'App updates are available after Nexora is packaged and published.',
    });
  }

  try {
    publishUpdateStatus({ status: 'downloading', progress: 0, message: 'Downloading update...' });
    await autoUpdater.downloadUpdate();
    return updateState;
  } catch (error) {
    return publishUpdateStatus({
      status: 'error',
      message: `Update download failed: ${error.message}`,
    });
  }
});

ipcMain.handle('nexora:updates:install', async () => {
  if (updateState.status !== 'downloaded') {
    return publishUpdateStatus({
      status: 'error',
      message: 'No downloaded update is ready to install.',
    });
  }

  autoUpdater.quitAndInstall(false, true);
  return updateState;
});

ipcMain.handle('nexora:proxy-url', async (_event, url, options = {}) => {
  const safeUrl = safeHttpUrl(url);
  if (!safeUrl) return '';
  const safeOptions = sanitizeProxyOptions(options);
  const rewrite = safeOptions.rewriteManifest === false ? '&rewrite=0' : '';
  const safeHeaders = safeOptions.headers;
  const headers = Object.keys(safeHeaders).length
    ? `&headers=${encodeURIComponent(Buffer.from(JSON.stringify(safeHeaders)).toString('base64url'))}`
    : '';
  return `http://127.0.0.1:${proxyPort}/proxy?url=${encodeURIComponent(safeUrl)}${rewrite}${headers}`;
});

ipcMain.handle('nexora:local-playback-url', async (_event, filePath) => {
  const safePath = safeString(filePath, 4096);
  if (!safePath) return '';
  const downloadsRoot = getDownloadsRoot();
  const resolvedPath = path.resolve(downloadsRoot, safePath);
  const isInsideDownloads = resolvedPath === downloadsRoot || resolvedPath.startsWith(`${downloadsRoot}${path.sep}`);
  if (!isInsideDownloads) return '';
  const relativePath = path.relative(downloadsRoot, resolvedPath);
  return `http://127.0.0.1:${proxyPort}/local?path=${encodeURIComponent(relativePath)}`;
});

ipcMain.handle('nexora:app-info', async () => ({
  name: app.getName(),
  version: app.getVersion(),
  platform: process.platform,
  proxyPort,
}));
