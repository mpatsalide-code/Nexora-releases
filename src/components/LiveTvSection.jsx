import { Heart, Play, RadioTower, Search, Tv } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useCatalogSearch } from '../hooks/useCatalogSearch.js';
import { useDebounce } from '../hooks/useDebounce.js';
import { getCachedAssetUrl, isAssetUrlFailed, markAssetUrlFailed, proxifyAssetUrl } from '../services/proxyClient.js';
import { fetchXtreamEpg } from '../services/xtreamService.js';
import { formatEpgTimeRange, getMediaEpgWindow } from '../services/epgService.js';
import { getFavoriteKey } from '../services/userDataService.js';
import AnimatedSearchField from './AnimatedSearchField.jsx';

const ROW_HEIGHT = 68;
const EPG_FETCH_CONCURRENCY = 3;
const EPG_UI_TIMEOUT_MS = 8000;
const EMPTY_ARRAY = [];
const searchTextCache = new WeakMap();

function getArtworkUrl(item) {
  return item?.logoUrl || item?.coverUrl || item?.posterUrl || item?.metadata?.epgIconUrl || '';
}

function getCategory(item) {
  return item?.metadata?.liveCategory || item?.metadata?.displayCategory || item?.subtitle || item?.category || '';
}

function getSearchText(item) {
  if (item && typeof item === 'object') {
    const cached = searchTextCache.get(item);
    if (cached) return cached;
  }
  const text = [
    item?.title,
    item?.name,
    getCategory(item),
    item?.metadata?.groupTitle,
    item?.metadata?.epgNow,
    item?.metadata?.epgNext,
  ].filter(Boolean).join(' ').toLowerCase();
  if (item && typeof item === 'object') searchTextCache.set(item, text);
  return text;
}

function createSearchDocument(item, index) {
  return {
    id: index,
    title: String(item?.title || item?.name || '').toLowerCase(),
    text: getSearchText(item),
  };
}

function matchesQuery(item, normalizedQuery) {
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  const text = getSearchText(item);
  return tokens.every((token) => text.includes(token));
}

async function runWithConcurrencyLimit(jobs, limit) {
  let cursor = 0;
  const workers = new Array(Math.min(limit, jobs.length)).fill(null).map(async () => {
    while (cursor < jobs.length) {
      const job = jobs[cursor];
      cursor += 1;
      await job();
    }
  });
  await Promise.all(workers);
}

