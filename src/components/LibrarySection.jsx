import { AnimatePresence, motion } from 'framer-motion';
import {
  Baby,
  CalendarClock,
  Clapperboard,
  Clock3,
  Film,
  Globe2,
  Grid3X3,
  Heart,
  List,
  ListVideo,
  MapPin,
  Newspaper,
  Play,
  RadioTower,
  Search,
  Trophy,
  Tv,
} from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDebounce } from '../hooks/useDebounce.js';
import { getCachedAssetUrl, isAssetUrlFailed, markAssetUrlFailed, proxifyAssetUrl } from '../services/proxyClient.js';
import {
  getCategoryRank,
  getCleanCategory,
  getCleanMediaTitle,
  getCleanSeriesTitle,
  getMediaLanguageLabel,
  getLiveCategoryRank,
} from '../services/seriesService.js';
import { getFavoriteKey } from '../services/userDataService.js';
import LiveGuideGrid from './LiveGuideGrid.jsx';
import MediaCard from './MediaCard.jsx';

const INITIAL_RENDER_COUNT = 60;
const RENDER_BATCH_SIZE = 48;
const INITIAL_ROW_COUNT = 6;
const ROW_BATCH_SIZE = 4;
const ROW_ITEM_LIMIT = 10;
const HERO_SCAN_LIMIT = 240;
const EMPTY_ARRAY = [];
const searchTextCache = new WeakMap();
const categoryCache = new WeakMap();

const SECTION_COPY = {
  live: {
    Icon: Tv,
    eyebrow: 'Live TV',
    title: 'Live TV',
    itemLabel: 'channel',
    empty: 'No live TV channels yet. Import an M3U playlist from the Playlists tab.',
    action: 'Play channel',
  },
  movie: {
    Icon: Film,
    eyebrow: 'Movies',
    title: 'Movies',
    itemLabel: 'movie',
    empty: 'No movies yet. Import an M3U playlist from the Playlists tab.',
    action: 'Open movie',
  },
  series: {
    Icon: ListVideo,
    eyebrow: 'Series',
    title: 'Series',
    itemLabel: 'series',
    empty: 'No series yet. Import an M3U playlist from the Playlists tab.',
    action: 'Open series',
  },
  search: {
    Icon: Search,
    eyebrow: 'Search',
    title: 'Search',
    itemLabel: 'result',
    empty: 'Search your grouped movies and series.',
    action: 'Open title',
  },
};

// "series" is its own plural in English (unlike movie/channel/result), so it
// must not get a blind "+ s" appended.
function pluralizeItemLabel(label, count) {
  if (count === 1 || label === 'series') return label;
  return `${label}s`;
}

function getArtworkUrl(item) {
  return (
    item?.customCoverUrl ||
    item?.coverUrl ||
    item?.posterUrl ||
    item?.logoUrl ||
    item?.imageUrl ||
    item?.thumbnailUrl ||
    item?.metadata?.providerApiArtworkUrl ||
    item?.metadata?.epgIconUrl ||
    ''
  );
}

function getCategoryName(item, activeSection) {
  if (item && typeof item === 'object') {
    const cachedSections = categoryCache.get(item);
    const cachedCategory = cachedSections?.get(activeSection);
    if (cachedCategory) return cachedCategory;
  }

  let categoryName;
  if (activeSection === 'live') {
    categoryName = item?.metadata?.liveCategory || item?.category || 'International';
  } else {
    const metadata = item?.metadata || {};
    const sourceMetadata = item?.sourceItem?.metadata || {};
    const candidates = [
      metadata.groupTitle,
      sourceMetadata.groupTitle,
      metadata.genre,
      sourceMetadata.genre,
      item?.genre,
      item?.groupTitle,
      item?.subtitle,
      item?.category,
    ];
    const category = candidates.find(Boolean);
    categoryName = getCleanCategory(category, activeSection === 'movie' ? 'Recommended' : 'Recommended');
  }

  if (item && typeof item === 'object') {
    const cachedSections = categoryCache.get(item) || new Map();
    cachedSections.set(activeSection, categoryName);
    categoryCache.set(item, cachedSections);
  }

  return categoryName;
}

function sortByTitle(items) {
  return [...items].sort((a, b) => getDisplayTitle(a).localeCompare(getDisplayTitle(b), undefined, { sensitivity: 'base' }));
}

function formatCount(value) {
  return Number(value || 0).toLocaleString();
}

function firstValue(...values) {
  return values.find((value) => value !== undefined && value !== null && String(value).trim());
}

