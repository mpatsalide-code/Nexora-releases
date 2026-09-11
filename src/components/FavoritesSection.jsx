import { motion } from 'framer-motion';
import {
  Bookmark,
  Clapperboard,
  Film,
  Heart,
  ListVideo,
  Play,
  Radio,
  Star,
  Trash2,
  Tv,
} from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { getCachedAssetUrl, isAssetUrlFailed, markAssetUrlFailed, proxifyAssetUrl } from '../services/proxyClient.js';
import { fetchXtreamEpg } from '../services/xtreamService.js';
import { formatEpgTimeRange } from '../services/epgService.js';
import { getSeriesTextDirection } from '../services/seriesService.js';
import {
  dedupeWatchlistItems,
  getWatchlistArtworkUrl,
  getWatchlistCategory,
  getWatchlistDurationSeconds,
  getWatchlistEpg,
  getWatchlistItemKey,
  getWatchlistProgressLabel,
  getWatchlistProgressPercent,
  getWatchlistRating,
  getWatchlistSeriesProgress,
  getWatchlistTitle,
  getWatchlistType,
  getWatchlistYear,
  formatWatchlistDuration,
  resolveWatchlistProgress,
} from '../services/watchlistService.js';

const INITIAL_VISIBLE_COUNT = 24;
const VISIBLE_BATCH_SIZE = 18;
const WATCHLIST_EPG_TIMEOUT_MS = 8000;

const WATCHLIST_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'series', label: 'Series' },
  { id: 'live', label: 'Live TV' },
];

function fetchWatchlistEpgWithTimeout(item) {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('Watchlist EPG request timed out.'));
    }, WATCHLIST_EPG_TIMEOUT_MS);

    fetchXtreamEpg(item, 8)
      .then(resolve)
      .catch(reject)
      .finally(() => window.clearTimeout(timer));
  });
}

function getTypeLabel(type) {
  if (type === 'live') return 'Live TV';
  if (type === 'series') return 'Series';
  return 'Movie';
}

function getFallbackIcon(type) {
  if (type === 'live') return Tv;
  if (type === 'series') return ListVideo;
  return Clapperboard;
}

function getSeriesEpisodeToPlay(item, historyEntry) {
  if (historyEntry) {
    const seasonNumber = Number(historyEntry.seasonNumber || historyEntry.metadata?.seasonNumber || historyEntry.metadata?.season);
    const episodeNumber = Number(historyEntry.episodeNumber || historyEntry.metadata?.episodeNumber || historyEntry.metadata?.episode);
    const episodes = [
      ...(Array.isArray(item.episodes) ? item.episodes : []),
      ...((Array.isArray(item.versions) ? item.versions : []).flatMap((version) => version.episodes || [])),
    ];
    const matchingEpisode = episodes.find((episode) => (
      episode?.streamUrl &&
      Number(episode.seasonNumber) === seasonNumber &&
      Number(episode.episodeNumber) === episodeNumber
    ));

    return {
      ...(matchingEpisode || {}),
      ...item,
      ...historyEntry,
      id: historyEntry.stableItemId || historyEntry.id || matchingEpisode?.id || item.id,
      type: 'series',
      mediaType: 'episode',
      _watchlistReturnSection: 'favorites',
      seriesId: historyEntry.seriesId || item.id,
      seriesTitle: historyEntry.seriesTitle || item.title,
      sourceSeries: item,
      streamUrl: historyEntry.streamUrl || matchingEpisode?.streamUrl || '',
      coverUrl: historyEntry.coverUrl || matchingEpisode?.coverUrl || item.coverUrl,
      posterUrl: historyEntry.posterUrl || matchingEpisode?.posterUrl || item.posterUrl,
      logoUrl: historyEntry.logoUrl || matchingEpisode?.logoUrl || item.logoUrl,
    };
  }

  const episodes = [
    ...(Array.isArray(item.episodes) ? item.episodes : []),
    ...((Array.isArray(item.versions) ? item.versions : []).flatMap((version) => version.episodes || [])),
  ];
  const firstPlayableEpisode = episodes.find((episode) => episode?.streamUrl);
  return firstPlayableEpisode
    ? {
        ...firstPlayableEpisode,
        type: 'series',
        mediaType: 'episode',
        _watchlistReturnSection: 'favorites',
        seriesId: item.id,
        seriesTitle: item.title,
        sourceSeries: item,
        coverUrl: firstPlayableEpisode.coverUrl || item.coverUrl,
        posterUrl: firstPlayableEpisode.posterUrl || item.posterUrl,
        logoUrl: firstPlayableEpisode.logoUrl || item.logoUrl,
      }
    : null;
}

