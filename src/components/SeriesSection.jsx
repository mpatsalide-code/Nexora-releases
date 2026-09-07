import { AlertTriangle, Heart, Search, Star, Tv } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCatalogSearch } from '../hooks/useCatalogSearch.js';
import { useDebounce } from '../hooks/useDebounce.js';
import { getCachedAssetUrl, isAssetUrlFailed, markAssetUrlFailed, proxifyAssetUrl } from '../services/proxyClient.js';
import { getFavoriteKey } from '../services/userDataService.js';
import { getSeriesTextDirection } from '../services/seriesService.js';
import AnimatedSearchField from './AnimatedSearchField.jsx';
import CategorySelector from './CategorySelector.jsx';
import DashboardTopBar from './DashboardTopBar.jsx';

const INITIAL_VISIBLE_COUNT = 42;
const VISIBLE_BATCH_SIZE = 36;
const EMPTY_ARRAY = [];
const seriesFilterOptionsCache = new WeakMap();
const EMPTY_FILTER_OPTIONS = { years: EMPTY_ARRAY, languages: EMPTY_ARRAY, episodeCount: 0 };

function getTitle(item) {
  return String(item?.displayTitle || item?.cleanTitle || item?.metadata?.cleanTitle || item?.seriesTitle || item?.title || item?.name || 'Untitled');
}

function getCategory(item) {
  return String(
    item?.metadata?.displayCategory ||
    item?.metadata?.genre ||
    item?.sourceItem?.metadata?.displayCategory ||
    item?.sourceItem?.metadata?.genre ||
    item?.category ||
    '',
  ).trim();
}

function getYear(item) {
  const values = [
    item?.year,
    item?.releaseDate,
    item?.metadata?.year,
    item?.metadata?.releaseDate,
    item?.metadata?.release_date,
    item?.sourceItem?.metadata?.releaseDate,
    item?.sourceItem?.metadata?.release_date,
  ];
  for (const value of values) {
    const year = String(value || '').match(/\b(?:19|20)\d{2}\b/)?.[0];
    if (year) return year;
  }
  return '';
}

function getRating(item) {
  const values = [
    item?.rating,
    item?.metadata?.rating,
    item?.metadata?.voteAverage,
    item?.sourceItem?.metadata?.rating,
  ];
  for (const value of values) {
    const rating = Number.parseFloat(value);
    if (Number.isFinite(rating) && rating > 0) return rating.toFixed(1).replace(/\.0$/, '');
  }
  return '';
}

function getLanguages(item) {
  const versions = Array.isArray(item?.versions) ? item.versions : [];
  const labels = versions.map((version) => (
    version?.languageName || version?.metadata?.languageName || version?.languageCode || version?.metadata?.languageCode || ''
  ));
  if (!labels.length) {
    labels.push(item?.languageName || item?.metadata?.languageName || item?.languageCode || item?.metadata?.languageCode || '');
  }
  return Array.from(new Set(labels.map((value) => String(value || '').trim()).filter(Boolean)));
}

function getKnownEpisodes(item) {
  const primaryEpisodes = Array.isArray(item?.sourceItem?.episodes) ? item.sourceItem.episodes : [];
  if (primaryEpisodes.length) return primaryEpisodes;
  return Array.isArray(item?.episodes) ? item.episodes : [];
}

function getSeasonCount(item) {
  const seasons = new Set(getKnownEpisodes(item)
    .map((episode) => episode?.seasonNumber ?? episode?.metadata?.seasonNumber ?? episode?.metadata?.season)
    .map((value) => Number(value))
    .filter((value) => Number.isInteger(value) && value >= 0));
  return seasons.size;
}

function getSeriesMetadata(item) {
  const seasonCount = getSeasonCount(item);
  if (seasonCount) return `${seasonCount} season${seasonCount === 1 ? '' : 's'}`;
  const episodeCount = getKnownEpisodes(item).length;
  if (episodeCount) return `${episodeCount} episode${episodeCount === 1 ? '' : 's'}`;
  return [getCategory(item), getYear(item)].filter(Boolean).join(' • ');
}

function getArtworkUrl(item) {
  return String(
    item?.customCoverUrl ||
    item?.coverUrl ||
    item?.posterUrl ||
    item?.logoUrl ||
    item?.imageUrl ||
    item?.thumbnailUrl ||
    item?.metadata?.providerApiArtworkUrl ||
    '',
  ).trim();
}

function getSearchText(item) {
  return [
    getTitle(item),
    getCategory(item),
    getYear(item),
    ...getLanguages(item),
  ].filter(Boolean).join(' ').toLowerCase();
}

