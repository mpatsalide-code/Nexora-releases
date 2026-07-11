import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useDebounce } from '../hooks/useDebounce.js';

export default function SearchBar({ items, onSelect }) {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 140);

  const suggestions = useMemo(() => {
    const term = debouncedQuery.trim().toLowerCase();
    if (!term) return [];
    return items
      .filter((item) => `${item.title} ${item.subtitle} ${item.category}`.toLowerCase().includes(term))
      .slice(0, 6);
  }, [debouncedQuery, items]);

  return (
    <div className="search-wrap">
      <label className="search-shell">
        <Search size={18} />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search live TV, movies, series"
        />
        {query ? (
          <button type="button" className="icon-button" onClick={() => setQuery('')} aria-label="Clear search">
            <X size={17} />
          </button>
        ) : null}
      </label>

      {suggestions.length ? (
        <div className="suggestions-panel">
          {suggestions.map((item) => (
            <button
              type="button"
              key={item.id}
              onClick={() => {
                setQuery('');
                onSelect(item);
              }}
            >
              <span>{item.title}</span>
              <small>{item.category}</small>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