function formatDurationLabel(value) {
  const numericValue = Number(value);
  if (Number.isFinite(numericValue) && numericValue > 0) {
    const totalMinutes = numericValue > 400 ? Math.round(numericValue / 60) : Math.round(numericValue);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return hours ? `${hours}h ${minutes ? `${minutes}m` : ''}`.trim() : `${minutes}m`;
  }
  return String(value || '').trim();
}

function getMediaYear(item) {
  const rawDate = firstValue(
    item?.year,
    item?.metadata?.year,
    item?.metadata?.releaseDate,
    item?.metadata?.releasedate,
    item?.metadata?.release_date,
    item?.sourceItem?.metadata?.releaseDate,
    item?.sourceItem?.metadata?.year,
  );
  const match = String(rawDate || '').match(/\b(19|20)\d{2}\b/);
  return match?.[0] || '';
}

function getMediaRating(item) {
  return firstValue(
    item?.rating,
    item?.metadata?.rating,
    item?.metadata?.ageRating,
    item?.metadata?.mpaa,
    item?.sourceItem?.metadata?.rating,
  );
}

function getMediaDuration(item) {
  const rawDuration = firstValue(
    item?.duration,
    item?.runtime,
    item?.durationSeconds,
    item?.metadata?.duration,
    item?.metadata?.runtime,
    item?.metadata?.durationSeconds,
    item?.sourceItem?.durationSeconds,
    item?.sourceItem?.metadata?.duration,
    item?.sourceItem?.metadata?.runtime,
  );
  return formatDurationLabel(rawDuration);
}

function getHeroMetadataParts(item, activeSection) {
  if (!item || activeSection === 'live') return [];
  return [
    getMediaYear(item),
    getMediaRating(item),
    activeSection === 'series' ? firstValue(item.seasonCount && `${item.seasonCount} seasons`, item.episodes?.length && `${item.episodes.length} episodes`) : getMediaDuration(item),
    firstValue(item.metadata?.genre, item.sourceItem?.metadata?.genre, getCategoryName(item, activeSection)),
    getMediaLanguageLabel(item.sourceItem || item),
  ].filter(Boolean).slice(0, 5);
}

function getLiveCategoryIcon(name = '') {
  const text = String(name).toLowerCase();
  if (text.includes('last')) return Clock3;
  if (text.includes('favorite')) return Heart;
  if (text.includes('sport')) return Trophy;
  if (text.includes('news')) return Newspaper;
  if (text.includes('kid')) return Baby;
  if (text.includes('movie')) return Clapperboard;
  if (/cyprus|greece|uk|usa|afghanistan|country|international/.test(text)) return MapPin;
  return Globe2;
}

function getLiveGroupClass(group) {
  if (group.id === 'Last Played') return 'live-feature-row live-last-played-row';
  if (group.id === 'Favorites') return 'live-feature-row live-favorites-row';
  return 'live-category-row';
}

function getLiveCardVariant(group) {
  if (group.id === 'Last Played') return 'live-last-played';
  if (group.id === 'Favorites') return 'live-favorite';
  return 'live-channel';
}

function getLiveDetailRows(item) {
  if (!item) return [];
  const metadata = item.metadata || {};
  return [
    ['Category', metadata.liveCategory || item.category || item.subtitle],
    ['Country', metadata.country || metadata.region],
    ['Resolution', item.resolution || item.quality || metadata.resolution || metadata.quality],
    ['Source', metadata.provider || metadata.sourceType || metadata.groupTitle],
  ].filter(([, value]) => value && String(value).trim());
}

function getDisplayTitle(item) {
  if (!item) return 'Untitled';
  const explicitTitle = item.displayTitle || item.cleanTitle || item.metadata?.cleanTitle;
  if (explicitTitle) return explicitTitle;
  if (item.type === 'series') return getCleanSeriesTitle(item.seriesTitle || item.title || item.name);
  if (item.type === 'movie') return getCleanMediaTitle(item.title || item.name);
  return item.title || item.name || 'Untitled';
}

function getSearchText(item) {
  if (item && typeof item === 'object') {
    const cached = searchTextCache.get(item);
    if (cached) return cached;
  }

  const versions = Array.isArray(item.versions) ? item.versions : [];
  const castValues = [
    item.cast,
    item.actors,
    item.metadata?.cast,
    item.metadata?.actors,
    item.metadata?.castDetails,
    item.sourceItem?.metadata?.cast,
    item.sourceItem?.metadata?.actors,
    item.sourceItem?.metadata?.castDetails,
  ].flatMap((value) => {
    if (!value) return [];
    if (Array.isArray(value)) {
      return value.map((entry) => (typeof entry === 'string' ? entry : [entry?.name, entry?.character].filter(Boolean).join(' ')));
    }
    return [value];
  });
  const searchText = [
    getDisplayTitle(item),
    item.subtitle,
    item.category,
    item.metadata?.displayCategory,
    item.metadata?.rawCategory,
    item.seriesTitle,
    item.metadata?.groupTitle,
    item.metadata?.genre,
    item.sourceItem?.metadata?.groupTitle,
    ...castValues,
    ...versions.flatMap((version) => [
      version.languageCode,
      version.languageName,
      version.versionDisplayTitle,
      version.rawTitle,
    ]),
  ].filter(Boolean).join(' ').toLowerCase();

  if (item && typeof item === 'object') {
    searchTextCache.set(item, searchText);
  }

  return searchText;
}

