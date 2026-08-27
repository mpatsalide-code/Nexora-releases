import { AlertTriangle, Film, Heart, Search, Star } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCatalogSearch } from '../hooks/useCatalogSearch.js';
import { useDebounce } from '../hooks/useDebounce.js';
import { getCachedAssetUrl, isAssetUrlFailed, markAssetUrlFailed, proxifyAssetUrl } from '../services/proxyClient.js';
import { getFavoriteKey } from '../services/userDataService.js';
import AnimatedSearchField from './AnimatedSearchField.jsx';
import DashboardTopBar from './DashboardTopBar.jsx';

const INITIAL_VISIBLE_COUNT = 42;
const VISIBLE_BATCH_SIZE = 36;
const EMPTY_ARRAY = [];
const movieFilterOptionsCache = new WeakMap();
const EMPTY_FILTER_OPTIONS = { years: EMPTY_ARRAY, languages: EMPTY_ARRAY };

function getTitle(item) {
  return String(item?.displayTitle || item?.cleanTitle || item?.metadata?.cleanTitle || item?.title || item?.name || 'Untitled');
}

function getCategory(item) {
  return String(
    item?.metadata?.displayCategory ||
    item?.metadata?.genre ||
    item?.sourceItem?.metadata?.displayCategory ||
    item?.sourceItem?.metadata?.genre ||
    item?.subtitle ||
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

const MovieArtwork = memo(function MovieArtwork({ item }) {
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
      <span className="movies-artwork-fallback" aria-label={`${getTitle(item)} has no poster`}>
        <Film size={28} />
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

const MoviePosterCard = memo(function MoviePosterCard({ item, isFavorite, onOpen, onToggleFavorite }) {
  const title = getTitle(item);
  const category = getCategory(item);
  const year = getYear(item);
  const rating = getRating(item);
  const metadata = [category, year].filter(Boolean).join(' • ');

  return (
    <article className="movies-poster-card">
      <button type="button" className="movies-poster-button" onClick={() => onOpen(item)} aria-label={`Open ${title}`}>
        <MovieArtwork item={item} />
        <span className="movies-poster-shade" aria-hidden="true" />
        {rating ? <span className="movies-rating"><Star size={10} fill="currentColor" /> {rating}</span> : null}
        <span className="movies-open-label"><span>View details</span></span>
      </button>
      <div className="movies-card-copy">
        <span>
          <strong title={title}>{title}</strong>
          {metadata ? <small title={metadata}>{metadata}</small> : <small>Movie</small>}
        </span>
        <button
          type="button"
          className={`movies-favorite ${isFavorite ? 'is-active' : ''}`}
          onClick={() => onToggleFavorite(item)}
          aria-label={isFavorite ? `Remove ${title} from Watchlist` : `Add ${title} to Watchlist`}
        >
          <Heart size={14} fill={isFavorite ? 'currentColor' : 'none'} />
        </button>
      </div>
    </article>
  );
});

function MoviesSection({
  user,
  items,
  categoryGroups = EMPTY_ARRAY,
  favorites = EMPTY_ARRAY,
  isCatalogLoading = false,
  catalogError = '',
  onRetryCatalog,
  onSelectMovie,
  onToggleFavorite,
  onSearch,
  onOpenAccount,
  onOpenPremium,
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
  const [filterOptions, setFilterOptions] = useState(() => movieFilterOptionsCache.get(items) || EMPTY_FILTER_OPTIONS);
  const normalizedQuery = deferredQuery.trim().toLowerCase();
  const {
    resultIndexes,
    isIndexing,
    isSearching,
    workerAvailable,
    searchError,
  } = useCatalogSearch(items, normalizedQuery, createSearchDocument);

  const categoryOptions = useMemo(() => categoryGroups
    .filter((group) => group?.name && Number(group.count || group.items?.length || 0) > 0)
    .map((group) => ({ value: group.id || group.name, label: group.name, count: group.count || group.items.length })), [categoryGroups]);

  const yearOptions = filterOptions.years;
  const languageOptions = filterOptions.languages;

  useEffect(() => {
    const cached = movieFilterOptionsCache.get(items);
    if (cached) {
      setFilterOptions(cached);
      return undefined;
    }
    setFilterOptions(EMPTY_FILTER_OPTIONS);
    const compute = () => {
      const next = {
        years: Array.from(new Set(items.map(getYear).filter(Boolean))).sort((a, b) => b.localeCompare(a)),
        languages: Array.from(new Set(items.flatMap(getLanguages))).sort((a, b) => a.localeCompare(b)),
      };
      movieFilterOptionsCache.set(items, next);
      setFilterOptions(next);
    };
    const idleId = window.requestIdleCallback?.(compute, { timeout: 1200 });
    const timeoutId = idleId == null ? window.setTimeout(compute, 80) : 0;
    return () => {
      if (idleId != null) window.cancelIdleCallback?.(idleId);
      if (timeoutId) window.clearTimeout(timeoutId);
    };
  }, [items]);

  const favoriteKeys = useMemo(() => new Set(favorites.map(getFavoriteKey).filter(Boolean)), [favorites]);

  const queriedItems = useMemo(() => {
    if (!normalizedQuery) return items;
    if (workerAvailable) return resultIndexes.map((index) => items[index]).filter(Boolean);
    return items.filter((item) => getSearchText(item).includes(normalizedQuery));
  }, [items, normalizedQuery, resultIndexes, workerAvailable]);

  const filteredItems = useMemo(() => {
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
  }, [category, categoryGroups, language, queriedItems, sort, year]);

  const visibleItems = useMemo(() => filteredItems.slice(0, visibleCount), [filteredItems, visibleCount]);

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
  const showNoResults = !showLoading && !showError && items.length > 0 && filteredItems.length === 0;
  const searchBusy = query !== deferredQuery || isSearching || (Boolean(normalizedQuery) && isIndexing);

  return (
    <section className="movies-page" ref={sectionRef} onKeyDown={handleKeyDown}>
      <DashboardTopBar user={user} onSearch={onSearch} onOpenAccount={onOpenAccount} onOpenPremium={onOpenPremium} />

      <header className="movies-header">
        <div className="movies-heading-row">
          <div>
            <h1>Movies</h1>
            <p>{isCatalogLoading ? 'Loading your movie catalog…' : `${items.length.toLocaleString()} movie${items.length === 1 ? '' : 's'} from your connected source`}</p>
          </div>
          <AnimatedSearchField
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search Movies"
            ariaLabel="Search Movies"
            isSearching={searchBusy}
          />
        </div>

        <div className="movies-filters" aria-label="Movie filters">
          <button type="button" className={category === 'all' ? 'is-active' : ''} onClick={() => setCategory('all')}>All</button>
          <label>
            <span className="sr-only">Genre</span>
            <select value={category} onChange={(event) => setCategory(event.target.value)} disabled={!categoryOptions.length}>
              <option value="all">Genre</option>
              {categoryOptions.map((option) => <option key={option.value} value={option.value}>{option.label} ({option.count})</option>)}
            </select>
          </label>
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
            <span className="sr-only">Sort movies</span>
            <select value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="default">Sort by: Default</option>
              <option value="title">Title: A–Z</option>
              {yearOptions.length ? <option value="year">Year: Newest</option> : null}
            </select>
          </label>
          {normalizedQuery || category !== 'all' || year !== 'all' || language !== 'all' ? (
            <span className="movies-result-count">{filteredItems.length.toLocaleString()} shown</span>
          ) : null}
        </div>
      </header>

      {showLoading ? (
        <div className="movies-state movies-loading-state" role="status">
          <div className="movies-loading-grid" aria-hidden="true">
            {Array.from({ length: 12 }, (_, index) => <span key={index} />)}
          </div>
          <p>Preparing your movie catalog…</p>
        </div>
      ) : showError ? (
        <div className="movies-state" role="alert">
          <AlertTriangle size={27} />
          <h2>Movies could not be loaded</h2>
          <p>{catalogError || searchError}</p>
          {catalogError && onRetryCatalog ? <button type="button" onClick={onRetryCatalog}>Try again</button> : null}
        </div>
      ) : showEmpty ? (
        <div className="movies-state">
          <Film size={30} />
          <h2>No movies from this source</h2>
          <p>Your connected IPTV source currently has no Movies/VOD records available.</p>
        </div>
      ) : showNoResults ? (
        <div className="movies-state">
          <Search size={28} />
          <h2>No matching movies</h2>
          <p>Try another title or clear one of the active filters.</p>
        </div>
      ) : (
        <>
          <div className="movies-grid" aria-label="Movies">
            {visibleItems.map((item) => (
              <MoviePosterCard
                key={item.id}
                item={item}
                isFavorite={favoriteKeys.has(getFavoriteKey(item))}
                onOpen={onSelectMovie}
                onToggleFavorite={onToggleFavorite}
              />
            ))}
          </div>
          {visibleItems.length < filteredItems.length ? (
            <button type="button" className="movies-load-more" onClick={() => setVisibleCount((count) => count + VISIBLE_BATCH_SIZE)}>
              Show more <span>{(filteredItems.length - visibleItems.length).toLocaleString()} remaining</span>
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}

export default memo(MoviesSection);
