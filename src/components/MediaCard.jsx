import { Download, Film, Heart, Play, Tv } from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { deriveTmdbArtworkUrl, getCachedAssetUrl, isAssetUrlFailed, markAssetUrlFailed, proxifyAssetUrl } from '../services/proxyClient.js';
import { getCleanMediaTitle, getCleanSeriesTitle } from '../services/seriesService.js';
import { fetchTmdbPoster, isTmdbPosterSearchEnabled } from '../services/tmdbPosterService.js';

function getSearchYear(item) {
  const value = [
    item?.year,
    item?.releaseDate,
    item?.metadata?.year,
    item?.metadata?.releaseDate,
    item?.metadata?.release_date,
  ].find(Boolean);
  const fromField = String(value || '').match(/\b(19|20)\d{2}\b/);
  if (fromField) return fromField[0];
  const fromTitle = String(item?.title || item?.name || '').match(/\((\d{4})\)/);
  return fromTitle ? fromTitle[1] : '';
}

function getArtworkUrl(item) {
  return (
    item.customCoverUrl ||
    item.coverUrl ||
    item.posterUrl ||
    item.logoUrl ||
    item.imageUrl ||
    item.thumbnailUrl ||
    item.metadata?.providerApiArtworkUrl ||
    item.metadata?.epgIconUrl ||
    ''
  );
}

function getDisplayTitle(item) {
  if (!item) return 'Untitled';
  const explicitTitle = item.displayTitle || item.cleanTitle || item.metadata?.cleanTitle;
  if (explicitTitle) return explicitTitle;
  if (item.type === 'series') return getCleanSeriesTitle(item.seriesTitle || item.title || item.name);
  if (item.type === 'movie') return getCleanMediaTitle(item.title || item.name);
  return item.title || item.name || 'Untitled';
}

function getQualityBadge(item) {
  const qualityText = [
    item?.quality,
    item?.resolution,
    item?.metadata?.quality,
    item?.metadata?.resolution,
    item?.metadata?.videoQuality,
    item?.sourceItem?.metadata?.quality,
  ].filter(Boolean).join(' ').toUpperCase();

  if (/4K|UHD|2160/.test(qualityText)) return '4K';
  if (/FHD|FULL\s*HD|1080/.test(qualityText)) return 'FHD';
  if (/HD|720/.test(qualityText)) return 'HD';
  return '';
}

function getLiveCategory(item) {
  return item?.metadata?.liveCategory || item?.metadata?.country || item?.category || item?.subtitle || 'Live TV';
}

function getLiveProgram(item) {
  return [
    item?.currentProgram,
    item?.nowPlaying,
    item?.program,
    item?.metadata?.currentProgram,
    item?.metadata?.nowPlaying,
    item?.metadata?.program,
    item?.metadata?.epgNow,
    item?.metadata?.titleNow,
  ].find((value) => value && String(value).trim());
}

function getLiveNextProgram(item) {
  return [item?.metadata?.epgNext, item?.nextProgram].find((value) => value && String(value).trim());
}

function getLiveResolution(item) {
  return [
    item?.resolution,
    item?.quality,
    item?.metadata?.resolution,
    item?.metadata?.quality,
    item?.metadata?.videoQuality,
  ].find((value) => value && String(value).trim());
}

