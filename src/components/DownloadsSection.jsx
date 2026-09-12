import { motion } from 'framer-motion';
import { AlertTriangle, Download, Film, FolderOpen, HardDrive, Pause, Play, RefreshCw, Trash2, Tv, X } from 'lucide-react';
import { memo, useEffect, useMemo, useState } from 'react';
import { getCachedAssetUrl, isAssetUrlFailed, markAssetUrlFailed, proxifyAssetUrl } from '../services/proxyClient.js';
import { isDevPremiumBypassEnabled } from '../services/isDevPremiumBypass.js';
import { hasActiveNexoraPlusPackage } from '../services/userDataService.js';
import { scheduleDownload } from '../services/downloadManager.js';
import { formatDownloadBytes, formatDownloadEta, formatDownloadSpeed, formatDownloadTransfer, getOfflineStorageBytes, resolveDownloadProgress } from '../services/downloadProgressModel.js';

const INITIAL_VISIBLE_COUNT = 80;
const VISIBLE_BATCH_SIZE = 50;
const COMPLETE_STATUSES = new Set(['downloaded', 'completed']);
const ACTIVE_STATUSES = new Set(['downloading', 'resuming']);

function formatDuration(download) {
  const seconds = Number(download?.durationSeconds || download?.duration || download?.metadata?.durationSeconds || 0);
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return `${minutes}m`;
  return `${hours}h${remainder ? ` ${remainder}m` : ''}`;
}

function getDownloadTitle(download) {
  if (download?.type === 'episode') {
    return download.title || `${download.seriesTitle || 'Series'} S${String(download.seasonNumber || 1).padStart(2, '0')}E${String(download.episodeNumber || 1).padStart(2, '0')}`;
  }
  return download?.cleanTitle || download?.title || 'Downloaded movie';
}

function getDownloadMetadata(download) {
  const values = [];
  if (download?.type === 'episode') {
    const season = Number(download.seasonNumber || 0);
    const episode = Number(download.episodeNumber || 0);
    if (season || episode) values.push(`S${season || 1} E${episode || 1}`);
  } else {
    values.push('Movie');
  }
  if (download?.language) values.push(download.language);
  else if (download?.version) values.push(download.version);
  const duration = formatDuration(download);
  const fileSize = Number(download?.fileSize || 0) > 0 ? formatDownloadBytes(download.fileSize) : '';
  if (duration) values.push(duration);
  if (fileSize) values.push(fileSize);
  return values.join(' · ');
}

function getStatus(download, fileState) {
  const status = String(download?.status || 'downloaded').toLowerCase();
  if (COMPLETE_STATUSES.has(status) && fileState?.managed && !fileState.exists) {
    return { id: 'missing', label: 'Missing file', tone: 'warning' };
  }
  if (status === 'failed') return { id: 'failed', label: 'Failed', tone: 'danger' };
  if (status === 'resuming') return { id: 'resuming', label: 'Resuming', tone: 'active' };
  if (status === 'paused') return { id: 'paused', label: 'Paused', tone: 'warning' };
  if (status === 'downloading') return { id: 'downloading', label: 'Downloading', tone: 'active' };
  if (COMPLETE_STATUSES.has(status)) return { id: 'completed', label: 'Completed', tone: 'complete' };
  return { id: status || 'unavailable', label: 'Unavailable', tone: 'warning' };
}

async function localPlaybackUrl(downloadId = '', ownerId = '') {
  const safeDownloadId = String(downloadId || '').trim();
  const safeOwnerId = String(ownerId || '').trim();
  if (!safeDownloadId || !safeOwnerId || !window.nexora?.getLocalPlaybackUrl) return '';
  return (await window.nexora.getLocalPlaybackUrl(safeDownloadId, safeOwnerId)) || '';
}

async function downloadToMedia(download, ownerId) {
  const isEpisode = download.type === 'episode';
  return {
    id: download.id,
    stableItemId: download.mediaId || download.id,
    type: isEpisode ? 'series' : 'movie',
    title: getDownloadTitle(download),
    seriesTitle: download.seriesTitle || '',
    seasonNumber: download.seasonNumber || null,
    episodeNumber: download.episodeNumber || null,
    episodeTitle: isEpisode ? download.title || '' : '',
    subtitle: 'Downloaded',
    category: 'Offline',
    streamUrl: await localPlaybackUrl(download.id, ownerId),
    logoUrl: download.poster || '',
    coverUrl: download.poster || '',
    posterUrl: download.poster || '',
    languageName: download.language || '',
    languageCode: download.version || '',
    metadata: {
      offline: true,
      downloadId: download.id,
      languageName: download.language || '',
      languageCode: download.version || '',
    },
  };
}