function getSearchScore(item, query) {
  const normalizedQuery = String(query || '').trim().toLowerCase();
  if (!normalizedQuery) return 0;
  const title = getDisplayTitle(item).toLowerCase();
  const category = String(getCategoryName(item, item.type || '') || '').toLowerCase();
  const searchText = getSearchText(item);
  let score = 0;
  if (title === normalizedQuery) score += 100;
  if (title.startsWith(normalizedQuery)) score += 70;
  if (title.includes(normalizedQuery)) score += 45;
  if (searchText.includes(normalizedQuery)) score += 18;
  if (category.includes(normalizedQuery)) score += 8;
  if (hasUsefulArtwork(item)) score += 6;
  if (item?.versions?.length > 1) score += 3;
  return score;
}

function hasUsefulArtwork(item) {
  const metadata = item?.metadata || {};
  const sourceMetadata = item?.sourceItem?.metadata || {};
  return Boolean(
    getArtworkUrl(item) ||
      metadata.providerApiArtworkUrl ||
      sourceMetadata.providerApiArtworkUrl ||
      metadata.backdrop ||
      sourceMetadata.backdrop,
  );
}

function getHeroScore(item, activeSection) {
  const category = getCategoryName(item, activeSection);
  const metadata = item?.metadata || {};
  const sourceMetadata = item?.sourceItem?.metadata || {};
  const text = [
    category,
    metadata.rawCategory,
    sourceMetadata.rawCategory,
    metadata.groupTitle,
    sourceMetadata.groupTitle,
    metadata.genre,
    sourceMetadata.genre,
    item?.subtitle,
  ].filter(Boolean).join(' ').toLowerCase();

  let score = 0;
  if (hasUsefulArtwork(item)) score += 40;
  if (metadata.backdrop || sourceMetadata.backdrop) score += 18;
  if (/popular|recommended|featured|trending|top/.test(text)) score += 24;
  if (/recent|latest|new|added/.test(text)) score += 16;
  if (item?.versions?.length > 1) score += 10;
  if (/^(?:movie|series|recommended)$/i.test(category)) score -= 4;
  if (activeSection === 'live') score -= 10;
  return score;
}

function getBestHeroItem(items, activeSection, fallbackItem = null) {
  let bestItem = fallbackItem;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const item of items) {
    const score = getHeroScore(item, activeSection);
    if (
      score > bestScore ||
      (score === bestScore && getDisplayTitle(item).localeCompare(getDisplayTitle(bestItem), undefined, { sensitivity: 'base' }) < 0)
    ) {
      bestScore = score;
      bestItem = item;
    }
  }
  return bestItem;
}

function getGroupedFavoriteKey(item) {
  return getFavoriteKey(item);
}

function getContinueProgressPercent(item = {}) {
  const progressSeconds = Number(item.progressSeconds || item.resumeTime || 0);
  const durationSeconds = Number(item.durationSeconds || item.duration || 0);
  if (!Number.isFinite(progressSeconds) || !Number.isFinite(durationSeconds) || durationSeconds <= 0) return 0;
  return Math.max(3, Math.min(100, (progressSeconds / durationSeconds) * 100));
}

const ProxiedArtwork = memo(function ProxiedArtwork({ item, className = '' }) {
  const artworkUrl = getArtworkUrl(item);
  const [imageSrc, setImageSrc] = useState(() => (isAssetUrlFailed(artworkUrl) ? '' : getCachedAssetUrl(artworkUrl)));

  useEffect(() => {
    let cancelled = false;
    if (isAssetUrlFailed(artworkUrl)) {
      setImageSrc('');
      return () => {
        cancelled = true;
      };
    }

    setImageSrc(getCachedAssetUrl(artworkUrl));

    proxifyAssetUrl(artworkUrl)
      .then((nextUrl) => {
        if (!cancelled) setImageSrc(nextUrl || artworkUrl || '');
      })
      .catch(() => {
        if (!cancelled) setImageSrc(artworkUrl || '');
      });

    return () => {
      cancelled = true;
    };
  }, [artworkUrl]);

  if (!imageSrc) return null;
  return (
    <img
      className={className}
      src={imageSrc}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => {
        markAssetUrlFailed(artworkUrl);
        setImageSrc('');
      }}
    />
  );
});

