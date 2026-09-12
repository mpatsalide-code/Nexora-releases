const { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, safeStorage, shell } = require('electron');
const { Buffer } = require('node:buffer');
const crypto = require('node:crypto');
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const { appendFileSync, existsSync, mkdirSync, realpathSync, statSync, unlinkSync } = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { PlaybackManager } = require('./playback-manager.cjs');
const { TranscodeManager, cleanupStaleDirectories } = require('./transcode-manager.cjs');
const { createCacheSliceStore } = require('./cache-slice-store.cjs');
const { CatalogStore, MAX_LIMIT } = require('./catalog-store.cjs');
const { ingestXtreamCatalog } = require('./xtream-catalog-ingest.cjs');
const { CredentialVault, atomicWrite, cleanupOrphanedAtomicWrites } = require('./credential-vault.cjs');
const { DownloadKeyStore, DownloadKeyStoreError } = require('./download-key-store.cjs');
const { redactText } = require('./diagnostic-redaction.cjs');
const { startProxyServer } = require('../backend/proxy/proxy-server.cjs');
const downloadEncryption = require('./downloadEncryption.cjs');
const {
  isApprovedGithubUrl,
  selectLatestGithubRelease,
} = require('./update-check.cjs');
const {
  isAllowedStripeCheckoutUrl,
  isAllowedStripePortalUrl,
} = require('./stripe-portal.cjs');

const packageMetadata = require('../package.json');
const githubPublisher = Array.isArray(packageMetadata.build?.publish)
  ? packageMetadata.build.publish.find((publisher) => publisher?.provider === 'github')
  : null;
// electron-builder strips the build metadata from the packaged package.json.
// These fallbacks mirror the canonical publisher in the source package.json so
// packaged builds can still check the official Nexora release repository.
const GITHUB_RELEASE_OWNER = String(githubPublisher?.owner || 'mpatsalide-code').trim();
const GITHUB_RELEASE_REPO = String(githubPublisher?.repo || 'Nexora-releases').trim();

app.setName('Nexora');
const e2eDiagnostics = process.env.NEXORA_E2E === '1' && !app.isPackaged;
if (e2eDiagnostics) console.error('E2E_MAIN_LOADED');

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
// A packaged app must always use its bundled renderer, even if a parent
// process happens to leak NODE_ENV=development into the environment.
const isDev = !app.isPackaged && process.env.NODE_ENV === 'development';
if (isDev && process.env.NEXORA_E2E === '1') {
  app.commandLine.appendSwitch('remote-debugging-address', '127.0.0.1');
  app.commandLine.appendSwitch('remote-debugging-port', process.env.NEXORA_E2E_DEBUG_PORT || '9222');
  console.error(`NEXORA_E2E_CDP_CONFIG address=127.0.0.1 port=${process.env.NEXORA_E2E_DEBUG_PORT || '9222'}`);
}
// Verification-only override. Packaged builds can never activate this path.
// The caller supplies an isolated copy of the installed app data directory.
if (isDev && process.env.NEXORA_DEV_USER_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.NEXORA_DEV_USER_DATA_DIR));
}
const proxyPort = Number(process.env.NEXORA_PROXY_PORT || 4873);
const PROVIDER_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
// Keep the desktop icon on the same transparent Nexora symbol used by the
// renderer. Using the source asset directly avoids falling back to Electron's
// generic icon when running from a checkout.
const runtimeAppIconPath = path.join(__dirname, '../public/assets/logos/nexora-symbol-transparent.png');
const fallbackRuntimeAppIconPath = path.join(__dirname, '../build-resources/icon.png');
const localDevIconPath = runtimeAppIconPath;
const packagedMacIconPath = path.join(process.resourcesPath, 'icon.icns');
const packagedFallbackMacIconPath = path.join(process.resourcesPath, 'icon.png');

let mainWindow;
let proxyServer;
let playbackManager;
let transcodeManager;
let castTranscodeManager;
let credentialVault;
let downloadKeyStore;
let historyStore;
let favoritesStore;
let catalogWriteQueue = Promise.resolve();
let catalogStore;
let autoUpdater;
let updateState = {
  status: 'idle',
  message: 'Updates have not been checked yet.',
};
let githubUpdateCheckPromise = null;
let latestGithubUpdate = null;
let relaunchRequested = false;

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
    const line = `[${new Date().toISOString()}] ${label}: ${redactText(detail)}\n`;
    appendFileSync(logFilePath, line);
  } catch {
    // Logging must never crash the app it is trying to record a crash for.
  }
}

process.on('uncaughtException', (error) => {
  const detail = redactText(error?.stack || error?.message || String(error));
  console.error('Nexora main process uncaught exception:', detail);
  writeCrashLog('uncaughtException', detail);
});

process.on('unhandledRejection', (reason) => {
  const detail = redactText(reason?.stack || reason?.message || String(reason));
  console.error('Nexora main process unhandled rejection:', detail);
  writeCrashLog('unhandledRejection', detail);
});

function applyAppIcon() {
  if (process.platform !== 'darwin' || !app.dock) return;
  const iconPath = getElectronWindowIconPath();
  if (!iconPath || !existsSync(iconPath)) return;
  const icon = nativeImage.createFromPath(iconPath);
  if (!icon.isEmpty()) app.dock.setIcon(icon);
}

function configureApplicationMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{
      label: 'Nexora',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    }] : []),
    {
      label: 'File',
      submenu: [
        { role: isMac ? 'close' : 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        ...(isMac ? [
          { role: 'pasteAndMatchStyle' },
          { role: 'delete' },
          { role: 'selectAll' },
          { type: 'separator' },
          {
            label: 'Speech',
            submenu: [
              { role: 'startSpeaking' },
              { role: 'stopSpeaking' },
            ],
          },
        ] : [
          { role: 'delete' },
          { type: 'separator' },
          { role: 'selectAll' },
        ]),
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        ...(isDev ? [{ role: 'toggleDevTools' }] : []),
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac ? [
          { type: 'separator' },
          { role: 'front' },
        ] : [
          { role: 'close' },
        ]),
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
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

// Tracks which stage of the update lifecycle we're in, so the generic
// 'error' event (which fires for failures at ANY stage — checking,
// downloading, or installing) can report an accurate message instead of
// always saying "Update check failed" even when e.g. the install step is
// what actually failed.
let currentUpdateStage = 'idle';

function configureUpdaterEvents() {
  // electron-updater reads app.getVersion() when it's required, so it must not
  // be required until after app.whenReady() resolves.
  ({ autoUpdater } = require('electron-updater'));
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    currentUpdateStage = 'checking';
    publishUpdateStatus({ status: 'checking', message: 'Checking for updates...' });
  });

  autoUpdater.on('update-available', (info) => {
    currentUpdateStage = 'checking';
    publishUpdateStatus({
      status: 'available',
      version: info.version,
      message: `Version ${info.version} is available.`,
    });
  });

  autoUpdater.on('update-not-available', () => {
    currentUpdateStage = 'idle';
    publishUpdateStatus({ status: 'current', message: 'Nexora is already up to date.' });
  });

  autoUpdater.on('download-progress', (progress) => {
    currentUpdateStage = 'downloading';
    publishUpdateStatus({
      status: 'downloading',
      progress: Math.round(progress.percent || 0),
      message: `Downloading update ${Math.round(progress.percent || 0)}%`,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    currentUpdateStage = 'downloaded';
    publishUpdateStatus({
      status: 'downloaded',
      version: info.version,
      progress: 100,
      message: 'Update downloaded. Restart Nexora to install it.',
    });
  });

  autoUpdater.on('error', (error) => {
    const stageLabel = {
      checking: 'Update check failed',
      downloading: 'Update download failed',
      installing: 'Update install failed',
      idle: 'Update failed',
    }[currentUpdateStage] || 'Update failed';

    console.error(`Nexora ${stageLabel} (stage=${currentUpdateStage})`, {
      code: error?.code || 'unknown',
    });

    // macOS's Squirrel.Mac update-apply step validates the downloaded
    // update's code signature before it'll replace the running app. This
    // app has no Developer ID certificate (see every build log's "skipped
    // macOS application code signing" warning), so the install step
    // reliably fails here with a codesign validation error — this is a
    // real platform requirement, not a bug we can code our way around.
    // Surface a specific, actionable message instead of the generic
    // "Update install failed: <cryptic codesign error>" a user can't act on.
    const isMacSigningInstallFailure = currentUpdateStage === 'installing'
      && /code signature|codesign|did not pass validation/i.test(error.message || '');

    if (isMacSigningInstallFailure) {
      publishUpdateStatus({
        status: 'install-blocked-unsigned',
        message: "Update downloaded, but couldn't install automatically. Please download the latest version manually.",
      });
      return;
    }

    publishUpdateStatus({
      status: 'error',
      message: getSafeUpdaterFailureMessage(stageLabel, error),
    });
  });
}

function getDatabaseDirectory() {
  const cacheDir = path.join(app.getPath('userData'), 'database');
  if (!existsSync(cacheDir)) {
    mkdirSync(cacheDir, { recursive: true, mode: 0o700 });
  }
  return cacheDir;
}

function getCachePath() {
  return path.join(getDatabaseDirectory(), 'local-cache.json');
}

// Settings (theme, display mode, etc.) live in their own small file so that
// changing them never requires reading/writing the main cache file, which
// holds every playlist item and can grow into the hundreds of megabytes.
// A read-modify-write of that file for a one-field settings change is
// slow enough (multi-second, in practice) to make theme switching feel
// broken, so settings get a dedicated fast path instead.
function getSettingsPath() {
  return path.join(getDatabaseDirectory(), 'settings.json');
}

function getHistoryPath() {
  return path.join(getDatabaseDirectory(), 'history.json');
}

function getFavoritesPath() {
  return path.join(getDatabaseDirectory(), 'favorites.json');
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
  let payload;
  try {
    payload = await fs.readFile(cachePath, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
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
    await writeCache(seed);
    return seed;
  }

  // A legacy catalog this large cannot be materialized safely in Electron's
  // V8 heap (JSON.parse alone expands it several-fold). Keep a recoverable
  // backup and reset only the derived catalog cache; sidecar user state and
  // provider configuration remain untouched in their dedicated stores.
  if (Buffer.byteLength(payload, 'utf8') > 350 * 1024 * 1024) {
    const legacyPath = `${cachePath}.legacy-${Date.now()}`;
    try {
      await fs.rename(cachePath, legacyPath);
      console.warn('NEXORA_LEGACY_CATALOG_RESET', { bytes: Buffer.byteLength(payload, 'utf8') });
    } catch (error) {
      console.warn('NEXORA_LEGACY_CATALOG_RESET_FAILED', { message: error.message });
    }
    const reset = {
      favorites: [],
      history: [],
      playlists: [],
      settings: {
        theme: 'dark',
        displayMode: 'desktop',
        playbackEngine: 'auto',
        playbackEngineUserSelected: false,
      },
      catalogNeedsRefresh: true,
    };
    await writeCache(reset);
    return reset;
  }

  const storedCache = JSON.parse(payload);
  // Credential vault protect/reveal walks and clones the complete object. On
  // legacy catalogs hundreds of MB in size that transient double graph can
  // exhaust Electron before the renderer even receives user data. Catalog
  // records are rebuildable; keep this read single-pass and project them away
  // in the user-data IPC handler below.
  const oversizedLegacyCatalog = payload.length > 350 * 1024 * 1024;
  const protectedCache = credentialVault && !oversizedLegacyCatalog
    ? await credentialVault.protectCache(storedCache)
    : { value: storedCache, changed: false };
  if (protectedCache.changed) {
    await atomicWrite(cachePath, JSON.stringify(protectedCache.value, null, 2));
  }
  const revealedCache = credentialVault && !oversizedLegacyCatalog
    ? await credentialVault.revealCache(protectedCache.value)
    : protectedCache;
  const cache = revealedCache.value;
  const historyOverride = await historyStore?.read();
  if (Array.isArray(historyOverride)) cache.history = historyOverride;
  const favoritesOverride = await favoritesStore?.read();
  if (Array.isArray(favoritesOverride)) cache.favorites = favoritesOverride;
  const settingsOverride = await readSettingsOverride();
  if (settingsOverride) {
    cache.settings = { ...(cache.settings || {}), ...settingsOverride };
  }
  return cache;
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
  if (isPlainObject(payload.accounts)) safeCache.accounts = payload.accounts;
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
    accountId: safeString(payload.accountId, 240),
    profileId: safeString(payload.profileId, 240),
    sourceId: safeString(payload.sourceId, 240),
    ownerId: safeString(payload.ownerId, 240),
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
    durationSeconds: safeNumber(payload.durationSeconds, 0, 0, 864000),
    contentType: safeString(payload.contentType, 120),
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
  // History is owned by its lightweight sidecar once that file exists. A
  // playlist refresh can begin with an older renderer snapshot; allowing that
  // full-cache save to rewrite the sidecar would erase newer playback progress.
  const persistedHistory = await historyStore?.read();
  const persistedFavorites = await favoritesStore?.read();
  const safeCache = {
    ...nextCache,
    history: Array.isArray(persistedHistory) ? persistedHistory : nextCache.history,
    favorites: Array.isArray(persistedFavorites) ? persistedFavorites : nextCache.favorites,
    playlists: (nextCache.playlists || []).map((playlist) => ({
      ...playlist,
      xtream: normalizeXtreamRef(playlist.xtream) || playlist.xtream,
      itemCount: Array.isArray(playlist.items) ? playlist.items.length : playlist.itemCount || 0,
      items: Array.isArray(playlist.items) ? playlist.items.map((item) => compactPlaylistItem(item, playlist)) : [],
    })),
  };
  const protectedCache = credentialVault
    ? await credentialVault.protectCache(safeCache)
    : { value: safeCache };
  await atomicWrite(cachePath, JSON.stringify(protectedCache.value, null, 2));
  // Keep the fast-path settings file in sync so it never goes stale relative
  // to a full save (e.g. importing a playlist alongside a recent settings change).
  if (isPlainObject(safeCache.settings)) {
    await atomicWrite(getSettingsPath(), JSON.stringify(safeCache.settings, null, 2));
  }
  if (!Array.isArray(persistedHistory) && Array.isArray(safeCache.history)) {
    await historyStore?.write(safeCache.history);
  }
  if (!Array.isArray(persistedFavorites) && Array.isArray(safeCache.favorites)) {
    await favoritesStore?.write(safeCache.favorites);
  }
  return safeCache;
}

function enqueueCatalogWrite(operation) {
  const queued = catalogWriteQueue.then(operation);
  catalogWriteQueue = queued.catch(() => {});
  return queued;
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
  throw new Error(`Nexora development renderer did not become available at ${url}.`);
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
  const staleCleanupStartedAt = Date.now();
  await cleanupStaleDirectories();
  console.info('NEXORA_TRANSCODE_STARTUP_CLEANUP', {
    elapsedMs: Date.now() - staleCleanupStartedAt,
  });

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 720,
    backgroundColor: '#050505',
    transparent: false,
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
  transcodeManager = new TranscodeManager();
  // Cast receivers fetch this stream from another device on the LAN, so this
  // dedicated converter must not share the loopback-only in-app server.
  castTranscodeManager = new TranscodeManager({ host: '0.0.0.0' });

  // Keep mpv's separate native window (it can't be truly embedded on macOS —
  // mpv's --wid embedding only works on X11/Windows) sized/positioned over
  // the app content area. Debounced so a drag doesn't spam the mpv IPC
  // socket with a set_property call on every intermediate frame.
  let mpvRepositionTimer = null;
  const scheduleMpvReposition = () => {
    clearTimeout(mpvRepositionTimer);
    mpvRepositionTimer = setTimeout(() => {
      playbackManager?.repositionMpvWindow();
    }, 120);
  };
  mainWindow.on('move', scheduleMpvReposition);
  mainWindow.on('resize', scheduleMpvReposition);
  mainWindow.on('restore', scheduleMpvReposition);
  mainWindow.on('enter-full-screen', () => {
    console.info('NEXORA_WINDOW_FULLSCREEN_EVENT', {
      event: 'enter',
      at: new Date().toISOString(),
      transcodeActive: Boolean(transcodeManager?.session),
    });
  });
  mainWindow.on('leave-full-screen', () => {
    console.info('NEXORA_WINDOW_FULLSCREEN_EVENT', {
      event: 'leave',
      at: new Date().toISOString(),
      transcodeActive: Boolean(transcodeManager?.session),
    });
  });

  // mpv's window has no static --ontop (that would cover unrelated apps
  // system-wide) — instead it's kept above Nexora specifically only while
  // Nexora is the focused app, and allowed to drop back when the user
  // switches to something else entirely. See setMpvOnTop in
  // playback-manager.cjs.
  mainWindow.on('focus', () => playbackManager?.setMpvOnTop(true));
  mainWindow.on('blur', () => playbackManager?.setMpvOnTop(false));

  // On macOS, closing the window doesn't quit the app (window-all-closed
  // below doesn't call app.quit() there), so the existing before-quit
  // cleanup wouldn't fire and an active mpv child could be left orphaned
  // with no parent window if the user just closes the window.
  mainWindow.on('closed', () => {
    void playbackManager?.stopMpv({ silent: true });
    void transcodeManager?.destroy();
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`Nexora failed to load ${redactText(validatedURL)}: ${errorCode} ${redactText(errorDescription)}`);
    showMainWindow();
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error(`Nexora renderer process exited: ${details.reason}`);
    writeCrashLog('render-process-gone', `${details.reason} (exitCode ${details.exitCode})`);
  });

  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    if (level >= 2) {
      const detail = `${redactText(sourceId)}:${line} ${redactText(message)}`;
      console.error(`[Nexora renderer] ${detail}`);
      writeCrashLog('renderer-console-error', detail);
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
    console.log('Nexora main: did-finish-load', redactText(mainWindow.webContents.getURL()));
    showMainWindow();
  });

  const showFallbackTimer = setTimeout(showMainWindow, 2500);

  if (e2eDiagnostics) {
    const e2eRendererPath = getProductionIndexPath();
    console.error('E2E_RENDERER_SOURCE=built');
    if (!existsSync(e2eRendererPath)) {
      await showStartupError('Nexora E2E renderer build is missing.', `Missing file: ${e2eRendererPath}`);
    } else {
      await mainWindow.loadFile(e2eRendererPath).catch(async (error) => {
        console.error(`Nexora E2E renderer failed to load: ${redactText(error?.message || error)}`);
        await showStartupError('Nexora E2E renderer failed to load.', error?.message || error);
      });
    }
  } else if (isDev) {
    // Development loads the React dev server so Vite hot reload and source maps
    // work inside Electron. Start it with `npm run dev`.
    await waitForDevServer(DEV_SERVER_URL);
    await mainWindow.loadURL(DEV_SERVER_URL).catch(async (error) => {
      console.error(`Nexora development renderer failed to load: ${redactText(error?.message || error)}`);
      await showStartupError('Nexora could not load its development renderer.', error?.message || error);
    });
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
    const safeUrl = safeHttpUrl(url);
    if (safeUrl) shell.openExternal(safeUrl).catch(() => {});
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
    const safeUrl = safeHttpUrl(url);
    console.warn(`Nexora blocked an in-app navigation to ${redactText(url)}`);
    if (safeUrl) shell.openExternal(safeUrl).catch(() => {});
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
  const baseName = sanitizeDownloadFilename(payload.title || payload.mediaId || 'Nexora media');
  const suffix = sanitizeDownloadFilename(payload.downloadId || payload.mediaId || String(Date.now())).slice(-48);
  const ownerId = safeString(payload.ownerId || 'account', 240);
  const accountDir = `account-${crypto.createHash('sha256').update(ownerId).digest('hex').slice(0, 16)}`;
  const profileId = sanitizeDownloadFilename(payload.profileId || 'default').slice(0, 80) || 'default';
  const profileDir = path.join(getDownloadsRoot(), accountDir, `profile-${profileId}`);
  const itemDir = path.join(profileDir, `${baseName}-${suffix}`);
  mkdirSync(itemDir, { recursive: true });
  return isHlsUrl(url) ? path.join(itemDir, 'manifest.nexora') : path.join(itemDir, 'content.nexora');
}

function resolveManagedDownloadPath(filePath = '') {
  const safePath = safeString(filePath, 4096);
  if (!safePath) return '';
  const downloadsRoot = path.resolve(getDownloadsRoot());
  const resolvedPath = path.resolve(downloadsRoot, safePath);
  if (resolvedPath === downloadsRoot || !resolvedPath.startsWith(`${downloadsRoot}${path.sep}`)) return '';
  return resolvedPath;
}

function resolveStoredDownloadPath(record = {}) {
  return resolveManagedDownloadPath(record.storagePath || record.localFilePath || '');
}

function createLocalPlaybackGrant(downloadId, ownerId, filePath, encryptionKey, contentType = '') {
  const token = crypto.randomBytes(32).toString('base64url');
  localPlaybackGrants.set(token, {
    downloadId: safeString(downloadId, 240),
    ownerId: safeString(ownerId, 240),
    rootPath: path.dirname(filePath),
    filePath,
    encryptionKey,
    contentType: safeString(contentType, 120),
    expiresAt: Date.now() + LOCAL_PLAYBACK_GRANT_TTL_MS,
  });
  return token;
}

function resolveLocalPlaybackGrant(token, entry = '') {
  const normalizedToken = safeString(token, 256);
  const grant = localPlaybackGrants.get(normalizedToken);
  if (!grant) return null;
  if (grant.expiresAt <= Date.now()) {
    localPlaybackGrants.delete(normalizedToken);
    return null;
  }

  const relativeEntry = safeString(entry, 4096) || path.basename(grant.filePath);
  const filePath = path.resolve(grant.rootPath, relativeEntry);
  const rootPath = path.resolve(grant.rootPath);
  if (filePath !== rootPath && !filePath.startsWith(`${rootPath}${path.sep}`)) return null;
  if (!existsSync(filePath) || !statSync(filePath).isFile()) return null;
  if (!downloadEncryption.isEncryptedSync(filePath)) return null;

  return {
    filePath,
    encryptionKey: grant.encryptionKey,
    token: normalizedToken,
    entry: relativeEntry,
    contentType: grant.contentType,
  };
}

function isHlsUrl(url = '') {
  try {
    const parsed = new globalThis.URL(url);
    return /\.m3u8$/i.test(parsed.pathname) || parsed.searchParams.get('output')?.toLowerCase() === 'm3u8';
  } catch {
    return /\.m3u8(?:$|[?#&])/i.test(String(url || ''));
  }
}

function getDownloadHeaders(headers = {}) {
  return Object.fromEntries(
    Object.entries(headers).filter(([, headerValue]) => typeof headerValue === 'string' && headerValue.trim()),
  );
}

function inferDownloadContentType(url = '') {
  try {
    const extension = path.extname(new globalThis.URL(url).pathname).toLowerCase();
    return {
      '.mp4': 'video/mp4',
      '.m4v': 'video/mp4',
      '.mov': 'video/quicktime',
      '.webm': 'video/webm',
      '.ts': 'video/mp2t',
      '.m2ts': 'video/mp2t',
      '.mpegts': 'video/mp2t',
      '.flv': 'video/x-flv',
      '.mkv': 'video/x-matroska',
    }[extension] || '';
  } catch {
    return '';
  }
}

async function getStorageInfo() {
  const downloadsDir = getDownloadsRoot();
  let freeBytes = null;
  let totalBytes = null;

  // On macOS, Node's statfs values can be misleading for APFS containers
  // (notably reporting the container's virtual size instead of usable space).
  // `df` reports the same filesystem capacity shown by Finder/System Settings.
  try {
    const dfOutput = await new Promise((resolve, reject) => {
      execFile('/bin/df', ['-kP', downloadsDir], { timeout: 5000 }, (error, stdout) => {
        if (error) reject(error);
        else resolve(String(stdout || ''));
      });
    });
    const line = dfOutput.trim().split(/\r?\n/).filter(Boolean).pop() || '';
    const columns = line.trim().split(/\s+/);
    const reportedTotal = Number(columns[1]) * 1024;
    const reportedFree = Number(columns[3]) * 1024;
    if (Number.isFinite(reportedTotal) && reportedTotal > 0 && Number.isFinite(reportedFree) && reportedFree >= 0 && reportedFree <= reportedTotal) {
      return { freeBytes: reportedFree, totalBytes: reportedTotal };
    }
  } catch {
    // Continue to statfs on non-macOS platforms without df. APFS statfs
    // values can describe the container's virtual size, so never use them
    // for the user-facing macOS free-space confirmation.
  }

  if (process.platform === 'darwin') return { freeBytes: null, totalBytes: null };

  try {
    if (typeof fs.statfs === 'function') {
      const stats = await fs.statfs(downloadsDir);
      const blockSize = Number(stats.bsize || 0);
      freeBytes = Number(stats.bavail || stats.bfree || 0) * blockSize;
      totalBytes = Number(stats.blocks || 0) * blockSize;
      if (!Number.isFinite(freeBytes) || freeBytes < 0) freeBytes = null;
      if (!Number.isFinite(totalBytes) || totalBytes <= 0) totalBytes = null;
      if (freeBytes != null && totalBytes != null && freeBytes > totalBytes) freeBytes = totalBytes;
    }
  } catch {
    // Older platforms may not expose statfs through fs/promises.
  }
  return { freeBytes, totalBytes };
}

const ACTIVE_PACKAGE_STATES = new Set(['active', 'trialing', 'paid', 'valid']);

// Mirrors the renderer's "Force Dev Plus" toggle (src/services/isDevPremiumBypass.js),
// which lives in localStorage and is invisible to this process otherwise.
let devPremiumBypassEnabled = false;

function hasActiveNexoraPlusPackage(settings = {}) {
  // Never honor renderer-controlled development overrides in a shipped build.
  try {
    if (!app.isPackaged && (process.env.VITE_NEXORA_DEV_PREMIUM === 'true' || devPremiumBypassEnabled)) return true;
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
const { createTransferEstimator } = require('./download-progress-model.cjs');
const localPlaybackGrants = new Map();
const LOCAL_PLAYBACK_GRANT_TTL_MS = 2 * 60 * 60 * 1000;

function isDownloadCancelled(mediaId) {
  const entry = activeDownloads.get(mediaId) || [...activeDownloads.values()].find((item) => item.mediaId === mediaId);
  return Boolean(entry?.cancelled);
}
function isDownloadPaused(mediaId) { const entry = activeDownloads.get(mediaId) || [...activeDownloads.values()].find((item) => item.mediaId === mediaId); return Boolean(entry?.paused); }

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
    accountId: payload.accountId || payload.ownerId || '',
    mediaId: payload.mediaId || '',
    profileId: payload.profileId || '',
    sourceId: payload.sourceId || payload.playlistId || '',
    type: downloadType,
    title: payload.title || 'Nexora download',
    seriesTitle: payload.seriesTitle || '',
    cleanTitle: payload.cleanTitle || payload.seriesTitle || payload.title || 'Nexora download',
    language: payload.language || payload.languageName || '',
    version: payload.version || payload.versionLabel || payload.languageCode || '',
    seasonNumber: payload.seasonNumber || null,
    episodeNumber: payload.episodeNumber || null,
    durationSeconds: Number(payload.durationSeconds || 0) || 0,
    contentType: payload.contentType || inferDownloadContentType(payload.url),
    poster: payload.poster || '',
    storagePath: path.relative(getDownloadsRoot(), filePath),
    downloadedAt: result.downloadedAt || new Date().toISOString(),
    fileSize: result.bytesDownloaded || result.totalBytes || 0,
    percent: Number.isFinite(result.percent) ? result.percent : (status === 'downloaded' ? 100 : 0),
    error: status === 'failed' ? safeString(result.error || payload.error || '', 500) : '',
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
    bytesDownloaded,
    totalBytes,
    percent: Number.isFinite(progress.percent)
      ? progress.percent
      : totalBytes
        ? Math.round((bytesDownloaded / totalBytes) * 100)
        : normalizedStatus === 'downloaded'
          ? 100
          : null,
    downloadedAt: baseRecord.downloadedAt || new Date().toISOString(),
    storagePath: progress.storagePath || baseRecord.storagePath || '',
  };
}

async function persistDownloadRecord(record) {
  const cache = await readCache();
  const downloads = Array.isArray(cache.downloads) ? cache.downloads : [];
  const safeRecord = { ...record };
  delete safeRecord.sourceUrl;
  delete safeRecord.headers;
  delete safeRecord.localFilePath;
  delete safeRecord.ownerId;
  await writeCache({
    ...cache,
    downloads: [safeRecord, ...downloads.filter((download) => download.id !== safeRecord.id)],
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

function managedDownloadItemDirectory(record) {
  const accountId = safeString(record?.accountId || record?.ownerId, 240);
  const profileId = safeString(record?.profileId, 240);
  const storedPath = resolveStoredDownloadPath(record);
  if (!accountId || !profileId || !storedPath) return '';
  const root = path.resolve(getDownloadsRoot());
  const accountDir = `account-${crypto.createHash('sha256').update(accountId).digest('hex').slice(0, 16)}`;
  const expectedProfileRoot = path.resolve(root, accountDir, `profile-${sanitizeDownloadFilename(profileId).slice(0, 80) || 'invalid'}`);
  const itemDir = path.resolve(path.dirname(storedPath));
  if (itemDir === expectedProfileRoot || !itemDir.startsWith(`${expectedProfileRoot}${path.sep}`)) return '';
  if (itemDir === root || !itemDir.startsWith(`${root}${path.sep}`)) return '';
  if (existsSync(itemDir)) {
    const canonicalRoot = realpathSync.native(root);
    const canonicalProfileRoot = realpathSync.native(expectedProfileRoot);
    const canonicalItemDir = realpathSync.native(itemDir);
    if (!canonicalItemDir.startsWith(`${canonicalProfileRoot}${path.sep}`)
      || !canonicalItemDir.startsWith(`${canonicalRoot}${path.sep}`)) return '';
  }
  return itemDir;
}

let pendingDownloadPurgeNotice = null;

async function removeManagedDownloadTarget(filePath) {
  if (!filePath || !existsSync(filePath)) return;
  const targetPath = statSync(filePath).isDirectory() ? filePath : path.dirname(filePath);
  if (shell.trashItem) {
    await shell.trashItem(targetPath);
  } else {
    await fs.rm(targetPath, { recursive: true, force: true });
  }
}

async function purgeInsecureDownloads() {
  const cache = await readCache();
  const downloads = Array.isArray(cache.downloads) ? cache.downloads : [];
  const kept = [];
  let purgedCount = 0;

  for (const record of downloads) {
    const filePath = resolveStoredDownloadPath(record);
    const hasEncryptedPayload = filePath && existsSync(filePath) && downloadEncryption.isEncryptedSync(filePath);
    const ownerId = await downloadKeyStore?.ownerIdFor(record.id).catch(() => '');
    const keyAvailable = Boolean(
      record.id &&
      ownerId &&
      await downloadKeyStore?.has(record.id, ownerId).catch(() => false),
    );
    if (hasEncryptedPayload && keyAvailable) {
      kept.push(record);
      continue;
    }
    purgedCount += 1;
    try {
      await removeManagedDownloadTarget(filePath);
      await downloadKeyStore?.remove(record.id);
    } catch (error) {
      console.error('Nexora: failed to remove insecure download:', error.message);
    }
  }

  // Reclaim orphaned plaintext files even if their cache record was already
  // removed. Only managed item directories under the Nexora Downloads root
  // are considered.
  const downloadsRoot = getDownloadsRoot();
  const entries = await fs.readdir(downloadsRoot, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const itemPath = path.join(downloadsRoot, entry.name);
    const itemFiles = await fs.readdir(itemPath, { withFileTypes: true }).catch(() => []);
    const hasPlaintext = itemFiles.some((item) => item.isFile() && !downloadEncryption.isEncryptedSync(path.join(itemPath, item.name)));
    if (!hasPlaintext) continue;
    purgedCount += 1;
    await removeManagedDownloadTarget(itemPath).catch((error) => {
      console.error('Nexora: failed to remove plaintext download:', error.message);
    });
  }

  if (purgedCount > 0) {
    await writeCache({ ...cache, downloads: kept });
    pendingDownloadPurgeNotice = { purgedCount };
    console.warn(`Nexora: removed ${purgedCount} insecure or unrecoverable download item(s). User will be prompted to re-download.`);
  }
}

async function reconcileDownloadStates() {
  const cache = await readCache();
  let changed = false;
  const downloads = (cache.downloads || []).map((record) => {
    const status = String(record.status || '').toLowerCase();
    if (['downloading', 'resuming', 'pausing'].includes(status)) {
      const filePath = resolveStoredDownloadPath(record);
      const resumable = Boolean(filePath && existsSync(filePath) && getPartialDownloadSize(filePath) > 0);
      changed = true;
      return { ...record, status: resumable ? 'paused' : 'failed', executionGeneration: 0 };
    }
    if (status === 'completed') {
      const filePath = resolveStoredDownloadPath(record);
      if (!filePath || !existsSync(filePath)) { changed = true; return { ...record, status: 'missing' }; }
    }
    return record;
  });
  if (changed) await writeCache({ ...cache, downloads });
  return downloads;
}

function sendDownloadProgress(sender, payload) {
  try {
    if (typeof sender === 'function') return sender(null, payload);
    if (!sender || (typeof sender.isDestroyed === 'function' && sender.isDestroyed())) return false;
    sender.send('nexora:download-progress', payload);
    return true;
  } catch {
    // A renderer can close while an HTTP/encryption promise is still settling.
    // Progress is best effort and must never turn a completed download into an
    // IPC exception.
    return false;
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

function parseContentRangeTotal(value = '') {
  const match = String(value || '').match(/^bytes\s+\d+-\d+\/(\d+)$/i);
  const total = Number(match?.[1] || 0);
  return Number.isFinite(total) && total > 0 ? total : 0;
}

function fetchDownloadBuffer(url, headers = {}, redirectCount = 0, onProgress = null) {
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
        fetchDownloadBuffer(new globalThis.URL(response.headers.location, parsed).toString(), headers, redirectCount + 1, onProgress).then(resolve, reject);
        return;
      }

      const status = response.statusCode || 0;
      if (status < 200 || status >= 300) {
        response.resume();
        reject(new Error(`Download failed with ${status} ${response.statusMessage || ''}`.trim()));
        return;
      }

      const chunks = [];
      response.on('data', (chunk) => {
        chunks.push(chunk);
        try { onProgress?.(chunk.length); } catch { /* progress is best effort */ }
      });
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

async function fetchDownloadBufferWithRetry(url, headers = {}, attempts = 3, onProgress = null) {
  try {
    return await fetchDownloadBuffer(url, headers, 0, onProgress);
  } catch (error) {
    if (attempts <= 1 || !isTransientDownloadError(error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, 500));
    return fetchDownloadBufferWithRetry(url, headers, attempts - 1, onProgress);
  }
}

function probeDownloadSize(url, headers = {}, redirectCount = 0) {
  if (!url) return Promise.resolve(null);
  let parsed;
  try { parsed = new globalThis.URL(url); } catch { return Promise.resolve(null); }
  if (!['http:', 'https:'].includes(parsed.protocol) || redirectCount > 5) return Promise.resolve(null);
  return new Promise((resolve) => {
    const client = parsed.protocol === 'https:' ? https : http;
    const request = client.request(parsed, {
      method: 'HEAD', timeout: 15000, rejectUnauthorized: false,
      headers: { 'User-Agent': PROVIDER_USER_AGENT, ...getDownloadHeaders(headers) },
    }, (response) => {
      const location = response.headers.location;
      response.resume();
      if ([301, 302, 303, 307, 308].includes(response.statusCode || 0) && location) {
        probeDownloadSize(new globalThis.URL(location, parsed).toString(), headers, redirectCount + 1).then(resolve);
        return;
      }
      if ((response.statusCode || 0) < 200 || (response.statusCode || 0) >= 300) {
        resolve(null);
        return;
      }
      const contentType = String(response.headers['content-type'] || '').toLowerCase();
      const value = Number(response.headers['content-length'] || 0);
      // Some providers answer HEAD with a tiny text error body (for example
      // 16 bytes) even though the media URL looks valid. Never present that
      // error-body length as the movie or episode size.
      const looksLikeErrorBody = /text\/|json|html|xml/.test(contentType) || value < 1024;
      resolve(!looksLikeErrorBody && Number.isFinite(value) ? value : null);
    });
    request.on('timeout', () => { request.destroy(); resolve(null); });
    request.on('error', () => resolve(null));
    request.end();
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

function sanitizeSegmentFilename(index = 0) {
  return `segment-${String(index).padStart(5, '0')}.nexora`;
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

async function downloadHlsToFolder({ url, filePath, headers = {}, mediaId, sender, downloadRecord, encryptionKey }) {
  if (isDownloadCancelled(mediaId)) throw makeDownloadCancelledError();
  if (!encryptionKey) throw new Error('Secure download encryption is unavailable.');
  const folder = path.dirname(filePath);
  mkdirSync(folder, { recursive: true });
  const manifestResponse = await fetchDownloadBufferWithRetry(url, headers);
  let manifestUrl = manifestResponse.url;
  let manifestText = manifestResponse.buffer.toString('utf8');
  const variant = pickVariantManifest(manifestText);
  if (variant?.uri) {
    manifestUrl = resolveManifestUrl(manifestUrl, variant.uri);
    manifestText = (await fetchDownloadBufferWithRetry(manifestUrl, headers)).buffer.toString('utf8');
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
        const filename = sanitizeSegmentFilename(assetIndex);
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

    const filename = sanitizeSegmentFilename(assetIndex);
    assetIndex += 1;
    assets.push({ url: resolveManifestUrl(manifestUrl, trimmed), filename });
    rewritten.push(filename);
  }

  let bytesDownloaded = 0;
  const totalItems = assets.length + 1;
  const manifestBuffer = Buffer.from(rewritten.join('\n'), 'utf8');
  await downloadEncryption.encryptBufferToFile(manifestBuffer, filePath, encryptionKey);
  bytesDownloaded += manifestBuffer.length;

  for (let index = 0; index < assets.length; index += 1) {
    if (isDownloadCancelled(mediaId)) throw makeDownloadCancelledError();
    const asset = assets[index];
    const assetPath = path.join(folder, asset.filename);
    const existingEncrypted = existsSync(assetPath) && downloadEncryption.isEncryptedSync(assetPath);
    if (!existingEncrypted) {
      if (existsSync(assetPath)) {
        try { unlinkSync(assetPath); } catch { /* redownload below */ }
      }
      let streamedBytes = 0;
      const response = await fetchDownloadBufferWithRetry(asset.url, headers, 3, (chunkBytes) => {
        streamedBytes += chunkBytes;
        sendDownloadProgress(sender, {
          mediaId,
          status: 'downloading',
          bytesDownloaded: bytesDownloaded + streamedBytes,
          totalBytes: 0,
          percent: Math.min(99, Math.round(((index + 1) / totalItems) * 100)),
          downloadRecord: makeDownloadProgressRecord(downloadRecord, 'downloading', {
            bytesDownloaded: bytesDownloaded + streamedBytes,
            totalBytes: 0,
            percent: Math.min(99, Math.round(((index + 1) / totalItems) * 100)),
            storagePath: path.relative(getDownloadsRoot(), filePath),
          }),
        });
      });
      await downloadEncryption.encryptBufferToFile(response.buffer, assetPath, encryptionKey);
      bytesDownloaded += response.buffer.length;
    } else {
      bytesDownloaded += getPartialDownloadSize(assetPath);
    }
    const percent = Math.min(99, Math.round(((index + 2) / totalItems) * 100));
    sendDownloadProgress(sender, {
      mediaId,
      status: 'downloading',
      bytesDownloaded,
      totalBytes: 0,
      percent,
      downloadRecord: makeDownloadProgressRecord(downloadRecord, 'downloading', {
        bytesDownloaded,
        totalBytes: 0,
        percent,
        storagePath: path.relative(getDownloadsRoot(), filePath),
      }),
    });
  }

  return { bytesDownloaded, totalBytes: bytesDownloaded, percent: 100 };
}

// Encrypted downloads can't safely resume by naively appending raw bytes
// (the existing partial file might be in the other format if encryption
// availability changed between runs, e.g. userData became briefly
// unwritable) or safely be read via the plain byte-count resume check the
// unencrypted path uses. This resolves the correct plaintext resume offset
// for whichever format applies, discarding a stale/mismatched partial file
// rather than trying to mix formats.
async function resolveDownloadStartState(filePath, encryptionKey) {
  const fileExists = existsSync(filePath);
  const fileIsEncrypted = fileExists && downloadEncryption.isEncryptedSync(filePath);

  if (encryptionKey) {
    if (fileExists && !fileIsEncrypted) {
      try { unlinkSync(filePath); } catch { /* ignore */ }
      return { partialBytes: 0, resumeState: null };
    }
    const resumeState = fileExists ? await downloadEncryption.resolveResumeState(filePath) : null;
    return { partialBytes: resumeState ? resumeState.plaintextOffset : 0, resumeState };
  }

  if (fileIsEncrypted) {
    try { unlinkSync(filePath); } catch { /* ignore */ }
    return { partialBytes: 0, resumeState: null };
  }
  return { partialBytes: getPartialDownloadSize(filePath), resumeState: null };
}

// Unifies the encrypted and raw write paths behind one write/finish/abort
// interface so the response-handling logic below doesn't need to branch.
async function createDownloadSink(filePath, encryptionKey, isResume, resumeState) {
  if (!encryptionKey) throw new Error('Secure download encryption is unavailable.');
  const writer = new downloadEncryption.EncryptedFileWriter(encryptionKey);
  if (isResume && resumeState) {
    await writer.openForResume(filePath, resumeState);
  } else {
    await writer.openFresh(filePath);
  }
  return {
    write: (chunk) => writer.write(chunk),
    finish: () => writer.end(),
    abort: () => writer.abort(),
  };
}

async function downloadStreamToFile({ url, filePath, headers = {}, mediaId, sender, downloadRecord = null, encryptionKey }, redirectCount = 0) {
  if (!url) {
    throw new Error('Missing download URL.');
  }
  if (isDownloadCancelled(mediaId)) {
    throw makeDownloadCancelledError();
  }

  let parsed;
  try {
    parsed = new globalThis.URL(url);
  } catch {
    throw new Error('Invalid download URL.');
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only HTTP and HTTPS downloads are supported.');
  }
  if (!encryptionKey) throw new Error('Secure download encryption is unavailable.');

  const { partialBytes, resumeState } = await resolveDownloadStartState(filePath, encryptionKey);

  return new Promise((resolve, reject) => {
    const client = parsed.protocol === 'https:' ? https : http;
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
        // Bound both connection setup and response inactivity. Providers that
        // never return headers otherwise leave the renderer at “Downloading —”
        // even though no transfer has started.
        timeout: 30000,
        rejectUnauthorized: false,
        headers: requestHeaders,
      },
      async (response) => {
        try {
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
              encryptionKey,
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
              downloadRecord: downloadRecord
                ? makeDownloadProgressRecord(downloadRecord, 'completed', {
                  bytesDownloaded: partialBytes,
                  totalBytes: partialBytes,
                  percent: 100,
                  storagePath: path.relative(getDownloadsRoot(), filePath),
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
          const totalBytes = parseContentRangeTotal(response.headers['content-range']) || (isResume ? partialBytes + responseBytes : responseBytes);
          let bytesDownloaded = isResume ? partialBytes : 0;
          let lastProgressAt = 0;
          const sink = await createDownloadSink(filePath, encryptionKey, isResume, resumeState);

          // Some IPTV endpoints accept the request and keep an empty/blocked
          // response open indefinitely. The request timeout does not reliably
          // cover that response phase on every Node/Electron build, so apply a
          // bounded inactivity timeout to the response itself. This prevents a
          // job from remaining “Downloading 0%” forever and lets the existing
          // failed/retry UI take over.
          response.setTimeout(30000, () => {
            response.destroy(new Error('Download stalled: no media bytes received for 30 seconds.'));
          });

          sendDownloadProgress(sender, {
            mediaId,
            status: isResume ? 'resuming' : 'downloading',
            bytesDownloaded,
            totalBytes,
            percent: totalBytes ? Math.round((bytesDownloaded / totalBytes) * 100) : null,
            downloadRecord: downloadRecord
              ? makeDownloadProgressRecord(downloadRecord, isResume ? 'resuming' : 'downloading', {
                bytesDownloaded,
                totalBytes,
                percent: totalBytes ? Math.round((bytesDownloaded / totalBytes) * 100) : 0,
                storagePath: path.relative(getDownloadsRoot(), filePath),
              })
              : null,
          });

          response.on('data', (chunk) => {
            if (isDownloadCancelled(mediaId)) {
              response.destroy();
              sink.abort().finally(() => reject(makeDownloadCancelledError()));
              return;
            }
            response.pause();
            bytesDownloaded += chunk.length;
            sink.write(chunk).then(() => {
              response.resume();
              const now = Date.now();
              if (now - lastProgressAt < 250) return;
              lastProgressAt = now;
              sendDownloadProgress(sender, {
                mediaId,
                status: 'downloading',
                bytesDownloaded,
                totalBytes,
                percent: totalBytes ? Math.min(99, Math.max(1, Math.round((bytesDownloaded / totalBytes) * 100))) : null,
                downloadRecord: downloadRecord
                  ? makeDownloadProgressRecord(downloadRecord, 'downloading', {
                    bytesDownloaded,
                    totalBytes,
                    percent: totalBytes ? Math.min(99, Math.max(1, Math.round((bytesDownloaded / totalBytes) * 100))) : null,
                    storagePath: path.relative(getDownloadsRoot(), filePath),
                  })
                  : null,
              });
            }).catch((error) => {
              response.destroy();
              sink.abort().finally(() => reject(error));
            });
          });

          response.on('end', () => {
            sink.finish().then(() => {
              sendDownloadProgress(sender, {
                mediaId,
                status: 'completed',
                bytesDownloaded,
                totalBytes: totalBytes || bytesDownloaded,
                percent: 100,
                downloadRecord: downloadRecord
                  ? makeDownloadProgressRecord(downloadRecord, 'completed', {
                    bytesDownloaded,
                    totalBytes: totalBytes || bytesDownloaded,
                    percent: 100,
                    storagePath: path.relative(getDownloadsRoot(), filePath),
                  })
                  : null,
              });
              resolve({ bytesDownloaded, totalBytes: totalBytes || bytesDownloaded });
            }).catch(reject);
          });

          response.on('error', (error) => {
            sink.abort().finally(() => reject(error));
          });
          response.on('aborted', () => {
            sink.abort().finally(() => reject(new Error('Download stream was interrupted before completion.')));
          });
        } catch (error) {
          reject(error);
        }
      },
    );

    request.on('timeout', () => request.destroy(new Error('Download timed out before media transfer started.')));
    request.on('error', reject);
  });
}

function isTransientDownloadError(error) {
  const code = String(error?.code || '').toUpperCase();
  const message = String(error?.message || '').toLowerCase();
  return ['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'EAI_AGAIN'].includes(code)
    || message.includes('socket hang up')
    || message.includes('timed out')
    || message.includes('aborted');
}

async function downloadStreamWithRetry(options, attempts = 3) {
  try {
    return await downloadStreamToFile(options);
  } catch (error) {
    if (attempts <= 1 || !isTransientDownloadError(error) || isDownloadCancelled(options.mediaId)) throw error;
    // Providers commonly reset long-lived VOD connections. The encrypted
    // writer leaves a valid chunk boundary behind, so the next attempt can
    // safely resume from the plaintext offset with a Range request.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return downloadStreamWithRetry(options, attempts - 1);
  }
}

async function downloadMedia(event, payload = {}) {
  const fixtureEnabled = !app.isPackaged && process.env.NEXORA_DOWNLOAD_FIXTURE === '1';
  const fixtureIdentity = /^test-fixture-(movie|series-s01e01)$/i.test(String(payload.mediaId || ''));
  const fixtureUrl = fixtureEnabled && fixtureIdentity ? safeHttpUrl(process.env.NEXORA_DOWNLOAD_FIXTURE_URL || '') : '';
  const downloadUrl = String(fixtureUrl || payload.url || '').trim();
  if (!downloadUrl) {
    return { ok: false, error: 'Missing download URL.' };
  }
  const downloadPayload = {
    ...payload,
    downloadId: payload.downloadId || `download-${payload.mediaId || Date.now()}-${Date.now()}`,
  };
  // accountId is the canonical renderer contract. ownerId remains an
  // internal compatibility alias for the encrypted key store, but main must
  // accept the canonical account field instead of rejecting valid sessions.
  const accountId = safeString(downloadPayload.accountId || downloadPayload.ownerId, 240);
  downloadPayload.accountId = accountId;
  downloadPayload.ownerId = accountId;
  const jobId = String(downloadPayload.jobId || downloadPayload.downloadId || downloadPayload.mediaId || '');
  const generation = Number.isFinite(Number(downloadPayload.generation)) ? Number(downloadPayload.generation) : 0;
  if (!accountId || !downloadPayload.profileId) {
    return { ok: false, error: 'A signed-in Nexora account is required for offline downloads; an active profile is also required.' };
  }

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
  const storage = await getStorageInfo();
  const expectedBytes = Number(downloadPayload.totalBytes || downloadPayload.fileSize || downloadPayload.expectedBytes || 0);
  const safetyMargin = 256 * 1024 * 1024;
  if (storage.freeBytes != null && expectedBytes > 0 && storage.freeBytes < expectedBytes + safetyMargin) {
    return { ok: false, error: 'Not enough storage available for this download.', code: 'INSUFFICIENT_STORAGE' };
  }
  const mediaId = downloadPayload.mediaId;
  const existing = activeDownloads.get(jobId);
  if (existing && existing.generation === generation) return { ok: false, duplicate: true };
  if (existing) existing.cancelled = true;
  activeDownloads.set(jobId, {
    jobId,
    generation,
    mediaId,
    downloadId: downloadPayload.downloadId,
    accountId: downloadPayload.accountId || downloadPayload.ownerId,
    profileId: downloadPayload.profileId,
    sourceId: downloadPayload.sourceId || downloadPayload.playlistId || '',
    cancelled: false,
    paused: false,
    estimator: createTransferEstimator(),
  });
  const sender = event?.sender;
  const onSenderDestroyed = () => {
    const active = activeDownloads.get(jobId);
    if (active?.generation === generation) active.cancelled = true;
  };
  try { sender?.once?.('destroyed', onSenderDestroyed); } catch { /* best effort */ }
  const progressSender = (sender, update) => {
    const active = activeDownloads.get(jobId);
    const bytesDownloaded = Number(update?.bytesDownloaded || 0) || 0;
    const totalBytes = Number(update?.totalBytes || 0) || 0;
    const status = String(update?.status || update?.downloadRecord?.status || 'downloading').toLowerCase();
    const telemetry = active
      ? active.estimator.sample(bytesDownloaded, totalBytes, Date.now(), status)
      : { speedBytesPerSecond: null, downloadSpeedBytesPerSecond: null, etaSeconds: null, transferState: 'unavailable' };
    const speedBytesPerSecond = telemetry.speedBytesPerSecond;
    if (active) {
      active.lastProgressBytes = bytesDownloaded;
      active.lastTotalBytes = totalBytes;
      if (Number.isFinite(update?.percent)) active.lastPercent = Math.max(0, Math.min(100, update.percent));
    }
    const etaSeconds = telemetry.etaSeconds;
    const enriched = {
      ...update,
      ownerId: downloadPayload.ownerId || '',
      accountId: downloadPayload.accountId || downloadPayload.ownerId || '',
      profileId: downloadPayload.profileId || '',
      sourceId: downloadPayload.sourceId || downloadPayload.playlistId || '',
      speedBytesPerSecond,
      downloadSpeedBytesPerSecond: speedBytesPerSecond,
      etaSeconds,
      transferState: telemetry.transferState,
      jobId,
      generation,
      downloadRecord: update?.downloadRecord
        ? { ...update.downloadRecord, speedBytesPerSecond, downloadSpeedBytesPerSecond: speedBytesPerSecond, etaSeconds, transferState: telemetry.transferState }
        : update?.downloadRecord,
    };
    return sendDownloadProgress(sender, enriched);
  };

  try {
    const encryptionKey = await downloadKeyStore.getOrCreate(
      downloadPayload.downloadId,
      downloadPayload.ownerId,
      {
        sourceUrl: downloadUrl,
        headers: downloadPayload.headers || {},
        contentType: downloadPayload.contentType || inferDownloadContentType(downloadUrl),
        type: downloadPayload.type || '',
      },
    );
    const pendingRecord = normalizeDownloadRecord(downloadPayload, filePath, {
      status: 'downloading',
      bytesDownloaded: getPartialDownloadSize(filePath),
      totalBytes: 0,
      percent: 0,
    });
    await persistDownloadRecord(pendingRecord);
    progressSender(event.sender, {
      mediaId: downloadPayload.mediaId,
      status: 'downloading',
      bytesDownloaded: pendingRecord.fileSize || 0,
      totalBytes: 0,
      percent: 0,
      downloadRecord: pendingRecord,
    });

    const result = isHlsUrl(downloadUrl)
      ? await downloadHlsToFolder({
        url: downloadUrl,
        filePath,
        headers: downloadPayload.headers || {},
        mediaId: downloadPayload.mediaId,
        sender: (_sender, update) => progressSender(event.sender, update),
        downloadRecord: pendingRecord,
        encryptionKey,
      })
      : await downloadStreamWithRetry({
        url: downloadUrl,
        filePath,
        headers: downloadPayload.headers || {},
        mediaId: downloadPayload.mediaId,
        sender: (_sender, update) => progressSender(event.sender, update),
        downloadRecord: pendingRecord,
        encryptionKey,
      });
    const downloadRecord = normalizeDownloadRecord(downloadPayload, filePath, result);
    await persistDownloadRecord(downloadRecord);

    return { ok: true, downloadRecord, ...result };
  } catch (error) {
    if (isDownloadPaused(mediaId)) {
      const active = activeDownloads.get(jobId);
      const pausedBytes = Number(active?.lastProgressBytes || getPartialDownloadSize(filePath)) || 0;
      const pausedTotal = Number(active?.lastTotalBytes || 0) || 0;
      const pausedPercent = Number.isFinite(active?.lastPercent)
        ? active.lastPercent
        : (pausedTotal > 0 ? Math.round((pausedBytes / pausedTotal) * 100) : null);
      const pausedRecord = normalizeDownloadRecord(downloadPayload, filePath, { status: 'paused', bytesDownloaded: pausedBytes, totalBytes: pausedTotal, percent: pausedPercent });
      await persistDownloadRecord(pausedRecord);
      progressSender(event.sender, { mediaId, status: 'paused', downloadRecord: pausedRecord });
      return { ok: false, paused: true, downloadRecord: pausedRecord };
    }
    if (error.cancelled) {
      await unpersistDownloadRecord(downloadPayload.downloadId);
      try {
        const cleanupPath = isHlsUrl(downloadUrl) ? path.dirname(filePath) : filePath;
        if (existsSync(cleanupPath)) {
          await fs.rm(cleanupPath, { recursive: true, force: true });
        }
      } catch { /* best-effort cleanup */ }
      await downloadKeyStore.remove(downloadPayload.downloadId).catch(() => {});
      progressSender(event.sender, {
        mediaId: downloadPayload.mediaId,
        status: 'cancelled',
      });
      return { ok: false, cancelled: true };
    }

    console.error(
      `Nexora download failed: mediaId=${downloadPayload.mediaId || 'unknown'} status=${error?.code || 'unknown'} message=${error?.message || 'unknown'}`,
    );

    const failedRecord = normalizeDownloadRecord(downloadPayload, filePath, {
      status: 'failed',
      bytesDownloaded: getPartialDownloadSize(filePath),
      totalBytes: getPartialDownloadSize(filePath),
      percent: 0,
      error: error?.message || 'Download failed.',
    });
    await persistDownloadRecord(failedRecord);
    progressSender(event.sender, {
      mediaId: downloadPayload.mediaId,
      status: 'failed',
      error: error.message,
      downloadRecord: failedRecord,
    });
    return { ok: false, error: error.message };
  } finally {
    try { sender?.removeListener?.('destroyed', onSenderDestroyed); } catch { /* best effort */ }
    if (activeDownloads.get(jobId)?.generation === generation) activeDownloads.delete(jobId);
  }
}

async function retryDownload(event, downloadId, ownerId, generation = 0, profileId = '') {
  const safeDownloadId = safeString(downloadId, 240);
  const safeOwnerId = safeString(ownerId, 240);
  if (!safeDownloadId || !safeOwnerId) {
    return { ok: false, error: 'This download is unavailable for the current account.' };
  }

  const cache = await readCache();
  const record = (cache.downloads || []).find((download) => download.id === safeDownloadId);
  if (!record) return { ok: false, error: 'This download is no longer available.' };
  if (!profileId || record.profileId !== safeString(profileId, 240)) {
    return { ok: false, error: 'This download is unavailable for the current profile.' };
  }

  const keyOwner = await downloadKeyStore.ownerIdFor(safeDownloadId).catch(() => '');
  if (!keyOwner || keyOwner !== safeOwnerId) {
    return { ok: false, error: 'This download is unavailable for the current account.' };
  }

  const metadata = await downloadKeyStore.getMetadata(safeDownloadId, safeOwnerId).catch(() => null);
  if (!metadata?.sourceUrl) {
    return { ok: false, error: 'This download cannot be resumed safely.' };
  }

  return downloadMedia(event, {
    ...record,
    downloadId: safeDownloadId,
    ownerId: safeOwnerId,
    accountId: record.accountId || safeOwnerId,
    profileId: record.profileId || '',
    sourceId: record.sourceId || record.playlistId || '',
    url: metadata.sourceUrl,
    headers: metadata.headers || {},
    contentType: metadata.contentType || '',
    jobId: safeDownloadId,
    generation: Number(generation) || 0,
  });
}

let castClient = null;
const castDevicesByName = new Map();
let activeCastDevice = null;
let activeCastDeviceName = '';
let castStatusSnapshot = null;
let airplayBonjour = null;
let airplayBrowser = null;
const airplayDevicesById = new Map();
let activeAirplayDevice = null;
let activeAirplaySessionId = '';
let airplayStatusSnapshot = null;
let nativeAirplayProcess = null;
let nativeAirplayStopping = false;
let castTimeOffset = 0;
let airplayTimeOffset = 0;

function broadcastCastDevices() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const devices = Array.from(castDevicesByName.values()).map((device) => ({
    id: device.name,
    name: device.friendlyName || device.name,
    host: device.host,
  }));
  mainWindow.webContents.send('nexora:cast:devices', devices);
}

function broadcastCastStatus(status = castStatusSnapshot) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('nexora:cast:status', status);
}

function getCastClient() {
  if (castClient) return castClient;
  // Lazily required: this opens mDNS/SSDP sockets on instantiation, which
  // should only happen once a user actually opens the Cast panel.
  const ChromecastAPI = require('./chromecast-client.cjs');
  castClient = new ChromecastAPI();
  castClient.on('warning', (error) => {
    writeCrashLog('chromecast-mdns-warning', error?.message || String(error));
  });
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

function broadcastAirplayStatus(status = airplayStatusSnapshot) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('nexora:airplay:status', status);
}

function getNativeAirplayHelperPath() {
  if (process.platform !== 'darwin') return '';
  return app.isPackaged
    ? path.join(process.resourcesPath, 'native-airplay', 'nexora-airplay-helper')
    : path.join(__dirname, '../build-resources/native-airplay/nexora-airplay-helper');
}

function sendNativeAirplayCommand(command) {
  if (!nativeAirplayProcess?.stdin?.writable) return false;
  nativeAirplayProcess.stdin.write(`${command}\n`);
  return true;
}

function stopNativeAirplayProcess() {
  const child = nativeAirplayProcess;
  if (!child) return;
  nativeAirplayStopping = true;
  sendNativeAirplayCommand('stop');
  const killTimer = setTimeout(() => {
    if (nativeAirplayProcess === child) child.kill('SIGTERM');
  }, 1500);
  killTimer.unref?.();
}

function handleNativeAirplayMessage(message, child) {
  if (nativeAirplayProcess !== child || !isPlainObject(message)) return;
  if (message.type === 'error') {
    airplayStatusSnapshot = {
      active: false,
      mode: 'native',
      state: 'error',
      error: safeString(message.message, 1000) || 'Native AirPlay failed.',
    };
    broadcastAirplayStatus();
    return;
  }
  if (message.type === 'ready') {
    airplayStatusSnapshot = {
      active: true,
      mode: 'native',
      state: 'choosing',
      deviceName: 'Apple AirPlay picker',
    };
    broadcastAirplayStatus();
    return;
  }
  if (message.type === 'route') {
    const active = Boolean(message.active);
    airplayStatusSnapshot = {
      ...airplayStatusSnapshot,
      active,
      mode: 'native',
      state: active ? (airplayStatusSnapshot?.state || 'playing') : 'disconnected',
      deviceName: active ? (airplayStatusSnapshot?.deviceName || 'AirPlay device') : 'Apple AirPlay picker',
    };
    broadcastAirplayStatus();
    return;
  }
  if (message.type === 'playback' && airplayStatusSnapshot?.mode === 'native') {
    const state = safeString(message.state, 40) || airplayStatusSnapshot.state;
    airplayStatusSnapshot = {
      ...airplayStatusSnapshot,
      state,
      paused: state !== 'playing',
    };
    broadcastAirplayStatus();
    return;
  }
  if (message.type === 'seeked' && airplayStatusSnapshot?.mode === 'native') {
    airplayStatusSnapshot = {
      ...airplayStatusSnapshot,
      currentTime: airplayTimeOffset + safeNumber(message.currentTime, 0, 0, 24 * 60 * 60),
    };
    broadcastAirplayStatus();
    return;
  }
  if (message.type === 'progress' && airplayStatusSnapshot?.mode === 'native') {
    airplayStatusSnapshot = {
      ...airplayStatusSnapshot,
      currentTime: airplayTimeOffset + safeNumber(message.currentTime, 0, 0, 24 * 60 * 60),
      duration: safeNumber(message.duration, 0, 0, 24 * 60 * 60),
      paused: Boolean(message.paused),
      state: message.paused ? 'paused' : 'playing',
      volume: safeNumber(message.volume, 1, 0, 1),
      muted: Boolean(message.muted),
    };
    broadcastAirplayStatus();
  }
}

async function startNativeAirplay(payload = {}) {
  if (process.platform !== 'darwin') {
    return { ok: false, error: 'Native AirPlay pairing is only available on macOS.' };
  }
  const helperPath = getNativeAirplayHelperPath();
  if (!helperPath || !existsSync(helperPath)) {
    return { ok: false, error: 'The native AirPlay helper is missing. Rebuild Nexora and try again.' };
  }
  const prepared = await prepareCastPlayback(payload, '', { airplay: true });
  if (!prepared.ok) return prepared;
  const mediaUrl = prepared.url;
  airplayTimeOffset = prepared.timeOffset;

  stopNativeAirplayProcess();
  const mainWindowBounds = mainWindow && !mainWindow.isDestroyed()
    ? mainWindow.getBounds()
    : null;
  const child = spawn(helperPath, [
    mediaUrl,
    safeString(payload.title, 300) || 'Nexora',
    String(prepared.receiverStartTime),
    String(mainWindowBounds ? mainWindowBounds.x + (mainWindowBounds.width / 2) : ''),
    String(mainWindowBounds ? mainWindowBounds.y + (mainWindowBounds.height / 2) : ''),
  ], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  nativeAirplayProcess = child;
  nativeAirplayStopping = false;
  airplayStatusSnapshot = {
    active: true,
    mode: 'native',
    state: 'launching',
    deviceName: 'Apple AirPlay picker',
  };
  broadcastAirplayStatus();

  let stdoutBuffer = '';
  child.stdout.on('data', (chunk) => {
    stdoutBuffer += chunk.toString();
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        handleNativeAirplayMessage(JSON.parse(line), child);
      } catch {
        writeCrashLog('native-airplay-invalid-message', line.slice(0, 1000));
      }
    }
  });
  child.stderr.on('data', (chunk) => {
    writeCrashLog('native-airplay-stderr', chunk.toString().slice(0, 2000));
  });
  child.on('error', (error) => {
    if (nativeAirplayProcess !== child) return;
    nativeAirplayProcess = null;
    airplayTimeOffset = 0;
    void castTranscodeManager?.stop();
    airplayStatusSnapshot = {
      active: false,
      mode: 'native',
      state: 'error',
      error: error.message || 'Could not launch the native AirPlay picker.',
    };
    broadcastAirplayStatus();
  });
  child.on('exit', (code, signal) => {
    if (nativeAirplayProcess !== child) return;
    nativeAirplayProcess = null;
    const wasStopping = nativeAirplayStopping;
    nativeAirplayStopping = false;
    airplayTimeOffset = 0;
    void castTranscodeManager?.stop();
    airplayStatusSnapshot = wasStopping || code === 0
      ? null
      : {
        active: false,
        mode: 'native',
        state: 'error',
        error: `Native AirPlay closed unexpectedly (${signal || code}).`,
      };
    broadcastAirplayStatus();
  });

  return { ok: true, status: airplayStatusSnapshot };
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
    if (activeAirplayDevice?.id === device.id) {
      activeAirplayDevice = null;
      activeAirplaySessionId = '';
      airplayStatusSnapshot = {
        active: false,
        state: 'disconnected',
        deviceId: device.id,
        deviceName: device.name,
        error: 'The AirPlay device disconnected from the network.',
      };
      broadcastAirplayStatus();
    }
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

function postAirplayRequest(device, {
  path: requestPath,
  body = '',
  contentType = '',
  sessionId = '',
} = {}) {
  if (!device?.host || !device?.port) return Promise.resolve({ ok: false, error: 'No AirPlay device selected.' });
  if (!requestPath) return Promise.resolve({ ok: false, error: 'No AirPlay command was provided.' });
  const resolvedSessionId = sessionId || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const requestOptions = {
    host: device.host,
    port: device.port,
    path: requestPath,
    method: 'POST',
    timeout: 8000,
    headers: {
      'Content-Length': Buffer.byteLength(body),
      'User-Agent': 'MediaControl/1.0',
      'X-Apple-Session-ID': resolvedSessionId,
      Connection: 'close',
    },
  };
  if (contentType) requestOptions.headers['Content-Type'] = contentType;

  return new Promise((resolve) => {
    const request = http.request(requestOptions, (response) => {
      response.resume();
      if (response.statusCode >= 200 && response.statusCode < 300) {
        resolve({ ok: true, deviceName: device.name, sessionId: resolvedSessionId });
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

function postAirplayPlay(device, url, sessionId = '') {
  const castUrl = resolveCastableUrl(url, device?.host);
  if (!castUrl) return Promise.resolve({ ok: false, error: 'This stream cannot be sent to AirPlay (no reachable network address found).' });
  return postAirplayRequest(device, {
    path: '/play',
    body: `Content-Location: ${castUrl}\r\nStart-Position: 0\r\n\r\n`,
    contentType: 'text/parameters',
    sessionId,
  });
}

function postAirplayControl(device, command, sessionId) {
  const paths = {
    stop: '/stop',
    pause: '/rate?value=0.000000',
    resume: '/rate?value=1.000000',
  };
  return postAirplayRequest(device, { path: paths[command], sessionId });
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

function ipv4ToInteger(address = '') {
  const parts = String(address).split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return parts.reduce((value, part) => ((value << 8) | part) >>> 0, 0);
}

function getLanAddress(targetHost = '') {
  const interfaces = os.networkInterfaces();
  const candidates = Object.entries(interfaces).flatMap(([name, entries]) => (
    (entries || [])
      .filter((iface) => iface.family === 'IPv4' && !iface.internal)
      .map((iface) => ({ ...iface, name }))
  ));
  const target = ipv4ToInteger(targetHost);
  if (target !== null) {
    const sameSubnet = candidates.find((iface) => {
      const address = ipv4ToInteger(iface.address);
      const netmask = ipv4ToInteger(iface.netmask);
      return address !== null && netmask !== null && (address & netmask) === (target & netmask);
    });
    if (sameSubnet) return sameSubnet.address;
  }
  const preferred = candidates.find((iface) => !/^(awdl|llw|utun|bridge|vmnet|vbox|docker)/i.test(iface.name));
  return preferred?.address || candidates[0]?.address || '';
}

function resolveCastableUrl(url, targetHost = '') {
  const safeUrl = safeHttpUrl(url);
  if (!safeUrl) return '';
  try {
    const parsed = new globalThis.URL(safeUrl);
    if (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') {
      const lanAddress = getLanAddress(targetHost);
      if (!lanAddress) return '';
      parsed.hostname = lanAddress;
      // Keep dynamic ports used by the dedicated FFmpeg cast server. The
      // regular proxy URL already carries proxyPort, so forcing every local
      // URL to that port breaks transcoded cast playlists.
      if (!parsed.port) parsed.port = String(proxyPort);
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

function getUrlExtension(url = '') {
  try {
    return new globalThis.URL(url).pathname.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || '';
  } catch {
    return '';
  }
}

function needsCastTranscode(payload = {}, { airplay = false } = {}) {
  const contentType = safeString(payload.contentType, 100).toLowerCase();
  const extension = getUrlExtension(payload.sourceUrl || payload.url);
  if (/matroska|x-msvideo|x-flv|video\/mp2t/.test(contentType)) return true;
  if (['mkv', 'avi', 'flv', 'ts', 'm2ts', 'mpegts'].includes(extension)) return true;
  if (airplay && (/dash|webm/.test(contentType) || ['mpd', 'webm'].includes(extension))) return true;
  return false;
}

async function prepareCastPlayback(payload = {}, targetHost = '', options = {}) {
  const playbackUrl = safeHttpUrl(payload.url);
  const sourceUrl = safeHttpUrl(payload.sourceUrl) || playbackUrl;
  if (!playbackUrl || !sourceUrl) return { ok: false, error: 'This stream does not have a valid cast URL.' };

  const requestedStartTime = safeNumber(payload.currentTime, 0, 0, 24 * 60 * 60);
  if (!needsCastTranscode(payload, options)) {
    const url = resolveCastableUrl(playbackUrl, targetHost);
    return url
      ? { ok: true, url, receiverStartTime: requestedStartTime, timeOffset: 0, transcoded: false }
      : { ok: false, error: 'This stream cannot be reached by the TV on the local network.' };
  }

  const result = await castTranscodeManager?.start({
    url: sourceUrl,
    headers: sanitizeHeaders(payload.headers),
    mediaType: safeString(payload.mediaType, 32) || 'unknown',
    startTime: requestedStartTime,
    audioTrack: safeNumber(payload.audioTrack, 0, 0, 64),
  });
  if (!result?.ok || !result.url) {
    return { ok: false, error: result?.error || 'Nexora could not prepare this stream for your TV.' };
  }
  const url = resolveCastableUrl(result.url, targetHost);
  if (!url) return { ok: false, error: 'The prepared stream is not reachable from the TV.' };
  return {
    ok: true,
    url,
    receiverStartTime: 0,
    timeOffset: Number(result.startTime || requestedStartTime) || 0,
    transcoded: true,
  };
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
const CUSTOMER_PORTAL_ENDPOINT_URL = process.env.NEXORA_CUSTOMER_PORTAL_ENDPOINT_URL
  || generatedRuntimeConfig.NEXORA_CUSTOMER_PORTAL_ENDPOINT_URL;
const LOVABLE_PLAN_IDS = {
  weekly: 'premium_weekly',
  monthly: 'premium_monthly',
  annual: 'premium_annual',
};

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

  const requestHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${accessToken}`,
  };

  let response;
  try {
    response = await fetch(CHECKOUT_ENDPOINT_URL, {
      method: 'POST',
      headers: requestHeaders,
      body: JSON.stringify({ planId }),
    });
  } catch {
    return { ok: false, error: 'Could not reach the payments server. Check your internet connection and try again.' };
  }

  const data = await response.json().catch(() => null);

  if (response.status === 401) {
    return { ok: false, error: 'Your session expired, please log in again.' };
  }
  if (response.status === 500) {
    return { ok: false, error: 'Something went wrong, try again.' };
  }
  if (!response.ok || !data?.url) {
    return { ok: false, error: data?.error || `Checkout endpoint returned ${response.status}.` };
  }

  if (!isAllowedStripeCheckoutUrl(data.url)) {
    return { ok: false, error: 'The checkout session could not be verified.' };
  }

  return { ok: true, url: data.url };
});

ipcMain.handle('nexora:stripe:open-customer-portal', async (_event, payload = {}) => {
  if (!CUSTOMER_PORTAL_ENDPOINT_URL) {
    return { ok: false, error: 'Subscription management is not configured on this build.' };
  }

  const accessToken = safeString(payload?.accessToken, 4096);
  if (!accessToken) return { ok: false, error: 'You must be signed in to manage your subscription.' };

  let response;
  try {
    response = await fetch(CUSTOMER_PORTAL_ENDPOINT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: '{}',
    });
  } catch {
    return { ok: false, error: 'Could not reach the subscription service. Check your internet connection and try again.' };
  }

  const data = await response.json().catch(() => null);
  if (response.status === 401) return { ok: false, error: 'Your session expired, please log in again.' };
  if (response.status === 404) return { ok: false, error: 'No active subscription is available to manage.' };
  if (!response.ok || !isAllowedStripePortalUrl(data?.url)) {
    return { ok: false, error: data?.error || 'The billing portal could not be opened.' };
  }

  try {
    await shell.openExternal(data.url);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Nexora could not open the billing portal.' };
  }
});

app.whenReady().then(async () => {
  if (e2eDiagnostics) console.error('E2E_APP_READY');
  catalogStore = new CatalogStore(path.join(app.getPath('userData'), 'catalog-store'));
  configureApplicationMenu();
  applyAppIcon();
  configureUpdaterEvents();

  // Chromium development builds on macOS can lose access to Keychain items
  // when their unsigned identity changes. Packaged builds and Windows use the
  // OS credential store by default; development migration can be enabled
  // explicitly when testing it with a stable local signing identity.
  const enableCredentialMigration = process.platform !== 'darwin'
    || app.isPackaged
    || process.env.NEXORA_ENABLE_DEV_CREDENTIAL_VAULT === 'true'
    || (e2eDiagnostics && typeof safeStorage?.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable());
  if (e2eDiagnostics) console.error(`E2E_SAFE_STORAGE_AVAILABLE=${typeof safeStorage?.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable()}`);
  credentialVault = new CredentialVault({
    secureStorage: safeStorage,
    databaseDirectory: getDatabaseDirectory(),
    enabled: enableCredentialMigration,
  });
  downloadKeyStore = new DownloadKeyStore({
    credentialVault,
    databaseDirectory: getDatabaseDirectory(),
  });
  historyStore = createCacheSliceStore({
    filePath: getHistoryPath(),
    key: 'history',
    credentialVault,
  });
  favoritesStore = createCacheSliceStore({
    filePath: getFavoritesPath(),
    key: 'favorites',
    credentialVault,
  });
  const orphanedAtomicWrites = await Promise.all([
    cleanupOrphanedAtomicWrites(getCachePath()),
    cleanupOrphanedAtomicWrites(getSettingsPath()),
    cleanupOrphanedAtomicWrites(getHistoryPath()),
    cleanupOrphanedAtomicWrites(getFavoritesPath()),
  ]);
  console.info('NEXORA_ATOMIC_TEMP_CLEANUP', {
    removed: orphanedAtomicWrites.reduce((sum, count) => sum + count, 0),
  });

  try {
    await purgeInsecureDownloads();
  } catch (error) {
    console.error('Nexora: insecure-download purge failed:', error.message);
  }
  try { await reconcileDownloadStates(); } catch (error) { console.error('Nexora: download reconciliation failed:', error.message); }
  try {
    const removedLegacyDownloadKeyArtifacts = await downloadKeyStore.removeLegacyArtifacts();
    if (removedLegacyDownloadKeyArtifacts > 0) {
      console.info('NEXORA_LEGACY_DOWNLOAD_KEY_CLEANUP', {
        removed: removedLegacyDownloadKeyArtifacts,
      });
    }
  } catch (error) {
    console.error('Nexora: legacy download-key cleanup failed:', error.message);
  }

  try {
    if (e2eDiagnostics) {
      console.info('NEXORA_E2E_PROXY_DISABLED');
    } else {
    // Bound to all interfaces (not just 127.0.0.1) so Chromecast devices on the
    // same local network can fetch proxied/local stream URLs directly.
    proxyServer = await startProxyServer({
      port: proxyPort,
      host: '0.0.0.0',
      quiet: true,
      allowedLocalRoot: getDownloadsRoot(),
      resolveLocalRequest: resolveLocalPlaybackGrant,
    });
    }
  } catch (error) {
    console.warn(`Nexora proxy did not start: ${error.message}`);
  }

  if (e2eDiagnostics) console.error('E2E_BEFORE_CREATE_WINDOW');
  await createWindow();
  if (e2eDiagnostics) console.error('E2E_WINDOW_CREATED');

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
  localPlaybackGrants.clear();
  void playbackManager?.stopMpv({ silent: true });
  void transcodeManager?.destroy();
  void castTranscodeManager?.destroy();
  stopNativeAirplayProcess();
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

function catalogIdentity(payload = {}) {
  const accountId = String(payload.accountId || '').trim();
  const profileId = String(payload.profileId || '').trim();
  const playlistId = String(payload.playlistId || '').trim();
  if (!accountId || !profileId || !playlistId) throw new Error('Catalog ownership is required.');
  return { accountId, profileId, playlistId };
}

ipcMain.handle('nexora:catalog:manifest', async (_event, payload) => catalogStore?.getManifest(catalogIdentity(payload)) || null);
ipcMain.handle('nexora:catalog:categories', async (_event, payload = {}) => {
  const identity = catalogIdentity(payload);
  return catalogStore?.getCategories(identity, payload.type) || [];
});
ipcMain.handle('nexora:catalog:refresh', async (event, payload = {}) => {
  const identity = catalogIdentity(payload);
  const c = payload.credentials || {};
  if (!c.serverUrl || !c.username || !c.password) throw new Error('Xtream connection is incomplete.');
  try {
    return await ingestXtreamCatalog({ root: path.join(app.getPath('userData'), 'catalog-store'), identity, credentials: c, onProgress: (progress) => event.sender.send('nexora:catalog:progress', progress) });
  } catch (error) {
    console.error('NEXORA_CATALOG_REFRESH_FAILED', {
      name: error?.name,
      message: error?.message,
      cause: error?.cause?.code || error?.cause?.message || '',
    });
    throw new Error('Could not refresh this provider. Check the connection and try again.');
  }
});
ipcMain.handle('nexora:catalog:items', async (_event, payload = {}) => {
  const identity = catalogIdentity(payload);
  const limit = Math.min(Math.max(Number(payload.limit) || 60, 1), MAX_LIMIT);
  return catalogStore?.getItems(identity, { type: payload.type, categoryId: payload.categoryId, filters: payload.filters, search: payload.search, offset: payload.offset, limit, sort: payload.sort, withMeta: payload.withMeta === true }) || (payload.withMeta ? { items: [], total: 0, offset: 0, limit: 0, hasMore: false } : []);
});
ipcMain.handle('nexora:catalog:item', async (_event, payload = {}) => catalogStore?.getItem(catalogIdentity(payload), payload.type, payload.itemId) || null);
ipcMain.handle('nexora:catalog:dispose', async (_event, payload) => { await catalogStore?.dispose(catalogIdentity(payload)); return { ok: true }; });

ipcMain.handle('nexora:cache:get-user-data', async () => {
  const cache = await readCache();
  const totalItems = (cache.playlists || []).reduce((count, playlist) => (
    count + (Array.isArray(playlist?.items) ? playlist.items.length : 0)
  ), 0);
  // A legacy cache of hundreds of thousands of records is derived provider
  // data, not user state. Never transfer or clone that graph into Chromium;
  // retain playlist/provider configuration and let the normal refresh path
  // rebuild it when the user requests a sync.
  const oversizedCatalog = totalItems >= 200000;
  const projectPlaylist = (playlist = {}) => ({
    ...playlist,
    items: oversizedCatalog ? [] : (Array.isArray(playlist.items)
      ? playlist.items.map((item) => compactPlaylistItem(item, playlist))
      : []),
    ...(oversizedCatalog ? { catalogNeedsRefresh: true } : {}),
  });
  return {
    ...cache,
    playlists: Array.isArray(cache.playlists) ? cache.playlists.map(projectPlaylist) : [],
    ...(oversizedCatalog ? { catalogNeedsRefresh: true } : {}),
  };
});

ipcMain.handle('nexora:cache:set', async (_event, nextCache) => {
  return enqueueCatalogWrite(async () => {
    const currentCache = await readCache();
    return writeCache({ ...currentCache, ...sanitizeCachePayload(nextCache) });
  });
});

ipcMain.handle('nexora:cache:set-playlists', async (_event, playlists) => {
  // Source refreshes replace only the catalog generation. Do not send the
  // fully compacted 200+ MB cache back across IPC: callers need completion,
  // not another renderer-owned catalog clone.
  const nextPlaylists = Array.isArray(playlists) ? playlists : [];
  return enqueueCatalogWrite(async () => {
    const currentCache = await readCache();
    await writeCache({ ...currentCache, playlists: nextPlaylists });
    return {
      ok: true,
      sourceCount: nextPlaylists.length,
      itemCount: nextPlaylists.reduce((total, playlist) => (
        total + (Array.isArray(playlist?.items) ? playlist.items.length : 0)
      ), 0),
    };
  });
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
  await atomicWrite(getSettingsPath(), JSON.stringify(nextSettings, null, 2));
  return nextSettings;
});

ipcMain.handle('nexora:cache:set-favorites', async (_event, favorites) => {
  // Watchlist edits are a small slice and must never clone/rewrite the full
  // production catalog. The sidecar is authoritative just like history.
  return favoritesStore?.write(Array.isArray(favorites) ? favorites : []) || [];
});

ipcMain.handle('nexora:cache:set-history', async (_event, history) => {
  // Playback updates every few seconds. Persist only this small protected
  // slice; reading and rewriting the 200+ MB catalog here caused overlapping
  // atomic writes, main-process memory pressure, and a reproducible SIGABRT.
  return historyStore?.write(Array.isArray(history) ? history : []) || [];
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

ipcMain.handle('nexora:playback:mpv:start', async (_event, payload = {}) => {
  return playbackManager?.startMpv(payload) || { ok: false, error: 'Playback manager unavailable.' };
});

ipcMain.handle('nexora:playback:mpv:stop', async () => {
  return playbackManager?.stopMpv() || { ok: true };
});

ipcMain.handle('nexora:playback:mpv:command', async (_event, command) => {
  return playbackManager?.command(command) || { ok: false, error: 'Playback manager unavailable.' };
});

ipcMain.handle('nexora:playback:transcode:start', async (_event, payload = {}) => {
  return transcodeManager?.start({
    url: safeHttpUrl(payload.url),
    headers: sanitizeHeaders(payload.headers),
    mediaType: safeString(payload.mediaType, 32),
    startTime: safeNumber(payload.startTime, 0, 0, 86400),
    audioTrack: safeNumber(payload.audioTrack, 0, 0, 64),
  }) || { ok: false, error: 'Transcode manager unavailable.' };
});

ipcMain.handle('nexora:playback:transcode:stop', async () => {
  return transcodeManager?.stop() || { ok: true };
});

ipcMain.handle('nexora:playback:transcode:benchmark-last', async (_event, profileNames = []) => {
  if (app.isPackaged || process.env.NEXORA_TRANSCODE_BENCHMARK !== 'true') {
    return { ok: false, error: 'Transcode benchmarking is disabled.' };
  }
  const safeProfiles = Array.isArray(profileNames)
    ? profileNames.map((name) => safeString(name, 48)).filter(Boolean)
    : [];
  return transcodeManager?.benchmarkLastSource(safeProfiles)
    || { ok: false, error: 'Transcode manager unavailable.' };
});

ipcMain.handle('nexora:playback:transcode:start-last-profile', async (_event, profileName = '') => {
  if (app.isPackaged || process.env.NEXORA_TRANSCODE_BENCHMARK !== 'true') {
    return { ok: false, error: 'Transcode benchmarking is disabled.' };
  }
  return transcodeManager?.startLastSourceProfile(safeString(profileName, 48))
    || { ok: false, error: 'Transcode manager unavailable.' };
});

ipcMain.handle('nexora:dev-premium-bypass:set', async (_event, enabled) => {
  devPremiumBypassEnabled = !app.isPackaged && Boolean(enabled);
  return devPremiumBypassEnabled;
});

ipcMain.handle('nexora:fetch-url', async (_event, url, options = {}) => fetchProviderUrl(safeHttpUrl(url), sanitizeFetchOptions(options)));

ipcMain.handle('nexora:download-media', async (event, payload) => downloadMedia(event, sanitizeDownloadPayload(payload)));
ipcMain.handle('nexora:download-retry', async (event, downloadId, ownerId, generation = 0, profileId = '') => (
  retryDownload(event, downloadId, ownerId, generation, profileId)
));

ipcMain.handle('nexora:download-cancel', async (_event, mediaId, generation) => {
  const entry = activeDownloads.get(mediaId) || [...activeDownloads.values()].find((item) => item.mediaId === mediaId);
  if (generation != null && entry && Number(entry.generation) !== Number(generation)) return false;
  if (!entry) return false;
  entry.cancelled = true;
  return true;
});
ipcMain.handle('nexora:download-pause', async (_event, mediaId, generation) => {
  const entry = activeDownloads.get(mediaId) || [...activeDownloads.values()].find((item) => item.mediaId === mediaId);
  if (generation != null && entry && Number(entry.generation) !== Number(generation)) return false;
  if (!entry) return false;
  entry.paused = true;
  entry.cancelled = true;
  return true;
});

ipcMain.handle('nexora:downloads:storage', async () => getStorageInfo());
ipcMain.handle('nexora:downloads:estimate', async (_event, payload = {}) => ({
  contentBytes: await probeDownloadSize(payload.url, payload.headers || {}),
  ...(await getStorageInfo()),
}));

ipcMain.handle('nexora:downloads:inspect', async (_event, downloadIds = []) => {
  const cache = await readCache();
  const records = Array.isArray(cache.downloads) ? cache.downloads : [];
  return (Array.isArray(downloadIds) ? downloadIds : []).slice(0, 500).map((downloadId) => {
    const safeDownloadId = safeString(downloadId, 240);
    const record = records.find((download) => download.id === safeDownloadId);
    const resolvedPath = resolveStoredDownloadPath(record);
    if (!resolvedPath) return { id: safeDownloadId, exists: false, managed: false };
    try {
      const stats = statSync(resolvedPath);
      return {
        id: safeDownloadId,
        exists: stats.isFile() && downloadEncryption.isEncryptedSync(resolvedPath),
        managed: true,
      };
    } catch {
      return { id: safeDownloadId, exists: false, managed: true };
    }
  });
});

// One-shot: returns the pending "downloads removed due to a security
// update" notice (if any) and clears it, so it's only ever shown once.
ipcMain.handle('nexora:downloads:purge-notice', async () => {
  const notice = pendingDownloadPurgeNotice;
  pendingDownloadPurgeNotice = null;
  return notice;
});

ipcMain.handle('nexora:cast:get-devices', async () => {
  getCastClient();
  return Array.from(castDevicesByName.values()).map((device) => ({
    id: device.name,
    name: device.friendlyName || device.name,
    host: device.host,
  }));
});

ipcMain.handle('nexora:cast:get-status', async () => castStatusSnapshot);

ipcMain.handle('nexora:cast:scan', async () => {
  getCastClient().update();
  return true;
});

ipcMain.handle('nexora:cast:play', async (_event, payload = {}) => {
  const deviceId = safeString(payload.deviceId, 512);
  const title = safeString(payload.title, 300);
  const poster = safeHttpUrl(payload.poster);
  // chromecast-api guesses contentType from the URL's file extension when
  // this is omitted, but our stream URL is always .../proxy?url=<encoded>,
  // so the real extension is hidden inside the query string and that guess
  // always misses (silently defaulting to video/mp4). The renderer already
  // knows the real stream kind, so it sends it explicitly here.
  const contentType = safeString(payload.contentType, 100) || 'application/vnd.apple.mpegurl';

  if (!deviceId) return { ok: false, error: 'No Chromecast device selected.' };

  const client = getCastClient();
  const device = client.devices.find((candidate) => candidate.name === deviceId) || castDevicesByName.get(deviceId);
  if (!device) return { ok: false, error: 'That Chromecast device is no longer available. Try scanning again.' };
  const prepared = await prepareCastPlayback(payload, device.host);
  if (!prepared.ok) return prepared;
  const castUrl = prepared.url;
  castTimeOffset = prepared.timeOffset;
  const castContentType = prepared.transcoded ? 'application/vnd.apple.mpegurl' : contentType;

  const media = poster
    ? { url: castUrl, contentType: castContentType, cover: { title, url: poster } }
    : { url: castUrl, contentType: castContentType };

  return new Promise((resolve) => {
    device.play(media, { startTime: prepared.receiverStartTime }, (error) => {
      if (error) {
        castTimeOffset = 0;
        void castTranscodeManager?.stop();
        resolve({ ok: false, error: error.message || 'Failed to start casting.' });
        return;
      }
      activeCastDevice = device;
      activeCastDeviceName = device.friendlyName || device.name;
      castStatusSnapshot = {
        active: true,
        state: 'playing',
        currentTime: safeNumber(payload.currentTime, 0, 0, 24 * 60 * 60),
        duration: safeNumber(payload.duration, 0, 0, 24 * 60 * 60),
        volume: safeNumber(payload.volume, 1, 0, 1),
        muted: Boolean(payload.muted),
        deviceId: device.name,
        deviceName: activeCastDeviceName,
      };
      broadcastCastStatus();
      device.removeAllListeners('status');
      device.on('status', (status) => {
        const isIdle = String(status?.playerState || '').toUpperCase() === 'IDLE';
        const remoteCurrentTime = safeNumber(status?.currentTime, 0, 0, 24 * 60 * 60);
        castStatusSnapshot = isIdle
          ? null
          : {
            active: true,
            deviceId: device.name,
            deviceName: activeCastDeviceName,
            ...status,
            state: String(status?.playerState || '').toLowerCase() || castStatusSnapshot?.state || 'playing',
            currentTime: castTimeOffset + remoteCurrentTime,
            duration: safeNumber(status?.media?.duration, castStatusSnapshot?.duration || 0, 0, 24 * 60 * 60),
            volume: safeNumber(status?.volume?.level, castStatusSnapshot?.volume ?? 1, 0, 1),
            muted: status?.volume?.muted ?? castStatusSnapshot?.muted ?? false,
          };
        if (isIdle) {
          activeCastDevice = null;
          activeCastDeviceName = '';
          castTimeOffset = 0;
          void castTranscodeManager?.stop();
        }
        broadcastCastStatus();
      });
      resolve({ ok: true, status: castStatusSnapshot });
    });
  });
});

ipcMain.handle('nexora:cast:stop', async () => {
  if (!activeCastDevice) {
    castTimeOffset = 0;
    castStatusSnapshot = null;
    void castTranscodeManager?.stop();
    broadcastCastStatus();
    return { ok: true };
  }
  return new Promise((resolve) => {
    activeCastDevice.stop((error) => {
      if (error) {
        resolve({ ok: false, error: error.message || 'Failed to stop casting.' });
        return;
      }
      activeCastDevice = null;
      activeCastDeviceName = '';
      castTimeOffset = 0;
      castStatusSnapshot = null;
      void castTranscodeManager?.stop();
      broadcastCastStatus();
      resolve({ ok: true });
    });
  });
});

ipcMain.handle('nexora:cast:pause', async () => {
  if (!activeCastDevice) return { ok: false, error: 'No active Chromecast session.' };
  return new Promise((resolve) => activeCastDevice.pause((error) => {
    if (error) {
      resolve({ ok: false, error: error.message || 'Failed to pause casting.' });
      return;
    }
    castStatusSnapshot = { ...castStatusSnapshot, active: true, state: 'paused' };
    broadcastCastStatus();
    resolve({ ok: true, status: castStatusSnapshot });
  }));
});

ipcMain.handle('nexora:cast:resume', async () => {
  if (!activeCastDevice) return { ok: false, error: 'No active Chromecast session.' };
  return new Promise((resolve) => activeCastDevice.resume((error) => {
    if (error) {
      resolve({ ok: false, error: error.message || 'Failed to resume casting.' });
      return;
    }
    castStatusSnapshot = { ...castStatusSnapshot, active: true, state: 'playing' };
    broadcastCastStatus();
    resolve({ ok: true, status: castStatusSnapshot });
  }));
});

ipcMain.handle('nexora:cast:seek', async (_event, seconds) => {
  if (!activeCastDevice) return { ok: false, error: 'No active Chromecast session.' };
  const logicalTime = safeNumber(seconds, 0, 0, 24 * 60 * 60);
  const receiverTime = Math.max(0, logicalTime - castTimeOffset);
  return new Promise((resolve) => activeCastDevice.seekTo(receiverTime, (error) => {
    if (error) return resolve({ ok: false, error: error.message || 'Failed to seek while casting.' });
    castStatusSnapshot = { ...castStatusSnapshot, active: true, currentTime: logicalTime };
    broadcastCastStatus();
    resolve({ ok: true, status: castStatusSnapshot });
  }));
});

ipcMain.handle('nexora:cast:skip', async (_event, seconds) => {
  const currentTime = safeNumber(castStatusSnapshot?.currentTime, 0, 0, 24 * 60 * 60);
  const delta = safeNumber(seconds, 0, -3600, 3600);
  if (!activeCastDevice) return { ok: false, error: 'No active Chromecast session.' };
  const logicalTime = Math.max(0, currentTime + delta);
  const receiverTime = Math.max(0, logicalTime - castTimeOffset);
  return new Promise((resolve) => activeCastDevice.seekTo(receiverTime, (error) => {
    if (error) return resolve({ ok: false, error: error.message || 'Failed to skip while casting.' });
    castStatusSnapshot = { ...castStatusSnapshot, active: true, currentTime: logicalTime };
    broadcastCastStatus();
    resolve({ ok: true, status: castStatusSnapshot });
  }));
});

ipcMain.handle('nexora:cast:volume', async (_event, volume) => {
  if (!activeCastDevice) return { ok: false, error: 'No active Chromecast session.' };
  const level = safeNumber(volume, 1, 0, 1);
  return new Promise((resolve) => activeCastDevice.setVolume(level, (error) => {
    if (error) return resolve({ ok: false, error: error.message || 'Failed to change cast volume.' });
    castStatusSnapshot = { ...castStatusSnapshot, active: true, volume: level, muted: level === 0 };
    broadcastCastStatus();
    resolve({ ok: true, status: castStatusSnapshot });
  }));
});

ipcMain.handle('nexora:cast:muted', async (_event, muted) => {
  if (!activeCastDevice) return { ok: false, error: 'No active Chromecast session.' };
  const nextMuted = Boolean(muted);
  return new Promise((resolve) => activeCastDevice.setMuted(nextMuted, (error) => {
    if (error) return resolve({ ok: false, error: error.message || 'Failed to mute the cast session.' });
    castStatusSnapshot = { ...castStatusSnapshot, active: true, muted: nextMuted };
    broadcastCastStatus();
    resolve({ ok: true, status: castStatusSnapshot });
  }));
});

ipcMain.handle('nexora:airplay:get-devices', async () => scanAirplayDevices());

ipcMain.handle('nexora:airplay:get-status', async () => airplayStatusSnapshot);

ipcMain.handle('nexora:airplay:scan', async () => {
  scanAirplayDevices();
  return true;
});

ipcMain.handle('nexora:airplay:play', async (_event, payload = {}) => {
  const deviceId = safeString(payload.deviceId, 512);
  const device = airplayDevicesById.get(deviceId);
  if (!device) return { ok: false, error: 'That AirPlay device is no longer available. Try scanning again.' };
  const prepared = await prepareCastPlayback(payload, device.host, { airplay: true });
  if (!prepared.ok) return prepared;
  airplayTimeOffset = prepared.timeOffset;
  const result = await postAirplayPlay(device, prepared.url);
  if (!result.ok) return result;
  activeAirplayDevice = device;
  activeAirplaySessionId = result.sessionId;
  airplayStatusSnapshot = {
    active: true,
    state: 'playing',
    deviceId: device.id,
    deviceName: device.name,
  };
  broadcastAirplayStatus();
  return { ok: true, status: airplayStatusSnapshot };
});

ipcMain.handle('nexora:airplay:native:open', async (_event, payload = {}) => startNativeAirplay(payload));

ipcMain.handle('nexora:airplay:stop', async () => {
  if (nativeAirplayProcess) {
    stopNativeAirplayProcess();
    airplayStatusSnapshot = null;
    airplayTimeOffset = 0;
    void castTranscodeManager?.stop();
    broadcastAirplayStatus();
    return { ok: true };
  }
  if (!activeAirplayDevice) {
    airplayTimeOffset = 0;
    airplayStatusSnapshot = null;
    void castTranscodeManager?.stop();
    broadcastAirplayStatus();
    return { ok: true };
  }
  const result = await postAirplayControl(activeAirplayDevice, 'stop', activeAirplaySessionId);
  if (!result.ok) return result;
  activeAirplayDevice = null;
  activeAirplaySessionId = '';
  airplayTimeOffset = 0;
  airplayStatusSnapshot = null;
  void castTranscodeManager?.stop();
  broadcastAirplayStatus();
  return { ok: true };
});

ipcMain.handle('nexora:airplay:pause', async () => {
  if (nativeAirplayProcess) {
    if (!sendNativeAirplayCommand('pause')) return { ok: false, error: 'Native AirPlay is not responding.' };
    airplayStatusSnapshot = { ...airplayStatusSnapshot, active: true, state: 'paused' };
    broadcastAirplayStatus();
    return { ok: true, status: airplayStatusSnapshot };
  }
  if (!activeAirplayDevice) return { ok: false, error: 'No active AirPlay session.' };
  const result = await postAirplayControl(activeAirplayDevice, 'pause', activeAirplaySessionId);
  if (!result.ok) return result;
  airplayStatusSnapshot = { ...airplayStatusSnapshot, active: true, state: 'paused' };
  broadcastAirplayStatus();
  return { ok: true, status: airplayStatusSnapshot };
});

ipcMain.handle('nexora:airplay:resume', async () => {
  if (nativeAirplayProcess) {
    if (!sendNativeAirplayCommand('resume')) return { ok: false, error: 'Native AirPlay is not responding.' };
    airplayStatusSnapshot = { ...airplayStatusSnapshot, active: true, state: 'playing' };
    broadcastAirplayStatus();
    return { ok: true, status: airplayStatusSnapshot };
  }
  if (!activeAirplayDevice) return { ok: false, error: 'No active AirPlay session.' };
  const result = await postAirplayControl(activeAirplayDevice, 'resume', activeAirplaySessionId);
  if (!result.ok) return result;
  airplayStatusSnapshot = { ...airplayStatusSnapshot, active: true, state: 'playing' };
  broadcastAirplayStatus();
  return { ok: true, status: airplayStatusSnapshot };
});

ipcMain.handle('nexora:airplay:seek', async (_event, seconds) => {
  if (!nativeAirplayProcess) return { ok: false, error: 'No active native AirPlay session.' };
  const position = safeNumber(seconds, 0, 0, 24 * 60 * 60);
  const receiverPosition = Math.max(0, position - airplayTimeOffset);
  if (!sendNativeAirplayCommand(`seek:${receiverPosition}`)) return { ok: false, error: 'Native AirPlay is not responding.' };
  airplayStatusSnapshot = { ...airplayStatusSnapshot, currentTime: position };
  broadcastAirplayStatus();
  return { ok: true, status: airplayStatusSnapshot };
});

ipcMain.handle('nexora:airplay:skip', async (_event, seconds) => {
  if (!nativeAirplayProcess) return { ok: false, error: 'No active native AirPlay session.' };
  const delta = safeNumber(seconds, 0, -3600, 3600);
  if (!sendNativeAirplayCommand(`skip:${delta}`)) return { ok: false, error: 'Native AirPlay is not responding.' };
  return { ok: true };
});

ipcMain.handle('nexora:airplay:volume', async (_event, volume) => {
  if (!nativeAirplayProcess) return { ok: false, error: 'No active native AirPlay session.' };
  const level = safeNumber(volume, 1, 0, 1);
  if (!sendNativeAirplayCommand(`volume:${level}`)) return { ok: false, error: 'Native AirPlay is not responding.' };
  return { ok: true };
});

ipcMain.handle('nexora:airplay:muted', async (_event, muted) => {
  if (!nativeAirplayProcess) return { ok: false, error: 'No active native AirPlay session.' };
  if (!sendNativeAirplayCommand(`muted:${Boolean(muted)}`)) return { ok: false, error: 'Native AirPlay is not responding.' };
  return { ok: true };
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
  const requestedPath = safeString(filePath, 4096);
  const safePath = requestedPath && path.isAbsolute(requestedPath)
    ? requestedPath
    : path.resolve(getDownloadsRoot(), requestedPath || '.');
  if (safePath) shell.showItemInFolder(safePath);
  return { ok: Boolean(safePath) };
});

ipcMain.handle('nexora:delete-download-file', async (_event, downloadId, accountId, profileId) => {
  const cache = await readCache();
  const safeId = safeString(downloadId, 240);
  const safeAccountId = safeString(accountId, 240);
  const safeProfileId = safeString(profileId, 240);
  const record = (cache.downloads || []).find((download) => download.id === safeId
    && (!(download.accountId || download.ownerId) || (download.accountId || download.ownerId) === safeAccountId)
    && download.profileId === safeProfileId);
  if (!record) return { ok: false, error: 'That download is unavailable for the current profile.' };
  // Legacy cache records were already isolated by the account-scoped cache,
  // but older versions did not persist accountId in each record. The IPC
  // scope is trusted only after the record match above and is used to validate
  // the legacy path without accepting a renderer-supplied filesystem path.
  const targetPath = managedDownloadItemDirectory({ ...record, accountId: record.accountId || safeAccountId });
  if (!targetPath) return { ok: false, error: 'This download could not be removed because its local storage record is invalid.' };
  try {
    const active = [...activeDownloads.values()].find((entry) => entry.downloadId === safeId);
    if (active) active.cancelled = true;
    const deadline = Date.now() + 5000;
    while ([...activeDownloads.values()].some((entry) => entry.downloadId === safeId) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (shell.trashItem) {
      if (existsSync(targetPath)) await shell.trashItem(targetPath);
    } else if (existsSync(targetPath)) {
      const stats = statSync(targetPath);
      if (stats.isDirectory()) {
        await fs.rm(targetPath, { recursive: true, force: true });
      } else {
        unlinkSync(targetPath);
      }
    }
    await downloadKeyStore?.remove(record.id).catch(() => {});
    await writeCache({ ...cache, downloads: (cache.downloads || []).filter((download) => download.id !== safeId) });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('nexora:delete-all-downloads', async (_event, accountId, profileId) => {
  const safeAccountId = safeString(accountId, 240);
  const safeProfileId = safeString(profileId, 240);
  if (!safeAccountId || !safeProfileId) return { ok: false, error: 'An active account and profile are required.' };
  for (const entry of activeDownloads.values()) {
    if (entry.accountId === safeAccountId && entry.profileId === safeProfileId) entry.cancelled = true;
  }
  const cache = await readCache();
  const downloads = Array.isArray(cache.downloads) ? cache.downloads : [];
  const owned = downloads.filter((record) => (record.accountId || record.ownerId) === safeAccountId && record.profileId === safeProfileId);
  for (const record of owned) {
    const targetPath = managedDownloadItemDirectory(record);
    if (targetPath) await fs.rm(targetPath, { recursive: true, force: true }).catch(() => {});
    await downloadKeyStore?.remove(record.id).catch(() => {});
  }
  await writeCache({ ...cache, downloads: downloads.filter((record) => !owned.includes(record)) });
  return { ok: true };
});

ipcMain.handle('nexora:updates:state', async () => updateState);

function hasPackagedUpdateManifest() {
  return app.isPackaged && existsSync(path.join(process.resourcesPath, 'app-update.yml'));
}

function publishUpdaterUnavailable() {
  return publishUpdateStatus({
    status: 'disabled',
    message: 'Updates are not configured for this package.',
  });
}

function getSafeUpdaterFailureMessage(stageLabel, error) {
  const detail = String(error?.message || '').toLowerCase();
  if (/code signature|codesign|did not pass validation/.test(detail)) {
    return "Update downloaded, but couldn't install automatically. Please download the latest version manually.";
  }
  if (/404|not found|enotfound|enetwork|econn|timeout|network|latest-[a-z]+\\.yml/.test(detail)) {
    return `${stageLabel}. The update service is unavailable right now.`;
  }
  return `${stageLabel}. Please try again later.`;
}

async function fetchGithubReleases() {
  if (!GITHUB_RELEASE_OWNER || !GITHUB_RELEASE_REPO) {
    const error = new Error('Nexora GitHub release repository is not configured.');
    error.code = 'GITHUB_REPOSITORY_MISSING';
    throw error;
  }

  const controller = new globalThis.AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  const endpoint = `https://api.github.com/repos/${encodeURIComponent(GITHUB_RELEASE_OWNER)}/${encodeURIComponent(GITHUB_RELEASE_REPO)}/releases?per_page=30`;
  try {
    const response = await fetch(endpoint, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Nexora/${app.getVersion()}`,
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      const error = new Error(`GitHub release lookup returned ${response.status}.`);
      error.status = response.status;
      throw error;
    }
    const releases = await response.json();
    return Array.isArray(releases) ? releases : [];
  } finally {
    clearTimeout(timeout);
  }
}

function getGithubCheckFailureMessage(error) {
  if (error?.code === 'GITHUB_REPOSITORY_MISSING') {
    return 'Nexora update checking is not configured for this build.';
  }
  return 'Unable to check for updates right now. Please try again later.';
}

ipcMain.handle('nexora:updates:check', async () => {
  if (githubUpdateCheckPromise) return githubUpdateCheckPromise;
  githubUpdateCheckPromise = (async () => {
    latestGithubUpdate = null;
    publishUpdateStatus({
      status: 'checking',
      message: `Checking GitHub for Nexora updates...`,
    });
    try {
      const releases = await fetchGithubReleases();
      const result = selectLatestGithubRelease(releases, {
        currentVersion: app.getVersion(),
        platform: process.platform,
        architecture: process.arch,
        owner: GITHUB_RELEASE_OWNER,
        repo: GITHUB_RELEASE_REPO,
      });
      if (result.status === 'available') latestGithubUpdate = result;
      return publishUpdateStatus(result);
    } catch (error) {
      latestGithubUpdate = null;
      return publishUpdateStatus({
        status: 'error',
        message: getGithubCheckFailureMessage(error),
      });
    }
  })().finally(() => {
    githubUpdateCheckPromise = null;
  });
  return githubUpdateCheckPromise;
});

ipcMain.handle('nexora:updates:open-download', async () => {
  const update = latestGithubUpdate;
  const url = update?.downloadUrl || update?.releaseUrl || '';
  if (!update || !isApprovedGithubUrl(url, {
    owner: GITHUB_RELEASE_OWNER,
    repo: GITHUB_RELEASE_REPO,
  })) {
    return { ok: false, error: 'No verified Nexora download is available.' };
  }

  try {
    await shell.openExternal(url);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Nexora could not open the download page.' };
  }
});

ipcMain.handle('nexora:updates:download', async () => {
  if (!app.isPackaged) {
    return publishUpdateStatus({
      status: 'disabled',
      message: 'App updates are available after Nexora is packaged and published.',
    });
  }
  if (!hasPackagedUpdateManifest()) return publishUpdaterUnavailable();

  try {
    publishUpdateStatus({ status: 'downloading', progress: 0, message: 'Downloading update...' });
    await autoUpdater.downloadUpdate();
    return updateState;
  } catch (error) {
    return publishUpdateStatus({
      status: 'error',
      message: getSafeUpdaterFailureMessage('Update download failed', error),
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

  currentUpdateStage = 'installing';
  console.log('Nexora: starting update install (quitAndInstall)...');
  try {
    autoUpdater.quitAndInstall(false, true);
  } catch (error) {
    console.error('Nexora update install threw synchronously:', error && error.stack || error);
    return publishUpdateStatus({
      status: 'error',
      message: `Update install failed: ${error.message}`,
    });
  }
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

ipcMain.handle('nexora:local-playback-url', async (_event, downloadId, ownerId) => {
  const safeDownloadId = safeString(downloadId, 240);
  const safeOwnerId = safeString(ownerId, 240);
  if (!safeDownloadId || !safeOwnerId) return '';
  const cache = await readCache();
  const record = (cache.downloads || []).find((download) => download.id === safeDownloadId);
  const resolvedPath = resolveStoredDownloadPath(record);
  if (!resolvedPath || !existsSync(resolvedPath) || !statSync(resolvedPath).isFile()) return '';

  let encryptionKey;
  try {
    encryptionKey = await downloadKeyStore.get(safeDownloadId, safeOwnerId);
  } catch (error) {
    if (!(error instanceof DownloadKeyStoreError) || error.code !== 'NEXORA_DOWNLOAD_ACCOUNT_MISMATCH') {
      console.error('Nexora: protected download could not be opened:', error?.code || 'unknown');
    }
    return '';
  }
  if (!encryptionKey || !downloadEncryption.isEncryptedSync(resolvedPath)) return '';
  const header = await downloadEncryption.readHeader(resolvedPath).catch(() => null);
  if (!header) return '';

  const token = createLocalPlaybackGrant(
    safeDownloadId,
    safeOwnerId,
    resolvedPath,
    encryptionKey,
    record?.contentType || '',
  );
  const entry = path.basename(resolvedPath);
  const kind = entry === 'manifest.nexora' ? 'manifest' : 'media';
  return `http://127.0.0.1:${proxyPort}/local?token=${encodeURIComponent(token)}&entry=${encodeURIComponent(entry)}&kind=${kind}`;
});

ipcMain.handle('nexora:app-info', async () => ({
  name: app.getName(),
  version: app.getVersion(),
  platform: process.platform,
  proxyPort,
}));

ipcMain.handle('nexora:relaunch-app', async () => {
  if (relaunchRequested) return { ok: true };
  relaunchRequested = true;
  app.relaunch();
  // Use the normal quit lifecycle so playback, transcode, proxy and native
  // helper cleanup registered in before-quit still runs before relaunch.
  process.nextTick(() => app.quit());
  return { ok: true };
});