const WatchlistArtwork = memo(function WatchlistArtwork({ item }) {
  const artworkUrl = getWatchlistArtworkUrl(item);
  const type = getWatchlistType(item);
  const FallbackIcon = getFallbackIcon(type);
  const [src, setSrc] = useState(() => (isAssetUrlFailed(artworkUrl) ? '' : getCachedAssetUrl(artworkUrl)));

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

  if (!src) {
    return (
      <span className="watchlist-artwork-fallback">
        <FallbackIcon size={28} />
        {type === 'live' ? <small>LIVE</small> : null}
      </span>
    );
  }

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

function WatchlistCard({
  item,
  historyEntry,
  epgProgrammes,
  epgLoading,
  now,
  editMode,
  onOpen,
  onPlay,
  onRemove,
}) {
  const type = getWatchlistType(item);
  const title = getWatchlistTitle(item);
  const titleDirection = type === 'series' ? getSeriesTextDirection(title) : 'ltr';
  const typeLabel = getTypeLabel(type);
  const category = getWatchlistCategory(item);
  const year = getWatchlistYear(item);
  const rating = getWatchlistRating(item);
  const duration = formatWatchlistDuration(getWatchlistDurationSeconds(item));
  const progressLabel = getWatchlistProgressLabel(historyEntry, item);
  const progressPercent = getWatchlistProgressPercent(historyEntry, item);
  const seriesProgress = getWatchlistSeriesProgress(historyEntry);
  const epg = getWatchlistEpg(item, epgProgrammes, now);
  const hasPlayableSeriesEpisode = type === 'series' && Boolean(getSeriesEpisodeToPlay(item, historyEntry));
  const actionLabel = type === 'live'
    ? 'Watch'
    : progressLabel
      ? 'Resume'
      : type === 'series' && !hasPlayableSeriesEpisode
        ? 'Open'
        : 'Play';

  const handlePlay = () => {
    if (type === 'movie') {
      if (item.streamUrl) onPlay({ ...item, _watchlistReturnSection: 'favorites' });
      else onOpen(item);
      return;
    }
    if (type === 'series') {
      const episode = getSeriesEpisodeToPlay(item, historyEntry);
      if (episode) onPlay(episode);
      else onOpen(item);
      return;
    }
    onPlay({ ...item, _liveSelectionSource: 'favorites', _watchlistReturnSection: 'favorites' });
  };

  return (
    <article className={`watchlist-card watchlist-card--${type}`}>
      <button type="button" className="watchlist-card-art" onClick={() => onOpen(item)} aria-label={`Open ${title}`}>
        <WatchlistArtwork item={item} />
        <span className="watchlist-card-art-shade" aria-hidden="true" />
        <span className="watchlist-card-type">{type === 'live' ? <Radio size={11} /> : null}{typeLabel}</span>
        {progressPercent ? (
          <span className="watchlist-art-progress" aria-label={`${Math.round(progressPercent)} percent watched`}>
            <i style={{ width: `${progressPercent}%` }} />
          </span>
        ) : null}
      </button>

      <div className="watchlist-card-content">
        <div className="watchlist-card-heading">
          <div className="watchlist-card-title-row">
            <h2 dir={titleDirection}>{title}</h2>
            {type === 'live' ? <span className="watchlist-live-state"><span /> LIVE</span> : null}
          </div>
          <p className="watchlist-card-meta">
            {[category, year, duration].filter(Boolean).map((value, index) => <span key={`${value}-${index}`}>{value}</span>)}
            {rating ? <span className="watchlist-card-rating"><Star size={12} fill="currentColor" /> {rating}</span> : null}
          </p>
        </div>

        {type === 'live' ? (
          <div className="watchlist-live-programme">
            <div>
              <small>NOW</small>
              <strong>{epg.current?.title || (epgLoading ? 'Loading programme guide…' : 'Programme information unavailable')}</strong>
            </div>
            {epg.current ? (
              <>
                <span>{formatEpgTimeRange(epg.current)}</span>
                {Number.isFinite(epg.progress) ? (
                  <span className="watchlist-epg-progress" aria-label={`${Math.round(epg.progress)} percent through current programme`}>
                    <i style={{ width: `${epg.progress}%` }} />
                  </span>
                ) : null}
              </>
            ) : (
              <span className="watchlist-muted-status">Live playback remains available without programme data.</span>
            )}
          </div>
        ) : (
          <div className="watchlist-progress-summary">
            <span>{type === 'series' && seriesProgress ? seriesProgress : progressLabel || 'Saved to Watchlist'}</span>
            {progressPercent ? <span>{Math.round(progressPercent)}%</span> : null}
          </div>
        )}

        <div className="watchlist-card-actions">
          <button type="button" className="watchlist-play" onClick={handlePlay}>
            <Play size={14} fill="currentColor" />
            <span>{actionLabel}</span>
          </button>
          {editMode ? (
            <button type="button" className="watchlist-remove" onClick={() => onRemove(item)} aria-label={`Remove ${title} from Watchlist`}>
              <Trash2 size={15} />
              <span>Remove</span>
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export default function FavoritesSection({
  favorites = [],
  history = [],
  onPlay,
  onSelectMovie,
  onSelectSeries,
  onToggleFavorite,
  onBrowse,
}) {
  const [activeFilter, setActiveFilter] = useState('all');
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_COUNT);
  const [editMode, setEditMode] = useState(false);
  const [epgByKey, setEpgByKey] = useState({});
  const [epgLoadingKeys, setEpgLoadingKeys] = useState({});
  const epgByKeyRef = useRef({});
  const epgLoadingKeysRef = useRef({});
  const [now, setNow] = useState(() => Date.now());

  const normalizedFavorites = useMemo(() => dedupeWatchlistItems(favorites), [favorites]);
  const countsByType = useMemo(() => normalizedFavorites.reduce((counts, item) => {
    const type = getWatchlistType(item);
    counts.all += 1;
    counts[type] += 1;
    return counts;
  }, { all: 0, movie: 0, series: 0, live: 0 }), [normalizedFavorites]);

  const filteredFavorites = useMemo(() => (
    activeFilter === 'all'
      ? normalizedFavorites
      : normalizedFavorites.filter((item) => getWatchlistType(item) === activeFilter)
  ), [activeFilter, normalizedFavorites]);
  const visibleFavorites = useMemo(() => filteredFavorites.slice(0, visibleCount), [filteredFavorites, visibleCount]);
  const historyByFavorite = useMemo(
    () => new Map(visibleFavorites.map((item) => [getWatchlistItemKey(item), resolveWatchlistProgress(item, history)])),
    [history, visibleFavorites],
  );

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_COUNT);
  }, [activeFilter]);

  useEffect(() => {
    if (!visibleFavorites.some((item) => getWatchlistType(item) === 'live')) return undefined;
    const intervalId = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(intervalId);
  }, [visibleFavorites]);

  useEffect(() => {
    let cancelled = false;
    const pendingItems = visibleFavorites
      .filter((item) => getWatchlistType(item) === 'live')
      .filter((item) => {
        const key = getWatchlistItemKey(item);
        const metadata = item.metadata || {};
        const hasEmbeddedProgramme = Boolean(metadata.epgNow || metadata.epgNext || metadata.epgProgrammes?.length);
        return key && !hasEmbeddedProgramme && !epgByKeyRef.current[key] && !epgLoadingKeysRef.current[key] && metadata.xtream && metadata.xtreamId;
      })
      .slice(0, 12);
    if (!pendingItems.length) return () => { cancelled = true; };

    for (const item of pendingItems) {
      epgLoadingKeysRef.current[getWatchlistItemKey(item)] = true;
    }
    setEpgLoadingKeys((current) => ({
      ...current,
      ...Object.fromEntries(pendingItems.map((item) => [getWatchlistItemKey(item), true])),
    }));

    let cursor = 0;
    const loadNext = async () => {
      while (!cancelled) {
        const item = pendingItems[cursor];
        cursor += 1;
        if (!item) return;
        const key = getWatchlistItemKey(item);
        try {
          const programmes = await fetchWatchlistEpgWithTimeout(item);
          epgByKeyRef.current[key] = programmes;
          if (!cancelled) setEpgByKey((current) => ({ ...current, [key]: programmes }));
        } catch {
          epgByKeyRef.current[key] = [];
          if (!cancelled) setEpgByKey((current) => ({ ...current, [key]: [] }));
        } finally {
          delete epgLoadingKeysRef.current[key];
          if (!cancelled) setEpgLoadingKeys((current) => ({ ...current, [key]: false }));
        }
      }
    };

    Promise.all([loadNext(), loadNext(), loadNext()]);
    return () => { cancelled = true; };
  }, [visibleFavorites]);

  function openFavorite(item) {
    const type = getWatchlistType(item);
    if (type === 'movie') return onSelectMovie(item);
    if (type === 'series') return onSelectSeries(item);
    return onPlay({ ...item, _liveSelectionSource: 'favorites' });
  }

  function removeFavorite(item) {
    onToggleFavorite(item);
  }

  return (
    <motion.section
      className="watchlist-page"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
    >
      <header className="watchlist-header">
        <div className="watchlist-heading">
          <span className="watchlist-kicker"><Bookmark size={14} fill="currentColor" /> My collection</span>
          <h1>Watchlist</h1>
          <p>Your saved Movies, Series and Live TV — all in one place.</p>
        </div>
        {normalizedFavorites.length ? (
          <button
            type="button"
            className={editMode ? 'watchlist-edit active' : 'watchlist-edit'}
            onClick={() => setEditMode((current) => !current)}
            aria-pressed={editMode}
          >
            {editMode ? 'Done' : 'Edit'}
          </button>
        ) : null}
      </header>

      <div className="watchlist-summary-bar">
        <span className="watchlist-summary-total"><Heart size={14} fill="currentColor" /> {countsByType.all} Saved</span>
        <span><strong>Movies</strong> {countsByType.movie}</span>
        <span><strong>Series</strong> {countsByType.series}</span>
        <span><strong>Live TV</strong> {countsByType.live}</span>
      </div>

      <div className="watchlist-tabs" role="tablist" aria-label="Watchlist content type">
        {WATCHLIST_FILTERS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={activeFilter === id ? 'active' : ''}
            onClick={() => setActiveFilter(id)}
            role="tab"
            aria-selected={activeFilter === id}
          >
            <span>{label}</span>
            <b aria-label={`${countsByType[id]} items`}>{countsByType[id]}</b>
          </button>
        ))}
      </div>

      {filteredFavorites.length ? (
        <>
          <div className="watchlist-grid" aria-live="polite">
            {visibleFavorites.map((item) => {
              const key = getWatchlistItemKey(item);
              return (
                <WatchlistCard
                  key={key}
                  item={item}
                  historyEntry={historyByFavorite.get(key)}
                  epgProgrammes={epgByKey[key]}
                  epgLoading={Boolean(epgLoadingKeys[key])}
                  now={now}
                  editMode={editMode}
                  onOpen={openFavorite}
                  onPlay={onPlay}
                  onRemove={removeFavorite}
                />
              );
            })}
          </div>
          {visibleCount < filteredFavorites.length ? (
            <button type="button" className="watchlist-load-more" onClick={() => setVisibleCount((count) => count + VISIBLE_BATCH_SIZE)}>
              Show more <span>{(filteredFavorites.length - visibleFavorites.length).toLocaleString()} remaining</span>
            </button>
          ) : null}
        </>
      ) : (
        <div className="watchlist-empty">
          <span className="watchlist-empty-icon"><Heart size={28} /></span>
          <h2>{normalizedFavorites.length ? `No ${WATCHLIST_FILTERS.find((filter) => filter.id === activeFilter)?.label} saved` : 'Your Watchlist is empty'}</h2>
          <p>
            {normalizedFavorites.length
              ? 'Choose another category or save more titles while browsing.'
              : 'Save Movies, Series and Live TV and they’ll appear here.'}
          </p>
          {onBrowse ? (
            <button type="button" className="watchlist-browse-button" onClick={() => onBrowse(activeFilter === 'series' ? 'series' : activeFilter === 'live' ? 'live' : 'movie')}>
              <Film size={15} />
              {activeFilter === 'series' ? 'Browse Series' : activeFilter === 'live' ? 'Browse Live TV' : 'Browse Movies'}
            </button>
          ) : null}
        </div>
      )}
    </motion.section>
  );
}
