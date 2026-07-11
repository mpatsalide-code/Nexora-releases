import { motion } from 'framer-motion';
import { rowReveal } from '../animations/variants.js';
import { getFavoriteKey } from '../services/userDataService.js';
import MediaCard from './MediaCard.jsx';

export default function DashboardRow({ title, items, onPlay, favorites, onToggleFavorite, onDownload, showWhenEmpty = false, emptyMessage = 'No items found.' }) {
  const favoriteKeys = new Set((favorites || []).map((favorite) => getFavoriteKey(favorite)).filter(Boolean));
  if (!items.length && !showWhenEmpty) return null;

  return (
    <motion.section className="dashboard-row" variants={rowReveal} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.18 }}>
      <div className="row-heading">
        <h2>{title}</h2>
        <span>{items.length} titles</span>
      </div>
      {items.length ? (
        <div className="row-scroller no-scrollbar">
          {items.map((item) => (
            <MediaCard
              key={item.id}
              item={item}
              onPlay={onPlay}
              isFavorite={favoriteKeys.has(getFavoriteKey(item))}
              onToggleFavorite={onToggleFavorite}
              onDownload={onDownload}
            />
          ))}
        </div>
      ) : (
        <div className="row-empty">{emptyMessage}</div>
      )}
    </motion.section>
  );
}