const DownloadArtwork = memo(function DownloadArtwork({ download }) {
  const artworkUrl = String(download?.poster || '').trim();
  const [src, setSrc] = useState(() => (isAssetUrlFailed(artworkUrl) ? '' : getCachedAssetUrl(artworkUrl)));
  const FallbackIcon = download?.type === 'episode' ? Tv : Film;

  useEffect(() => {
    let cancelled = false;
    if (!artworkUrl || isAssetUrlFailed(artworkUrl)) {
      setSrc('');
      return () => { cancelled = true; };
    }
    setSrc(getCachedAssetUrl(artworkUrl));
    proxifyAssetUrl(artworkUrl)
      .then((nextUrl) => { if (!cancelled) setSrc(nextUrl || artworkUrl); })
      .catch(() => { if (!cancelled) setSrc(artworkUrl); });
    return () => { cancelled = true; };
  }, [artworkUrl]);

  if (!src) return <span className="downloads-artwork-fallback"><FallbackIcon size={24} /></span>;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => {
        markAssetUrlFailed(artworkUrl);
        setSrc('');
      }}
    />
  );
});

const DownloadRow = memo(function DownloadRow({ download, fileState, editMode, onPlay, onRetry, onCancel, onPause, onRemove, onReveal }) {
  const title = getDownloadTitle(download);
  const status = getStatus(download, fileState);
  const progress = resolveDownloadProgress(download);
  const isActive = ACTIVE_STATUSES.has(status.id);
  const isTransferVisible = isActive || status.id === 'paused';
  const canPlay = status.id === 'completed';
  const canRetry = status.id === 'failed' && Boolean(window.nexora?.retryDownload);
  const transferText = isTransferVisible ? formatDownloadTransfer(download, formatDownloadBytes) : '';
  const speed = Number(download?.speedBytesPerSecond || download?.downloadSpeedBytesPerSecond);
  const isPaused = status.id === 'paused';
  const speedText = isTransferVisible && !isPaused ? formatDownloadSpeed(speed) : '';
  const etaText = isTransferVisible && !isPaused ? formatDownloadEta(download?.etaSeconds) : '';
  const stalledText = isActive && download?.transferState === 'stalled' ? 'Waiting for data…' : '';

  return (
    <article className={`downloads-row is-${status.tone}`}>
      <span className="downloads-artwork"><DownloadArtwork download={download} /></span>

      <div className="downloads-row-copy">
        <strong>{title}</strong>
        <span>{getDownloadMetadata(download) || (download.type === 'episode' ? 'Episode' : 'Offline download')}</span>
        {status.id === 'failed' && download.error ? <small className="downloads-error-detail" title={download.error}>{download.error}</small> : null}
        {transferText || speedText || etaText || stalledText ? <small className="downloads-transfer-meta">{[transferText, speedText, etaText, stalledText].filter(Boolean).join(' · ')}</small> : null}
        <div className={`downloads-progress${progress == null ? ' is-indeterminate' : ''}`} role="progressbar" aria-label={`${title}: ${status.label}${progress == null ? ', progress unavailable' : `, ${Math.round(progress)}%`}`} aria-valuemin="0" aria-valuemax="100" {...(progress == null ? {} : { 'aria-valuenow': Math.round(progress) })}>
          <i style={progress == null ? undefined : { width: `${progress}%` }} />
        </div>
      </div>

      <span className={`downloads-status is-${status.tone}`}>
        {status.id === 'failed' || status.id === 'missing' ? <AlertTriangle size={13} /> : null}
        <span>{status.label}</span>
      </span>

      <strong className="downloads-percent">{progress == null ? '—' : `${Math.round(progress)}%`}</strong>

      <div className="downloads-actions">
        {editMode ? (
          <button type="button" className="downloads-remove" onClick={() => onRemove(download)} aria-label={`Remove ${title} from Downloads`}>
            <Trash2 size={15} />
          </button>
        ) : isActive ? (
          <><button type="button" className="downloads-cancel" onClick={() => onPause(download)} aria-label={`Pause download of ${title}`} title="Pause download"><Pause size={15} fill="currentColor" /></button><button type="button" className="downloads-cancel" onClick={() => onCancel(download)} aria-label={`Cancel download of ${title}`} title="Cancel download"><X size={15} /></button></>
        ) : status.id === 'paused' ? (
          <button type="button" className="downloads-retry" onClick={() => onRetry(download)} aria-label={`Resume download of ${title}`}><RefreshCw size={15} /></button>
        ) : canRetry ? (
          <button type="button" className="downloads-retry" onClick={() => onRetry(download)} aria-label={`Retry download of ${title}`}>
            <RefreshCw size={15} />
          </button>
        ) : (
          <><button type="button" className="downloads-play" onClick={() => onPlay(download)} disabled={!canPlay} aria-label={canPlay ? `Play ${title} offline` : `${title} is unavailable offline`} title={canPlay ? 'Play offline' : 'Unavailable offline'}><Play size={15} fill="currentColor" /></button>{canPlay && download.storagePath ? <button type="button" className="downloads-play" onClick={() => onReveal(download)} aria-label={`Show ${title} in Finder`} title="Show in Finder"><FolderOpen size={15} /></button> : null}</>
        )}
      </div>
    </article>
  );
});

