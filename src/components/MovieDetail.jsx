import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, Languages, Users, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { proxifyAssetUrl } from '../services/proxyClient.js';
import { enrichMovieMetadata } from '../services/metadataEnrichmentService.js';
import { fetchTmdbCast } from '../services/tmdbPosterService.js';
import {
  getCleanMediaTitle,
  getMediaLanguageCode,
  getMediaLanguageLabel,
  getMediaVersionSelectionKey,
  getProviderMediaVersions,
} from '../services/seriesService.js';
import { normalizeCastList } from '../services/xtreamService.js';

function getArtwork(item) {
  if (!item) return '';
  const metadataBackdrop = Array.isArray(item.metadata?.backdrop) ? item.metadata.backdrop.find(Boolean) : item.metadata?.backdrop;
  return (
    item.backdropUrl ||
    metadataBackdrop ||
    item.customCoverUrl ||
    item.coverUrl ||
    item.posterUrl ||
    item.logoUrl ||
    item.imageUrl ||
    item.thumbnailUrl ||
    item.metadata?.poster ||
    item.metadata?.cover ||
    item.metadata?.movie_image ||
    ''
  );
}

function ProxiedArtwork({ src, className = '', fallback }) {
  const [imageSrc, setImageSrc] = useState('');

  useEffect(() => {
    let cancelled = false;
    setImageSrc('');

    proxifyAssetUrl(src)
      .then((nextUrl) => {
        if (!cancelled) setImageSrc(nextUrl);
      })
      .catch(() => {
        if (!cancelled) setImageSrc(src || '');
      });

    return () => {
      cancelled = true;
    };
  }, [src]);

  return imageSrc ? (
    <img
      key={imageSrc}
      className={className}
      src={imageSrc}
      alt=""
      loading="lazy"
      decoding="async"
      onLoad={(event) => event.currentTarget.classList.add('is-loaded')}
      onError={() => setImageSrc('')}
    />
  ) : fallback;
}

function getMovieTitle(movie) {
  return movie?.displayTitle || movie?.cleanTitle || movie?.metadata?.cleanTitle || getCleanMediaTitle(movie?.title || movie?.name);
}

function getVersionTitle(movie, version) {
  return version?.versionTitle || getMovieTitle(movie) || getCleanMediaTitle(version?.title || version?.name);
}

function getVersionDisplayTitle(movie, version) {
  return version?.versionDisplayTitle || `${getMediaLanguageCode(version)} | ${getVersionTitle(movie, version)}`;
}

function getMovieDescription(movie) {
  const metadata = movie?.metadata || {};
  const sourceMetadata = movie?.sourceItem?.metadata || {};
  return (
    metadata.plot ||
    metadata.description ||
    metadata.overview ||
    sourceMetadata.plot ||
    sourceMetadata.description ||
    sourceMetadata.overview ||
    movie?.description ||
    'Choose the provider version you want, then start playback.'
  );
}

function firstValue(...values) {
  return values.find((value) => value !== undefined && value !== null && String(value).trim());
}

function formatRuntime(value) {
  const numericValue = Number(value);
  if (Number.isFinite(numericValue) && numericValue > 0) {
    const totalMinutes = numericValue > 400 ? Math.round(numericValue / 60) : Math.round(numericValue);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return hours ? `${hours}h ${minutes ? `${minutes}m` : ''}`.trim() : `${minutes}m`;
  }
  return String(value || '').trim();
}

function getMovieYear(movie) {
  const rawDate = firstValue(
    movie?.year,
    movie?.metadata?.year,
    movie?.metadata?.releaseDate,
    movie?.metadata?.releasedate,
    movie?.metadata?.release_date,
    movie?.sourceItem?.metadata?.year,
    movie?.sourceItem?.metadata?.releaseDate,
  );
  return String(rawDate || '').match(/\b(19|20)\d{2}\b/)?.[0] || '';
}

