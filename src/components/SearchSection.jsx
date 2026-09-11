import { AlertTriangle, Clock3, Play, RadioTower, Search, Tv } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCatalogSearch } from '../hooks/useCatalogSearch.js';
import { useDebounce } from '../hooks/useDebounce.js';
import { getCachedAssetUrl, isAssetUrlFailed, markAssetUrlFailed, proxifyAssetUrl } from '../services/proxyClient.js';
import { getCachedCatalogSearchText, setCachedCatalogSearchText } from '../services/catalogSearchTextCache.js';
import { getCleanMediaTitle, getCleanSeriesTitle } from '../services/seriesService.js';
import AnimatedSearchField from './AnimatedSearchField.jsx';
import { searchEpgProgrammes } from '../services/epgService.js';

const RECENT_LIMIT = 8;
const RESULT_LIMIT = 4;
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

function getDisplayTitle(item) {
  if (!item) return 'Untitled';
  const explicit = item.displayTitle || item.cleanTitle || item.metadata?.cleanTitle;
  if (explicit) return explicit;
  if (item.type === 'series') return getCleanSeriesTitle(item.seriesTitle || item.title || item.name);
  if (item.type === 'movie') return getCleanMediaTitle(item.title || item.name);
  return item.title || item.name || 'Untitled';
}

function getSearchText(item) {
  if (item && typeof item === 'object') {
    const cached = getCachedCatalogSearchText(item);
    if (cached) return cached;
  }
  const text = [
    getDisplayTitle(item),
    item?.seriesTitle,
    item?.subtitle,
    item?.category,
    item?.genre,
    item?.metadata?.displayCategory,
    item?.metadata?.rawCategory,
    item?.metadata?.groupTitle,
    item?.metadata?.genre,
    item?.metadata?.epgNow,
    item?.metadata?.epgNext,
  ].filter(Boolean).join(' ').toLowerCase();
  setCachedCatalogSearchText(item, text);
  return text;
}

function createSearchDocument(item, index) {
  return { id: index, title: getDisplayTitle(item).toLowerCase(), text: getSearchText(item) };
}

function getYear(item) {
  const value = item?.year || item?.metadata?.year || item?.releaseDate || item?.metadata?.releaseDate || '';
  return String(value).match(/\b(?:19|20)\d{2}\b/)?.[0] || '';
}

function getRating(item) {
  const numeric = Number.parseFloat(item?.rating || item?.metadata?.rating || item?.metadata?.voteAverage || '');
  return Number.isFinite(numeric) && numeric > 0 ? numeric.toFixed(1).replace(/\.0$/, '') : '';
}

function getCategory(item) {
  return item?.genre || item?.metadata?.genre || item?.metadata?.displayCategory || item?.category || '';
}

function getLiveProgram(item) {
  return item?.currentProgram || item?.nowPlaying || item?.program || item?.metadata?.epgNow || '';
}

function getMetadata(item) {
  if (item?.type === 'live') return getLiveProgram(item) || getCategory(item) || 'Live TV';
  if (item?.type === 'series') {
    const episodeCount = Array.isArray(item.episodes) ? item.episodes.length : 0;
    return [episodeCount ? `${episodeCount} episode${episodeCount === 1 ? '' : 's'}` : '', getCategory(item)].filter(Boolean).join(' • ');
  }
  return [getCategory(item), getYear(item)].filter(Boolean).join(' • ');
}

function readRecentSearches(storageKey) {
  try {
    const stored = JSON.parse(window.localStorage.getItem(storageKey) || '[]');
    return Array.isArray(stored)
      ? stored.filter((entry) => typeof entry === 'string' && entry.trim()).slice(0, RECENT_LIMIT)
      : [];
  } catch {
    return [];
  }
}

const SearchArtwork = memo(function SearchArtwork({ item }) {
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
      .then((next) => { if (!cancelled) setSrc(next || artworkUrl); })
      .catch(() => { if (!cancelled) setSrc(artworkUrl); });
    return () => { cancelled = true; };
  }, [artworkUrl]);

  if (!src) return <span className="search-result-art-fallback"><Tv size={22} /></span>;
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