export default function DownloadsSection({ downloads = [], settings = {}, userId = '', onPlayOffline, onDeleteDownload, onRequestUpgrade }) {
  const [storageInfo, setStorageInfo] = useState(null);
  const [purgeNotice, setPurgeNotice] = useState(null);
  const [fileStates, setFileStates] = useState(new Map());
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_COUNT);
  const [editMode, setEditMode] = useState(false);
  const [actionError, setActionError] = useState('');
  const revealDownload = (download) => { if (!window.nexora?.revealPath) return; window.nexora.revealPath(download.storagePath).catch(() => setActionError('The download location could not be opened.')); };
  const plusActive = hasActiveNexoraPlusPackage(settings) || isDevPremiumBypassEnabled();

  const sortedDownloads = useMemo(() => (
    [...downloads].sort((left, right) => String(right.downloadedAt || '').localeCompare(String(left.downloadedAt || '')))
  ), [downloads]);
  const visibleDownloads = useMemo(() => sortedDownloads.slice(0, visibleCount), [sortedDownloads, visibleCount]);
  const storageBytes = useMemo(() => getOfflineStorageBytes(downloads), [downloads]);
  const fileInspectionPayload = useMemo(() => JSON.stringify(downloads
    .filter((download) => COMPLETE_STATUSES.has(String(download.status || 'downloaded').toLowerCase()))
    .map((download) => download.id)), [downloads]);
  const stateCounts = useMemo(() => downloads.reduce((counts, download) => {
    const status = getStatus(download, fileStates.get(download.id));
    counts[status.id] = (counts[status.id] || 0) + 1;
    return counts;
  }, {}), [downloads, fileStates]);

  useEffect(() => {
    let cancelled = false;
    const refreshStorage = () => {
      window.nexora?.getDownloadStorageInfo?.()
        .then((info) => { if (!cancelled) setStorageInfo(info || null); })
        .catch(() => { if (!cancelled) setStorageInfo(null); });
    };
    refreshStorage();
    const timer = window.setInterval(refreshStorage, 5000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [downloads.length]);

  useEffect(() => {
    let cancelled = false;
    const completed = JSON.parse(fileInspectionPayload);
    if (!completed.length || !window.nexora?.inspectDownloadFiles) {
      setFileStates(new Map());
      return () => { cancelled = true; };
    }
    window.nexora.inspectDownloadFiles(completed)
      .then((states) => {
        if (cancelled) return;
        setFileStates(new Map(completed.map((downloadId, index) => [downloadId, states?.[index] || null])));
      })
      .catch(() => { if (!cancelled) setFileStates(new Map()); });
    return () => { cancelled = true; };
  }, [fileInspectionPayload]);

  useEffect(() => {
    let cancelled = false;
    window.nexora?.getDownloadsPurgeNotice?.()
      .then((notice) => { if (!cancelled && notice?.purgedCount) setPurgeNotice(notice); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  async function playDownload(download) {
    setActionError('');
    const media = await downloadToMedia(download, userId);
    if (!media.streamUrl) {
      setFileStates((current) => new Map(current).set(download.id, { managed: true, exists: false }));
      setActionError(`“${getDownloadTitle(download)}” is no longer available on this device.`);
      return;
    }
    onPlayOffline(media);
  }

  async function removeDownload(download) {
    setActionError('');
    const confirmation = await window.nexora?.confirmDialog?.({
      title: 'Remove Download',
      message: `Remove “${getDownloadTitle(download)}” from this device?`,
      detail: 'The encrypted offline file will be moved to Trash and removed from Nexora Downloads.',
      confirmLabel: 'Remove Download',
      cancelLabel: 'Cancel',
      type: 'warning',
    });
    if (!confirmation?.confirmed) return;

    if (window.nexora?.deleteDownloadFile) {
      const result = await window.nexora.deleteDownloadFile(download.id, { accountId: userId, profileId: settings?.activeProfileId });
      if (!result?.ok) {
        setActionError(result?.error || 'Nexora could not remove that download.');
        return;
      }
    }
    onDeleteDownload(download.id);
  }

  async function cancelDownload(download) {
    if (!window.nexora?.cancelDownload) return;
    await window.nexora.cancelDownload(download.mediaId || download.id);
  }
  async function pauseDownload(download) { await window.nexora?.pauseDownload?.(download.mediaId || download.id); }

  async function retryDownload(download) {
    if (!window.nexora?.retryDownload) return;
    await scheduleDownload({ downloadId: download.id, mediaId: download.mediaId || download.id, retry: true, ownerId: userId, accountId: userId, profileId: settings?.activeProfileId, sourceId: download.sourceId || '' });
  }

  async function deleteAllDownloads() {
    const confirmation = await window.nexora?.confirmDialog?.({
      title: 'Delete all downloads?',
      message: 'This will remove all downloaded Movies and Series from this device. Your Watchlist and viewing history will not be deleted.',
      confirmLabel: 'Delete All',
      cancelLabel: 'Cancel',
      type: 'warning',
    });
    if (!confirmation?.confirmed || !window.nexora?.deleteAllDownloads) return;
    const result = await window.nexora.deleteAllDownloads({ accountId: userId, profileId: settings?.activeProfileId });
    if (result?.ok) {
      downloads.forEach((download) => onDeleteDownload(download.id));
      setStorageInfo(null);
    } else setActionError(result?.error || 'Nexora could not delete all downloads.');
  }

  return (
    <motion.section className="downloads-page" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: 'easeOut' }}>
        <header className="downloads-page-header">
        <div>
          <span className="downloads-kicker"><Download size={14} /> Offline library</span>
          <h1>Downloads</h1>
          <small>Offline storage used: {(storageBytes / (1024 ** 3)).toFixed(2)} GB</small>
          <p>
            {downloads.length} item{downloads.length === 1 ? '' : 's'}
            {stateCounts.downloading || stateCounts.resuming ? ` · ${(stateCounts.downloading || 0) + (stateCounts.resuming || 0)} active` : ''}
            {storageInfo?.freeBytes ? ` · ${formatDownloadBytes(storageInfo.freeBytes)} available` : ''}
          </p>
        </div>
        {plusActive && downloads.length ? (
          <div className="downloads-header-actions">
            <button type="button" className={editMode ? 'downloads-edit active' : 'downloads-edit'} onClick={() => setEditMode((current) => !current)} aria-pressed={editMode}>
              {editMode ? 'Done' : 'Edit'}
            </button>
            <span className="downloads-header-divider" aria-hidden="true" />
            <button type="button" className="downloads-edit downloads-delete-all" onClick={deleteAllDownloads}><Trash2 size={15} /> Delete All</button>
          </div>
        ) : null}
      </header>

      {!plusActive ? (
        <section className="downloads-premium-gate">
          <span><Download size={28} /></span>
          <h2>Downloads unavailable</h2>
          <p>Offline downloads are available with Nexora Premium.</p>
          {onRequestUpgrade ? <button type="button" onClick={onRequestUpgrade}>Upgrade to Premium</button> : null}
        </section>
      ) : (
        <>
          {purgeNotice ? (
            <section className="downloads-security-notice">
              <AlertTriangle size={16} />
              <span>{purgeNotice.purgedCount} protected download{purgeNotice.purgedCount === 1 ? '' : 's'} could not be recovered after a security update and must be downloaded again.</span>
              <button type="button" onClick={() => setPurgeNotice(null)}>Dismiss</button>
            </section>
          ) : null}

          {actionError ? <div className="downloads-action-error" role="alert"><AlertTriangle size={15} /> {actionError}</div> : null}

          {downloads.length ? (
            <>
              <div className="downloads-list" aria-live="polite">
                {visibleDownloads.map((download) => (
                  <DownloadRow
                    key={download.id}
                    download={download}
                    fileState={fileStates.get(download.id)}
                    editMode={editMode}
                    onPlay={playDownload}
                    onRetry={retryDownload}
                    onCancel={cancelDownload}
                    onPause={pauseDownload}
                    onRemove={removeDownload}
                    onReveal={revealDownload}
                  />
                ))}
              </div>
              {visibleCount < sortedDownloads.length ? (
                <button type="button" className="downloads-load-more" onClick={() => setVisibleCount((count) => count + VISIBLE_BATCH_SIZE)}>
                  Show more <span>{sortedDownloads.length - visibleDownloads.length} remaining</span>
                </button>
              ) : null}
            </>
          ) : (
            <div className="downloads-empty">
              <span><HardDrive size={28} /></span>
              <h2>No downloads yet</h2>
              <p>Download a movie or episode to watch it securely when you are offline.</p>
            </div>
          )}
        </>
      )}
    </motion.section>
  );
}