function getMovieMetadataParts(movie, selectedVersion, versions) {
  return [
    getMovieYear(movie),
    firstValue(movie?.metadata?.rating, movie?.metadata?.ageRating, movie?.metadata?.mpaa, movie?.sourceItem?.metadata?.rating),
    formatRuntime(firstValue(movie?.runtime, movie?.duration, movie?.durationSeconds, movie?.metadata?.runtime, movie?.metadata?.duration, movie?.metadata?.durationSeconds)),
    firstValue(movie?.metadata?.genre, movie?.sourceItem?.metadata?.genre, movie?.category),
    getMediaLanguageLabel(selectedVersion),
    `${versions.length || 1} version${versions.length === 1 ? '' : 's'}`,
  ].filter(Boolean);
}

function getCastImage(value = {}) {
  const image = (
    value.image ||
    value.photo ||
    value.avatar ||
    value.profile ||
    value.profileUrl ||
    value.profile_path ||
    value.person?.image?.medium ||
    value.person?.image?.original ||
    value.person?.photo ||
    value.person?.profileUrl
  );
  const imageUrl = typeof image === 'object' ? image.medium || image.original || image.url : image;
  if (String(imageUrl || '').startsWith('/')) {
    return `https://image.tmdb.org/t/p/w185${imageUrl}`;
  }
  return /^https?:\/\//i.test(String(imageUrl || '')) ? imageUrl : '';
}

function getCastName(value) {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  return (
    value.name ||
    value.title ||
    value.actor_name ||
    value.cast_name ||
    value.original_name ||
    value.full_name ||
    value.credit_name ||
    (typeof value.person === 'string' ? value.person : value.person?.name) ||
    ''
  );
}

function getCastCharacter(value = {}) {
  if (!value || typeof value !== 'object') return '';
  return (
    value.character ||
    value.character_name ||
    value.role ||
    value.roles?.[0]?.character ||
    value.person?.character ||
    ''
  );
}

function normalizeCastMembers(...sources) {
  const byName = new Map();

  function addMember(name, image = '', character = '') {
    const normalizedName = String(name || '').replace(/\s+/g, ' ').trim();
    if (!normalizedName || /^(?:n\/a|na|none|null|unknown)$/i.test(normalizedName)) return;
    const key = normalizedName.toLowerCase();
    const current = byName.get(key);
    byName.set(key, {
      name: current?.name || normalizedName,
      image: current?.image || image,
      character: current?.character || character,
    });
  }

  function visit(value, fromCollection = false) {
    if (!value) return;
    if (Array.isArray(value)) {
      value.forEach((entry) => visit(entry, true));
      return;
    }
    if (typeof value === 'object') {
      const name = getCastName(value);
      if (name && (fromCollection || getCastImage(value))) addMember(name, getCastImage(value), getCastCharacter(value));
      [
        'cast',
        'casts',
        'actors',
        'actor',
        'director',
        'directors',
        'stars',
        'people',
        'persons',
        'movie_data',
        'info',
        'metadata',
        'data',
        'tmdb',
        'credits',
        'crew',
        'castDetails',
        'cast_members',
        'castMembers',
      ].forEach((key) => visit(value[key], false));
      return;
    }
    String(value).split(/,|\||\n|;/).forEach((name) => addMember(name));
  }

  sources.forEach((source) => visit(source));
  normalizeCastList(...sources).forEach((name) => addMember(name));
  return Array.from(byName.values());
}