const SearchResultCard = memo(function SearchResultCard({ item, onOpen }) {
  const itemRating = getRating(item);
  return (
    <button type="button" className={`search-result-card is-${item.type}`} onClick={() => onOpen(item)} aria-label={`Open ${getDisplayTitle(item)}`}>
      <span className="search-result-art">
        <SearchArtwork item={item} />
        {item.type === 'live' ? <span className="search-live-badge"><RadioTower size={11} /> LIVE</span> : null}
        {itemRating ? <span className="search-rating-badge">★ {itemRating}</span> : null}
        <span className="search-result-play"><Play size={15} fill="currentColor" /></span>
      </span>
      <span className="search-result-copy">
        <strong dir="auto">
          {getDisplayTitle(item)}
        </strong>
        <small>{getMetadata(item)}</small>
      </span>
    </button>
  );
});

function ResultGroup({ title, items, onOpen }) {
  if (!items.length) return null;
  return (
    <section className={`search-result-group is-${title.toLowerCase().replace(/\s+/g, '-')}`}>
      <header><h2>{title}</h2><small>{items.length} shown</small></header>
      <div className="search-result-grid">
        {items.map((item) => <SearchResultCard key={`${item.type}:${item.id}`} item={item} onOpen={onOpen} />)}
      </div>
    </section>
  );
}

function collectGroups(items, normalizedQuery, resultIndexes, workerAvailable) {
  const groups = { live: [], movie: [], series: [] };
  if (!normalizedQuery) return { groups, error: '' };
  try {
    const accept = (item) => {
      const target = groups[item?.type];
      if (!target || target.length >= RESULT_LIMIT) return;
      target.push(item);
    };
    if (workerAvailable) {
      for (const index of resultIndexes) {
        accept(items[index]);
        if (groups.live.length >= RESULT_LIMIT && groups.movie.length >= RESULT_LIMIT && groups.series.length >= RESULT_LIMIT) break;
      }
    } else {
      for (const item of items) {
        if (getSearchText(item).includes(normalizedQuery)) accept(item);
        if (groups.live.length >= RESULT_LIMIT && groups.movie.length >= RESULT_LIMIT && groups.series.length >= RESULT_LIMIT) break;
      }
    }
    return { groups, error: '' };
  } catch {
    return { groups, error: 'Nexora could not process this search. Please try again.' };
  }
}