function MediaCard({ item, onPlay, isFavorite, onToggleFavorite, onDownload, variant = '' }) {
  const palette = ['var(--accent)', 'var(--accent-2)', '#141414'];
  const background = `linear-gradient(135deg, ${palette[0]} 0%, ${palette[1]} 46%, ${palette[2]} 100%)`;
  const artworkUrl = getArtworkUrl(item);
  // Prefer the authoritative TMDB CDN URL when the provider's poster is a
  // (frequently-dead) TMDB mirror; keep the raw provider URL as a fallback in
  // case an oddball hash wasn't really TMDB.
  const tmdbArtworkUrl = deriveTmdbArtworkUrl(artworkUrl);
  const providerArtworkUrl = tmdbArtworkUrl || artworkUrl;

  // When the provider supplied no artwork URL at all, we search TMDB by title
  // (once the card is visible) and use that poster instead of the placeholder.
  const cardRef = useRef(null);
  const [tmdbSearchedUrl, setTmdbSearchedUrl] = useState('');
  const primaryArtworkUrl = providerArtworkUrl || tmdbSearchedUrl;
  const needsTmdbSearch = !providerArtworkUrl && (item.type === 'movie' || item.type === 'series');

  useEffect(() => {
    if (!needsTmdbSearch || !isTmdbPosterSearchEnabled()) return undefined;
    let cancelled = false;
    const runSearch = () => {
      fetchTmdbPoster({
        mediaType: item.type,
        // Strip a trailing "(YYYY)" — the year is passed separately, and leaving
        // it in the query hurts TMDB's match rate.
        title: getDisplayTitle(item).replace(/\s*\(\d{4}\)\s*$/, '').trim(),
        year: getSearchYear(item),
      }).then((url) => {
        if (!cancelled && url) setTmdbSearchedUrl(url);
      });
    };

    const element = cardRef.current;
    if (!element || typeof window.IntersectionObserver === 'undefined') {
      runSearch();
      return () => { cancelled = true; };
    }
    // Only fetch for cards actually near/in the viewport (visible items first).
    const observer = new window.IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        runSearch();
      }
    }, { rootMargin: '300px' });
    observer.observe(element);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [needsTmdbSearch, item]);

  const [imageCandidates, setImageCandidates] = useState(() => {
    if (!primaryArtworkUrl || isAssetUrlFailed(primaryArtworkUrl)) return [];
    const cachedUrl = getCachedAssetUrl(primaryArtworkUrl);
    return cachedUrl ? [cachedUrl, primaryArtworkUrl].filter(Boolean) : [];
  });
  const [candidateIndex, setCandidateIndex] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (!primaryArtworkUrl || isAssetUrlFailed(primaryArtworkUrl)) {
      setImageCandidates([]);
      setCandidateIndex(0);
      return () => {
        cancelled = true;
      };
    }

    const cachedUrl = getCachedAssetUrl(primaryArtworkUrl);
    setImageCandidates(cachedUrl ? [cachedUrl, primaryArtworkUrl].filter(Boolean) : []);
    setCandidateIndex(0);

    proxifyAssetUrl(primaryArtworkUrl)
      .then((nextUrl) => {
        if (cancelled) return;
        const candidates = [nextUrl, primaryArtworkUrl, artworkUrl].filter(Boolean);
        setImageCandidates(Array.from(new Set(candidates)));
      })
      .catch(() => {
        if (!cancelled) setImageCandidates([primaryArtworkUrl, artworkUrl].filter(Boolean));
      });

    return () => {
      cancelled = true;
    };
  }, [primaryArtworkUrl, artworkUrl]);

  const imageSrc = imageCandidates[candidateIndex] || '';
  const liveStatus = item.liveStatus || item.metadata?.liveStatus || '';
  const isCatalogMedia = item.type === 'movie' || item.type === 'series';
  const isLive = item.type === 'live';
  const liveProgram = isLive ? getLiveProgram(item) : '';
  const liveNextProgram = isLive ? getLiveNextProgram(item) : '';
  const liveCategory = isLive ? getLiveCategory(item) : '';
  const liveResolution = isLive ? getLiveResolution(item) : '';
  const qualityBadge = isCatalogMedia ? getQualityBadge(item) : '';

  const handleImageError = useCallback(() => {
    if (candidateIndex + 1 < imageCandidates.length) {
      setCandidateIndex((current) => current + 1);
      return;
    }
    // Every candidate (proxied + TMDB origin + raw) failed — remember the
    // primary URL so we don't retry it until the TTL elapses.
    markAssetUrlFailed(primaryArtworkUrl);
    setImageCandidates([]);
    setCandidateIndex(0);
  }, [primaryArtworkUrl, candidateIndex, imageCandidates]);

  const handlePlay = useCallback(() => {
    onPlay(item);
  }, [item, onPlay]);

  const handleToggleFavorite = useCallback((event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    onToggleFavorite(item);
  }, [item, onToggleFavorite]);

  const handleDownload = useCallback((event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    onDownload?.(item);
  }, [item, onDownload]);

  return (
    <article
      ref={cardRef}
      className={`media-card ${variant ? `media-card--${variant}` : ''}`}
      data-type={item.type}
      style={{ '--card-accent': 'var(--accent)' }}
    >
      <button type="button" className="media-poster" style={{ background }} onClick={handlePlay}>
        {imageSrc ? (
          <img
            key={imageSrc}
            className={item.type === 'live' ? 'logo-artwork' : 'cover-artwork'}
            src={imageSrc}
            alt=""
            loading="lazy"
            decoding="async"
            onLoad={(event) => event.currentTarget.classList.add('is-loaded')}
            onError={handleImageError}
          />
        ) : isLive ? (
          <div className="missing-artwork live-channel-fallback" aria-label="Default channel artwork">
            <strong>{getDisplayTitle(item)}</strong>
            <small>{liveCategory}</small>
            <em>Nexora Live</em>
          </div>
        ) : (
          // Most catalog items simply carry no poster URL from the provider
          // (measured: ~80% of a fresh Movies page). Rather than a blank dark
          // box, show a styled placeholder with the title + a type icon so it
          // reads as a real item with a missing image, not broken UI.
          <div className="missing-artwork missing-artwork--catalog" aria-label={`${getDisplayTitle(item)} (no artwork)`}>
            {item.type === 'series'
              ? <Tv size={30} aria-hidden="true" />
              : <Film size={30} aria-hidden="true" />}
            <strong>{getDisplayTitle(item)}</strong>
          </div>
        )}
        <div className="poster-vignette" />
        {qualityBadge ? <span className="poster-quality-badge">{qualityBadge}</span> : null}
        {isLive && (liveStatus || liveProgram) ? (
          <span className="poster-live-badge"><i />{liveStatus || 'LIVE'}</span>
        ) : null}
        <div className="poster-actions">
          {isCatalogMedia ? (
            <>
              <span className="poster-action-chip poster-play">
                <Play size={18} fill="currentColor" />
                <b>Play</b>
              </span>
              <span
                className="poster-action-chip"
                role="button"
                tabIndex={0}
                onClick={handleToggleFavorite}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') handleToggleFavorite(event);
                }}
                aria-label={isFavorite ? 'Remove from Watchlist' : 'Add to Watchlist'}
              >
                <Heart size={16} fill={isFavorite ? 'currentColor' : 'none'} />
                <b>Watchlist</b>
              </span>
              {item.type === 'movie' ? (
                <span
                  className="poster-action-chip poster-premium-chip"
                  role="button"
                  tabIndex={0}
                  onClick={handleDownload}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') handleDownload(event);
                  }}
                  aria-label="Download media"
                >
                  <Download size={15} />
                  <b>Premium</b>
                </span>
              ) : null}
            </>
          ) : (
            <span className="poster-play">
              <Play size={18} fill="currentColor" />
            </span>
          )}
        </div>
      </button>
      <div className="media-meta">
        <div>
          <h3>{getDisplayTitle(item)}</h3>
          {isLive ? (
            <>
              <p>
                {liveProgram ? `Live Now: ${liveProgram}` : liveCategory}
                {liveStatus && !liveProgram ? <span className="live-status"> {liveStatus}</span> : null}
              </p>
              {liveNextProgram ? <small className="live-next-label">Up next: {liveNextProgram}</small> : null}
              {variant === 'live-last-played' ? <small className="live-resume-label">Resume Watching</small> : null}
              {liveResolution ? <small className="live-resolution-label">{liveResolution}</small> : null}
            </>
          ) : (
            <p>
              {item.subtitle || item.category}
              {liveStatus ? <span className="live-status"> {liveStatus}</span> : null}
            </p>
          )}
        </div>
        <button
          className={`favorite-button ${isFavorite ? 'active' : ''}`}
          type="button"
          onClick={handleToggleFavorite}
          aria-label={isFavorite ? 'Remove favorite' : 'Add favorite'}
          title={isFavorite ? 'Remove favorite' : 'Add favorite'}
        >
          <Heart size={17} fill={isFavorite ? 'currentColor' : 'none'} />
        </button>
      </div>
    </article>
  );
}

export default memo(MediaCard);
