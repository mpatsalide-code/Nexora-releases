import { useEffect, useRef } from 'react';
import {
  Bookmark,
  Crown,
  Download,
  Film,
  Home,
  Monitor,
  Search,
  Settings,
  Tv,
} from 'lucide-react';
import NexoraWordmark from './NexoraWordmark.jsx';

const SIDEBAR_GROUPS = [
  {
    id: 'main',
    items: [
      { id: 'home', label: 'Home', icon: Home, countKey: null },
      { id: 'live', label: 'Live TV', icon: Tv, countKey: 'live' },
      { id: 'movie', label: 'Movies', icon: Film, countKey: 'movie' },
      { id: 'series', label: 'Series', icon: Monitor, countKey: 'series' },
      { id: 'search', label: 'Search', icon: Search, countKey: null },
      { id: 'favorites', label: 'Watchlist', icon: Bookmark, countKey: 'favorites' },
      { id: 'downloads', label: 'Downloads', icon: Download, countKey: 'downloads' },
      { id: 'settings', label: 'Settings', icon: Settings, countKey: null },
    ],
  },
];

export default function DashboardSidebar({
  activeSection,
  counts = {},
  isCatalogLoading = false,
  onOpenPremium,
  onPremiumFeature,
  onSelectSection,
  isPremium = false,
  showCounts = true,
  showPremium = true,
  className = '',
}) {
  const navRef = useRef(null);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return undefined;

    const frame = window.requestAnimationFrame(() => {
      const activeItem = nav.querySelector('button.active');
      if (!activeItem) return;

      const navRect = nav.getBoundingClientRect();
      const itemRect = activeItem.getBoundingClientRect();
      const safeInset = 8;

      if (itemRect.top < navRect.top + safeInset) {
        nav.scrollTop -= navRect.top + safeInset - itemRect.top;
      } else if (itemRect.bottom > navRect.bottom - safeInset) {
        nav.scrollTop += itemRect.bottom - (navRect.bottom - safeInset);
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, [activeSection]);

  return (
    <aside className={`dashboard-sidebar ${className}`.trim()}>
      <div className="sidebar-brand">
        <NexoraWordmark className="sidebar-wordmark" />
        <img className="sidebar-symbol" src="./assets/logos/nexora-symbol-transparent.png" alt="" aria-hidden="true" />
      </div>

      <nav ref={navRef} className="sidebar-nav" aria-label="Nexora library sections">
        {SIDEBAR_GROUPS.map((group) => (
          <div className="sidebar-nav-group" key={group.id}>
            {group.label ? <div className="sidebar-group-title">{group.label}</div> : null}
            {group.items.map(({ id, label, icon: Icon, countKey = id, action = false }) => {
              const premiumOnly = id === 'search' || id === 'favorites' || id === 'downloads';
              const locked = premiumOnly && !isPremium;
              return (
              <button
                type="button"
                key={`${group.id}-${label}`}
                className={!action && activeSection === id ? 'active' : ''}
                aria-label={locked ? `${label} (Premium feature)` : label}
                title={locked ? `${label} · Premium` : undefined}
                aria-current={!action && activeSection === id ? 'page' : undefined}
                onClick={() => (locked ? onPremiumFeature?.(id) : onSelectSection(id))}
              >
                <Icon size={18} />
                <span>{label}</span>
                {locked ? <Crown className="sidebar-premium-lock" size={13} aria-hidden="true" /> : null}
                {showCounts && !locked && countKey && !(isCatalogLoading && (countKey === 'movie' || countKey === 'series' || countKey === 'live')) ? (
                  <small>{counts[countKey] || 0}</small>
                ) : null}
              </button>
              );
            })}
          </div>
        ))}
      </nav>

      {showPremium ? <div className="sidebar-bottom-actions">
        <div className="sidebar-premium-card">
          <Crown size={24} />
          <strong>Unlimited Entertainment</strong>
          <small>Enjoy all premium features</small>
          <button type="button" onClick={onOpenPremium}>Premium</button>
        </div>
      </div> : null}
    </aside>
  );
}