function SearchSection({ userId, profileId = 'default', items, onPlay, onSelectMovie, onSelectSeries, isCatalogLoading = false, onCatalogSearch }) {
  const storageKey = `nexora:recent-searches:account:${userId || 'local'}:profile:${profileId}`;
  const [query, setQuery] = useState('');
  const [recentSearches, setRecentSearches] = useState(() => readRecentSearches(storageKey));
  const deferredQuery = useDebounce(query, 220);
  const normalizedQuery = deferredQuery.trim().toLowerCase();
  const inputRef = useRef(null);
  const [remoteResult, setRemoteResult] = useState(null);
  const [remoteError, setRemoteError] = useState('');
  const remoteRequestRef = useRef(0);
  const {
    resultIndexes,
    isIndexing,
    isSearching,
    workerAvailable,
    searchError,
  } = useCatalogSearch(items, normalizedQuery, createSearchDocument);

  useEffect(() => {
    if (!onCatalogSearch || !normalizedQuery) { setRemoteResult(null); setRemoteError(''); return undefined; }
    const requestId = ++remoteRequestRef.current;
    setRemoteResult(null);
    setRemoteError('');
    onCatalogSearch(normalizedQuery)
      .then((result) => { if (requestId === remoteRequestRef.current) setRemoteResult(result || { items: [], total: 0 }); })
      .catch(() => { if (requestId === remoteRequestRef.current) setRemoteError('Catalog search failed. Please try again.'); });
    return () => { remoteRequestRef.current += 1; };
  }, [normalizedQuery, onCatalogSearch]);

  useEffect(() => {
    setRecentSearches(readRecentSearches(storageKey));
  }, [storageKey]);

  useEffect(() => {
    const handleShortcut = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  const persistRecent = useCallback((next) => {
    setRecentSearches(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Search remains fully usable when storage is unavailable.
    }
  }, [storageKey]);

  const commitSearch = useCallback((value) => {
    const clean = String(value || '').trim();
    if (!clean) return;
    const next = [clean, ...recentSearches.filter((entry) => entry.toLowerCase() !== clean.toLowerCase())].slice(0, RECENT_LIMIT);
    persistRecent(next);
  }, [persistRecent, recentSearches]);

  const clearRecent = useCallback(() => persistRecent([]), [persistRecent]);
  const selectRecent = useCallback((value) => {
    setQuery(value);
    commitSearch(value);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }, [commitSearch]);

  const localSearch = useMemo(
    () => collectGroups(items, normalizedQuery, resultIndexes, workerAvailable),
    [items, normalizedQuery, resultIndexes, workerAvailable],
  );
  const groups = useMemo(() => {
    if (!remoteResult) return localSearch.groups;
    return remoteResult.items.reduce((next, item) => { if (next[item.type] && next[item.type].length < RESULT_LIMIT) next[item.type].push(item); return next; }, { live: [], movie: [], series: [] });
  }, [localSearch.groups, remoteResult]);
  const processingError = remoteError || localSearch.error;
  const programmeResults = useMemo(() => searchEpgProgrammes(items.flatMap((item) => (item.type === 'live' ? (item.metadata?.epgProgrammes || []).map((programme) => ({ ...programme, channel: item.title, channelItem: item })) : [])), normalizedQuery), [items, normalizedQuery]);
  const resultCount = groups.live.length + groups.movie.length + groups.series.length + programmeResults.length;
  const isSettling = query.trim() !== deferredQuery.trim();
  const isBusy = Boolean(query.trim()) && (isSettling || (onCatalogSearch ? !remoteResult && !remoteError : isIndexing || isSearching));
  const hasQuery = Boolean(query.trim());

  const openResult = useCallback((item) => {
    commitSearch(query);
    if (item.type === 'series') onSelectSeries(item);
    else if (item.type === 'movie') onSelectMovie(item);
    else onPlay({ ...item, _liveSelectionSource: 'search' });
  }, [commitSearch, onPlay, onSelectMovie, onSelectSeries, query]);

  return (
    <section className="search-page" aria-labelledby="search-page-title">
      <h1 id="search-page-title" className="sr-only">Search</h1>
      <header className="search-page-header">
        <AnimatedSearchField
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onSubmit={commitSearch}
          placeholder="Search for movies, series, channels..."
          ariaLabel="Search movies, series, and live channels"
          isSearching={isBusy}
          variant="page"
          shortcutHint="⌘ K"
          autoFocus
        />
      </header>

      {!hasQuery && recentSearches.length ? (
        <section className="recent-searches">
          <header><h2>Recent Searches</h2><button type="button" onClick={clearRecent}>Clear All</button></header>
          <div className="recent-search-chips">
            {recentSearches.map((entry) => (
              <button type="button" key={entry.toLowerCase()} onClick={() => selectRecent(entry)}><Clock3 size={13} />{entry}</button>
            ))}
          </div>
        </section>
      ) : null}

      {!hasQuery ? (
        <div className="search-discovery-state">
          <span><Search size={26} /></span>
          <h2>Search your Nexora library</h2>
          <p>Find live channels, movies, and series from your connected catalog.</p>
        </div>
      ) : null}

      {hasQuery && isBusy ? (
        <div className="search-loading-state" role="status" aria-live="polite">
          <span /><span /><span />
          <p>{isCatalogLoading || isIndexing ? 'Preparing fast catalog search…' : 'Searching your library…'}</p>
        </div>
      ) : null}

      {hasQuery && !isBusy && processingError ? (
        <div className="search-message-state is-error" role="alert">
          <AlertTriangle size={24} /><h2>Search Error</h2><p>{processingError}</p>
        </div>
      ) : null}

      {hasQuery && !isBusy && !processingError && resultCount === 0 ? (
        <div className="search-message-state">
          <Search size={24} /><h2>No Results</h2><p>Nothing matched “{query.trim()}”. Check the spelling or try another title or channel.</p>
        </div>
      ) : null}

      {hasQuery && !isBusy && !processingError && resultCount > 0 ? (
        <div className="search-results" aria-live="polite">
          {searchError && !workerAvailable ? <p className="search-compatibility-note">Fast search was unavailable; results are using compatibility search.</p> : null}
          <ResultGroup title="Live TV" items={groups.live} onOpen={openResult} />
          <ResultGroup title="Movies" items={groups.movie} onOpen={openResult} />
          <ResultGroup title="Series" items={groups.series} onOpen={openResult} />
          {programmeResults.length ? <section className="search-result-group is-programmes"><h2>Programmes</h2><div className="search-result-grid">{programmeResults.slice(0, RESULT_LIMIT).map((programme) => <button type="button" className="search-result-card" key={`${programme.channel}-${programme.title}-${programme.start}`} onClick={() => { if (programme.start <= Date.now()) onPlay({ ...programme.channelItem, _liveSelectionSource: 'programme-search' }); }}><span className="search-result-copy"><strong>{programme.title}</strong><small>{programme.channel}</small></span></button>)}</div></section> : null}
        </div>
      ) : null}
    </section>
  );
}

export default memo(SearchSection);
