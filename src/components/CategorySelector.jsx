import { useMemo, useState } from 'react';
import { filterCategoryOptions } from './categorySelectorModel.js';

export default function CategorySelector({ categories = [], value = 'all', onChange, label = 'Category', className = '' }) {
  const [query, setQuery] = useState('');
  const result = useMemo(() => filterCategoryOptions(categories, query), [categories, query]);
  const selected = result.options.some((option) => option.id === String(value))
    ? String(value)
    : String(value) === 'all' ? 'all' : '';

  return (
    <div className={`catalog-category-selector ${className}`.trim()} aria-label={`${label} categories`}>
      <button type="button" className={value === 'all' ? 'is-active' : ''} onClick={() => { setQuery(''); onChange?.('all'); }}>
        All
      </button>
      <label className="catalog-category-search">
        <span className="sr-only">Search {label.toLowerCase()} categories</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search categories…"
          aria-label={`Search ${label.toLowerCase()} categories`}
        />
      </label>
      <label className="catalog-category-select">
        <span className="sr-only">Select {label.toLowerCase()} category</span>
        <select value={selected} onChange={(event) => { setQuery(''); onChange?.(event.target.value); }} disabled={!result.options.length}>
          <option value="">{query ? 'No matching categories' : `${label} (${result.total.toLocaleString()})`}</option>
          {result.options.map((option) => (
            <option key={option.id} value={option.id}>{option.name} ({option.count.toLocaleString()})</option>
          ))}
        </select>
      </label>
      <small className="catalog-category-count">
        {query ? `${result.matchingTotal.toLocaleString()} matches` : `Showing ${result.options.length.toLocaleString()} of ${result.total.toLocaleString()}`}
      </small>
    </div>
  );
}