function getMovieCast(movie) {
  return normalizeCastMembers(
    movie?.cast ||
      movie?.metadata?.cast,
    movie?.metadata?.actors ||
      movie?.metadata?.actor,
    movie?.metadata?.director,
    movie?.metadata?.castDetails,
    movie?.metadata?.movie_data,
    movie?.metadata?.data,
    movie?.metadata?.tmdb,
    movie?.metadata?.credits,
    movie?.metadata?.castDetails,
    movie?.sourceItem?.cast,
    movie?.sourceItem?.actors,
    movie?.sourceItem?.actor,
    movie?.sourceItem?.director,
    movie?.sourceItem?.metadata?.cast,
    movie?.sourceItem?.metadata?.actors,
    movie?.sourceItem?.metadata?.actor,
    movie?.sourceItem?.metadata?.director,
    movie?.sourceItem?.metadata?.castDetails,
    movie?.sourceItem?.metadata?.movie_data,
    movie?.sourceItem?.metadata?.data,
    movie?.sourceItem?.metadata?.tmdb,
    movie?.sourceItem?.metadata?.credits,
    movie?.sourceItem?.metadata?.castDetails,
    movie?.versions?.map((version) => [
      version.cast,
      version.actors,
      version.actor,
      version.director,
      version.metadata?.cast,
      version.metadata?.actors,
      version.metadata?.actor,
      version.metadata?.director,
      version.metadata?.castDetails,
      version.metadata?.movie_data,
      version.metadata?.data,
      version.metadata?.tmdb,
      version.metadata?.credits,
      version.metadata?.castDetails,
    ]),
  );
}