const LibraryCardShell = memo(function LibraryCardShell({
  item,
  isSelected = false,
  isFavorite = false,
  source = '',
  variant = '',
  onSelect,
  onOpenItem,
  onToggleFavorite,
  onDownload,
}) {
  const handleSelect = useCallback(() => {
    onSelect(item.id);
  }, [item.id, onSelect]);

  const handleOpen = useCallback((cardItem) => {
    onOpenItem(cardItem, { source });
  }, [onOpenItem, source]);

  const handleKeyDown = useCallback((event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    handleOpen(item);
  }, [handleOpen, item]);

  return (
    <div
      className={`iptvplus-card-shell ${isSelected ? 'active' : ''}`}
      onClick={handleSelect}
      onFocusCapture={handleSelect}
      onDoubleClick={() => handleOpen(item)}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={0}
      aria-label={`Select ${getDisplayTitle(item)}`}
    >
      <MediaCard
        item={item}
        onPlay={handleOpen}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        onDownload={onDownload}
        variant={variant}
      />
    </div>
  );
});

const ContinueCardShell = memo(function ContinueCardShell({
  item,
  isFavorite = false,
  onPlay,
  onToggleFavorite,
  onDownload,
  onRemove,
}) {
  const itemKey = item.historyKey || item.id;
  const handleRemove = useCallback((event) => {
    event.preventDefault();
    event.stopPropagation();
    onRemove?.(itemKey);
  }, [itemKey, onRemove]);

  return (
    <div className="continue-card-shell">
      <MediaCard
        item={item}
        onPlay={onPlay}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        onDownload={onDownload}
      />
      <div className="continue-progress-track" aria-hidden="true">
        <span style={{ width: `${getContinueProgressPercent(item)}%` }} />
      </div>
      <button
        type="button"
        className="continue-remove-button"
        onClick={handleRemove}
        aria-label="Remove from Continue Watching"
      >
        x
      </button>
    </div>
  );
});

