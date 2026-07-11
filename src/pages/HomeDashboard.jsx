import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

// Stable reference for the "no recent items" case below. A fresh `[]`
// literal on every render breaks LibrarySection's categoryGroups memo (which
// depends on this prop), forcing it to re-group and re-sort the entire
// catalog (100k+ items, locale-aware title sort) on every unrelated
// HomeDashboard re-render, e.g. the ~5s playback-progress autosave tick.
const EMPTY_RECENT_ITEMS = [];
import DashboardSidebar from '../components/DashboardSidebar.jsx';
import DownloadsSection from '../components/DownloadsSection.jsx';
import FavoritesSection from '../components/FavoritesSection.jsx';
import LibrarySection from '../components/LibrarySection.jsx';

// These are only shown after a user action (opening account settings, adding a
// playlist, or selecting a movie/series), so they are split out of the main
// dashboard chunk instead of being paid for on first load.
const IptvAccountModal = lazy(() => import('../components/IptvAccountModal.jsx'));
const IptvPlaylistsModal = lazy(() => import('../components/IptvPlaylistsModal.jsx'));
const BugReportModal = lazy(() => import('../components/BugReportModal.jsx'));
const MovieDetail = lazy(() => import('../components/MovieDetail.jsx'));
const SeriesDetail = lazy(() => import('../components/SeriesDetail.jsx'));
import { fetchM3uPlaylist } from '../services/playlistService.js';
import { syncSubscriptionStatus, syncSubscriptionStatusThrottled } from '../services/subscriptionService.js';
import {
  getFavoriteKey,
  getHistoryFamilyKey,
  getHistoryKey,
  getHistoryMediaType,
  hasActiveNexoraPlusPackage,
  isUnfinishedProgress,
} from '../services/userDataService.js';
import {
  getMediaLanguageCode,
  getMediaLanguageLabel,
  getMediaLanguageVersions,
  getMediaVersionEpisodes,
  getMediaVersionSelectionKey,
  getLiveChannelIdentity,
  getSelectedMediaVersion,
} from '../services/seriesService.js';
import { describeXtreamImportWarning, extractXtreamCredentialsFromUrl, fetchXtreamPlaylist } from '../services/xtreamService.js';
import { isDevPremiumBypassEnabled } from '../services/isDevPremiumBypass.js';

const DOWNLOADS_DESKTOP_REQUIRED_MESSAGE = 'Run Nexora in Electron to save this item for offline playback.';
const NO_DOWNLOAD_SOURCE_MESSAGE = 'This item does not expose a downloadable movie or episode stream.';

function uniqueById(items) {
  return Array.from(new Map(items.map((item) => [item.id, item])).values());
}

function getStreamFormatFromUrl(url) {
  try {
    const output = new URL(url).searchParams.get('output')?.toLowerCase() || '';
    return output === 'm3u8' ? 'm3u8' : 'ts';
  } catch {
    return 'ts';
  }
}

function getGroupedCatalogKey(item) {
  return getFavoriteKey(item);
}

function getLiveSourceLabel(item, fallback = 'normal category') {
  return item?._liveSelectionSource || fallback;
}

function compactLiveIdentity(identity = {}) {
  return {
    displayName: identity.displayName || '',
    streamId: identity.streamId || '',
    category: identity.category || '',
    tvgId: identity.tvgId || '',
    key: identity.sourceKey || identity.id || '',
  };
}

function liveIdentitiesMatch(clicked, final) {
  if (!clicked || !final) return true;
  if (clicked.id && final.id && clicked.id === final.id) return true;
  if (clicked.streamId && final.streamId && clicked.streamId === final.streamId) return true;
  if (clicked.tvgId && final.tvgId && clicked.tvgId === final.tvgId) return true;
  return false;
}

function getDownloadStreamUrl(item) {
  return String(item?.streamUrl || item?.url || item?.metadata?.streamUrl || '').trim();
}