function getCastInitials(name) {
  return String(name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'N';
}

function withMovieVersionContext(movie, version, versions) {
  const selectedVersion = version || movie?.sourceItem || movie;
  const languageCode = getMediaLanguageCode(selectedVersion);
  const languageName = getMediaLanguageLabel(selectedVersion);
  const streamUrl = selectedVersion?.streamUrl || selectedVersion?.metadata?.streamUrl || selectedVersion?.url || movie?.streamUrl || '';

  return {
    ...movie,
    ...selectedVersion,
    title: getMovieTitle(movie),
    displayTitle: getMovieTitle(movie),
    cleanTitle: getMovieTitle(movie),
    type: 'movie',
    streamUrl,
    versions,
    sourceItem: selectedVersion,
    selectedVersionId: selectedVersion?.id || movie?.selectedVersionId || '',
    activeVersionId: selectedVersion?.id || movie?.activeVersionId || '',
    languageCode,
    languageName,
    metadata: {
      ...(movie?.metadata || {}),
      ...(selectedVersion?.metadata || {}),
      cleanTitle: getMovieTitle(movie),
      languageCode,
      languageName,
    },
  };
}

function getSafeMovieStreamId(movie, version) {
  return String(
    version?.metadata?.xtreamId ||
    version?.metadata?.stream_id ||
    version?.streamId ||
    version?.stream_id ||
    version?.id ||
    movie?.metadata?.xtreamId ||
    movie?.streamId ||
    '',
  ).trim();
}

function getSafeDebugUrl(value = '') {
  try {
    const parsed = new URL(value);
    const pathParts = parsed.pathname.split('/').filter(Boolean);
    const safePath = pathParts.map((part, index) => {
      const isLikelyCredential = index < pathParts.length - 1 && /^[A-Za-z0-9._~!$&'()*+,;=:-]{4,}$/.test(part);
      return isLikelyCredential ? '[redacted]' : part;
    });
    parsed.username = '';
    parsed.password = '';
    parsed.search = parsed.search ? '?[redacted]' : '';
    parsed.pathname = `/${safePath.join('/')}`;
    return parsed.toString();
  } catch {
    return value ? '[invalid-url]' : '';
  }
}

function logMovieDetailEvent(label, payload) {
  try {
    console.info(`[Nexora movie] ${label}`, payload);
  } catch {
    // Debug logging is optional and must never affect playback.
  }
}

export default function MovieDetail({
  movie,
  audioSelections = {},
  onClose,
  onPlayMovie,
  onSelectLanguage,
}) {
  const [selectedVersionId, setSelectedVersionId] = useState('');
  const [detailedMovie, setDetailedMovie] = useState(null);
  const [showAllVersions, setShowAllVersions] = useState(false);
  const [showFullDescription, setShowFullDescription] = useState(false);
  const [showAllCast, setShowAllCast] = useState(false);
  const [tmdbCastPhotos, setTmdbCastPhotos] = useState({});
  const [isMetadataLoading, setIsMetadataLoading] = useState(false);
  const [isValidatingStream, setIsValidatingStream] = useState(false);
  const [unavailableVersion, setUnavailableVersion] = useState(null);
  const versions = useMemo(() => getProviderMediaVersions(movie), [movie]);
  const selectionKey = useMemo(() => getMediaVersionSelectionKey(movie), [movie]);
  const rememberedVersionId = selectionKey ? audioSelections[selectionKey] : '';
  const defaultVersionId = rememberedVersionId || movie?.selectedVersionId || movie?.activeVersionId || movie?.sourceItem?.id || '';
  const activeVersionId = selectedVersionId || defaultVersionId;
  const selectedVersion = useMemo(
    () => versions.find((version) => version.id === activeVersionId) || versions[0] || movie?.sourceItem || movie,
    [activeVersionId, movie, versions],
  );
  const selectedLanguageLabel = getMediaLanguageLabel(selectedVersion);
  const activeMovie = detailedMovie || movie;
  const artwork = getArtwork(activeMovie) || getArtwork(selectedVersion);
  const title = getMovieTitle(movie);
  const description = getMovieDescription(activeMovie);
  const castMembers = useMemo(() => getMovieCast(activeMovie), [activeMovie]);
  const visibleCastMembers = showAllCast ? castMembers : castMembers.slice(0, 8);
  const visibleVersions = showAllVersions ? versions : versions.slice(0, 4);
  const metadataParts = getMovieMetadataParts(activeMovie, selectedVersion, versions);
  const isStartingPlayback = isValidatingStream;

  useEffect(() => {
    setSelectedVersionId(defaultVersionId);
    setShowAllVersions(false);
    setShowFullDescription(false);
    setShowAllCast(false);
    setTmdbCastPhotos({});
  }, [defaultVersionId, movie?.id]);

  // Lazily fetch real headshots from TMDB for cast members the provider gave us
  // by name only (no photo). Cached + rate-limited in the shared TMDB service;
  // never blocks rendering — the initial circles show until a photo swaps in.
  useEffect(() => {
    if (!castMembers.some((member) => !member.image)) return undefined;
    let cancelled = false;
    fetchTmdbCast({ mediaType: 'movie', title, year: getMovieYear(activeMovie) }).then((cast) => {
      if (cancelled || !cast.length) return;
      const photos = {};
      for (const person of cast) {
        if (person.photo) photos[person.name.toLowerCase()] = person.photo;
      }
      if (Object.keys(photos).length) setTmdbCastPhotos(photos);
    });
    return () => { cancelled = true; };
  }, [castMembers, title, activeMovie]);

  useEffect(() => {
    let cancelled = false;
    setDetailedMovie(null);
    setIsMetadataLoading(Boolean(movie));

    async function loadMovieInfo() {
      if (!movie) return;

      try {
        const detailed = await enrichMovieMetadata(movie, selectedVersion);
        if (cancelled) return;
        const mergedForCast = {
          ...movie,
          ...detailed,
          sourceItem: selectedVersion,
          metadata: {
            ...(movie.metadata || {}),
            ...(detailed.metadata || {}),
          },
        };
        const hydratedCast = getMovieCast(mergedForCast);
        logMovieDetailEvent('metadata hydrated', {
          title,
          language: selectedLanguageLabel,
          streamId: getSafeMovieStreamId(movie, selectedVersion),
          vodInfoReturnedCast: Boolean(detailed?.metadata?.xtreamVodInfoHasCast || hydratedCast.length),
        });
        setDetailedMovie({
          ...movie,
          ...detailed,
          title,
          displayTitle: title,
          cleanTitle: title,
          versions,
          sourceItem: selectedVersion,
          selectedVersionId: selectedVersion?.id || movie.selectedVersionId || '',
          activeVersionId: selectedVersion?.id || movie.activeVersionId || '',
          metadata: {
            ...(movie.metadata || {}),
            ...(detailed.metadata || {}),
            cleanTitle: title,
          },
        });
      } catch {
        if (!cancelled) setDetailedMovie(null);
      } finally {
        if (!cancelled) setIsMetadataLoading(false);
      }
    }

    loadMovieInfo();

    return () => {
      cancelled = true;
    };
  }, [movie, selectedLanguageLabel, selectedVersion, title, versions]);

  if (!movie) return null;

  function selectVersion(version) {
    setSelectedVersionId(version.id);
    setUnavailableVersion(null);
    onSelectLanguage?.(movie, version);
  }

  async function playSelectedVersion() {
    const selectedContext = withMovieVersionContext(activeMovie, selectedVersion, versions);
    const streamId = getSafeMovieStreamId(activeMovie, selectedVersion);
    logMovieDetailEvent('play requested', {
      title,
      language: selectedLanguageLabel,
      streamId,
    });

    if (!selectedContext.streamUrl || isStartingPlayback) {
      logMovieDetailEvent('VERSION_CHECK_RESULT', {
        title,
        selectedVersion: getVersionDisplayTitle(movie, selectedVersion),
        language: selectedLanguageLabel,
        streamId,
        requestMethod: 'NONE',
        responseStatus: 'missing-stream-url',
        result: 'blocked',
      });
      setUnavailableVersion({ language: selectedLanguageLabel, streamId });
      return;
    }

    setIsValidatingStream(true);
    try {
      logMovieDetailEvent('STREAM_URL_CREATED', {
        title,
        selectedVersion: getVersionDisplayTitle(movie, selectedVersion),
        language: selectedLanguageLabel,
        streamId,
        streamUrl: getSafeDebugUrl(selectedContext.streamUrl),
      });
      logMovieDetailEvent('VERSION_CHECK_RESULT', {
        title,
        selectedVersion: getVersionDisplayTitle(movie, selectedVersion),
        language: selectedLanguageLabel,
        streamId,
        requestMethod: 'PLAYBACK_ATTEMPT',
        responseStatus: 'preflight-skipped',
        result: 'allowed',
      });
      logMovieDetailEvent('PLAYBACK_STARTED', {
        title,
        selectedVersion: getVersionDisplayTitle(movie, selectedVersion),
        language: selectedLanguageLabel,
        streamId,
      });
      onPlayMovie(selectedContext);
    } catch (error) {
      logMovieDetailEvent('PLAYBACK_FAILED', {
        title,
        selectedVersion: getVersionDisplayTitle(movie, selectedVersion),
        language: selectedLanguageLabel,
        streamId,
        requestMethod: 'PLAYBACK_ATTEMPT',
        responseStatus: 'open-player-error',
        error: error?.message || 'Player did not open.',
      });
      setUnavailableVersion({ language: selectedLanguageLabel, streamId });
    } finally {
      setIsValidatingStream(false);
    }
  }

  return (
    <AnimatePresence>
      <motion.div
        className="catalog-detail-layer movie-catalog-detail-layer"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        <div className="catalog-detail-page">
          <div className="catalog-detail-backdrop-art">
            <ProxiedArtwork src={artwork} fallback={null} />
          </div>
          <div className="catalog-detail-gradient" />

          <header className="catalog-detail-topbar">
            <button type="button" className="catalog-round-button" onClick={onClose} aria-label="Back to movies">
              <ChevronLeft size={22} />
            </button>
          </header>

          <section className="catalog-detail-hero">
            <div className="catalog-detail-copy">
              <span className="eyebrow">Movie</span>
              <h1>{title}</h1>
              <div className="catalog-detail-facts">
                <span>{selectedLanguageLabel}</span>
                <span>{activeMovie?.metadata?.genre || activeMovie?.category || 'Movie'}</span>
                <span>{versions.length || 1} version{versions.length === 1 ? '' : 's'}</span>
              </div>
              {metadataParts.length ? (
                <div className="catalog-metadata-strip">
                  {metadataParts.map((part) => <span key={part}>{part}</span>)}
                </div>
              ) : null}
              <div className={`catalog-detail-description ${showFullDescription ? 'expanded' : ''}`}>
                <p>{description}</p>
                {description.length > 220 ? (
                  <button type="button" onClick={() => setShowFullDescription((current) => !current)}>
                    {showFullDescription ? 'Read Less' : 'Read More'}
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                className="catalog-detail-primary"
                onClick={playSelectedVersion}
                aria-busy={isValidatingStream ? 'true' : 'false'}
                disabled={
                  isValidatingStream ||
                  !(selectedVersion?.streamUrl || selectedVersion?.metadata?.streamUrl || selectedVersion?.url || movie.streamUrl)
                }
              >
                <span className="catalog-play-icon" />
                {isValidatingStream ? 'Checking Version…' : 'Start Movie'}
              </button>
            </div>
          </section>

          <section className={`catalog-detail-grid movie-detail-grid ${!isMetadataLoading && !castMembers.length ? 'no-cast' : ''}`}>
            {isMetadataLoading || castMembers.length ? (
              <div className="catalog-detail-card">
                <div className="catalog-card-heading">
                  <h2><Users size={18} /> Cast</h2>
                  <span>{isMetadataLoading ? 'Loading' : `${castMembers.length} listed`}</span>
                </div>
                {isMetadataLoading ? (
                  <p className="catalog-detail-loading-text">Loading movie details…</p>
                ) : (
                  <div className="catalog-cast-list">
                    {visibleCastMembers.map((member) => {
                      const castPhoto = member.image || tmdbCastPhotos[member.name.toLowerCase()] || '';
                      return (
                        <span key={member.name}>
                          <b>
                            {castPhoto
                              ? <ProxiedArtwork src={castPhoto} className="cast-photo" fallback={getCastInitials(member.name)} />
                              : getCastInitials(member.name)}
                          </b>
                          <strong>{member.name}</strong>
                          <small>{member.character || 'Cast'}</small>
                        </span>
                      );
                    })}
                    {castMembers.length > 8 ? (
                      <button type="button" className="catalog-compact-toggle" onClick={() => setShowAllCast((current) => !current)}>
                        {showAllCast ? 'Show Less Cast' : `Show All Cast (${castMembers.length})`}
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            ) : null}

            <div className="catalog-detail-card catalog-versions-card">
              <div className="catalog-card-heading">
                <h2><Languages size={18} /> Versions</h2>
                <span>{selectedLanguageLabel}</span>
              </div>
              <div className="catalog-version-list">
                {visibleVersions.map((version) => {
                  const isSelected = version.id === selectedVersion?.id;
                  return (
                    <button
                      type="button"
                      key={version.id || version.languageCode}
                      className={isSelected ? 'active' : ''}
                      onClick={() => selectVersion(version)}
                    >
                      <span>{getMediaLanguageCode(version)}</span>
                      <strong>{getVersionDisplayTitle(movie, version)}</strong>
                      <small>{isSelected ? '✓' : ''}</small>
                    </button>
                  );
                })}
                {versions.length > 4 ? (
                  <button
                    type="button"
                    className="catalog-version-toggle"
                    onClick={() => setShowAllVersions((current) => !current)}
                  >
                    <span>{showAllVersions ? 'Less' : 'More'}</span>
                    <strong>{showAllVersions ? 'Show Less' : `Show More (${versions.length - 4})`}</strong>
                    <small />
                  </button>
                ) : null}
              </div>
            </div>
          </section>

          {unavailableVersion ? (
            <div className="movie-version-unavailable" role="dialog" aria-modal="true" aria-label="Movie version unavailable">
              <div className="movie-version-unavailable-card">
                <button
                  type="button"
                  className="movie-version-unavailable-close"
                  onClick={() => setUnavailableVersion(null)}
                  aria-label="Close unavailable version notice"
                >
                  <X size={18} />
                </button>
                <span className="eyebrow">Version unavailable</span>
                <h2>This movie version is unavailable from your provider.</h2>
                <p>Choose another language or go back to the movie details.</p>
                <div className="movie-version-unavailable-actions">
                  <button
                    type="button"
                    onClick={() => {
                      setUnavailableVersion(null);
                      setShowAllVersions(true);
                    }}
                  >
                    Try another version
                  </button>
                  <button type="button" onClick={() => setUnavailableVersion(null)}>
                    Back
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
