import { useVirtualizer } from '@tanstack/react-virtual';
import { useMemo, useState, useRef, useEffect } from 'react';
import { Check, Search } from 'lucide-react';
import { filterCategoryOptions } from './categorySelectorModel.js';

export default function CategorySelector({ categories = [], value = 'all', onChange, label = 'Category', className = '' }) {
  const [query, setQuery] = useState('');
  const result = useMemo(() => filterCategoryOptions(categories, query), [categories, query]);
  const scrollRef = useRef(null);
  const virtualizer = useVirtualizer({ count: result.options.length, getScrollElement: () => scrollRef.current, estimateSize: () => 48, overscan: 5 });
  useEffect(() => { scrollRef.current?.scrollTo({ top: 0 }); }, [query]);
  return <aside className={`catalog-category-panel ${className}`} aria-label={`${label} categories`}>
    <div className="catalog-category-panel-heading"><strong>Categories</strong><small>{result.total.toLocaleString()}</small></div>
    <label className="catalog-category-search"><Search size={15} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a category…" aria-label={`Search ${label.toLowerCase()} categories`} /></label>
    <div className="catalog-category-options">
      <button type="button" className={value === 'all' ? 'is-active' : ''} aria-pressed={value === 'all'} onClick={() => onChange?.('all')}><span>All {label === 'Live TV' ? 'channels' : label === 'Movie' ? 'movies' : 'series'}</span>{value === 'all' && <Check size={15} />}</button>
      <div ref={scrollRef} className="catalog-category-scroll"><div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
      {virtualizer.getVirtualItems().map((row) => { const option = result.options[row.index]; return <button type="button" key={option.id} style={{ position: 'absolute', top: 0, transform: `translateY(${row.start}px)`, height: 48 }} title={option.name} className={option.id === String(value) ? 'is-active' : ''} aria-pressed={option.id === String(value)} onClick={() => onChange?.(option.id)}><span>{option.name}</span><small>{option.count.toLocaleString()}</small></button>; })}
      </div></div>
      {!result.options.length && <p>No matching categories.</p>}
    </div>
  </aside>;
}