function getDownloadHeaders(item) {
  const metadata = item?.metadata || {};
  const configuredHeaders = item?.headers || metadata.headers || {};
  const headers = { ...configuredHeaders };
  const authorization = item?.authorization || metadata.authorization || metadata.authToken || metadata.token || '';
  const referer = item?.referer || item?.referrer || metadata.referer || metadata.referrer || '';
  const origin = item?.origin || metadata.origin || '';
  const userAgent = item?.userAgent || metadata.userAgent || '';

  if (authorization && !headers.Authorization) {
    headers.Authorization = /^Bearer\s/i.test(authorization) ? authorization : `Bearer ${authorization}`;
  }
  if (referer && !headers.Referer) headers.Referer = referer;
  if (origin && !headers.Origin) headers.Origin = origin;
  if (userAgent && !headers['User-Agent']) headers['User-Agent'] = userAgent;

  return Object.fromEntries(
    Object.entries(headers).filter(([, value]) => typeof value === 'string' && value.trim()),
  );
}

function getDownloadPoster(item) {
  return (
    item?.seriesArtworkUrl ||
    item?.coverUrl ||
    item?.posterUrl ||
    item?.logoUrl ||
    item?.imageUrl ||
    item?.thumbnailUrl ||
    item?.sourceSeries?.coverUrl ||
    item?.sourceSeries?.posterUrl ||
    item?.sourceItem?.coverUrl ||
    item?.sourceItem?.posterUrl ||
    ''
  );
}

function getDownloadTitle(item) {
  if (item?.type === 'series') {
    const seriesTitle = item.seriesTitle || item.metadata?.seriesTitle || item.title || 'Episode';
    const seasonNumber = String(item.seasonNumber || 1).padStart(2, '0');
    const episodeNumber = String(item.episodeNumber || 1).padStart(2, '0');
    const episodeTitle = item.episodeTitle && item.episodeTitle !== item.title ? ` - ${item.episodeTitle}` : '';
    return `${seriesTitle} S${seasonNumber}E${episodeNumber}${episodeTitle}`;
  }
  return item?.title || 'Nexora media';
}

