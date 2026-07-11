import { motion } from 'framer-motion';
import { Download, Film, Play, Search, Trash2, Tv, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { hasActiveNexoraPlusPackage } from '../services/userDataService.js';
import { isDevPremiumBypassEnabled } from '../services/isDevPremiumBypass.js';

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'movies', label: 'Movies' },
  { id: 'series', label: 'Series' },
  { id: 'episodes', label: 'Episodes' },
];

function formatBytes(value) {
  const bytes = Number(value || 0);
  if (!bytes) return 'Unknown size';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  return `${size.toFixed(size >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

function formatDate(value) {
  if (!value) return 'Unknown date';
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value));
  } catch {
    return 'Unknown date';
  }
}

// Downloaded files are served through the app's local proxy server rather than
// raw file:// URLs, because Chromium blocks <video> from loading file:// URLs
// from a non-file:// page (the renderer runs on http://localhost in dev and a
// different file:// root in production).
async function localPlaybackUrl(filePath = '') {
  const value = String(filePath || '').trim();
  if (!value) return '';
  if (!window.nexora?.getLocalPlaybackUrl) return '';
  return (await window.nexora.getLocalPlaybackUrl(value)) || '';
}

function getDownloadTitle(download) {
  if (download.type === 'episode') {
    return download.title || `${download.seriesTitle || 'Series'} S${String(download.seasonNumber || 1).padStart(2, '0')}E${String(download.episodeNumber || 1).padStart(2, '0')}`;
  }
  return download.cleanTitle || download.title || 'Downloaded movie';
}

async function downloadToMedia(download) {
  const isEpisode = download.type === 'episode';
  return {
    id: download.id,
    type: isEpisode ? 'series' : 'movie',
    title: getDownloadTitle(download),
    seriesTitle: download.seriesTitle || '',
    seasonNumber: download.seasonNumber || null,
    episodeNumber: download.episodeNumber || null,
    episodeTitle: download.title || '',
    subtitle: 'Downloaded',
    category: 'Offline',
    streamUrl: await localPlaybackUrl(download.localFilePath),
    logoUrl: download.poster || '',
    coverUrl: download.poster || '',
    posterUrl: download.poster || '',
    languageName: download.language || '',
    languageCode: download.version || '',
    metadata: {
      offline: true,
      localFilePath: download.localFilePath,
      languageName: download.language || '',
      languageCode: download.version || '',
    },
  };
}

function DownloadPoster({ download }) {
  return (
    <div className="download-poster">
      {download.poster ? <img src={download.poster} alt="" loading="lazy" decoding="async" /> : (
        <span>{download.type === 'episode' ? <Tv size={28} /> : <Film size={28} />}</span>
      )}
    </div>
  );
}

function DownloadCard({ download, onPlay, onDelete, onRetry, onCancel }) {
  const languageLabel = download.language || download.version || 'Original';
  const versionLabel = download.version && download.version !== download.language ? download.version : '';
  const status = String(download.status || 'downloaded').toLowerCase();
  const progress = Math.max(0, Math.min(100, Number(download.percent || download.progress || (status === 'downloaded' ? 100 : 0)) || 0));
  const isDownloading = status === 'downloading' || status === 'pending' || status === 'resuming';
  const statusLabel = status === 'failed'
    ? 'Needs attention'
    : isDownloading
      ? `${status === 'resuming' ? 'Resuming' : 'Downloading'}${progress ? ` ${Math.round(progress)}%` : ''}`
      : 'Ready offline';

  return (
    <article className={`download-card ${isDownloading ? 'is-downloading' : ''} ${status === 'failed' ? 'is-failed' : ''}`}>
      <DownloadPoster download={download} />
      <div className="download-card-copy">
        <span className="eyebrow">{download.type === 'episode' ? 'Episode' : 'Movie'}</span>
        <h3>{getDownloadTitle(download)}</h3>
        {download.type === 'episode' ? (
          <p>{download.seriesTitle || 'Series'} · Season {download.seasonNumber || 1} Episode {download.episodeNumber || 1} · {languageLabel}{versionLabel ? ` · ${versionLabel}` : ''}</p>
        ) : (
          <p>{languageLabel}{versionLabel ? ` · ${versionLabel}` : ''}</p>
        )}
        <div className="download-meta-row">
          <span>{formatBytes(download.fileSize)}</span>
          <span>{formatDate(download.downloadedAt)}</span>
          <span>{statusLabel}</span>
        </div>
        {isDownloading ? (
          <div className="download-progress-meter" aria-label={statusLabel}>
            <span style={{ width: `${progress}%` }} />
          </div>
        ) : null}
      </div>
      <div className="download-card-actions">
        {isDownloading ? (
          <button type="button" className="download-cancel-button" onClick={() => onCancel(download)}>
            <X size={16} />
            Cancel
          </button>
        ) : (
          <>
            <button type="button" className="download-play-button" onClick={() => (status === 'failed' ? onRetry(download) : onPlay(download))} disabled={status === 'failed' && !download.sourceUrl}>
              <Play size={16} fill="currentColor" />
              {status === 'failed' ? 'Retry' : 'Play Offline'}
            </button>
            <button type="button" className="download-delete-button" onClick={() => onDelete(download)}>
              <Trash2 size={16} />
              Delete
            </button>
          </>
        )}
      </div>
    </article>
  );
}

export default function DownloadsSection({ downloads = [], settings = {}, onPlayOffline, onDeleteDownload, onRequestUpgrade }) {
  const [activeTab, setActiveTab] = useState('all');
  const [query, setQuery] = useState('');
  const [storageInfo, setStorageInfo] = useState(null);
  const plusActive = hasActiveNexoraPlusPackage(settings) || isDevPremiumBypassEnabled();

  useEffect(() => {
    let cancelled = false;
    window.nexora?.getDownloadStorageInfo?.()
      .then((info) => {
        if (!cancelled) setStorageInfo(info || null);
      })
      .catch(() => {
        if (!cancelled) setStorageInfo(null);
      });
    return () => {
      cancelled = true;
    };
  }, [downloads.length]);

  const sortedDownloads = useMemo(() => (
    [...downloads].sort((left, right) => String(right.downloadedAt || '').localeCompare(String(left.downloadedAt || '')))
  ), [downloads]);

  const filteredDownloads = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return sortedDownloads.filter((download) => {
      const tabMatch = (
        activeTab === 'all' ||
        (activeTab === 'movies' && download.type === 'movie') ||
        (activeTab === 'episodes' && download.type === 'episode') ||
        (activeTab === 'series' && download.type === 'episode')
      );
      if (!tabMatch) return false;
      if (!normalizedQuery) return true;
      return [
        download.title,
        download.seriesTitle,
        download.cleanTitle,
        download.language,
        download.version,
      ].filter(Boolean).join(' ').toLowerCase().includes(normalizedQuery);
    });
  }, [activeTab, query, sortedDownloads]);

  const movieDownloads = filteredDownloads.filter((download) => download.type === 'movie');
  const episodeDownloads = filteredDownloads.filter((download) => download.type === 'episode');
  const groupedSeries = useMemo(() => {
    const groups = new Map();
    for (const download of episodeDownloads) {
      const key = download.seriesTitle || download.cleanTitle || 'Series';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(download);
    }
    return Array.from(groups.entries()).map(([seriesTitle, items]) => ({
      seriesTitle,
      items: items.sort((left, right) => (
        Number(left.seasonNumber || 1) - Number(right.seasonNumber || 1) ||
        Number(left.episodeNumber || 1) - Number(right.episodeNumber || 1)
      )),
    }));
  }, [episodeDownloads]);

  async function deleteDownload(download) {
    if (window.nexora?.deleteDownloadFile) {
      await window.nexora.deleteDownloadFile(download.localFilePath);
    }
    onDeleteDownload(download.id);
  }

  async function cancelDownload(download) {
    if (!window.nexora?.cancelDownload) return;
    await window.nexora.cancelDownload(download.mediaId || download.id);
  }

  async function retryDownload(download) {
    if (!download.sourceUrl || !window.nexora?.downloadMedia) return;
    await window.nexora.downloadMedia({
      mediaId: download.mediaId || download.id,
      downloadId: download.id,
      url: download.sourceUrl,
      title: getDownloadTitle(download),
      type: download.type,
      seriesTitle: download.seriesTitle || '',
      cleanTitle: download.cleanTitle || download.title || '',
      language: download.language || '',
      version: download.version || '',
      seasonNumber: download.seasonNumber || null,
      episodeNumber: download.episodeNumber || null,
      poster: download.poster || '',
      headers: download.headers || {},
    });
  }

  return (
    <motion.section
      className="downloads-section"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
    >
      <header className="library-header downloads-header">
        <div>
          <span className="eyebrow"><Download size={15} /> Downloads</span>
          <h1>Downloads</h1>
          <p>
            {downloads.length} offline item{downloads.length === 1 ? '' : 's'}
            {storageInfo?.freeBytes ? ` · ${formatBytes(storageInfo.freeBytes)} available` : ''}
          </p>
        </div>
      </header>

      {!plusActive ? (
        <section className="downloads-plus-gate">
          <Download size={34} />
          <h2>Downloads unavailable</h2>
          <p>Offline downloads are a Nexora Premium feature.</p>
          {onRequestUpgrade ? (
            <button type="button" className="primary-button" onClick={onRequestUpgrade}>
              Upgrade to Premium
            </button>
          ) : null}
        </section>
      ) : (
        <>
          <div className="downloads-toolbar">
            <div className="downloads-tabs" role="tablist" aria-label="Download filters">
              {TABS.map((tab) => (
                <button
                  type="button"
                  key={tab.id}
                  className={activeTab === tab.id ? 'active' : ''}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <label className="library-search downloads-search">
              <Search size={18} />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search downloads" type="search" />
            </label>
          </div>

          {storageInfo ? (
            <section className="downloads-storage-card">
              <strong>Device storage</strong>
              <span>{formatBytes(storageInfo.freeBytes)} available for downloads</span>
              <small>{storageInfo.downloadsDir ? `Saved in ${storageInfo.downloadsDir}` : 'Saved in Nexora app storage'}</small>
            </section>
          ) : null}

          {!filteredDownloads.length ? (
            <div className="empty-state-card">
              <Download size={34} />
              <h2>{downloads.length ? 'Nothing here' : 'No downloads yet'}</h2>
              <p>
                {downloads.length
                  ? 'No downloads match this filter or search.'
                  : 'Download a movie or episode to watch it offline, even without an internet connection.'}
              </p>
            </div>
          ) : null}

          {(activeTab === 'all' || activeTab === 'movies') && movieDownloads.length ? (
            <section className="downloads-group">
              <h2>Downloaded Movies</h2>
              <div className="download-card-grid">
                {movieDownloads.map((download) => (
                  <DownloadCard key={download.id} download={download} onPlay={async (item) => onPlayOffline(await downloadToMedia(item))} onDelete={deleteDownload} onRetry={retryDownload} onCancel={cancelDownload} />
                ))}
              </div>
            </section>
          ) : null}

          {(activeTab === 'all' || activeTab === 'series') && groupedSeries.length ? (
            <section className="downloads-group">
              <h2>Downloaded Series</h2>
              <div className="download-series-list">
                {groupedSeries.map((group) => (
                  <section className="download-series-group" key={group.seriesTitle}>
                    <h3>{group.seriesTitle}</h3>
                    {group.items.map((download) => (
                      <DownloadCard key={download.id} download={download} onPlay={async (item) => onPlayOffline(await downloadToMedia(item))} onDelete={deleteDownload} onRetry={retryDownload} onCancel={cancelDownload} />
                    ))}
                  </section>
                ))}
              </div>
            </section>
          ) : null}

          {activeTab === 'episodes' && episodeDownloads.length ? (
            <section className="downloads-group">
              <h2>Downloaded Episodes</h2>
              <div className="download-card-grid episode-download-grid">
                {episodeDownloads.map((download) => (
                  <DownloadCard key={download.id} download={download} onPlay={async (item) => onPlayOffline(await downloadToMedia(item))} onDelete={deleteDownload} onRetry={retryDownload} onCancel={cancelDownload} />
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </motion.section>
  );
}
