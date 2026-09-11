import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, ChevronLeft, Clock3, Download, Heart, Languages, Play, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { proxifyAssetUrl } from '../services/proxyClient.js';
import { enrichSeriesMetadata } from '../services/metadataEnrichmentService.js';
import { fetchTmdbCast } from '../services/tmdbPosterService.js';
import { isLikelyPersonName, mergeCastMembers } from '../services/castMetadataService.js';
import {
  getMediaLanguageCode,
  getMediaLanguageLabel,
  getMediaVersionEpisodes,
  getMediaVersionSelectionKey,
  getProviderMediaVersions,
  getSeriesDetailState,
  getSeriesTextDirection,
  groupEpisodesBySeason,
} from '../services/seriesService.js';
import { fetchXtreamSeriesEpisodes, normalizeCastList } from '../services/xtreamService.js';
import {
  formatPlaybackTime,
  getWatchProgress,
  withSavedWatchProgress,
} from '../services/watchProgressService.js';

function getArtwork(item) {
  if (!item) return '';
  return item.customCoverUrl || item.coverUrl || item.posterUrl || item.logoUrl || item.imageUrl || item.thumbnailUrl || '';
}

function getBackdropArtwork(item) {
  if (!item) return '';
  const metadataBackdrop = Array.isArray(item.metadata?.backdrop) ? item.metadata.backdrop.find(Boolean) : item.metadata?.backdrop;
  return item.backdropUrl || metadataBackdrop || item.metadata?.backdropUrl || item.metadata?.backdrop_path || '';
}

function ProxiedArtwork({ src, fallbackSrc = '', className = '', fallback }) {
  const [imageSrc, setImageSrc] = useState('');
  const [sourceIndex, setSourceIndex] = useState(0);
  const sources = [src, fallbackSrc].filter((value, index, values) => value && values.indexOf(value) === index);
  const activeSource = sources[sourceIndex] || '';

  useEffect(() => {
    let cancelled = false;
    setImageSrc('');

    proxifyAssetUrl(activeSource)
      .then((nextUrl) => {
        if (!cancelled) setImageSrc(nextUrl);
      })
      .catch(() => {
        if (!cancelled) setImageSrc(activeSource);
      });

    return () => {
      cancelled = true;
    };
  }, [activeSource]);

  useEffect(() => {
    setSourceIndex(0);
  }, [src, fallbackSrc]);

  return imageSrc ? (
    <img
      key={imageSrc}
      className={className}
      src={imageSrc}
      alt=""
      loading="lazy"
      decoding="async"
      onLoad={(event) => event.currentTarget.classList.add('is-loaded')}
      onError={() => {
        if (sourceIndex + 1 < sources.length) {
          setSourceIndex((current) => current + 1);
        } else {
          setImageSrc('');
        }
      }}
    />
  ) : fallback;
}