export default function HomeDashboard({ user, userData, nexoraTheme, activeSection, onThemeChange, onSectionChange, onPlay }) {
  const [selectedMovie, setSelectedMovie] = useState(null);
  const [selectedSeries, setSelectedSeries] = useState(null);
  const [activeModal, setActiveModal] = useState('none');
  const [openPremiumOnAccount, setOpenPremiumOnAccount] = useState(false);

  const openPremiumUpgrade = useCallback(() => {
    setOpenPremiumOnAccount(true);
    setActiveModal('account');
  }, []);
  const currentSection = ['movie', 'series', 'live', 'favorites', 'downloads', 'search'].includes(activeSection) ? activeSection : 'movie';
  const {
    downloads,
    favorites,
    history,
    playlists,
    settings,
    toggleFavoriteItem,
    addPlaylist,
    updatePlaylist,
    removePlaylist,
    addDownloadRecord,
    removeDownloadRecord,
    removeHistoryEntry,
    updateSettings,
  } = userData;
  const importedItems = useMemo(
    () => uniqueById(playlists.flatMap((playlist) => playlist.items || [])),
    [playlists],
  );

  // Refresh premium status from Supabase on app load — local settings only
  // ever reflect what was last synced, and nothing else tells the app a
  // subscription changed. See syncSubscriptionStatus for why this can't just
  // be a cached read. Also synced when the Upgrade to Premium modal opens
  // (IptvAccountModal).
  useEffect(() => {
    if (!user?.id) return;
    syncSubscriptionStatus(user.id, updateSettings).catch((error) => {
      console.error('Nexora subscription sync: unexpected error:', error);
    });
  }, [user?.id, updateSettings]);

  // Also refresh on window refocus — catches the common case of paying in
  // the external browser (the checkout is a hosted Stripe page, opened via
  // window.open/shell.openExternal, not in-app) and switching back to
  // Nexora, without requiring a manual reload. Throttled inside
  // syncSubscriptionStatusThrottled so ordinary alt-tabbing doesn't hammer
  // Supabase.
  useEffect(() => {
    if (!user?.id) return undefined;
    function handleFocus() {
      syncSubscriptionStatusThrottled(user.id, updateSettings).catch((error) => {
        console.error('Nexora subscription sync: unexpected error:', error);
      });
    }
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [user?.id, updateSettings]);

  // Large Xtream panels can list hundreds of thousands of streams. Grouping
  // that many items (title cleanup, version matching) on the main thread can
  // freeze the UI for seconds, so it runs in a worker instead. See
  // src/workers/catalogGroupingWorker.js.
  const [liveItems, setLiveItems] = useState([]);
  const [movieItems, setMovieItems] = useState([]);
  const [seriesShows, setSeriesShows] = useState([]);
  const [isCatalogLoading, setIsCatalogLoading] = useState(true);
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef(0);

  const showToast = useCallback((message) => {
    const text = String(message || '').trim();
    if (!text) return;
    setToast(text);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 4200);
  }, []);

  useEffect(() => () => window.clearTimeout(toastTimerRef.current), []);
  const groupingWorkerRef = useRef(null);
  const groupingRequestIdRef = useRef(0);

  useEffect(() => {
    const worker = new Worker(new URL('../workers/catalogGroupingWorker.js', import.meta.url), { type: 'module' });
    groupingWorkerRef.current = worker;
    worker.onmessage = (event) => {
      const { requestId, liveItems: nextLive, movieItems: nextMovies, seriesShows: nextSeries, error } = event.data || {};
      if (requestId !== groupingRequestIdRef.current) return;
      if (error) {
        console.error('Nexora catalog grouping failed.', error);
        setIsCatalogLoading(false);
        return;
      }
      setLiveItems(nextLive || []);
      setMovieItems(nextMovies || []);
      setSeriesShows(nextSeries || []);
      setIsCatalogLoading(false);
    };
    worker.onerror = (event) => {
      console.error('Nexora catalog grouping worker failed to run.', event.message || event);
      setIsCatalogLoading(false);
    };
    return () => worker.terminate();
  }, []);

  useEffect(() => {
    const worker = groupingWorkerRef.current;
    if (!worker) return;
    setIsCatalogLoading(true);
    groupingRequestIdRef.current += 1;
    worker.postMessage({ requestId: groupingRequestIdRef.current, importedItems });
  }, [importedItems]);

  const groupedCatalogItems = useMemo(
    () => [...movieItems, ...seriesShows],
    [movieItems, seriesShows],
  );

  const favoriteLookup = useMemo(() => {
    const byId = new Map();
    const byKey = new Map();

    for (const favorite of favorites) {
      if (!favorite?.id) continue;
      byId.set(favorite.id, favorite);

      const favoriteKey = getFavoriteKey(favorite);
      if (favoriteKey && !byKey.has(favoriteKey)) {
        byKey.set(favoriteKey, favorite);
      }
    }

    return { byId, byKey };
  }, [favorites]);

  const favoriteResolverMaps = useMemo(() => {
    const currentItems = new Map();
    const currentItemsByFavoriteKey = new Map();
    const groupedItemsByFamily = new Map();

    for (const item of liveItems) {
      if (item?.id) currentItems.set(item.id, item);
      const favoriteKey = getFavoriteKey(item);
      if (favoriteKey && !currentItemsByFavoriteKey.has(favoriteKey)) {
        currentItemsByFavoriteKey.set(favoriteKey, item);
      }
    }

    for (const item of groupedCatalogItems) {
      if (item?.id) currentItems.set(item.id, item);
      const favoriteKey = getFavoriteKey(item);
      if (favoriteKey && !currentItemsByFavoriteKey.has(favoriteKey)) {
        currentItemsByFavoriteKey.set(favoriteKey, item);
      }
      const familyKey = getGroupedCatalogKey(item);
      if (familyKey && !groupedItemsByFamily.has(familyKey)) {
        groupedItemsByFamily.set(familyKey, item);
      }
    }

    return {
      currentItems,
      currentItemsByFavoriteKey,
      groupedItemsByFamily,
    };
  }, [groupedCatalogItems, liveItems]);

  const favoriteItems = useMemo(() => {
    const { currentItems, currentItemsByFavoriteKey, groupedItemsByFamily } = favoriteResolverMaps;
    const seenKeys = new Set();

    const resolvedFavorites = favorites.reduce((items, favorite) => {
      const favoriteKey = getFavoriteKey(favorite);
      const resolved = currentItemsByFavoriteKey.get(favoriteKey) || groupedItemsByFamily.get(favoriteKey) || currentItems.get(favorite.id) || favorite;
      if (!resolved?.id || !favoriteKey || seenKeys.has(favoriteKey)) return items;

      seenKeys.add(favoriteKey);
      items.push({
        ...resolved,
        favoriteKey,
      });
      return items;
    }, []);

    const dedupedFavorites = new Map();
    for (const item of resolvedFavorites) {
      const key = getGroupedCatalogKey(item) || item.id;
      if (!dedupedFavorites.has(key)) dedupedFavorites.set(key, item);
    }
    return Array.from(dedupedFavorites.values());
  }, [favoriteResolverMaps, favorites]);

  // liveById is rebuilt only when the (large, ~55k-item) live catalog itself
  // changes, not on every history write. History updates every ~5s during
  // playback (progress autosave); keying this Map off `history` too used to
  // rebuild it from the full catalog on that same cadence, freezing the main
  // thread for multiple seconds at a time while the player sat behind it.
  const liveById = useMemo(
    () => new Map(liveItems.map((item) => [item.id, item])),
    [liveItems],
  );

  const recentLiveItems = useMemo(() => {
    const seen = new Set();
    return (history || []).reduce((items, entry) => {
      if (entry?.type !== 'live' || !entry.id || seen.has(entry.id)) return items;
      const resolved = liveById.get(entry.id) || entry;
      if (resolved?.type !== 'live') return items;
      seen.add(entry.id);
      items.push(resolved);
      return items;
    }, []).slice(0, 24);
  }, [history, liveById]);

  // Same fix as liveById above: these lookup Maps only need to change when
  // the (130k+ item) movie/series catalog changes, not on every ~5s history
  // write from playback progress autosave.
  const movieByHistoryKey = useMemo(
    () => new Map(movieItems.map((item) => [getHistoryKey(item), item]).filter(([key]) => key)),
    [movieItems],
  );
  const seriesByFamilyKey = useMemo(
    () => new Map(seriesShows.map((show) => [getHistoryFamilyKey(show), show]).filter(([key]) => key)),
    [seriesShows],
  );

  const continueWatchingItems = useMemo(() => {
    const seen = new Set();

    return (history || []).reduce((items, entry) => {
      if (!isUnfinishedProgress(entry)) return items;
      const mediaType = getHistoryMediaType(entry);
      if (mediaType !== 'movie' && mediaType !== 'series' && mediaType !== 'episode') return items;

      const historyKey = getHistoryKey(entry);
      if (!historyKey || seen.has(historyKey)) return items;

      let resolved = entry;
      if (mediaType === 'movie') {
        resolved = movieByHistoryKey.get(historyKey) || entry;
      } else if (mediaType === 'series' || mediaType === 'episode') {
        const familyMatch = historyKey.match(/^series:([^:]+)/);
        const series = familyMatch ? seriesByFamilyKey.get(familyMatch[1]) : null;
        if (series) {
          resolved = {
            ...series,
            ...entry,
            seriesId: entry.seriesId || series.id,
            seriesTitle: entry.seriesTitle || series.title,
            coverUrl: entry.coverUrl || series.coverUrl,
            posterUrl: entry.posterUrl || series.posterUrl,
            logoUrl: entry.logoUrl || series.logoUrl,
            sourceSeries: entry.sourceSeries || series,
          };
        }
      }

      seen.add(historyKey);
      items.push({
        ...resolved,
        type: mediaType === 'movie' ? 'movie' : 'series',
        mediaType,
        historyKey,
        parentSeriesId: entry.parentSeriesId || entry.seriesId || resolved.seriesId || resolved.id || '',
        stableItemId: entry.stableItemId || entry.id || resolved.id || historyKey,
        seasonNumber: entry.seasonNumber || resolved.seasonNumber || entry.metadata?.seasonNumber || entry.metadata?.season,
        episodeNumber: entry.episodeNumber || resolved.episodeNumber || entry.metadata?.episodeNumber || entry.metadata?.episode,
        progressSeconds: entry.progressSeconds,
        durationSeconds: entry.durationSeconds,
        watchedAt: entry.watchedAt,
        resumeTime: entry.progressSeconds,
        streamUrl: entry.streamUrl || resolved.streamUrl,
        userAgent: entry.userAgent || resolved.userAgent,
        referer: entry.referer || resolved.referer,
        origin: entry.origin || resolved.origin,
        metadata: {
          ...(resolved.metadata || {}),
          ...(entry.metadata || {}),
        },
      });
      return items;
    }, []).slice(0, 24);
  }, [history, movieByHistoryKey, seriesByFamilyKey]);

  const movieContinueItems = useMemo(
    () => continueWatchingItems.filter((item) => getHistoryMediaType(item) === 'movie'),
    [continueWatchingItems],
  );

  const seriesContinueItems = useMemo(
    () => continueWatchingItems.filter((item) => {
      const mediaType = getHistoryMediaType(item);
      return mediaType === 'series' || mediaType === 'episode';
    }),
    [continueWatchingItems],
  );

  const visibleContinueItems = useMemo(() => {
    if (currentSection === 'movie') return movieContinueItems;
    if (currentSection === 'series') return seriesContinueItems;
    return [];
  }, [currentSection, movieContinueItems, seriesContinueItems]);

  const activeItems = useMemo(() => {
    if (currentSection === 'movie') return movieItems;
    if (currentSection === 'series') return seriesShows;
    if (currentSection === 'search') return groupedCatalogItems;
    return liveItems;
  }, [currentSection, groupedCatalogItems, liveItems, movieItems, seriesShows]);

  const counts = useMemo(
    () => ({
      live: liveItems.length,
      movie: movieItems.length,
      series: seriesShows.length,
      favorites: favoriteItems.length,
      downloads: downloads.length,
      playlists: playlists.length,
    }),
    [downloads.length, favoriteItems.length, liveItems.length, movieItems.length, playlists.length, seriesShows.length],
  );

  const getSeriesContext = useCallback((item) => {
    if (item.type !== 'series' || !item.streamUrl) return item;
    const series = seriesShows.find((show) => (
      show.id === item.seriesId ||
      show.title === item.seriesTitle ||
      show.episodes?.some((episode) => episode.id === item.id)
    ));
    if (!series?.episodes?.length) return item;
    const versions = getMediaLanguageVersions(series);
    const itemVersionId = item.selectedVersionId || item.activeVersionId || item.sourceItem?.id || '';
    const itemLanguageCode = item.languageCode ? getMediaLanguageCode(item) : '';
    const selectedVersion = (
      versions.find((version) => version.id === itemVersionId) ||
      versions.find((version) => itemLanguageCode && getMediaLanguageCode(version) === itemLanguageCode) ||
      getSelectedMediaVersion(series, settings.audioSelections || {})
    );
    const seriesEpisodes = getMediaVersionEpisodes(series, selectedVersion);
    const languageCode = getMediaLanguageCode(selectedVersion || item);
    const languageName = getMediaLanguageLabel(selectedVersion || item);
    const seriesArtworkUrl = series.coverUrl || series.posterUrl || series.logoUrl || '';

    return {
      ...item,
      seriesTitle: item.seriesTitle || series.title,
      seriesId: item.seriesId || series.id,
      seriesArtworkUrl,
      seriesEpisodes,
      sourceSeries: {
        ...series,
        episodes: seriesEpisodes,
        sourceItem: selectedVersion || series.sourceItem,
        selectedVersionId: selectedVersion?.id || series.selectedVersionId || '',
        activeVersionId: selectedVersion?.id || series.activeVersionId || '',
        languageCode,
        languageName,
      },
      seriesVersions: versions,
      sourceItem: selectedVersion || series.sourceItem,
      selectedVersionId: selectedVersion?.id || series.selectedVersionId || '',
      activeVersionId: selectedVersion?.id || series.activeVersionId || '',
      languageCode,
      languageName,
      metadata: {
        ...(item.metadata || {}),
        languageCode,
        languageName,
      },
    };
  }, [seriesShows, settings.audioSelections]);

  const getMovieContext = useCallback((item) => {
    if (item.type !== 'movie') return item;
    const versions = getMediaLanguageVersions(item);
    if (versions.length <= 1) return item;

    const selectedVersion = getSelectedMediaVersion(item, settings.audioSelections || {});
    const languageCode = getMediaLanguageCode(selectedVersion || item);
    const languageName = getMediaLanguageLabel(selectedVersion || item);

    return {
      ...item,
      streamUrl: selectedVersion?.streamUrl || item.streamUrl,
      userAgent: selectedVersion?.userAgent || item.userAgent,
      referer: selectedVersion?.referer || item.referer,
      origin: selectedVersion?.origin || item.origin,
      sourceItem: selectedVersion || item.sourceItem,
      selectedVersionId: selectedVersion?.id || item.selectedVersionId || '',
      activeVersionId: selectedVersion?.id || item.activeVersionId || '',
      languageCode,
      languageName,
      metadata: {
        ...(item.metadata || {}),
        ...(selectedVersion?.metadata || {}),
        languageCode,
        languageName,
      },
    };
  }, [settings.audioSelections]);

  const getLiveContext = useCallback((item) => {
    if (item.type !== 'live') return item;

    const clickedIdentity = getLiveChannelIdentity(item);
    const resolvedById = item.id ? liveItems.find((channel) => channel.id === item.id) : null;
    const resolvedByStreamId = !resolvedById && clickedIdentity.streamId
      ? liveItems.find((channel) => getLiveChannelIdentity(channel).streamId === clickedIdentity.streamId)
      : null;
    const resolvedByTvgId = !resolvedById && !resolvedByStreamId && clickedIdentity.tvgId
      ? liveItems.find((channel) => getLiveChannelIdentity(channel).tvgId === clickedIdentity.tvgId)
      : null;
    const resolved = resolvedById || resolvedByStreamId || resolvedByTvgId || item;
    const finalIdentity = getLiveChannelIdentity(resolved);
    const source = getLiveSourceLabel(item);
    const matched = liveIdentitiesMatch(clickedIdentity, finalIdentity);

    const payload = {
      source,
      clicked: compactLiveIdentity(clickedIdentity),
      final: compactLiveIdentity(finalIdentity),
      resolvedFrom: resolvedById ? 'id' : resolvedByStreamId ? 'stream_id' : resolvedByTvgId ? 'tvg-id' : 'clicked-object',
    };

    if (!matched) {
      console.warn('LIVE_TV_MAPPING_MISMATCH', payload);
    } else {
      console.info('LIVE_TV_SELECTION', payload);
    }

    return {
      ...resolved,
      _liveSelectionSource: source,
      _liveClickedIdentity: clickedIdentity,
      _liveFinalIdentity: finalIdentity,
      _liveResolvedFrom: payload.resolvedFrom,
    };
  }, [liveItems]);

  const getPlayableContext = useCallback((item) => {
    if (item.type === 'live') return getLiveContext(item);
    if (item.type === 'series') return getSeriesContext(item);
    if (item.type === 'movie') return getMovieContext(item);
    return item;
  }, [getLiveContext, getMovieContext, getSeriesContext]);

  const playMedia = useCallback((item) => {
    onPlay(getPlayableContext(item));
  }, [getPlayableContext, onPlay]);

  const requestDownload = useCallback(async (item) => {
    const media = getPlayableContext(item);
    const downloadUrl = getDownloadStreamUrl(media);

    if (!hasActiveNexoraPlusPackage(settings) && !isDevPremiumBypassEnabled()) {
      openPremiumUpgrade();
      return;
    }

    if (!window.nexora?.downloadMedia) {
      showToast(DOWNLOADS_DESKTOP_REQUIRED_MESSAGE);
      return;
    }

    if (!downloadUrl || media?.type === 'live') {
      showToast(NO_DOWNLOAD_SOURCE_MESSAGE);
      return;
    }

    try {
      const result = await window.nexora.downloadMedia({
        mediaId: media.id,
        url: downloadUrl,
        title: getDownloadTitle(media),
        type: media.type === 'series' ? 'episode' : 'movie',
        seriesTitle: media.seriesTitle || media.metadata?.seriesTitle || '',
        cleanTitle: media.seriesTitle || media.cleanTitle || media.metadata?.cleanTitle || media.title || '',
        language: getMediaLanguageLabel(media.sourceItem || media),
        languageName: getMediaLanguageLabel(media.sourceItem || media),
        languageCode: getMediaLanguageCode(media.sourceItem || media),
        version: media.sourceItem?.versionDisplayTitle || media.versionDisplayTitle || media.languageCode || '',
        seasonNumber: media.seasonNumber || null,
        episodeNumber: media.episodeNumber || null,
        poster: getDownloadPoster(media),
        headers: getDownloadHeaders(media),
      });

      if (result?.requiresPlus) {
        openPremiumUpgrade();
        return;
      }

      if (result?.cancelled) return;

      if (result?.ok && result.downloadRecord) {
        addDownloadRecord(result.downloadRecord);
        return;
      }

      showToast(result?.error || "Download failed");
    } catch (error) {
      showToast(error?.message || "Download failed");
    }
  }, [addDownloadRecord, getPlayableContext, openPremiumUpgrade, settings, showToast]);

  const toggleGroupedFavorite = useCallback((item) => {
    const itemKey = getFavoriteKey(item);
    const idMatch = favoriteLookup.byId.get(item.id);
    const existingFavorite = favoriteLookup.byKey.get(itemKey) || (getFavoriteKey(idMatch) === itemKey ? idMatch : null);
    toggleFavoriteItem(existingFavorite || item);
  }, [favoriteLookup, toggleFavoriteItem]);

  const handleSelectSeries = useCallback((series) => {
    setSelectedMovie(null);
    setSelectedSeries(series);
  }, []);

  const handleSelectSection = useCallback((section) => {
    setSelectedMovie(null);
    setSelectedSeries(null);
    onSectionChange(section);
  }, [onSectionChange]);

  const handleSelectMovie = useCallback((movie) => {
    setSelectedSeries(null);
    setSelectedMovie(movie);
  }, []);

  const playMovie = useCallback((movie) => {
    setSelectedMovie(null);
    onPlay(movie);
  }, [onPlay]);

  const playEpisode = useCallback((episode) => {
    setSelectedSeries(null);
    playMedia(episode);
  }, [playMedia]);

  const rememberSeriesLanguage = useCallback((series, version) => {
    const selectionKey = getMediaVersionSelectionKey(series);
    if (!selectionKey || !version?.id) return;

    updateSettings({
      audioSelections: {
        ...(settings.audioSelections || {}),
        [selectionKey]: version.id,
      },
    });
  }, [settings.audioSelections, updateSettings]);

  const rememberMovieLanguage = useCallback((movie, version) => {
    const selectionKey = getMediaVersionSelectionKey(movie);
    if (!selectionKey || !version?.id) return;

    updateSettings({
      audioSelections: {
        ...(settings.audioSelections || {}),
        [selectionKey]: version.id,
      },
    });
  }, [settings.audioSelections, updateSettings]);

  const reloadPlaylist = useCallback(async (playlist) => {
    if (playlist.sourceType === 'xtream') {
      const items = await fetchXtreamPlaylist(playlist.xtream || { serverUrl: playlist.sourceUrl }, playlist.name);
      updatePlaylist({
        ...playlist,
        items,
        itemCount: items.length,
        accountInfo: items.importInfo?.account || playlist.accountInfo || null,
        updatedAt: new Date().toISOString(),
      });
      const importWarning = describeXtreamImportWarning(items.importInfo?.failedCategories);
      if (importWarning) showToast(importWarning);
      return items.length;
    }

    if (!playlist.sourceUrl) {
      throw new Error('This playlist does not have a saved M3U URL.');
    }

    const xtreamCredentials = extractXtreamCredentialsFromUrl(playlist.sourceUrl);
    if (xtreamCredentials) {
      const xtreamImport = {
        ...xtreamCredentials,
        streamFormat: playlist.xtream?.streamFormat || getStreamFormatFromUrl(playlist.sourceUrl),
      };
      const items = await fetchXtreamPlaylist(xtreamImport, playlist.name);
      updatePlaylist({
        ...playlist,
        sourceType: 'xtream',
        xtream: xtreamImport,
        items,
        itemCount: items.length,
        accountInfo: items.importInfo?.account || playlist.accountInfo || null,
        updatedAt: new Date().toISOString(),
      });
      const importWarning = describeXtreamImportWarning(items.importInfo?.failedCategories);
      if (importWarning) showToast(importWarning);
      return items.length;
    }

    const items = await fetchM3uPlaylist(playlist.sourceUrl, playlist.name);
    updatePlaylist({
      ...playlist,
      items,
      itemCount: items.length,
      updatedAt: new Date().toISOString(),
    });
    return items.length;
  }, [updatePlaylist, showToast]);

  // Providers add new movies/series/channels without any push notification, so the
  // only way to pick them up is polling. Refs (not the playlists/reloadPlaylist
  // values themselves) back this interval so it can be set up once on mount instead
  // of restarting every time a reload updates playlist state.
  const playlistsRef = useRef(playlists);
  useEffect(() => {
    playlistsRef.current = playlists;
  }, [playlists]);

  const reloadPlaylistRef = useRef(reloadPlaylist);
  useEffect(() => {
    reloadPlaylistRef.current = reloadPlaylist;
  }, [reloadPlaylist]);

  useEffect(() => {
    const CHECK_INTERVAL_MS = 30 * 60 * 1000;
    const STALE_THRESHOLD_MS = 6 * 60 * 60 * 1000;

    const refreshStalePlaylists = () => {
      const now = Date.now();
      playlistsRef.current.forEach((playlist) => {
        const lastSyncedAt = playlist.updatedAt ? new Date(playlist.updatedAt).getTime() : 0;
        if (now - lastSyncedAt < STALE_THRESHOLD_MS) return;
        reloadPlaylistRef.current(playlist).catch(() => {});
      });
    };

    const intervalId = window.setInterval(refreshStalePlaylists, CHECK_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, []);

  return (
    <main className="dashboard-app">
      {toast ? (
        <div className="app-toast" role="status">
          <AlertTriangle size={16} />
          <span>{toast}</span>
          <button type="button" onClick={() => setToast('')} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      ) : null}
      <DashboardSidebar
        activeSection={currentSection}
        counts={counts}
        isCatalogLoading={isCatalogLoading}
        nexoraTheme={nexoraTheme}
        onOpenAccount={() => setActiveModal('account')}
        onOpenAdd={() => setActiveModal('playlists')}
        onOpenBugReport={() => setActiveModal('bug-report')}
        onSelectSection={handleSelectSection}
      />

      <section className="dashboard-page">
        <section className="content-shell dashboard-content-shell">
          {currentSection === 'favorites' ? (
            <FavoritesSection
              favorites={favoriteItems}
              onPlay={playMedia}
              onSelectMovie={handleSelectMovie}
              onSelectSeries={handleSelectSeries}
              onToggleFavorite={toggleGroupedFavorite}
              onDownload={requestDownload}
            />
          ) : currentSection === 'downloads' ? (
            <DownloadsSection
              downloads={downloads}
              settings={settings}
              onPlayOffline={onPlay}
              onDeleteDownload={removeDownloadRecord}
              onRequestUpgrade={openPremiumUpgrade}
            />
          ) : (
            <LibrarySection
              activeSection={currentSection}
              items={activeItems}
              favorites={favoriteItems}
              recentItems={currentSection === 'live' ? recentLiveItems : EMPTY_RECENT_ITEMS}
              continueItems={visibleContinueItems}
              onPlay={playMedia}
              onSelectMovie={handleSelectMovie}
              onSelectSeries={handleSelectSeries}
              onToggleFavorite={toggleGroupedFavorite}
              onRemoveContinue={removeHistoryEntry}
              onDownload={requestDownload}
              isCatalogLoading={isCatalogLoading}
            />
          )}
        </section>
      </section>

      <Suspense fallback={null}>
        {selectedMovie ? (
          <MovieDetail
            movie={selectedMovie}
            audioSelections={settings.audioSelections || {}}
            onClose={() => setSelectedMovie(null)}
            onPlayMovie={playMovie}
            onSelectLanguage={rememberMovieLanguage}
          />
        ) : null}

        {selectedSeries ? (
          <SeriesDetail
            series={selectedSeries}
            audioSelections={settings.audioSelections || {}}
            onClose={() => setSelectedSeries(null)}
            onPlayEpisode={playEpisode}
            onSelectLanguage={rememberSeriesLanguage}
            onDownloadEpisode={requestDownload}
          />
        ) : null}

        {activeModal === 'account' ? (
          <IptvAccountModal
            user={user}
            playlists={playlists}
            counts={counts}
            settings={settings}
            nexoraTheme={nexoraTheme}
            openPremiumModal={openPremiumOnAccount}
            onClose={() => { setActiveModal('none'); setOpenPremiumOnAccount(false); }}
            onOpenAdd={() => setActiveModal('playlists')}
            onThemeChange={onThemeChange}
            onUpdateSettings={updateSettings}
          />
        ) : null}

        {activeModal === 'playlists' ? (
          <IptvPlaylistsModal
            playlists={playlists}
            onClose={() => setActiveModal('none')}
            onImportPlaylist={addPlaylist}
            onReloadPlaylist={reloadPlaylist}
            onRemovePlaylist={removePlaylist}
          />
        ) : null}

        {activeModal === 'bug-report' ? (
          <BugReportModal onClose={() => setActiveModal('none')} />
        ) : null}
      </Suspense>
    </main>
  );
}
