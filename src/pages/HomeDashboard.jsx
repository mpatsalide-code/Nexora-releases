import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, X } from 'lucide-react';
import { motion } from 'framer-motion';

// Stable reference for empty collections. A fresh `[]` literal on every render
// causes library sections to redo work on unrelated state updates.
const EMPTY_RECENT_ITEMS = [];
const PREMIUM_HISTORY_KEY = 'nexoraPremiumDestination';
let combinedCatalogCache = [];
const EMPTY_FAVORITE_RESOLVER_MAPS = {
  currentItems: new Map(),
  currentItemsByFavoriteKey: new Map(),
  groupedItemsByFamily: new Map(),
};

function getCachedCombinedCatalog(first = EMPTY_RECENT_ITEMS, second = EMPTY_RECENT_ITEMS, third = EMPTY_RECENT_ITEMS) {
  const cached = combinedCatalogCache.find((entry) => (
    entry.first === first && entry.second === second && entry.third === third
  ));
  if (cached) return cached.value;

  const value = [...first, ...second, ...third];
  combinedCatalogCache.push({ first, second, third, value });
  // Search needs both Movie+Series and Live+Movie+Series combinations. Keep
  // those two current-generation views without recreating either on every
  // route change; the whole list is cleared atomically on catalog refresh.
  if (combinedCatalogCache.length > 2) combinedCatalogCache.shift();
  return value;
}
import DashboardSidebar from '../components/DashboardSidebar.jsx';
import AppShell from '../components/AppShell.jsx';
import ReferenceHomeSection from '../components/ReferenceHomeSection.jsx';
import SearchSection from '../components/SearchSection.jsx';
import LiveTvSection from '../components/LiveTvSection.jsx';
import MoviesSection from '../components/MoviesSection.jsx';
import SeriesSection from '../components/SeriesSection.jsx';
import DownloadsSection from '../components/DownloadsSection.jsx';
import FavoritesSection from '../components/FavoritesSection.jsx';
import SettingsSection, { clearTransientSettingsNavigationState } from '../components/SettingsSection.jsx';
import LibrarySection from '../components/LibrarySection.jsx';
import WhatsNewSection from '../components/WhatsNewSection.jsx';

// These are only shown after a user action (opening Premium/support or
// selecting a movie/series), so they are split out of the main dashboard chunk
// instead of being paid for on first load.
const BugReportModal = lazy(() => import('../components/BugReportModal.jsx'));
const MovieDetail = lazy(() => import('../components/MovieDetail.jsx'));
const SeriesDetail = lazy(() => import('../components/SeriesDetail.jsx'));
const PremiumUpgradeModal = lazy(() => import('../components/PremiumUpgradeModal.jsx'));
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
  getCleanSeriesTitle,
} from '../services/seriesService.js';
import { extractXtreamCredentialsFromUrl } from '../services/xtreamService.js';
import { isDevPremiumBypassEnabled } from '../services/isDevPremiumBypass.js';
import { createCatalogQueryCoordinator } from '../services/catalogQueryReliability.js';
import { scheduleDownload } from '../services/downloadManager.js';
import { formatDownloadBytes, resolveDownloadEstimate, normalizeStorageBytes } from '../services/downloadSizing.js';
import { getDownloadSourceId, getDownloadStreamUrl } from './downloadSourceModel.js';
import { observeProviderOperation } from '../services/providerHealth.js';
import { invalidateCatalogSearchIndex } from '../hooks/useCatalogSearch.js';
import { clearCatalogSearchTextCache } from '../services/catalogSearchTextCache.js';
import { createWatchlistResolverMaps, resolveWatchlistSeriesParent } from '../services/watchlistService.js';
import {
  getPremiumFeatureContext,
  isPremiumFeatureEnabled,
  isPremiumOnlySection,
} from '../services/premiumFeatureGate.js';

const DOWNLOADS_DESKTOP_REQUIRED_MESSAGE = 'Run Nexora in Electron to save this item for offline playback.';
const NO_DOWNLOAD_SOURCE_MESSAGE = 'This item does not expose a downloadable movie or episode stream.';

function getDownloadEstimate(media) {
  return resolveDownloadEstimate(media);
}