function buildSeriesFetchTarget(series, version) {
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

function getVersionCode(version) {
  return getMediaLanguageCode(version) || 'ORIGINAL';
}

function getVersionTitle(series, version) {
  return version?.versionTitle || series?.title || version?.seriesTitle || version?.title || 'Untitled';
}

function getVersionDisplayTitle(series, version) {
  return version?.versionDisplayTitle || `${getVersionCode(version)} | ${getVersionTitle(series, version)}`;
}

function getSeriesDescription(series) {
  const metadata = series?.metadata || {};
  const sourceMetadata = series?.sourceItem?.metadata || {};
  return (
    metadata.plot ||
    metadata.description ||
    metadata.overview ||
    sourceMetadata.plot ||
    sourceMetadata.description ||
    sourceMetadata.overview ||
    series?.description ||
    'No series description is available from this provider.'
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

function getSeriesYear(series) {
  const rawDate = firstValue(
    series?.year,
    series?.metadata?.year,
    series?.metadata?.releaseDate,
    series?.metadata?.releasedate,
    series?.metadata?.release_date,
    series?.sourceItem?.metadata?.year,
    series?.sourceItem?.metadata?.releaseDate,
  );
  return String(rawDate || '').match(/\b(19|20)\d{2}\b/)?.[0] || '';
}

function getSeriesMetadataParts(series, selectedVersion, versions, seasons, episodes) {
  return [
    getSeriesYear(series),
    firstValue(series?.rating, series?.voteAverage, series?.metadata?.rating, series?.metadata?.voteAverage, series?.metadata?.ageRating, series?.metadata?.mpaa, series?.sourceItem?.rating, series?.sourceItem?.metadata?.rating),
    seasons.length ? `${seasons.length} season${seasons.length === 1 ? '' : 's'}` : '',
    episodes.length ? `${episodes.length} episode${episodes.length === 1 ? '' : 's'}` : '',
    firstValue(series?.metadata?.genre, series?.sourceItem?.metadata?.genre, series?.category),
    getMediaLanguageLabel(selectedVersion),
    versions.length > 1 ? `${versions.length} versions` : '',
  ].filter(Boolean);
}

function getEpisodeRuntime(episode) {
  return formatRuntime(firstValue(
    episode?.runtime,
    episode?.duration,
    episode?.durationSeconds,
    episode?.metadata?.runtime,
    episode?.metadata?.duration,
    episode?.metadata?.durationSeconds,
  ));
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
    if (!normalizedName || /^(?:n\/a|na|none|null|unknown)$/i.test(normalizedName) || !isLikelyPersonName(normalizedName)) return;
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
        'stars',
        'people',
        'persons',
        'tmdb',
        'credits',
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

function getSeriesCast(series) {
  return normalizeCastMembers(
    series?.cast ||
      series?.metadata?.cast,
    series?.metadata?.actors ||
      series?.metadata?.actor,
    series?.metadata?.castDetails,
    series?.sourceItem?.cast,
    series?.sourceItem?.actors,
    series?.sourceItem?.actor,
    series?.sourceItem?.metadata?.cast,
    series?.sourceItem?.metadata?.actors,
    series?.sourceItem?.metadata?.actor,
    series?.sourceItem?.metadata?.castDetails,
    series?.versions?.map((version) => [
      version.cast,
      version.actors,
      version.actor,
      version.metadata?.cast,
      version.metadata?.actors,
      version.metadata?.actor,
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

function withSeriesVersionContext(episode, { series, episodes, versions, selectedVersion, artwork }) {
  const languageCode = getMediaLanguageCode(selectedVersion || episode);
  const languageName = getMediaLanguageLabel(selectedVersion || episode);
  const nextVersions = versions.map((version) => (
    version.id === selectedVersion?.id
      ? {
        ...version,
        episodes,
      }
      : version
  ));

  return {
    ...episode,
    seriesTitle: series?.seriesTitle || series?.title || episode.seriesTitle,
    seriesId: series?.id || episode.seriesId,
    seriesArtworkUrl: artwork,
    seriesEpisodes: episodes,
    sourceSeries: {
      ...series,
      episodes,
      versions: nextVersions,
      sourceItem: selectedVersion || series?.sourceItem,
      selectedVersionId: selectedVersion?.id || series?.selectedVersionId || '',
      activeVersionId: selectedVersion?.id || series?.activeVersionId || '',
      languageCode,
      languageName,
      metadata: {
        ...(series?.metadata || {}),
        languageCode,
        languageName,
      },
    },
    seriesVersions: nextVersions,
    sourceItem: selectedVersion || series?.sourceItem,
    selectedVersionId: selectedVersion?.id || series?.selectedVersionId || '',
    activeVersionId: selectedVersion?.id || series?.activeVersionId || '',
    languageCode,
    languageName,
    metadata: {
      ...(episode.metadata || {}),
      languageCode,
      languageName,
    },
  };
}

export default function SeriesDetail({
  series,
  history = [],
  audioSelections = {},
  onClose,
  onPlayEpisode,
  onSelectLanguage,
  onDownloadEpisode,
  isFavorite = false,
  onToggleFavorite,
}) {
  const [episodes, setEpisodes] = useState([]);
  const [status, setStatus] = useState('');
  const [episodeState, setEpisodeState] = useState('loading');
  const [detailedSeries, setDetailedSeries] = useState(null);
  const [selectedVersionId, setSelectedVersionId] = useState('');
  const [selectedSeasonNumber, setSelectedSeasonNumber] = useState(1);
  const [showAllVersions, setShowAllVersions] = useState(false);
  const [showFullDescription, setShowFullDescription] = useState(false);
  const [showAllCast, setShowAllCast] = useState(false);
  const [tmdbCastMembers, setTmdbCastMembers] = useState([]);

  const versions = useMemo(() => getProviderMediaVersions(series), [series]);
  const selectionKey = useMemo(() => getMediaVersionSelectionKey(series), [series]);
  const rememberedVersionId = selectionKey ? audioSelections[selectionKey] : '';
  const defaultVersionId = rememberedVersionId || series?.selectedVersionId || series?.activeVersionId || series?.sourceItem?.id || '';
  const activeVersionId = selectedVersionId || defaultVersionId;
  const selectedVersion = useMemo(
    () => versions.find((version) => version.id === activeVersionId) || versions[0] || series?.sourceItem || series,
    [activeVersionId, series, versions],
  );
  const selectedLanguageLabel = getMediaLanguageLabel(selectedVersion);
  const activeSeries = detailedSeries || series;
  const visibleVersions = showAllVersions ? versions : versions.slice(0, 4);

  useEffect(() => {
    setSelectedVersionId(defaultVersionId);
    setShowAllVersions(false);
    setShowFullDescription(false);
    setShowAllCast(false);
    setTmdbCastMembers([]);
  }, [defaultVersionId, series?.id]);

  useEffect(() => {
    let cancelled = false;
    setDetailedSeries(null);

    async function loadSeriesInfo() {
      if (!series) return;

      try {
        const detailed = await enrichSeriesMetadata(series, selectedVersion);
        if (cancelled) return;
        setDetailedSeries({
          ...series,
          ...detailed,
          title: series.title,
          displayTitle: series.displayTitle || series.title,
          cleanTitle: series.cleanTitle || series.title,
          seriesTitle: series.seriesTitle || series.title,
          versions,
          sourceItem: selectedVersion || series.sourceItem,
          selectedVersionId: selectedVersion?.id || series.selectedVersionId || '',
          activeVersionId: selectedVersion?.id || series.activeVersionId || '',
          metadata: {
            ...(series.metadata || {}),
            ...(detailed.metadata || {}),
            cleanTitle: series.cleanTitle || series.title,
          },
        });
      } catch {
        if (!cancelled) setDetailedSeries(null);
      }
    }

    loadSeriesInfo();

    return () => {
      cancelled = true;
    };
  }, [selectedVersion, series, versions]);

  useEffect(() => {
    let cancelled = false;
    const seededEpisodes = getMediaVersionEpisodes(series, selectedVersion);

    setEpisodes(seededEpisodes);
    setStatus('');
    setEpisodeState(getSeriesDetailState({ episodes: seededEpisodes }));

    async function loadXtreamEpisodes() {
      if (!series) return;

      const fetchTarget = buildSeriesFetchTarget(series, selectedVersion);
      if (seededEpisodes.length || fetchTarget?.metadata?.xtreamType !== 'series') {
        if (!seededEpisodes.length) {
          setStatus('No episodes were found for this audio version.');
          setEpisodeState('empty');
        }
        return;
      }

      setStatus(`Loading ${selectedLanguageLabel} episodes...`);
      setEpisodeState('loading');
      try {
        const languageCode = getMediaLanguageCode(selectedVersion);
        const languageName = getMediaLanguageLabel(selectedVersion);
        const nextEpisodes = (await fetchXtreamSeriesEpisodes(fetchTarget)).map((episode) => ({
          ...episode,
          seriesId: series.id || episode.seriesId,
          seriesTitle: series.seriesTitle || series.title || episode.seriesTitle,
          sourceItem: selectedVersion || series.sourceItem,
          selectedVersionId: selectedVersion?.id || series.selectedVersionId || '',
          activeVersionId: selectedVersion?.id || series.activeVersionId || '',
          languageCode,
          languageName,
          metadata: {
            ...(episode.metadata || {}),
            languageCode,
            languageName,
          },
        }));
        if (cancelled) return;
        setEpisodes(nextEpisodes);
        setStatus(nextEpisodes.length ? '' : 'No episodes were found for this audio version.');
        setEpisodeState(getSeriesDetailState({ episodes: nextEpisodes }));
      } catch (error) {
        if (!cancelled) {
          setStatus(error.message || 'Series episodes could not be loaded.');
          setEpisodeState('error');
        }
      }
    }

    loadXtreamEpisodes();

    return () => {
      cancelled = true;
    };
  }, [selectedLanguageLabel, selectedVersion, series]);

  const seasons = useMemo(() => groupEpisodesBySeason(episodes), [episodes]);
  const selectedSeason = useMemo(
    () => seasons.find((season) => season.seasonNumber === selectedSeasonNumber) || seasons[0] || null,
    [seasons, selectedSeasonNumber],
  );
  const artwork = getArtwork(activeSeries) || getArtwork(series);
  const backdropArtwork = getBackdropArtwork(activeSeries) || getBackdropArtwork(series);
  const description = getSeriesDescription(activeSeries);
  const providerCastMembers = useMemo(() => getSeriesCast(activeSeries), [activeSeries]);
  const castMembers = useMemo(() => mergeCastMembers(providerCastMembers, tmdbCastMembers), [providerCastMembers, tmdbCastMembers]);
  const visibleCastMembers = showAllCast ? castMembers : castMembers.slice(0, 8);
  const metadataParts = getSeriesMetadataParts(activeSeries, selectedVersion, versions, seasons, episodes);
  const castSearchTitle = activeSeries?.displayTitle || activeSeries?.cleanTitle || activeSeries?.seriesTitle || activeSeries?.title || series?.title || '';

  // Lazily fetch real headshots from TMDB for name-only cast (see MovieDetail).
  useEffect(() => {
    if (!castSearchTitle) return undefined;
    let cancelled = false;
    fetchTmdbCast({ mediaType: 'series', title: castSearchTitle, year: getSeriesYear(activeSeries) }).then((cast) => {
      if (cancelled || !cast.length) return;
      setTmdbCastMembers(cast.map((person) => ({ name: person.name, image: person.photo || '', character: person.character || '' })));
    });
    return () => { cancelled = true; };
  }, [castSearchTitle, activeSeries]);

  useEffect(() => {
    if (!seasons.length) return;
    if (!seasons.some((season) => season.seasonNumber === selectedSeasonNumber)) {
      setSelectedSeasonNumber(seasons[0].seasonNumber);
    }
  }, [seasons, selectedSeasonNumber]);

  if (!series) return null;

  function selectVersion(version) {
    setSelectedVersionId(version.id);
    onSelectLanguage?.(series, version);
  }

  function getPlayableEpisode(episode) {
    return withSavedWatchProgress(history, withSeriesVersionContext(episode, {
      series: activeSeries,
      episodes,
      versions,
      selectedVersion,
      artwork,
    }));
  }

  const resumeCandidates = (selectedSeason?.episodes || [])
    .map((episode) => {
      const playableEpisode = getPlayableEpisode(episode);
      return {
        episode,
        playableEpisode,
        watchProgress: getWatchProgress(history, playableEpisode),
      };
    })
    .filter((candidate) => candidate.watchProgress && !candidate.watchProgress.completed)
    .sort((left, right) => (
      Date.parse(right.watchProgress.watchedAt || '') - Date.parse(left.watchProgress.watchedAt || '')
    ));
  const primaryEpisode = resumeCandidates[0]?.episode || selectedSeason?.episodes?.[0] || null;
  const primaryPlayableEpisode = primaryEpisode ? getPlayableEpisode(primaryEpisode) : null;
  const primaryWatchProgress = primaryPlayableEpisode ? getWatchProgress(history, primaryPlayableEpisode) : null;

  return (
    <AnimatePresence>
      <motion.div
        className="catalog-detail-layer series-catalog-detail-layer"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        <div className="catalog-detail-page">
          <div className="catalog-detail-backdrop-art">
            <ProxiedArtwork src={backdropArtwork} fallbackSrc={artwork} fallback={null} />
          </div>
          <div className="catalog-detail-gradient" />

          <header className="catalog-detail-topbar">
            <button type="button" className="catalog-round-button" onClick={onClose} aria-label="Back to series">
              <ChevronLeft size={22} />
            </button>
          </header>

          <section className="catalog-detail-hero">
            <div className="catalog-detail-copy">
              <span className="eyebrow">Series</span>
              <h1 dir={getSeriesTextDirection(activeSeries?.displayTitle || activeSeries?.title || series.title)}>
                {activeSeries?.displayTitle || activeSeries?.title || series.title}
              </h1>
              <div className="catalog-detail-facts">
                <span>{selectedLanguageLabel}</span>
                <span>{episodes.length || 0} episodes</span>
                <span>{versions.length || 1} version{versions.length === 1 ? '' : 's'}</span>
              </div>
              {metadataParts.length ? (
                <div className="catalog-metadata-strip">
                  {metadataParts.map((part) => <span key={part}>{part}</span>)}
                </div>
              ) : null}
              <div className={`catalog-detail-description ${showFullDescription ? 'expanded' : ''}`}>
                <p dir={getSeriesTextDirection(description)}>{description}</p>
                {description.length > 220 ? (
                  <button type="button" onClick={() => setShowFullDescription((current) => !current)}>
                    {showFullDescription ? 'Read Less' : 'Read More'}
                  </button>
                ) : null}
              </div>
              <div className="catalog-detail-cta-row">
                {primaryPlayableEpisode ? (
                  <button type="button" className="catalog-detail-primary" onClick={() => onPlayEpisode(primaryPlayableEpisode)}>
                    <span className="catalog-play-icon" />
                    {primaryWatchProgress && !primaryWatchProgress.completed
                      ? `Resume S${primaryEpisode.seasonNumber || 1} E${primaryEpisode.episodeNumber || 1} at ${formatPlaybackTime(primaryWatchProgress.progressSeconds)}`
                      : (primaryWatchProgress?.completed ? 'Play Again' : 'Play')}
                  </button>
                ) : null}
                {onToggleFavorite ? (
                  <button type="button" className={`catalog-detail-list-button${isFavorite ? ' is-active' : ''}`} aria-pressed={isFavorite} onClick={() => onToggleFavorite(series)}>
                    <Heart size={17} fill={isFavorite ? 'currentColor' : 'none'} /> {isFavorite ? 'In Watchlist' : 'Watchlist'}
                  </button>
                ) : null}
              </div>
            </div>
            <div className="catalog-detail-poster" aria-hidden="true">
              <ProxiedArtwork src={artwork} fallbackSrc={backdropArtwork} fallback={null} />
            </div>
          </section>

          <section className={`catalog-detail-grid series-detail-grid ${castMembers.length ? '' : 'no-cast'}`}>
            {castMembers.length ? (
              <div className="catalog-detail-card">
                <div className="catalog-card-heading">
                  <h2><Users size={18} /> Cast</h2>
                  <span>{castMembers.length} people</span>
                </div>
                <div className="catalog-cast-list">
                  {visibleCastMembers.map((member) => {
                    const castPhoto = member.image || '';
                    return (
                    <span key={member.name}>
                      <b>
                        {castPhoto
                          ? <ProxiedArtwork src={castPhoto} className="cast-photo" fallback={getCastInitials(member.name)} />
                          : getCastInitials(member.name)}
                      </b>
                      <strong>{member.name}</strong>
                      {member.character ? <small>{member.character}</small> : null}
                    </span>
                    );
                  })}
                  {castMembers.length > 8 ? (
                    <button type="button" className="catalog-compact-toggle" onClick={() => setShowAllCast((current) => !current)}>
                      {showAllCast ? 'Show Less Cast' : `Show All Cast (${castMembers.length})`}
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {versions.length > 1 ? <div className="catalog-detail-card catalog-versions-card">
              <div className="catalog-card-heading">
                <h2><Languages size={18} /> Versions</h2>
                <span>{selectedLanguageLabel}</span>
              </div>
              <div className="catalog-version-list">
                {visibleVersions.map((version) => {
                  const isSelected = version.id === selectedVersion?.id;
                  const episodeCount = isSelected
                    ? episodes.length
                    : getMediaVersionEpisodes(series, version).length || version.episodes?.length || 0;
                  return (
                    <button
                      type="button"
                      key={version.id || version.languageCode}
                      className={isSelected ? 'active' : ''}
                      onClick={() => selectVersion(version)}
                    >
                      <span>{getVersionCode(version)}</span>
                      <strong>{getVersionDisplayTitle(series, version)}</strong>
                      <small>{episodeCount || 0}</small>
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
            </div> : null}

            <div className="catalog-detail-card series-episodes-card">
              <div className="catalog-card-heading">
                <h2>Seasons</h2>
                <span>
                  {selectedSeason
                    ? selectedSeason.seasonNumber === null
                      ? 'Unnumbered'
                      : selectedSeason.seasonNumber === 0
                        ? 'Specials'
                        : `Season ${selectedSeason.seasonNumber}`
                    : selectedLanguageLabel}
                </span>
              </div>
              {seasons.length ? (
                <>
                  <div className="catalog-season-tabs" aria-label="Seasons">
                    {seasons.map((season) => (
                      <button
                        type="button"
                        key={season.seasonNumber}
                        className={season.seasonNumber === selectedSeason?.seasonNumber ? 'active' : ''}
                        onClick={() => setSelectedSeasonNumber(season.seasonNumber)}
                      >
                        {season.seasonNumber === null ? 'Unnumbered' : season.seasonNumber === 0 ? 'Specials' : `Season ${season.seasonNumber}`}
                      </button>
                    ))}
                  </div>
                  <div className="catalog-detail-episode-list">
                    {(selectedSeason?.episodes || []).map((episode) => {
                      const episodeArtwork = getArtwork(episode) || artwork;
                      const episodeRuntime = getEpisodeRuntime(episode);
                      const playableEpisode = getPlayableEpisode(episode);
                      const watchProgress = getWatchProgress(history, playableEpisode);
                      return (
                        <button
                          type="button"
                          className={`catalog-detail-episode${watchProgress ? ' has-watch-progress' : ''}${watchProgress?.completed ? ' is-watched' : ''}`}
                          key={`${selectedVersion?.id || 'default'}-${episode.id}`}
                          style={watchProgress ? { '--watch-progress': `${watchProgress.completed ? 100 : watchProgress.percent}%` } : undefined}
                          onClick={() => onPlayEpisode(playableEpisode)}
                        >
                          <div className="catalog-episode-thumb">
                            <ProxiedArtwork src={episodeArtwork} fallback={null} />
                            <span className="catalog-small-play" />
                          </div>
                          <div>
                            <small>
                              {episode.seasonNumber === null
                                ? 'Unnumbered episode'
                                : episode.seasonNumber === 0
                                  ? `Specials${episode.episodeNumber === null ? '' : ` · Episode ${episode.episodeNumber}`}`
                                  : `Season ${episode.seasonNumber}${episode.episodeNumber === null ? '' : `, Episode ${episode.episodeNumber}`}`}
                              {episodeRuntime ? ` · ${episodeRuntime}` : ''}
                            </small>
                            <strong dir={getSeriesTextDirection(episode.episodeTitle || episode.title)}>
                              {episode.episodeTitle || episode.title}
                            </strong>
                            {watchProgress ? (
                              <span className={`catalog-watch-status${watchProgress.completed ? ' is-complete' : ''}`}>
                                {watchProgress.completed ? <CheckCircle2 size={14} /> : <Clock3 size={14} />}
                                <span>
                                  {watchProgress.completed
                                    ? `Watched ${watchProgress.watchedAtLabel}`
                                    : `${watchProgress.percent}% watched · Resume at ${formatPlaybackTime(watchProgress.progressSeconds)} · ${watchProgress.watchedAtLabel}`}
                                </span>
                              </span>
                            ) : null}
                            {episode.description ? <p>{episode.description}</p> : null}
                          </div>
                          {onDownloadEpisode ? (
                            <span
                              className="catalog-episode-download"
                              role="button"
                              tabIndex={0}
                              aria-label={`Download ${episode.episodeTitle || episode.title || 'episode'}`}
                              onClick={(event) => {
                                event.stopPropagation();
                                onDownloadEpisode(playableEpisode);
                              }}
                              onKeyDown={(event) => {
                                if (event.key !== 'Enter' && event.key !== ' ') return;
                                event.preventDefault();
                                event.stopPropagation();
                                onDownloadEpisode(playableEpisode);
                              }}
                            >
                              <Download size={16} />
                            </span>
                          ) : null}
                          <Play size={18} fill="currentColor" />
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <p className={`catalog-detail-empty is-${episodeState}`}>
                  {status || 'No episodes were found for this version.'}
                </p>
              )}
            </div>
          </section>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