const LiveArtwork = memo(function LiveArtwork({ item, className = '' }) {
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

  if (!src) {
    return <span className={`live-tv-art-fallback ${className}`} aria-hidden="true"><Tv size={20} /></span>;
  }
  return (
    <img
      className={className}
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

const LiveChannelRow = memo(function LiveChannelRow({
  item,
  index,
  isSelected,
  programme,
  epgStatus,
  rowHeight,
  rowStart,
  onSelect,
  onPlay,
}) {
  const programmeTime = formatEpgTimeRange(programme);
  return (
    <button
      type="button"
      role="option"
      aria-selected={isSelected}
      className={`live-tv-channel-row ${isSelected ? 'is-selected' : ''}`}
      style={{ height: rowHeight, transform: `translateY(${rowStart}px)` }}
      onClick={() => onSelect(item.id)}
      onDoubleClick={() => onPlay(item)}
    >
      <span className="live-tv-channel-number">{index + 1}.</span>
      <span className="live-tv-channel-logo"><LiveArtwork item={item} /></span>
      <span className="live-tv-channel-copy">
        <strong>{item.title || item.name || 'Untitled channel'}</strong>
        <small>
          {programme?.title || (epgStatus === 'loading' ? 'Loading programme guide…' : getCategory(item) || 'Programme information unavailable')}
        </small>
      </span>
      <span className="live-tv-live-badge"><RadioTower size={10} /> LIVE</span>
      <span className="live-tv-channel-time">{programmeTime || '—'}</span>
    </button>
  );
});

function LiveTvSection({
  items,
  categoryGroups = EMPTY_ARRAY,
  favorites = EMPTY_ARRAY,
  onPlay,
  onToggleFavorite,
  isCatalogLoading = false,
}) {
  const [activeCategory, setActiveCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [epgById, setEpgById] = useState({});
  const [epgStatusById, setEpgStatusById] = useState({});
  const listRef = useRef(null);
  const fetchedEpgIdsRef = useRef(new Set());
  const epgRequestTimeoutsRef = useRef(new Map());
  const isMountedRef = useRef(true);
  const deferredQuery = useDebounce(query, 220);
  const normalizedQuery = deferredQuery.trim().toLowerCase();
  const {
    resultIndexes,
    isIndexing,
    isSearching,
    workerAvailable,
  } = useCatalogSearch(items, normalizedQuery, createSearchDocument);

  const categories = useMemo(() => categoryGroups
    .filter((group) => group?.items?.length)
    .map((group) => ({ id: String(group.id || group.name), name: group.name || group.id, count: group.items.length, items: group.items })), [categoryGroups]);
  const selectedCategory = useMemo(
    () => categories.find((category) => category.id === activeCategory) || null,
    [activeCategory, categories],
  );
  const categoryItems = selectedCategory?.items || items;
  const categoryIds = useMemo(() => (
    selectedCategory ? new Set(selectedCategory.items.map((item) => item.id)) : null
  ), [selectedCategory]);

  const filteredItems = useMemo(() => {
    if (!normalizedQuery) return categoryItems;
    const searched = workerAvailable
      ? resultIndexes.map((index) => items[index]).filter((item) => item && matchesQuery(item, normalizedQuery))
      : items.filter((item) => matchesQuery(item, normalizedQuery));
    return categoryIds ? searched.filter((item) => categoryIds.has(item.id)) : searched;
  }, [categoryIds, categoryItems, items, normalizedQuery, resultIndexes, workerAvailable]);

  const filteredIds = useMemo(() => new Set(filteredItems.map((item) => item.id)), [filteredItems]);
  const itemById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const selectedChannel = selectedId && filteredIds.has(selectedId)
    ? itemById.get(selectedId)
    : filteredItems[0] || null;

  useEffect(() => {
    if (selectedChannel?.id && selectedChannel.id !== selectedId) setSelectedId(selectedChannel.id);
  }, [selectedChannel, selectedId]);

  useEffect(() => {
    setSelectedId('');
    listRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeCategory, deferredQuery]);

  const rowVirtualizer = useVirtualizer({
    count: filteredItems.length,
    getScrollElement: () => listRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
  });
  const virtualRows = rowVirtualizer.getVirtualItems();
  const epgCandidates = useMemo(() => (selectedChannel ? [selectedChannel] : []), [selectedChannel]);
  const epgCandidateKey = epgCandidates.map((item) => item.id).join('|');

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      epgRequestTimeoutsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
      epgRequestTimeoutsRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const pendingItems = epgCandidates
      .filter((item) => !item.metadata?.epgProgrammes && item.metadata?.xtream && !fetchedEpgIdsRef.current.has(item.id));
    pendingItems.forEach((item) => fetchedEpgIdsRef.current.add(item.id));
    if (pendingItems.length) {
      setEpgStatusById((current) => {
        const next = { ...current };
        pendingItems.forEach((item) => { next[item.id] = 'loading'; });
        return next;
      });
      pendingItems.forEach((item) => {
        const timeoutId = window.setTimeout(() => {
          if (!isMountedRef.current) return;
          setEpgStatusById((current) => (
            current[item.id] === 'loading' ? { ...current, [item.id]: 'unavailable' } : current
          ));
          epgRequestTimeoutsRef.current.delete(item.id);
        }, EPG_UI_TIMEOUT_MS);
        epgRequestTimeoutsRef.current.set(item.id, timeoutId);
      });
    }
    const jobs = pendingItems.map((item) => async () => {
        try {
          const programmes = await fetchXtreamEpg(item, 20);
          if (isMountedRef.current) {
            setEpgById((current) => ({ ...current, [item.id]: programmes }));
            setEpgStatusById((current) => ({ ...current, [item.id]: programmes.length ? 'ready' : 'unavailable' }));
          }
        } catch {
          if (isMountedRef.current) setEpgStatusById((current) => ({ ...current, [item.id]: 'failed' }));
        } finally {
          const timeoutId = epgRequestTimeoutsRef.current.get(item.id);
          if (timeoutId) window.clearTimeout(timeoutId);
          epgRequestTimeoutsRef.current.delete(item.id);
        }
      });
    if (jobs.length) runWithConcurrencyLimit(jobs, EPG_FETCH_CONCURRENCY);
  }, [epgCandidateKey]);

  const favoriteKeys = useMemo(
    () => new Set(favorites.map((item) => getFavoriteKey(item)).filter(Boolean)),
    [favorites],
  );
  const selectedIsFavorite = Boolean(selectedChannel && favoriteKeys.has(getFavoriteKey(selectedChannel)));
  const selectedEpg = selectedChannel ? getMediaEpgWindow(selectedChannel, epgById[selectedChannel.id]) : null;
  const selectedProgramme = selectedEpg?.current || null;
  const selectedProgrammeTime = formatEpgTimeRange(selectedProgramme);
  const selectedEpgStatus = selectedChannel ? epgStatusById[selectedChannel.id] : '';
  const selectedEpgUnavailableLabel = selectedEpgStatus === 'failed'
    ? 'Programme guide unavailable'
    : selectedEpgStatus === 'loading'
      ? 'Loading programme guide…'
      : 'Programme information unavailable';
  const isBusy = Boolean(query.trim()) && (query !== deferredQuery || isIndexing || isSearching);

  const playChannel = useCallback((item) => {
    if (!item) return;
    onPlay({ ...item, _liveSelectionSource: 'live tv' });
  }, [onPlay]);

  return (
    <section className="live-tv-page" aria-labelledby="live-tv-title">
      <header className="live-tv-page-header">
        <div>
          <h1 id="live-tv-title">Live TV</h1>
          <p>{items.length.toLocaleString()} real channels</p>
        </div>
        <AnimatedSearchField
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search Live TV"
          ariaLabel="Search live TV channels"
          isSearching={isBusy}
        />
      </header>

      <nav className="live-tv-categories" aria-label="Live TV categories">
        <button type="button" className={activeCategory === 'all' ? 'is-active' : ''} onClick={() => setActiveCategory('all')}>
          All <small>{items.length.toLocaleString()}</small>
        </button>
        {categories.map((category) => (
          <button
            type="button"
            key={category.id}
            className={activeCategory === category.id ? 'is-active' : ''}
            onClick={() => setActiveCategory(category.id)}
          >
            {category.name}<small>{category.count.toLocaleString()}</small>
          </button>
        ))}
      </nav>

      <div className="live-tv-workspace">
        <section className="live-tv-list-panel" aria-label="Live channels">
          <header>
            <div><RadioTower size={15} /><strong>{selectedCategory?.name || 'All Channels'}</strong></div>
            <span>{isBusy ? 'Searching…' : `${filteredItems.length.toLocaleString()} channels`}</span>
          </header>
          {filteredItems.length ? (
            <div className="live-tv-channel-list" ref={listRef} role="listbox" aria-label="Select a live channel">
              <div className="live-tv-channel-list-inner" style={{ height: rowVirtualizer.getTotalSize() }}>
                {virtualRows.map((virtualRow) => {
                  const item = filteredItems[virtualRow.index];
                  if (!item) return null;
                  const programme = getMediaEpgWindow(item, epgById[item.id]).current;
                  return (
                    <LiveChannelRow
                      key={item.id}
                      item={item}
                      index={virtualRow.index}
                      isSelected={selectedChannel?.id === item.id}
                      programme={programme}
                      epgStatus={epgStatusById[item.id]}
                      rowHeight={ROW_HEIGHT}
                      rowStart={virtualRow.start}
                      onSelect={setSelectedId}
                      onPlay={playChannel}
                    />
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="live-tv-empty-state">
              {isCatalogLoading ? <p>Loading live channels…</p> : (
                <><Search size={23} /><h2>No channels found</h2><p>Try another category or search term.</p></>
              )}
            </div>
          )}
        </section>

        <aside className="live-tv-preview-panel" aria-label="Selected channel details">
          {selectedChannel ? (
            <>
              <div className="live-tv-preview-art"><LiveArtwork item={selectedChannel} /></div>
              <div className="live-tv-preview-copy">
                <span className="live-tv-preview-live"><span /> LIVE</span>
                <h2>{selectedChannel.title || selectedChannel.name || 'Untitled channel'}</h2>
                <p className="live-tv-preview-category">{getCategory(selectedChannel) || 'Live TV'}</p>
                <div className="live-tv-programme-detail">
                  <small>NOW</small>
                  <strong>
                    {selectedProgramme?.title || selectedEpgUnavailableLabel}
                  </strong>
                  {selectedProgrammeTime ? <span>{selectedProgrammeTime}</span> : null}
                  {Number.isFinite(selectedEpg?.progress) ? (
                    <span className="live-tv-epg-progress" aria-label={`${Math.round(selectedEpg.progress)}% through current programme`}>
                      <i style={{ width: `${selectedEpg.progress}%` }} />
                    </span>
                  ) : null}
                  <p>{selectedProgramme?.description || (selectedProgramme ? 'No programme description is available from this provider.' : 'Live playback remains available without programme data.')}</p>
                </div>
                {selectedEpg?.next ? (
                  <div className="live-tv-programme-next">
                    <small>NEXT</small>
                    <strong>{selectedEpg.next.title}</strong>
                    {formatEpgTimeRange(selectedEpg.next) ? <span>{formatEpgTimeRange(selectedEpg.next)}</span> : null}
                  </div>
                ) : null}
              </div>
              <div className="live-tv-preview-actions">
                <button type="button" className="live-tv-watch-button" onClick={() => playChannel(selectedChannel)}>
                  <Play size={16} fill="currentColor" /> Watch Now
                </button>
                <button
                  type="button"
                  className={`live-tv-favorite-button ${selectedIsFavorite ? 'is-active' : ''}`}
                  onClick={() => onToggleFavorite(selectedChannel)}
                  aria-label={selectedIsFavorite ? 'Remove channel from Watchlist' : 'Add channel to Watchlist'}
                  aria-pressed={selectedIsFavorite}
                >
                  <Heart size={17} fill={selectedIsFavorite ? 'currentColor' : 'none'} />
                </button>
              </div>
            </>
          ) : (
            <div className="live-tv-empty-state"><Tv size={24} /><h2>Select a channel</h2></div>
          )}
        </aside>
      </div>
    </section>
  );
}

export default memo(LiveTvSection);