function getUniquePlaylistItems(playlists = []) {
  const itemLists = playlists
    // Xtream records are owned by CatalogStore; playlist.items is deliberately
    // empty for that source type and must never become a catalog fallback.
    .filter((playlist) => playlist?.sourceType !== 'xtream')
    .map((playlist) => (Array.isArray(playlist?.items) ? playlist.items : EMPTY_RECENT_ITEMS))
    .filter((items) => items.length);
  if (!itemLists.length) return EMPTY_RECENT_ITEMS;
  if (itemLists.length === 1) return itemLists[0];

  const byId = new Map();
  for (const items of itemLists) {
    for (const item of items) byId.set(item.id, item);
  }
  return Array.from(byId.values());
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

function HomeDashboard({
  user,
  userData,
  nexoraTheme,
  activeSection,
  onThemeChange,
  onSectionChange,
  onPlay,
  nowPlaying = null,
  onResumePlayer,
  onOpenProfileChooser,
  onOpenProfileManager,
  onSignOut,
  onCatalogUsable,
}) {
  const [selectedMovie, setSelectedMovie] = useState(null);
  const [selectedSeries, setSelectedSeries] = useState(null);
  const [activeModal, setActiveModal] = useState('none');
  const [premiumContext, setPremiumContext] = useState('');
  const [settingsResetToken, setSettingsResetToken] = useState(0);
  const [settingsInitialTab, setSettingsInitialTab] = useState('general');
  const premiumOriginSectionRef = useRef('home');
  const currentSection = ['home', 'movie', 'series', 'live', 'favorites', 'downloads', 'search', 'settings', 'whats_new'].includes(activeSection) ? activeSection : 'home';
  const premiumEnabled = isPremiumFeatureEnabled(
    userData?.settings || {},
    isDevPremiumBypassEnabled(),
  );

  const openPremiumUpgrade = useCallback((context = '', originSection = currentSection) => {
    premiumOriginSectionRef.current = originSection;
    clearTransientSettingsNavigationState();
    const originHistoryState = { ...window.history.state };
    delete originHistoryState[PREMIUM_HISTORY_KEY];
    window.history.replaceState(originHistoryState, '');
    window.history.pushState({ ...originHistoryState, [PREMIUM_HISTORY_KEY]: true }, '');
    setPremiumContext(context);
    setActiveModal('premium');
  }, [currentSection]);

  const closePremiumUpgrade = useCallback(() => {
    if (window.history.state?.[PREMIUM_HISTORY_KEY]) {
      window.history.back();
      return;
    }
    setActiveModal('none');
    setPremiumContext('');
    const returnSection = premiumOriginSectionRef.current;
    if (returnSection !== currentSection) onSectionChange(returnSection);
  }, [currentSection, onSectionChange]);

  useEffect(() => {
    function handlePremiumHistoryChange() {
      if (activeModal !== 'premium') return;
      setActiveModal('none');
      const returnSection = premiumOriginSectionRef.current;
      if (returnSection !== currentSection) onSectionChange(returnSection);
    }

    function handlePremiumBackShortcut(event) {
      if (activeModal !== 'premium') return;
      const isBack = event.key === 'BrowserBack' || (event.altKey && event.key === 'ArrowLeft');
      if (!isBack && event.key !== 'Escape') return;
      event.preventDefault();
      closePremiumUpgrade();
    }

    window.addEventListener('popstate', handlePremiumHistoryChange);
    window.addEventListener('keydown', handlePremiumBackShortcut);
    return () => {
      window.removeEventListener('popstate', handlePremiumHistoryChange);
      window.removeEventListener('keydown', handlePremiumBackShortcut);
    };
  }, [activeModal, closePremiumUpgrade, currentSection, onSectionChange]);
  const {
    downloads,
    ownerId,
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
  const m3uItems = useMemo(() => getUniquePlaylistItems(playlists), [playlists]);
  const [catalogPages, setCatalogPages] = useState({ live: [], movie: [], series: [] });
  const [catalogTotals, setCatalogTotals] = useState({ live: 0, movie: 0, series: 0 });
  const [catalogCategories, setCatalogCategories] = useState({ live: [], movie: [], series: [] });
  const catalogRequestRef = useRef(new Map());
  const catalogCoordinatorRef = useRef(createCatalogQueryCoordinator());

  // Xtream catalogs live in the main-process CatalogStore. Keep the renderer
  // view intentionally bounded: category pages receive a small first window
  // rather than relying on the empty `playlist.items` placeholder used for
  // persisted Xtream sources.
  useEffect(() => {
    let cancelled = false;
    // Clear the previous profile's bounded window before resolving the next
    // profile so a context switch can never flash stale catalog cards.
    setCatalogPages({ live: [], movie: [], series: [] });
    setCatalogTotals({ live: 0, movie: 0, series: 0 });
    setCatalogCategories({ live: [], movie: [], series: [] });
    catalogRequestRef.current.clear();
    const xtreamPlaylists = playlists.filter((playlist) => (
      playlist?.sourceType === 'xtream' && playlist.id
        && (playlist.profileId || settings?.activeProfileId || 'default') === (settings?.activeProfileId || 'default')
    ));
    if (!xtreamPlaylists.length || !window.nexora?.catalog?.getItems) {
      setCatalogPages({ live: [], movie: [], series: [] });
      return () => { cancelled = true; };
    }

    (async () => {
      for (const playlist of xtreamPlaylists) {
        const identity = {
          accountId: user?.id || 'anonymous',
          profileId: playlist.profileId || settings?.activeProfileId || 'default',
          playlistId: playlist.id,
        };
        for (const type of ['live', 'movie', 'series']) {
          const manifest = await window.nexora.catalog.getManifest(identity);
          const categories = await window.nexora.catalog.getCategories?.({ ...identity, type }) || [];
          const result = await window.nexora.catalog.getItems({ ...identity, type, offset: 0, limit: 200, sort: 'title', withMeta: true });
          if (cancelled) return;
          // A settled bounded CatalogStore query is the durable readiness
          // signal for Xtream sources. Renderer playlist items intentionally
          // remain empty, so startup must not use them as the readiness test.
          onCatalogUsable?.({
            accountId: identity.accountId,
            profileId: identity.profileId,
            sourceId: identity.playlistId,
            generation: manifest?.updatedAt || result?.generation || null,
          });
          const page = Array.isArray(result) ? result : result?.items;
          if (Array.isArray(page)) {
            setCatalogPages((current) => ({ ...current, [type]: page }));
            setCatalogTotals((current) => ({ ...current, [type]: Number(result?.total || manifest?.counts?.[type] || page.length) }));
          }
          setCatalogCategories((current) => ({ ...current, [type]: Array.isArray(categories) ? categories : [] }));
          const generation = manifest?.updatedAt || result?.generation || null;
          catalogCoordinatorRef.current.updateContext(type, {
            accountId: identity.accountId,
            profileId: identity.profileId,
            sourceId: identity.playlistId,
            generation,
          });
          catalogRequestRef.current.set(type, {
            identity,
            sourceId: identity.playlistId,
            offset: Array.isArray(page) ? page.length : 0,
            total: Number(manifest?.counts?.[type] || result?.total || 0),
            generation,
          });
        }
      }
    })().catch(() => {
      if (!cancelled) {
        setCatalogPages({ live: [], movie: [], series: [] });
        setCatalogTotals({ live: 0, movie: 0, series: 0 });
        setCatalogCategories({ live: [], movie: [], series: [] });
      }
    });
    return () => { cancelled = true; };
  }, [onCatalogUsable, playlists, settings?.activeProfileId, user?.id]);

  const loadMoreCatalog = useCallback(async (type) => {
    const request = catalogRequestRef.current.get(type);
    if (!request || request.loading || request.offset >= request.total) return;
    request.loading = true;
    try {
      const result = await window.nexora.catalog.getItems({ ...request.identity, type, offset: request.offset, limit: 200, sort: 'title', withMeta: true });
      const page = Array.isArray(result) ? result : result?.items;
      if (!Array.isArray(page) || !page.length) return;
      request.offset += page.length;
      setCatalogPages((current) => {
        const merged = [...(current[type] || []), ...page];
        // Keep a bounded forward window; CatalogStore remains the durable source.
        return { ...current, [type]: merged.length > 1200 ? merged.slice(-1200) : merged };
      });
    } finally {
      request.loading = false;
    }
  }, []);

  // Canonical full-store Movie query used by the filter/sort controls. The
  // renderer receives only one bounded page; CatalogStore applies search,
  // filters, ordering, and pagination before crossing IPC.
  const queryCatalog = useCallback(async ({ type = 'movie', search = '', filters = {}, sort = 'default', offset = 0 } = {}) => {
    const request = catalogRequestRef.current.get(type);
    if (!request || !window.nexora?.catalog?.getItems) return null;
    const query = { search, categoryId: filters.categoryId || filters.category || '', filters, sort };
    const requestToken = catalogCoordinatorRef.current.begin(type, query);
    const fetchPage = () => window.nexora.catalog.getItems({
      ...request.identity, type, search, categoryId: query.categoryId || undefined, filters, sort, offset, limit: 200, withMeta: true,
    });
    let result = await fetchPage();
    const observedGeneration = result?.generation || request.generation || null;
    if (observedGeneration !== request.generation) {
      request.generation = observedGeneration;
      catalogCoordinatorRef.current.updateContext(type, {
        accountId: request.identity.accountId,
        profileId: request.identity.profileId,
        sourceId: request.sourceId || request.identity.playlistId,
        generation: observedGeneration,
      });
      // Re-request only the visible range under the new generation.
      const refreshed = catalogCoordinatorRef.current.begin(type, query);
      result = await fetchPage();
      if (!catalogCoordinatorRef.current.isCurrent(refreshed)) return { stale: true, generation: observedGeneration };
    }
    if (!catalogCoordinatorRef.current.isCurrent(requestToken)) return { stale: true, generation: observedGeneration };
    return Array.isArray(result) ? { items: result, total: result.length, offset, limit: result.length, hasMore: false, generation: observedGeneration } : result;
  }, []);

  const searchCatalog = useCallback(async (query) => {
    const normalized = String(query || '').trim();
    if (!normalized || !window.nexora?.catalog?.getItems) return { items: [], total: 0 };
    const found = [];
    let total = 0;
    for (const [type, request] of catalogRequestRef.current.entries()) {
      const result = await window.nexora.catalog.getItems({ ...request.identity, type, search: normalized, offset: 0, limit: 200, sort: 'title', withMeta: true });
      const page = Array.isArray(result) ? result : result?.items;
      if (Array.isArray(page)) found.push(...page);
      total += Number(result?.total || 0);
    }
    return { items: found, total };
  }, []);

  const catalogItems = useMemo(
    () => [...(catalogPages.live || []), ...(catalogPages.movie || []), ...(catalogPages.series || [])],
    [catalogPages],
  );

  const importedItems = useMemo(
    () => getUniquePlaylistItems([{ items: m3uItems }, { items: catalogItems }]),
    [catalogItems, m3uItems],
  );

  // Refresh premium status from Supabase on app load — local settings only
  // ever reflect what was last synced, and nothing else tells the app a
  // subscription changed. See syncSubscriptionStatus for why this can't just
  // be a cached read. The standalone PremiumUpgradeModal also refreshes
  // status whenever the explicit upgrade destination opens.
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

  const indexedCatalog = useMemo(() => {
    const liveItems = []; const movieItems = []; const seriesShows = [];
    const groups = { live: new Map(), movie: new Map(), series: new Map() };
    for (const item of importedItems) {
      const bucket = item.type === 'live' ? liveItems : item.type === 'movie' ? movieItems : item.type === 'series' ? seriesShows : null;
      if (!bucket) continue;
      bucket.push(item);
      const section = item.type === 'live' ? 'live' : item.type === 'movie' ? 'movie' : 'series';
      const category = item.categoryId || item.metadata?.categoryId || item.metadata?.groupTitle || item.category || 'Recommended';
      if (!groups[section].has(category)) groups[section].set(category, []);
      groups[section].get(category).push(item.id);
    }
    const byId = new Map(importedItems.map((item) => [item.id, item]));
    const toGroups = (map) => Array.from(map, ([name, itemIds]) => ({
      id: name,
      name,
      count: itemIds.length,
      itemIds,
      // References into the one canonical collection, never cloned objects.
      items: itemIds.map((id) => byId.get(id)).filter(Boolean),
    }));
    const localGroups = { live: toGroups(groups.live), movie: toGroups(groups.movie), series: toGroups(groups.series) };
    const remoteGroups = Object.fromEntries(Object.entries(catalogCategories).map(([type, entries]) => [
      type,
      (entries || []).filter((entry) => Number(entry?.itemCount) > 0).map((entry) => ({
        id: String(entry.categoryId),
        name: entry.name,
        count: Number(entry.itemCount) || 0,
        items: [],
      })),
    ]));
    return { liveItems, movieItems, seriesShows, categoryGroups: {
      live: remoteGroups.live?.length ? remoteGroups.live : localGroups.live,
      movie: remoteGroups.movie?.length ? remoteGroups.movie : localGroups.movie,
      series: remoteGroups.series?.length ? remoteGroups.series : localGroups.series,
    } };
  }, [catalogCategories, importedItems]);
  const { liveItems, movieItems, seriesShows, categoryGroups } = indexedCatalog;
  const liveTotal = catalogTotals.live || liveItems.length;
  const movieTotal = catalogTotals.movie || movieItems.length;
  const seriesTotal = catalogTotals.series || seriesShows.length;
  const isCatalogLoading = false;
  const [catalogError] = useState('');
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(0);

  const showToast = useCallback((message, tone = 'info') => {
    const text = String(message || '').trim();
    if (!text) return;
    setToast({ text, tone });
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  useEffect(() => () => window.clearTimeout(toastTimerRef.current), []);
  const retryCatalogGrouping = useCallback(() => {}, []);

  const groupedCatalogItems = useMemo(
    () => (currentSection === 'search'
      ? getCachedCombinedCatalog(movieItems, seriesShows)
      : EMPTY_RECENT_ITEMS),
    [currentSection, movieItems, seriesShows],
  );
  const searchableCatalogItems = useMemo(
    () => (currentSection === 'search'
      ? getCachedCombinedCatalog(liveItems, movieItems, seriesShows)
      : EMPTY_RECENT_ITEMS),
    [currentSection, liveItems, movieItems, seriesShows],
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
    if (!favorites.length) return EMPTY_FAVORITE_RESOLVER_MAPS;
    return createWatchlistResolverMaps(favorites, {
      liveItems,
      movieItems,
      seriesShows,
    });
  }, [favorites, liveItems, movieItems, seriesShows]);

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
  const recentLiveIds = useMemo(() => new Set((history || []).filter((entry) => entry?.type === 'live' && entry.id).map((entry) => entry.id)), [history]);
  const liveById = useMemo(() => {
    if (!recentLiveIds.size) return new Map();
    const resolved = new Map();
    for (const item of liveItems) {
      if (recentLiveIds.has(item.id)) resolved.set(item.id, item);
      if (resolved.size === recentLiveIds.size) break;
    }
    return resolved;
  }, [liveItems, recentLiveIds]);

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
  const desiredMovieHistoryKeys = useMemo(() => new Set((history || [])
    .filter((entry) => getHistoryMediaType(entry) === 'movie' && isUnfinishedProgress(entry))
    .map(getHistoryKey).filter(Boolean)), [history]);
  const desiredSeriesFamilyKeys = useMemo(() => new Set((history || [])
    .filter((entry) => ['series', 'episode'].includes(getHistoryMediaType(entry)) && isUnfinishedProgress(entry))
    .map((entry) => getHistoryKey(entry).match(/^series:([^:]+)/)?.[1]).filter(Boolean)), [history]);
  const desiredSeriesProviderIds = useMemo(() => new Set((history || [])
    .filter((entry) => ['series', 'episode'].includes(getHistoryMediaType(entry)) && isUnfinishedProgress(entry))
    .map((entry) => {
      const explicit = entry.metadata?.providerSeriesId || entry.metadata?.xtreamSeriesId;
      if (explicit) return explicit;
      // Older normalized Xtream history encoded the parent Series id in the
      // stable history key but did not retain providerSeriesId in metadata.
      return getHistoryKey(entry).match(/^series:xtream-(.+)-episode-/)?.[1] || '';
    })
    .map((value) => String(value || '').trim())
    .filter(Boolean)), [history]);
  const movieByHistoryKey = useMemo(() => {
    const resolved = new Map();
    if (!desiredMovieHistoryKeys.size) return resolved;
    for (const item of movieItems) {
      const key = getHistoryKey(item);
      if (desiredMovieHistoryKeys.has(key)) resolved.set(key, item);
      if (resolved.size === desiredMovieHistoryKeys.size) break;
    }
    return resolved;
  }, [desiredMovieHistoryKeys, movieItems]);
  const seriesByFamilyKey = useMemo(() => {
    const resolved = new Map();
    if (!desiredSeriesFamilyKeys.size && !desiredSeriesProviderIds.size) return resolved;
    for (const show of seriesShows) {
      const key = getHistoryFamilyKey(show);
      if (desiredSeriesFamilyKeys.has(key)) resolved.set(key, show);
      const providerIds = new Set([
        show.metadata?.providerSeriesId,
        ...(show.metadata?.providerSeriesIds || []),
        ...((show.versions || []).map((version) => version.metadata?.providerSeriesId || version.metadata?.xtreamId)),
      ].map((value) => String(value || '').trim()).filter(Boolean));
      for (const providerId of providerIds) {
        if (desiredSeriesProviderIds.has(providerId)) resolved.set(`provider:${providerId}`, show);
      }
      if (resolved.size >= desiredSeriesFamilyKeys.size + desiredSeriesProviderIds.size) break;
    }
    return resolved;
  }, [desiredSeriesFamilyKeys, desiredSeriesProviderIds, seriesShows]);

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
        const providerId = entry.metadata?.providerSeriesId || entry.metadata?.xtreamSeriesId || entry.metadata?.xtreamId;
        const series = (familyMatch ? seriesByFamilyKey.get(familyMatch[1]) : null) ||
          (providerId ? seriesByFamilyKey.get(`provider:${providerId}`) : null);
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
        seasonNumber: entry.seasonNumber ?? resolved.seasonNumber ?? entry.metadata?.seasonNumber ?? entry.metadata?.season ?? null,
        episodeNumber: entry.episodeNumber ?? resolved.episodeNumber ?? entry.metadata?.episodeNumber ?? entry.metadata?.episode ?? null,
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

  const seriesContinueItems = useMemo(() => {
    const latestBySeries = new Map();

    for (const item of continueWatchingItems) {
      const mediaType = getHistoryMediaType(item);
      if (mediaType !== 'series' && mediaType !== 'episode') continue;

      const familyKey = (
        getHistoryFamilyKey(item.sourceSeries || item) ||
        item.parentSeriesId ||
        item.seriesId ||
        item.seriesTitle ||
        item.title
      );
      if (!familyKey) continue;

      const current = latestBySeries.get(familyKey);
      const itemWatchedAt = Date.parse(item.watchedAt || '') || 0;
      const currentWatchedAt = Date.parse(current?.watchedAt || '') || 0;
      if (!current || itemWatchedAt > currentWatchedAt) {
        latestBySeries.set(familyKey, item);
      }
    }

    return Array.from(latestBySeries.values())
      .sort((left, right) => (
        (Date.parse(right.watchedAt || '') || 0) - (Date.parse(left.watchedAt || '') || 0)
      ));
  }, [continueWatchingItems]);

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
    // Series Details can already carry a bounded, fully hydrated sourceSeries
    // object. Preserve it here: replacing it with the grouped catalog row
    // drops the provider metadata and reduces a multi-season list to the
    // currently indexed season before the player can render its selector.
    const navigationSeries = item.sourceSeries || series;
    const versions = getMediaLanguageVersions(navigationSeries);
    const itemVersionId = item.selectedVersionId || item.activeVersionId || item.sourceItem?.id || '';
    const itemLanguageCode = item.languageCode ? getMediaLanguageCode(item) : '';
    const selectedVersion = (
      versions.find((version) => version.id === itemVersionId) ||
      versions.find((version) => itemLanguageCode && getMediaLanguageCode(version) === itemLanguageCode) ||
      getSelectedMediaVersion(navigationSeries, settings.audioSelections || {})
    );
    const seriesEpisodes = getMediaVersionEpisodes(navigationSeries, selectedVersion);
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
        ...navigationSeries,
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
    const playable = getPlayableContext(item);
    onPlay(item?._watchlistReturnSection
      ? { ...playable, _watchlistReturnSection: item._watchlistReturnSection }
      : playable);
  }, [getPlayableContext, onPlay]);

  const requestDownload = useCallback(async (item) => {
    const activeAccountId = String(user?.id || ownerId || '').trim();
    const activeProfileId = String(userData?.settings?.activeProfileId || settings?.activeProfileId || 'default').trim() || 'default';
    const media = getPlayableContext(item);
    const downloadUrl = getDownloadStreamUrl(media);

    if (!hasActiveNexoraPlusPackage(settings) && !isDevPremiumBypassEnabled()) {
      openPremiumUpgrade('downloads');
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
      const existingDownload = downloads.find((download) => download.mediaId === media.id);
      const localEstimate = getDownloadEstimate(media) || Number(existingDownload?.fileSize || existingDownload?.totalBytes || 0) || 0;
      const estimate = await window.nexora.estimateDownload?.({ url: downloadUrl, headers: getDownloadHeaders(media) });
      const estimatedBytes = resolveDownloadEstimate(media, existingDownload, estimate?.contentBytes, estimate?.manifestBytes) || localEstimate;
      // Size and free space come from different sources. Do not let an
      // estimate response without freeBytes erase the live filesystem value.
      const storage = await window.nexora.getDownloadStorageInfo?.();
      const availableBytes = normalizeStorageBytes(storage?.freeBytes, storage?.totalBytes) || 0;
      const hasKnownShortfall = estimatedBytes > 0 && availableBytes > 0 && availableBytes < estimatedBytes;
      const confirmation = await window.nexora.confirmDialog?.({
        title: 'Download for offline playback?',
        message: hasKnownShortfall
          ? `Media size: ${formatDownloadBytes(estimatedBytes)}. Free space: ${formatDownloadBytes(availableBytes)}. Free ${formatDownloadBytes(estimatedBytes - availableBytes)} before downloading.`
          : `Media size: ${formatDownloadBytes(estimatedBytes)}. Free space: ${formatDownloadBytes(availableBytes)}.`,
        confirmLabel: hasKnownShortfall ? 'Cancel' : 'Download',
        cancelLabel: hasKnownShortfall ? 'Close' : 'Cancel',
        type: hasKnownShortfall ? 'warning' : 'info',
      });
      if (hasKnownShortfall || !confirmation?.confirmed) return;
      const downloadLabel = media.type === 'series'
        ? `${media.seriesTitle || 'Series'} S${String(media.seasonNumber || 1).padStart(2, '0')}E${String(media.episodeNumber || 1).padStart(2, '0')}`
        : getDownloadTitle(media);
      showToast(`Downloading ${downloadLabel}`);
      const result = await scheduleDownload({
        mediaId: media.id,
        downloadId: `${activeAccountId || 'account'}-${activeProfileId}-${media.id}`,
        accountId: activeAccountId,
        ownerId: activeAccountId,
        profileId: activeProfileId,
        sourceId: getDownloadSourceId(media) || String(playlists.find((playlist) => (
          playlist?.items?.some((playlistItem) => playlistItem?.id === media.id)
        ))?.id || '').trim(),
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
        durationSeconds: Number(media.durationSeconds || media.duration || media.metadata?.durationSeconds || 0) || 0,
        contentType: media.contentType || media.metadata?.contentType || '',
        poster: getDownloadPoster(media),
        headers: getDownloadHeaders(media),
      });

      if (result?.requiresPlus) {
        openPremiumUpgrade('downloads');
        return;
      }

      if (result?.cancelled) return;

      if (result?.ok && result.downloadRecord) {
        addDownloadRecord(result.downloadRecord);
        showToast(`${downloadLabel} is ready offline`, 'success');
        return;
      }

      showToast(result?.duplicate ? 'Already downloading' : (result?.error || "Download failed"), 'danger');
    } catch (error) {
      showToast(error?.message || "Download failed", 'danger');
    }
  }, [addDownloadRecord, downloads, getPlayableContext, openPremiumUpgrade, ownerId, playlists, settings, showToast, user?.id, userData?.settings?.activeProfileId]);

  const toggleGroupedFavorite = useCallback((item) => {
    if (!premiumEnabled) {
      openPremiumUpgrade('watchlist');
      return;
    }
    const itemKey = getFavoriteKey(item);
    const idMatch = favoriteLookup.byId.get(item.id);
    const existingFavorite = favoriteLookup.byKey.get(itemKey) || (getFavoriteKey(idMatch) === itemKey ? idMatch : null);
    toggleFavoriteItem(existingFavorite || item);
  }, [favoriteLookup, openPremiumUpgrade, premiumEnabled, toggleFavoriteItem]);

  const isGroupedFavorite = useCallback((item) => {
    if (!item) return false;
    const itemKey = getFavoriteKey(item);
    return favoriteLookup.byId.has(item.id) || (itemKey ? favoriteLookup.byKey.has(itemKey) : false);
  }, [favoriteLookup]);

  const handleSelectSeries = useCallback(async (series) => {
    setSelectedMovie(null);
    const immediateParent = resolveWatchlistSeriesParent(series, seriesShows);
    if (immediateParent) {
      setSelectedSeries(immediateParent);
      return;
    }

    // Watchlist records can refer to a Series episode while the parent Series
    // is outside the current bounded renderer window. Resolve only this
    // saved Series through the active CatalogStore identity; never hydrate the
    // full provider catalog or fall back to another profile/source.
    const request = catalogRequestRef.current.get('series');
    const searchTitle = getCleanSeriesTitle(series?.seriesTitle || series?.title || series?.name || '');
    if (!request || !searchTitle || !window.nexora?.catalog?.getItems) {
      setSelectedSeries(series);
      return;
    }
    const requestIdentity = request.identity;
    const result = await window.nexora.catalog.getItems({
      ...requestIdentity,
      type: 'series',
      search: searchTitle,
      offset: 0,
      limit: 200,
      sort: 'title',
      withMeta: true,
    });
    const candidates = Array.isArray(result) ? result : result?.items;
    const resolvedParent = resolveWatchlistSeriesParent(series, candidates);
    const currentRequest = catalogRequestRef.current.get('series');
    const sameIdentity = currentRequest?.identity?.accountId === requestIdentity.accountId
      && currentRequest?.identity?.profileId === requestIdentity.profileId
      && currentRequest?.identity?.playlistId === requestIdentity.playlistId;
    setSelectedSeries(sameIdentity ? (resolvedParent || series) : null);
  }, [seriesShows]);

  const handleSelectSection = useCallback((section) => {
    if (!premiumEnabled && isPremiumOnlySection(section)) {
      openPremiumUpgrade(getPremiumFeatureContext(section));
      return;
    }
    setSelectedMovie(null);
    setSelectedSeries(null);
    if (section === 'settings' && currentSection !== 'settings') {
      setSettingsInitialTab('general');
      setSettingsResetToken((value) => value + 1);
    }
    if (currentSection === 'settings' && section !== 'settings') {
      clearTransientSettingsNavigationState();
      setSettingsResetToken((value) => value + 1);
    }
    onSectionChange(section);
  }, [currentSection, onSectionChange, openPremiumUpgrade, premiumEnabled]);

  useEffect(() => {
    if (premiumEnabled || activeModal === 'premium' || !isPremiumOnlySection(currentSection)) return;
    openPremiumUpgrade(getPremiumFeatureContext(currentSection), 'home');
    onSectionChange('home');
  }, [activeModal, currentSection, onSectionChange, openPremiumUpgrade, premiumEnabled]);

  const openAccountSettings = useCallback(() => {
    setSelectedMovie(null);
    setSelectedSeries(null);
    clearTransientSettingsNavigationState();
    setSettingsInitialTab('account');
    setSettingsResetToken((value) => value + 1);
    onSectionChange('settings');
  }, [onSectionChange]);

  useEffect(() => {
    const handleGlobalSearchShortcut = (event) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      handleSelectSection('search');
    };
    window.addEventListener('keydown', handleGlobalSearchShortcut);
    return () => window.removeEventListener('keydown', handleGlobalSearchShortcut);
  }, [handleSelectSection]);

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
    // Release search-only ownership before fetching/building a replacement.
    // Waiting until the grouping worker published was too late: the old index,
    // old catalog, network result, persistence clone, and worker clone could
    // overlap and every later refresh retained another full generation.
    combinedCatalogCache = [];
    clearCatalogSearchTextCache();
    invalidateCatalogSearchIndex();

    if (playlist.sourceType === 'xtream') {
      if (!window.nexora?.catalog?.refresh) throw new Error('Catalog refresh is unavailable in this build.');
      const manifest = await observeProviderOperation('catalogLive', () => window.nexora.catalog.refresh({
        accountId: user?.id || 'anonymous',
        profileId: playlist.profileId || settings?.activeProfileId || 'default',
        playlistId: playlist.id,
        credentials: playlist.xtream || { serverUrl: playlist.sourceUrl },
      }));
      await updatePlaylist({
        ...playlist,
        items: [],
        itemCount: Object.values(manifest?.counts || {}).reduce((sum, count) => sum + count, 0),
        updatedAt: new Date().toISOString(),
      });
      return Object.values(manifest?.counts || {}).reduce((sum, count) => sum + count, 0);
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
      if (!window.nexora?.catalog?.refresh) throw new Error('Catalog refresh is unavailable in this build.');
      const manifest = await observeProviderOperation('catalog', () => window.nexora.catalog.refresh({
        accountId: user?.id || 'anonymous', profileId: playlist.profileId || settings?.activeProfileId || 'default', playlistId: playlist.id, credentials: xtreamImport,
      }));
      const itemCount = Object.values(manifest?.counts || {}).reduce((sum, count) => sum + count, 0);
      await updatePlaylist({
        ...playlist,
        sourceType: 'xtream',
        sourceUrl: xtreamImport.serverUrl,
        xtream: xtreamImport,
        items: [],
        itemCount,
        updatedAt: new Date().toISOString(),
      });
      return itemCount;
    }

    const items = await observeProviderOperation('catalog', () => fetchM3uPlaylist(playlist.sourceUrl, playlist.name));
    await updatePlaylist({
      ...playlist,
      items,
      itemCount: items.length,
      updatedAt: new Date().toISOString(),
    });
    return items.length;
  }, [settings?.activeProfileId, updatePlaylist, showToast, user?.id]);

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

  const ToastIcon = toast?.tone === 'success' ? CheckCircle2 : toast?.tone === 'danger' ? AlertTriangle : Download;
  const toastElement = toast ? (
    <div className="app-toast" role="status">
      <ToastIcon size={16} />
      <span>{toast.text}</span>
      <button type="button" onClick={() => setToast(null)} aria-label="Dismiss">
        <X size={14} />
      </button>
    </div>
  ) : null;

  const sidebar = (
    <DashboardSidebar
      activeSection={currentSection}
      counts={counts}
      isCatalogLoading={isCatalogLoading}
      isPremium={premiumEnabled}
      nexoraTheme={nexoraTheme}
      onOpenPremium={openPremiumUpgrade}
      onPremiumFeature={(feature) => openPremiumUpgrade(feature === 'favorites' ? 'watchlist' : feature)}
      onOpenBugReport={() => setActiveModal('bug-report')}
      onSelectSection={handleSelectSection}
      nowPlaying={nowPlaying}
      onResumePlayer={onResumePlayer}
      profile={((userData?.settings?.profiles || []).find((item) => item.profileId === userData?.settings?.activeProfileId) || userData?.settings?.profiles?.[0])}
      onOpenProfileChooser={onOpenProfileChooser}
      onOpenProfileManager={onOpenProfileManager}
      onOpenAccount={() => openAccountSettings()}
      onSignOut={onSignOut}
    />
  );

  return (
    <>
      <AppShell sidebar={sidebar} toast={toastElement}>
        <motion.div
          key={currentSection}
          className="dashboard-section-transition"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
        >
        {currentSection === 'home' ? (
            <ReferenceHomeSection
              user={user}
              profileAvatar={settings.profileAvatar}
              movies={movieItems}
              series={seriesShows}
              live={liveItems}
              continueItems={continueWatchingItems}
              favorites={favoriteItems}
              downloads={downloads}
              onPlay={playMedia}
              onSelectMovie={handleSelectMovie}
              onSelectSeries={handleSelectSeries}
              onSearch={() => handleSelectSection('search')}
              onOpenAccount={openAccountSettings}
              onOpenPremium={openPremiumUpgrade}
              onToggleFavorite={toggleGroupedFavorite}
              onDownload={requestDownload}
              onRemoveContinue={removeHistoryEntry}
              isFavorite={isGroupedFavorite}
              onViewSection={handleSelectSection}
            />
          ) : currentSection === 'live' ? (
            <LiveTvSection
              items={liveItems}
              categoryGroups={categoryGroups.live || EMPTY_RECENT_ITEMS}
              favorites={favoriteItems}
              onPlay={playMedia}
              onToggleFavorite={toggleGroupedFavorite}
              isCatalogLoading={isCatalogLoading}
              totalCount={liveTotal}
              onLoadMore={() => loadMoreCatalog('live')}
              onCatalogQuery={queryCatalog}
            />
          ) : currentSection === 'search' ? (
            <SearchSection
              userId={user?.id}
              profileId={settings?.activeProfileId || 'default'}
              items={searchableCatalogItems}
              onPlay={playMedia}
              onSelectMovie={handleSelectMovie}
              onSelectSeries={handleSelectSeries}
              isCatalogLoading={isCatalogLoading}
              onCatalogSearch={searchCatalog}
            />
          ) : currentSection === 'movie' ? (
            <MoviesSection
              user={user}
              items={movieItems}
              categoryGroups={categoryGroups.movie || EMPTY_RECENT_ITEMS}
              favorites={favoriteItems}
              isCatalogLoading={isCatalogLoading}
              catalogError={catalogError}
              onRetryCatalog={retryCatalogGrouping}
              onSelectMovie={handleSelectMovie}
              onToggleFavorite={toggleGroupedFavorite}
              onSearch={() => handleSelectSection('search')}
              onOpenAccount={openAccountSettings}
              onOpenPremium={openPremiumUpgrade}
              totalCount={movieTotal}
              onLoadMore={() => loadMoreCatalog('movie')}
              onCatalogQuery={queryCatalog}
            />
          ) : currentSection === 'series' ? (
            <SeriesSection
              user={user}
              items={seriesShows}
              categoryGroups={categoryGroups.series || EMPTY_RECENT_ITEMS}
              favorites={favoriteItems}
              isCatalogLoading={isCatalogLoading}
              catalogError={catalogError}
              onRetryCatalog={retryCatalogGrouping}
              onSelectSeries={handleSelectSeries}
              onToggleFavorite={toggleGroupedFavorite}
              onSearch={() => handleSelectSection('search')}
              onOpenAccount={openAccountSettings}
              onOpenPremium={openPremiumUpgrade}
              totalCount={seriesTotal}
              onLoadMore={() => loadMoreCatalog('series')}
              onCatalogQuery={queryCatalog}
            />
          ) : currentSection === 'favorites' ? (
            <FavoritesSection
              favorites={favoriteItems}
              history={history}
              onPlay={playMedia}
              onSelectMovie={handleSelectMovie}
              onSelectSeries={handleSelectSeries}
              onToggleFavorite={toggleGroupedFavorite}
              onBrowse={(section) => handleSelectSection(section)}
            />
          ) : currentSection === 'downloads' ? (
            <DownloadsSection
              downloads={downloads}
              settings={settings}
              userId={user?.id || ''}
              onPlayOffline={onPlay}
              onDeleteDownload={removeDownloadRecord}
              onRequestUpgrade={() => openPremiumUpgrade('downloads')}
            />
          ) : currentSection === 'whats_new' ? (
            <WhatsNewSection />
          ) : currentSection === 'settings' ? (
            <SettingsSection
              user={user}
              settings={settings}
              playlists={playlists}
              nexoraTheme={nexoraTheme}
              onThemeChange={onThemeChange}
              onUpdateSettings={updateSettings}
              onOpenPremium={openPremiumUpgrade}
              onImportPlaylist={addPlaylist}
              onReloadPlaylist={reloadPlaylist}
              onRemovePlaylist={removePlaylist}
              initialTab={settingsInitialTab}
              resetToken={settingsResetToken}
            />
          ) : (
            <LibrarySection
              activeSection={currentSection}
              items={activeItems}
              precomputedCategoryGroups={categoryGroups[currentSection] || EMPTY_RECENT_ITEMS}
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
        </motion.div>
      </AppShell>

      <Suspense fallback={null}>
        {selectedMovie ? (
          <MovieDetail
            movie={selectedMovie}
            history={history}
            audioSelections={settings.audioSelections || {}}
            onClose={() => setSelectedMovie(null)}
            onPlayMovie={playMovie}
            onSelectLanguage={rememberMovieLanguage}
            isFavorite={isGroupedFavorite(selectedMovie)}
            onToggleFavorite={toggleGroupedFavorite}
            onDownloadMovie={requestDownload}
          />
        ) : null}

        {selectedSeries ? (
          <SeriesDetail
            series={selectedSeries}
            history={history}
            audioSelections={settings.audioSelections || {}}
            onClose={() => setSelectedSeries(null)}
            onPlayEpisode={playEpisode}
            onSelectLanguage={rememberSeriesLanguage}
            onDownloadEpisode={requestDownload}
            isFavorite={isGroupedFavorite(selectedSeries)}
            onToggleFavorite={toggleGroupedFavorite}
          />
        ) : null}

        {activeModal === 'premium' ? (
          <PremiumUpgradeModal
            user={user}
            settings={settings}
            context={premiumContext}
            onClose={closePremiumUpgrade}
            onUpdateSettings={updateSettings}
          />
        ) : null}

        {activeModal === 'bug-report' ? (
          <BugReportModal onClose={() => setActiveModal('none')} />
        ) : null}
      </Suspense>
    </>
  );
}

export default memo(HomeDashboard);
