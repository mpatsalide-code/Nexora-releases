import { motion } from 'framer-motion';
import { rowReveal } from '../animations/variants.js';
import { getFavoriteKey } from '../services/userDataService.js';
import MediaCard from './MediaCard.jsx';

export default function SeriesRow({ title = 'Series', shows, favorites, onSelectSeries, onToggleFavorite, onDownload, compact = false }) {
  const favoriteKeys = new Set((favorites || []).map((favorite) => getFavoriteKey(favorite)).filter(Boolean));
  return (
    <motion.section className={`dashboard-row ${compact ? 'compact-series-row' : ''}`} variants={rowReveal} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.18 }}>
      {!compact ? (
        <div className="row-heading">
          <h2>{title}</h2>
          <span>{shows.length} titles</span>
        </div>
      ) : null}
      {shows.length ? (
        <div className={compact ? 'library-grid' : 'row-scroller no-scrollbar'}>
          {shows.map((show) => (
            <MediaCard
              key={show.id}
              item={show}
              onPlay={onSelectSeries}
              isFavorite={favoriteKeys.has(getFavoriteKey(show))}
              onToggleFavorite={onToggleFavorite}
              onDownload={onDownload}
            />
          ))}
        </div>
      ) : (
        <div className="row-empty">No series found.</div>
      )}
    </motion.section>
  );
}
