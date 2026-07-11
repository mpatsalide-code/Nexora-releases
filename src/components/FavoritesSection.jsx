import { motion } from 'framer-motion';
import { Film, Grid2X2, Heart, ListVideo, Search, Tv } from 'lucide-react';
import { useMemo, useState } from 'react';
import { getCleanMediaTitle, getCleanSeriesTitle } from '../services/seriesService.js';
import { getFavoriteKey } from '../services/userDataService.js';
import MediaCard from './MediaCard.jsx';

const FAVORITE_FILTERS = [
  { id: 'all', label: 'All', Icon: Grid2X2 },
  { id: 'movie', label: 'Movies', Icon: Film },
  { id: 'series', label: 'Series', Icon: ListVideo },
  { id: 'live', label: 'Live TV', Icon: Tv },
];

const FAVORITE_SECTIONS = [
  { id: 'movie', title: 'Movies', empty: 'No saved movies yet.', Icon: Film },
  { id: 'series', title: 'TV Series', empty: 'No saved TV series yet.', Icon: ListVideo },
  { id: 'live', title: 'Live TV', empty: 'No saved live channels yet.', Icon: Tv },
];

function getDisplayTitle(item) {
  if (!item) return 'Untitled';
  const explicitTitle = item.displayTitle || item.cleanTitle || item.metadata?.cleanTitle;
  if (explicitTitle) return explicitTitle;
  if (item.type === 'series') return getCleanSeriesTitle(item.seriesTitle || item.title || item.name);
  if (item.type === 'movie') return getCleanMediaTitle(item.title || item.name);
  return item.title || item.name || 'Untitled';
}

function getFavoriteType(item) {
  if (item?.type === 'live') return 'live';
  if (item?.type === 'movie') return 'movie';
  if (item?.type === 'series' || item?.seriesTitle || item?.episodeNumber) return 'series';
  return 'movie';
}

export default function FavoritesSection({ favorites, onPlay, onSelectMovie, onSelectSeries, onToggleFavorite, onDownload }) {
  const [query, setQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const favoriteKeys = useMemo(() => new Set(favorites.map((item) => getFavoriteKey(item)).filter(Boolean)), [favorites]);

  const countsByType = useMemo(() => favorites.reduce(
    (counts, item) => ({
      ...counts,
      [getFavoriteType(item)]: (counts[getFavoriteType(item)] || 0) + 1,
      all: counts.all + 1,
    }),
    { all: 0, movie: 0, series: 0, live: 0 },
  ), [favorites]);

  const filteredFavorites = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return favorites.filter((item) => {
      const favoriteType = getFavoriteType(item);
      if (activeFilter !== 'all' && favoriteType !== activeFilter) return false;
      if (!normalizedQuery) return true;
      return getDisplayTitle(item).toLowerCase().includes(normalizedQuery);
    });
  }, [activeFilter, favorites, query]);

  const sectionedFavorites = useMemo(() => FAVORITE_SECTIONS.map((section) => ({
    ...section,
    items: filteredFavorites.filter((item) => getFavoriteType(item) === section.id),
  })), [filteredFavorites]);

  const hasSearchQuery = Boolean(query.trim());
  const shouldShowSectionStack = Boolean(filteredFavorites.length) || (activeFilter !== 'all' && favorites.length && !hasSearchQuery);

  function openFavorite(item) {
    if (item.type === 'movie') {
      onSelectMovie(item);
      return;
    }
    if (item.type === 'series' && !item.streamUrl) {
      onSelectSeries(item);
      return;
    }
    onPlay(item.type === 'live' ? { ...item, _liveSelectionSource: 'favorites' } : item);
  }

  return (
    <motion.section
      className="favorites-section"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
    >
      <header className="library-header">
        <div>
          <span className="eyebrow"><Heart size={15} /> Favorites</span>
          <h1>Favorites</h1>
        </div>
        <span>{filteredFavorites.length} of {favorites.length} saved</span>
      </header>

      <label className="library-search">
        <Search size={18} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search favorites by title"
          type="search"
        />
      </label>

      <div className="favorites-filter-tabs" role="tablist" aria-label="Filter My List">
        {FAVORITE_FILTERS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className={activeFilter === id ? 'active' : ''}
            onClick={() => setActiveFilter(id)}
            role="tab"
            aria-selected={activeFilter === id}
          >
            <Icon size={16} />
            <span>{label}</span>
            <b>{countsByType[id] || 0}</b>
          </button>
        ))}
      </div>

      {shouldShowSectionStack ? (
        <div className="favorites-section-stack">
          {sectionedFavorites.map((section) => {
            if (!section.items.length && activeFilter === 'all') return null;
            if (activeFilter !== 'all' && section.id !== activeFilter) return null;

            return (
              <section className="favorites-type-section" key={section.id}>
                <div className="favorites-type-heading">
                  <h2>{section.title}</h2>
                  <span>{section.items.length} saved</span>
                </div>
                {section.items.length ? (
                  <div className="library-grid favorites-grid">
                    {section.items.map((item) => (
                      <MediaCard
                        key={getFavoriteKey(item) || item.id}
                        item={item}
                        onPlay={openFavorite}
                        isFavorite={favoriteKeys.has(getFavoriteKey(item))}
                        onToggleFavorite={onToggleFavorite}
                        onDownload={onDownload}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="favorites-empty-small">
                    <section.Icon size={22} />
                    <span>{section.empty}</span>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="empty-state-card">
          <Heart size={34} />
          <h2>{favorites.length ? 'Nothing here' : 'Your list is empty'}</h2>
          <p>
            {favorites.length
              ? 'No saved items match this filter.'
              : 'Use the heart button on a movie, series, or channel to save it here for quick access.'}
          </p>
        </div>
      )}
    </motion.section>
  );
}