function createSearchDocument(item, index) {
  return { id: index, title: getTitle(item).toLowerCase(), text: getSearchText(item) };
}

const SeriesArtwork = memo(function SeriesArtwork({ item }) {
  const artworkUrl = getArtworkUrl(item);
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
      <span className="movies-artwork-fallback series-artwork-fallback" aria-label={`${getTitle(item)} has no poster`}>
        <Tv size={28} />
        <small>{getTitle(item)}</small>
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

const SeriesPosterCard = memo(function SeriesPosterCard({ item, isFavorite, onOpen, onToggleFavorite }) {
  const title = getTitle(item);
  const metadata = getSeriesMetadata(item);
  const rating = getRating(item);

  return (
    <article className="movies-poster-card series-poster-card">
      <button type="button" className="movies-poster-button series-poster-button" onClick={() => onOpen(item)} aria-label={`Open ${title}`}>
        <SeriesArtwork item={item} />
        <span className="movies-poster-shade series-poster-shade" aria-hidden="true" />
        {rating ? <span className="movies-rating series-rating"><Star size={10} fill="currentColor" /> {rating}</span> : null}
        <span className="movies-open-label series-open-label"><span>View episodes</span></span>
      </button>
      <div className="movies-card-copy series-card-copy">
        <span>
          <strong dir={getSeriesTextDirection(title)} title={title}>{title}</strong>
          <small title={metadata || 'Series'}>{metadata || 'Series'}</small>
        </span>
        <button
          type="button"
          className={`movies-favorite series-favorite ${isFavorite ? 'is-active' : ''}`}
          onClick={() => onToggleFavorite(item)}
          aria-label={isFavorite ? `Remove ${title} from Watchlist` : `Add ${title} to Watchlist`}
        >
          <Heart size={14} fill={isFavorite ? 'currentColor' : 'none'} />
        </button>
      </div>
    </article>
  );
});

function SeriesSection({
  user,
  items,
  categoryGroups = EMPTY_ARRAY,
  favorites = EMPTY_ARRAY,
  isCatalogLoading = false,
  catalogError = '',
  onRetryCatalog,
  onSelectSeries,
  onToggleFavorite,
  onSearch,
  onOpenAccount,
  onOpenPremium,
  totalCount = items.length,
  onLoadMore,
  onCatalogQuery,
}) {
  const sectionRef = useRef(null);
  const searchRef = useRef(null);
  const [query, setQuery] = useState('');
  const deferredQuery = useDebounce(query, 180);
  const [category, setCategory] = useState('all');
  const [year, setYear] = useState('all');
  const [language, setLanguage] = useState('all');
  const [sort, setSort] = useState('default');
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_COUNT);
  const [remoteItems, setRemoteItems] = useState(null);
  const [remoteTotal, setRemoteTotal] = useState(totalCount);
  const remoteOffsetRef = useRef(0);
  const queryIdRef = useRef(0);
  const [rangeError, setRangeError] = useState(null);
  const [filterOptions, setFilterOptions] = useState(() => seriesFilterOptionsCache.get(items) || EMPTY_FILTER_OPTIONS);
  const normalizedQuery = deferredQuery.trim().toLowerCase();
  useEffect(() => {
    if (category !== 'all' && !categoryGroups.some((group) => String(group?.id || group?.name) === String(category))) setCategory('all');
  }, [category, categoryGroups]);
  useEffect(() => {
    if (!onCatalogQuery) return undefined;
    const queryId = ++queryIdRef.current;
    remoteOffsetRef.current = 0;
    setRemoteItems([]);
    setRemoteTotal(0);
    onCatalogQuery({ type: 'series', search: normalizedQuery, filters: { categoryId: category !== 'all' ? category : undefined, year: year !== 'all' ? year : undefined, language: language !== 'all' ? language : undefined }, sort, offset: 0 })
      .then((result) => {
        if (result?.stale) return;
        if (queryId !== queryIdRef.current) return;
        if (!result) { setRemoteItems(null); setRemoteTotal(totalCount); return; }
        const page = Array.isArray(result?.items) ? result.items : [];
        setRemoteItems(page);
        setRemoteTotal(Number(result?.total || 0));
        remoteOffsetRef.current = page.length;
      }).catch(() => {});
    return () => { queryIdRef.current += 1; };
  }, [category, language, normalizedQuery, onCatalogQuery, sort, year]);
  const {
    resultIndexes,
    isIndexing,
    isSearching,
    workerAvailable,
    searchError,
  } = useCatalogSearch(items, normalizedQuery, createSearchDocument);

  const yearOptions = filterOptions.years;
  const languageOptions = filterOptions.languages;
  const favoriteKeys = useMemo(() => new Set(favorites.map(getFavoriteKey).filter(Boolean)), [favorites]);

  const queriedItems = useMemo(() => {
    if (remoteItems) return remoteItems;
    if (!normalizedQuery) return items;
    if (workerAvailable) return resultIndexes.map((index) => items[index]).filter(Boolean);
    return items.filter((item) => getSearchText(item).includes(normalizedQuery));
  }, [items, normalizedQuery, remoteItems, resultIndexes, workerAvailable]);

  const filteredItems = useMemo(() => {
    if (remoteItems) return queriedItems;
    let nextItems = queriedItems;
    if (category !== 'all') {
      const selectedGroup = categoryGroups.find((group) => (group.id || group.name) === category);
      const allowedIds = new Set((selectedGroup?.items || []).map((item) => item.id));
      nextItems = nextItems.filter((item) => allowedIds.has(item.id));
    }
    if (year !== 'all') nextItems = nextItems.filter((item) => getYear(item) === year);
    if (language !== 'all') nextItems = nextItems.filter((item) => getLanguages(item).includes(language));
    if (sort === 'title') {
      nextItems = [...nextItems].sort((a, b) => getTitle(a).localeCompare(getTitle(b), undefined, { sensitivity: 'base' }));
    } else if (sort === 'year') {
      nextItems = [...nextItems].sort((a, b) => (getYear(b) || '0').localeCompare(getYear(a) || '0'));
    }
    return nextItems;
  }, [category, categoryGroups, language, queriedItems, remoteItems, sort, year]);

  const visibleItems = useMemo(() => filteredItems.slice(0, visibleCount), [filteredItems, visibleCount]);
  const knownEpisodeCount = filterOptions.episodeCount;

  useEffect(() => {
    const cached = seriesFilterOptionsCache.get(items);
    if (cached) {
      setFilterOptions(cached);
      return undefined;
    }
    setFilterOptions(EMPTY_FILTER_OPTIONS);
    const compute = () => {
      const next = {
        years: Array.from(new Set(items.map(getYear).filter(Boolean))).sort((a, b) => b.localeCompare(a)),
        languages: Array.from(new Set(items.flatMap(getLanguages))).sort((a, b) => a.localeCompare(b)),
        episodeCount: items.reduce((count, item) => count + getKnownEpisodes(item).length, 0),
      };
      seriesFilterOptionsCache.set(items, next);
      setFilterOptions(next);
    };
    const idleId = window.requestIdleCallback?.(compute, { timeout: 1200 });
    const timeoutId = idleId == null ? window.setTimeout(compute, 80) : 0;
    return () => {
      if (idleId != null) window.cancelIdleCallback?.(idleId);
      if (timeoutId) window.clearTimeout(timeoutId);
    };
  }, [items]);

  useEffect(() => setVisibleCount(INITIAL_VISIBLE_COUNT), [category, deferredQuery, language, sort, year]);

  useEffect(() => {
    if (isCatalogLoading) return undefined;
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
  }, [isCatalogLoading, items.length]);

  const handleKeyDown = useCallback((event) => {
    if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey) {
      const tagName = String(event.target?.tagName || '').toLowerCase();
      if (!['input', 'select', 'textarea'].includes(tagName)) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    }
  }, []);

  const showLoading = isCatalogLoading && items.length === 0;
  const showError = Boolean(catalogError || searchError);
  const showEmpty = !showLoading && !showError && items.length === 0;
  const effectiveTotalCount = remoteItems ? remoteTotal : totalCount;
  const showNoResults = !showLoading && !showError && effectiveTotalCount > 0 && filteredItems.length === 0;
  const searchBusy = query !== deferredQuery || isSearching || (Boolean(normalizedQuery) && isIndexing);

  return (
    <section className="movies-page series-page" ref={sectionRef} onKeyDown={handleKeyDown}>
      <DashboardTopBar user={user} onSearch={onSearch} onOpenAccount={onOpenAccount} onOpenPremium={onOpenPremium} />

      <header className="movies-header series-header">
        <div className="movies-heading-row series-heading-row">
          <div>
            <h1>Series</h1>
            <p>
              {isCatalogLoading
                ? 'Loading your series catalog…'
                : `${totalCount.toLocaleString()} series from your connected source${knownEpisodeCount ? ` • ${knownEpisodeCount.toLocaleString()} known episodes` : ''}`}
            </p>
          </div>
          <AnimatedSearchField
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search Series"
            ariaLabel="Search Series"
            isSearching={searchBusy}
          />
        </div>

        <div className="movies-filters series-filters" aria-label="Series filters">
          <CategorySelector categories={categoryGroups} value={category} onChange={setCategory} label="Series" />
          {yearOptions.length ? (
            <label>
              <span className="sr-only">Year</span>
              <select value={year} onChange={(event) => setYear(event.target.value)}>
                <option value="all">Year</option>
                {yearOptions.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </label>
          ) : null}
          {languageOptions.length > 1 ? (
            <label>
              <span className="sr-only">Language</span>
              <select value={language} onChange={(event) => setLanguage(event.target.value)}>
                <option value="all">Language</option>
                {languageOptions.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </label>
          ) : null}
          <label>
            <span className="sr-only">Sort series</span>
            <select value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="default">Sort by: Default</option>
              <option value="title">Title: A–Z</option>
              {yearOptions.length ? <option value="year">Year: Newest</option> : null}
            </select>
          </label>
          {normalizedQuery || category !== 'all' || year !== 'all' || language !== 'all' ? (
            <span className="movies-result-count series-result-count">{filteredItems.length.toLocaleString()} shown</span>
          ) : null}
        </div>
      </header>

      {showLoading ? (
        <div className="movies-state movies-loading-state series-state series-loading-state" role="status">
          <div className="movies-loading-grid series-loading-grid" aria-hidden="true">
            {Array.from({ length: 12 }, (_, index) => <span key={index} />)}
          </div>
          <p>Preparing your series catalog…</p>
        </div>
      ) : showError ? (
        <div className="movies-state series-state" role="alert">
          <AlertTriangle size={27} />
          <h2>Series could not be loaded</h2>
          <p>{catalogError || searchError}</p>
          {catalogError && onRetryCatalog ? <button type="button" onClick={onRetryCatalog}>Try again</button> : null}
        </div>
      ) : showEmpty ? (
        <div className="movies-state series-state">
          <Tv size={30} />
          <h2>No series from this source</h2>
          <p>Your connected IPTV source currently has no Series records available.</p>
        </div>
      ) : showNoResults ? (
        <div className="movies-state series-state">
          <Search size={28} />
          <h2>No matching series</h2>
          <p>Try another title or clear one of the active filters.</p>
        </div>
      ) : (
        <>
          <div className="movies-grid series-grid" aria-label="Series">
            {visibleItems.map((item) => (
              <SeriesPosterCard
                key={item.id}
                item={item}
                isFavorite={favoriteKeys.has(getFavoriteKey(item))}
                onOpen={onSelectSeries}
                onToggleFavorite={onToggleFavorite}
              />
            ))}
          </div>
          {rangeError ? <div className="catalog-range-error" role="alert">Range {rangeError.offset.toLocaleString()} failed. <button type="button" onClick={() => {
            const offset = rangeError.offset;
            setRangeError(null);
            onCatalogQuery?.({ type: 'series', search: normalizedQuery, filters: { categoryId: category !== 'all' ? category : undefined, year: year !== 'all' ? year : undefined, language: language !== 'all' ? language : undefined }, sort, offset })
              .then((result) => { if (result?.stale) return; const page = Array.isArray(result?.items) ? result.items : []; setRemoteItems((current) => [...(current || []), ...page].slice(-1200)); remoteOffsetRef.current = offset + page.length; setRemoteTotal(Number(result?.total || 0)); })
              .catch((error) => setRangeError({ offset, error: error?.message || 'This range could not be loaded.' }));
          }}>Retry range</button></div> : null}
          {visibleItems.length < effectiveTotalCount ? (
            <button type="button" className="movies-load-more series-load-more" onClick={() => {
              if (remoteItems && onCatalogQuery) {
                const offset = remoteOffsetRef.current;
                onCatalogQuery({ type: 'series', search: normalizedQuery, filters: { categoryId: category !== 'all' ? category : undefined, year: year !== 'all' ? year : undefined, language: language !== 'all' ? language : undefined }, sort, offset })
                .then((result) => {
                  if (result?.stale) return;
                  const page = Array.isArray(result?.items) ? result.items : [];
                    setRemoteItems((current) => [...(current || []), ...page].slice(-1200));
                    remoteOffsetRef.current += page.length;
                    setRemoteTotal(Number(result?.total || 0));
                  }).catch((error) => setRangeError({ offset, error: error?.message || 'This range could not be loaded.' }));
              } else if (visibleCount < filteredItems.length) setVisibleCount((count) => count + VISIBLE_BATCH_SIZE);
              else onLoadMore?.();
            }}>
              Show more <span>{Math.max(0, effectiveTotalCount - visibleItems.length).toLocaleString()} remaining</span>
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}

export default memo(SeriesSection);