function LibrarySection({
  activeSection,
  items,
  favorites,
  recentItems = [],
  continueItems = [],
  onPlay,
  onSelectMovie,
  onSelectSeries,
  onToggleFavorite,
  onRemoveContinue,
  onDownload,
  isCatalogLoading = false,
}) {
  const copy = SECTION_COPY[activeSection];
  const HeaderIcon = copy.Icon;
  const sectionRef = useRef(null);
  const [query, setQuery] = useState('');
  const deferredQuery = useDebounce(query, 240);
  const [selectedItemId, setSelectedItemId] = useState('');
  const [visibleCount, setVisibleCount] = useState(INITIAL_RENDER_COUNT);
  const [visibleRowCount, setVisibleRowCount] = useState(INITIAL_ROW_COUNT);
  const [viewMode, setViewMode] = useState('cover');
  const [focusedGroupId, setFocusedGroupId] = useState('');

  useEffect(() => {
    setQuery('');
    setSelectedItemId('');
    setVisibleCount(INITIAL_RENDER_COUNT);
    setVisibleRowCount(INITIAL_ROW_COUNT);
    setViewMode('cover');
    setFocusedGroupId('');
  }, [activeSection]);

  const favoriteKeys = useMemo(() => {
    const keys = new Set();

    for (const favorite of favorites) {
      const favoriteKey = getFavoriteKey(favorite);
      if (favoriteKey) keys.add(favoriteKey);
    }

    return keys;
  }, [favorites]);

  const favoriteLookup = useMemo(() => ({ keys: favoriteKeys }), [favoriteKeys]);

  const liveFavoriteItems = useMemo(() => {
    if (activeSection !== 'live') return EMPTY_ARRAY;
    return items.filter((item) => favoriteKeys.has(getFavoriteKey(item)));
  }, [activeSection, favoriteKeys, items]);

  const categoryGroups = useMemo(() => {
    const groups = new Map();
    for (const item of items) {
      const category = getCategoryName(item, activeSection);
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push(item);
    }

    const regularGroups = Array.from(groups.entries())
      .map(([name, groupItems]) => ({
        id: name,
        name,
        count: groupItems.length,
        items: sortByTitle(groupItems),
      }))
      .sort((left, right) => (
        (activeSection === 'live'
          ? getLiveCategoryRank(left.name) - getLiveCategoryRank(right.name)
          : getCategoryRank(left.name) - getCategoryRank(right.name)) ||
        left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
      ));

    if (activeSection !== 'live') return regularGroups;

    const specialGroups = [
      recentItems.length
        ? { id: 'Last Played', name: 'Last Played', count: recentItems.length, items: recentItems }
        : null,
      liveFavoriteItems.length
        ? { id: 'Favorites', name: 'Favorites', count: liveFavoriteItems.length, items: sortByTitle(liveFavoriteItems) }
        : null,
    ].filter(Boolean);

    return [...specialGroups, ...regularGroups];
  }, [activeSection, items, liveFavoriteItems, recentItems]);

  const filteredItems = useMemo(() => {
    const normalizedQuery = deferredQuery.trim().toLowerCase();
    if (!normalizedQuery) return items;
    return items
      .filter((item) => getSearchText(item).includes(normalizedQuery))
      .sort((left, right) => (
        getSearchScore(right, normalizedQuery) - getSearchScore(left, normalizedQuery) ||
        getDisplayTitle(left).localeCompare(getDisplayTitle(right), undefined, { sensitivity: 'base' })
      ));
  }, [deferredQuery, items]);

  useEffect(() => {
    setVisibleCount(INITIAL_RENDER_COUNT);
    setVisibleRowCount(INITIAL_ROW_COUNT);
    setFocusedGroupId('');
  }, [activeSection, deferredQuery]);

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount],
  );

  const hasMoreItems = visibleItems.length < filteredItems.length;
  const normalizedQuery = deferredQuery.trim().toLowerCase();

  const rowGroups = useMemo(() => {
    if (normalizedQuery) return [];
    return categoryGroups
      .map((group) => {
        const groupItems = group.items || [];

        return {
          ...group,
          count: groupItems.length,
          items: groupItems.slice(0, ROW_ITEM_LIMIT),
        };
      })
      .filter((group) => group.items.length)
      .slice(0, visibleRowCount);
  }, [categoryGroups, normalizedQuery, visibleRowCount]);

  const hasMoreRows = rowGroups.length < categoryGroups.length;
  const focusedGroup = useMemo(
    () => categoryGroups.find((group) => group.id === focusedGroupId) || null,
    [categoryGroups, focusedGroupId],
  );
  const focusedGroupItems = useMemo(
    () => (focusedGroup ? focusedGroup.items.slice(0, visibleCount) : []),
    [focusedGroup, visibleCount],
  );
  const hasMoreFocusedItems = Boolean(focusedGroup && focusedGroupItems.length < focusedGroup.items.length);

  // Signal the app-level loading screen once this section has actually rendered
  // rows — after the heavy categoryGroups grouping/sort, and NEVER on the
  // transient empty startup pass (before userData loads, the grouping worker
  // briefly reports "not loading" with zero items). We also double-defer past a
  // real paint (rAF → macrotask) so the loader can't lift a frame before the
  // rows are actually on screen, which was briefly exposing the skeletons. A
  // genuinely empty catalog is handled app-side, not here.
  const contentRendered = rowGroups.length > 0 || visibleItems.length > 0 || focusedGroupItems.length > 0;
  useEffect(() => {
    if (isCatalogLoading || !contentRendered) return undefined;
    let timer = 0;
    const frame = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        window.__nexoraContentReady = true;
        window.dispatchEvent(new window.CustomEvent('nexora-content-ready'));
      }, 0);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [isCatalogLoading, contentRendered]);

  const filteredItemById = useMemo(
    () => new Map(filteredItems.map((item) => [item.id, item])),
    [filteredItems],
  );

  const firstFilteredItem = useMemo(() => (
    filteredItemById?.get(selectedItemId) || filteredItems[0] || null
  ), [filteredItemById, filteredItems, selectedItemId]);

  const heroItem = useMemo(() => {
    if (selectedItemId) return firstFilteredItem;
    return getBestHeroItem(filteredItems.slice(0, HERO_SCAN_LIMIT), activeSection, firstFilteredItem);
  }, [activeSection, filteredItems, firstFilteredItem, selectedItemId]);

  const selectedItem = firstFilteredItem || heroItem;

  const withLiveSource = useCallback((item, source) => {
    if (activeSection !== 'live' || item?.type !== 'live') return item;
    return {
      ...item,
      _liveSelectionSource: source || 'normal category',
    };
  }, [activeSection]);

  const openItem = useCallback((item, context = {}) => {
    if (!item) return;
    const sourceItem = withLiveSource(item, context.source);
    if (activeSection === 'series') {
      onSelectSeries(sourceItem);
      return;
    }
    if (activeSection === 'movie') {
      onSelectMovie(sourceItem);
      return;
    }
    if (activeSection === 'search') {
      if (sourceItem.type === 'series') onSelectSeries(sourceItem);
      else if (sourceItem.type === 'movie') onSelectMovie(sourceItem);
      else onPlay({
        ...sourceItem,
        _liveSelectionSource: context.source || 'search',
      });
      return;
    }
    onPlay(sourceItem);
  }, [activeSection, onPlay, onSelectMovie, onSelectSeries, withLiveSource]);

  const openContinueItem = useCallback((item) => {
    if (!item) return;
    if (item.streamUrl) {
      onPlay(item);
      return;
    }
    openItem(item, { source: 'continue watching' });
  }, [onPlay, openItem]);

  const selectItem = useCallback((itemId) => {
    setSelectedItemId(itemId);
  }, []);

  const showMoreItems = useCallback(() => {
    setVisibleCount((current) => current + RENDER_BATCH_SIZE);
    setVisibleRowCount((current) => current + ROW_BATCH_SIZE);
  }, []);

  const viewGroup = useCallback((groupId) => {
    if (!groupId) return;
    setFocusedGroupId(groupId);
    setVisibleCount(INITIAL_RENDER_COUNT);
    setViewMode('cover');
    window.requestAnimationFrame(() => {
      sectionRef.current?.querySelector('.iptvplus-focused-heading button, .iptvplus-focused-group .iptvplus-card-shell')?.focus?.();
    });
  }, []);

  const handleLibraryKeyDown = useCallback((event) => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) return;
    const target = event.target;
    const targetTag = String(target?.tagName || '').toLowerCase();
    if (['input', 'textarea', 'select'].includes(targetTag) || target?.isContentEditable) return;

    const root = sectionRef.current;
    if (!root) return;
    const focusable = Array.from(root.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), [tabindex]:not([tabindex="-1"])'))
      .filter((node) => typeof node.focus === 'function' && node.offsetParent !== null);
    if (!focusable.length) return;

    const currentIndex = focusable.indexOf(document.activeElement);
    const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const nextIndex = currentIndex >= 0
      ? Math.max(0, Math.min(focusable.length - 1, currentIndex + direction))
      : 0;
    event.preventDefault();
    focusable[nextIndex]?.focus();
  }, []);

  const showLoadingState = isCatalogLoading && items.length === 0;
  const emptyMessage = showLoadingState
    ? `Loading your ${pluralizeItemLabel(copy.itemLabel, 2)}…`
    : query.trim() ? `No ${pluralizeItemLabel(copy.itemLabel, 2)} found for "${query.trim()}".` : copy.empty;
  const itemCountLabel = showLoadingState
    ? 'Loading…'
    : `${formatCount(items.length)} ${pluralizeItemLabel(copy.itemLabel, items.length)}`;
  const heroMetadataParts = getHeroMetadataParts(heroItem, activeSection);
  const liveDetailRows = activeSection === 'live' && selectedItemId ? getLiveDetailRows(selectedItem) : [];
  const sectionClass = [
    'library-section',
    'iptvplus-catalog-section',
    activeSection === 'movie' || activeSection === 'series' ? 'media-browse-section' : '',
    activeSection === 'live' ? 'live-tv-section' : '',
  ].filter(Boolean).join(' ');

  return (
    <section className={sectionClass} ref={sectionRef} onKeyDown={handleLibraryKeyDown}>
      <header className="iptvplus-catalog-header">
        <div>
          <span className="eyebrow"><HeaderIcon size={15} /> {copy.eyebrow}</span>
          <h1>{copy.title}</h1>
          <p className="iptvplus-catalog-total">
            {normalizedQuery ? `${formatCount(filteredItems.length)} shown · ` : ''}{itemCountLabel}
          </p>
        </div>
        <div className="iptvplus-view-toggle" aria-label="Library view">
          <button type="button" className={viewMode === 'cover' ? 'active' : ''} onClick={() => setViewMode('cover')}>
            <Grid3X3 size={15} />
            Cover
          </button>
          <button type="button" className={viewMode === 'list' ? 'active' : ''} onClick={() => setViewMode('list')}>
            <List size={16} />
            List
          </button>
          {activeSection === 'live' ? (
            <button type="button" className={viewMode === 'guide' ? 'active' : ''} onClick={() => setViewMode('guide')}>
              <CalendarClock size={16} />
              Guide
            </button>
          ) : null}
        </div>
        <label className="iptvplus-catalog-search">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Search ${copy.title}`}
            type="search"
          />
        </label>
      </header>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeSection}
          className="iptvplus-cover-mode"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
        >
          {heroItem && activeSection !== 'live' && viewMode === 'cover' && !normalizedQuery ? (
            <section className="iptvplus-hero-panel">
              <div className="iptvplus-hero-art">
                <ProxiedArtwork item={heroItem} />
              </div>
              <div className="iptvplus-hero-shade" />
              <div className="iptvplus-hero-copy">
                <span className="eyebrow">{getCategoryName(heroItem, activeSection)}</span>
                <h2>{getDisplayTitle(heroItem)}</h2>
                {heroMetadataParts.length ? (
                  <div className="iptvplus-hero-metadata">
                    {heroMetadataParts.map((part) => <span key={part}>{part}</span>)}
                  </div>
                ) : null}
                <p>{heroItem.metadata?.displayCategory || heroItem.category || `${copy.itemLabel} ready`}</p>
                <div className="iptvplus-hero-actions">
                  <button type="button" className="iptvplus-white-action" onClick={() => openItem(heroItem)}>
                    <Play size={18} fill="currentColor" />
                    {copy.action}
                  </button>
                </div>
              </div>
            </section>
          ) : null}

          {continueItems.length > 0 && activeSection !== 'live' && viewMode === 'cover' && !normalizedQuery && !focusedGroup ? (
            <section className="iptvplus-cover-row continue-panel">
              <div className="iptvplus-row-heading">
                <span className="iptvplus-row-title">
                  {activeSection === 'series' ? 'Continue Episodes' : 'Continue Watching'}
                  <small className="iptvplus-row-count">{formatCount(continueItems.length)}</small>
                </span>
              </div>
              <div className="iptvplus-poster-scroller continue-scroller">
                {continueItems.slice(0, ROW_ITEM_LIMIT).map((item) => {
                  const isFavorite = favoriteLookup.keys.has(getGroupedFavoriteKey(item));
                  return (
                    <ContinueCardShell
                      key={item.historyKey || item.id}
                      item={item}
                      isFavorite={isFavorite}
                      onPlay={openContinueItem}
                      onToggleFavorite={onToggleFavorite}
                      onDownload={onDownload}
                      onRemove={onRemoveContinue}
                    />
                  );
                })}
              </div>
            </section>
          ) : null}

          {activeSection === 'live' && selectedItem && liveDetailRows.length ? (
            <aside className="live-channel-detail-panel">
              <div className="live-detail-logo">
                <ProxiedArtwork item={selectedItem} />
                <span>N</span>
              </div>
              <div>
                <span className="eyebrow">Channel Details</span>
                <h2>{getDisplayTitle(selectedItem)}</h2>
                <dl>
                  {liveDetailRows.map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </aside>
          ) : null}

          {filteredItems.length ? (
            <>
              {viewMode === 'guide' && activeSection === 'live' ? (
                <LiveGuideGrid
                  items={filteredItems}
                  onPlay={(item) => openItem(item, { source: 'guide' })}
                />
              ) : viewMode === 'list' && !normalizedQuery ? (
                <div className="iptvplus-list-mode">
                  {categoryGroups.slice(0, visibleRowCount).map((group) => (
                    activeSection === 'live' ? (
                      <button
                        type="button"
                        className="iptvplus-category-row live-guide-row"
                        key={group.id}
                        onClick={() => viewGroup(group.id)}
                      >
                        <div className="live-category-icon" aria-hidden="true">
                          {(() => {
                            const Icon = getLiveCategoryIcon(group.name);
                            return <Icon size={19} />;
                          })()}
                        </div>
                        <div className="live-category-preview" aria-hidden="true">
                          {group.items.slice(0, 4).map((item) => (
                            <span key={item.id}>
                              <ProxiedArtwork item={item} />
                            </span>
                          ))}
                        </div>
                        <span>
                          <strong>{group.name}</strong>
                          <small>{group.count} {pluralizeItemLabel(copy.itemLabel, group.count)}</small>
                        </span>
                        <span aria-hidden="true">›</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="iptvplus-category-row"
                        key={group.id}
                        onClick={() => viewGroup(group.id)}
                      >
                        <div className="iptvplus-category-preview" aria-hidden="true">
                          {group.items.slice(0, 3).map((item) => (
                            <span key={item.id}>
                              <ProxiedArtwork item={item} />
                            </span>
                          ))}
                        </div>
                        <span>
                          <strong>{group.name}</strong>
                          <small>{group.count} {pluralizeItemLabel(copy.itemLabel, group.count)}</small>
                        </span>
                        <span aria-hidden="true">›</span>
                      </button>
                    )
                  ))}
                </div>
              ) : focusedGroup ? (
                <div className="iptvplus-focused-group">
                  <div className="iptvplus-focused-heading">
                    <div>
                      <button type="button" onClick={() => setFocusedGroupId('')}>All {copy.title}</button>
                      <h2>{focusedGroup.name}</h2>
                      <p>{formatCount(focusedGroup.count)} {pluralizeItemLabel(copy.itemLabel, focusedGroup.count)}</p>
                    </div>
                  </div>
                  <div className="library-grid iptvplus-cover-grid">
                    {focusedGroupItems.map((item) => {
                      const isFavorite = favoriteLookup.keys.has(getGroupedFavoriteKey(item));
                      return (
                        <LibraryCardShell
                          key={item.id}
                          item={item}
                          isSelected={selectedItem?.id === item.id}
                          isFavorite={isFavorite}
                          source={focusedGroup?.name || 'focused group'}
                          onSelect={selectItem}
                          onOpenItem={openItem}
                          onToggleFavorite={onToggleFavorite}
                          onDownload={onDownload}
                        />
                      );
                    })}
                  </div>
                </div>
              ) : normalizedQuery ? (
                <>
                  {activeSection === 'live' ? (
                    <div className="live-search-feedback">
                      <RadioTower size={18} />
                      <span>{formatCount(filteredItems.length)} channel{filteredItems.length === 1 ? '' : 's'} found for “{query.trim()}”</span>
                    </div>
                  ) : null}
                  <div className="library-grid iptvplus-cover-grid">
                    {visibleItems.map((item) => {
                      const isFavorite = favoriteLookup.keys.has(getGroupedFavoriteKey(item));
                      return (
                        <LibraryCardShell
                          key={item.id}
                          item={item}
                          isSelected={selectedItem?.id === item.id}
                          isFavorite={isFavorite}
                          source="search"
                          variant={activeSection === 'live' ? 'live-channel' : ''}
                          onSelect={selectItem}
                          onOpenItem={openItem}
                          onToggleFavorite={onToggleFavorite}
                          onDownload={onDownload}
                        />
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="iptvplus-cover-feed">
                  {rowGroups.map((group) => (
                    <section className={`iptvplus-cover-row ${activeSection === 'live' ? getLiveGroupClass(group) : ''}`} key={group.id}>
                      <div className="iptvplus-row-heading">
                        <button
                          type="button"
                          className="iptvplus-row-heading-main"
                          onClick={() => viewGroup(group.id)}
                          aria-label={`Open ${group.name}`}
                        >
                          <span className="iptvplus-row-title">
                            {activeSection === 'live' ? (() => {
                              const Icon = getLiveCategoryIcon(group.name);
                              return <Icon size={18} />;
                            })() : null}
                            {group.name}
                            <small className="iptvplus-row-count">
                              {group.id === 'Last Played'
                                ? 'recent'
                                : group.id === 'Favorites'
                                  ? `${group.count}`
                                  : formatCount(group.count)}
                            </small>
                          </span>
                        </button>
                        <button type="button" className="iptvplus-view-all-btn" onClick={() => viewGroup(group.id)}>View All</button>
                      </div>
                      <div className={`iptvplus-poster-scroller ${activeSection === 'live' ? 'live-channel-row' : ''}`}>
                        {group.items.map((item) => {
                          const isFavorite = favoriteLookup.keys.has(getGroupedFavoriteKey(item));
                          return (
                            <LibraryCardShell
                              key={item.id}
                              item={item}
                              isSelected={selectedItem?.id === item.id}
                              isFavorite={isFavorite}
                              source={group.id || group.name || 'normal category'}
                              variant={activeSection === 'live' ? getLiveCardVariant(group) : ''}
                              onSelect={selectItem}
                              onOpenItem={openItem}
                              onToggleFavorite={onToggleFavorite}
                              onDownload={onDownload}
                            />
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              )}
              {viewMode !== 'guide' && (hasMoreFocusedItems || (!focusedGroup && (hasMoreItems || hasMoreRows))) ? (
                <button type="button" className="library-load-more" onClick={showMoreItems}>
                  Show more
                  <span>{focusedGroup ? `${focusedGroupItems.length} of ${focusedGroup.items.length}` : normalizedQuery ? `${visibleItems.length} of ${filteredItems.length}` : `${rowGroups.length} rows`}</span>
                </button>
              ) : null}
            </>
          ) : showLoadingState ? (
            <div className="library-skeleton-row" aria-hidden="true">
              {Array.from({ length: 10 }).map((_, index) => (
                <div className="library-skeleton-card" key={index}>
                  <div className="library-skeleton-poster" />
                  <div className="library-skeleton-line" />
                  <div className="library-skeleton-line library-skeleton-line-short" />
                </div>
              ))}
            </div>
          ) : (
            <div className="library-empty">{emptyMessage}</div>
          )}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}

export default memo(LibrarySection);
