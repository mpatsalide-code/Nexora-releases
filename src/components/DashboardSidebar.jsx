import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Bell,
  Crown,
  Download,
  Film,
  Home,
  Monitor,
  Search,
  Settings,
  Tv,
  ChevronDown,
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
      { id: 'whats_new', label: 'Announcements', icon: Bell, countKey: null },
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
  nowPlaying = null,
  onResumePlayer,
  profile = null,
  onOpenProfileChooser,
  onOpenProfileManager,
  onOpenAccount,
  onSignOut,
  className = '',
}) {
  const navRef = useRef(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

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

      {profile ? <div className="sidebar-profile-control">
        <button type="button" className="sidebar-profile-button" onClick={() => setProfileMenuOpen((open) => !open)} aria-expanded={profileMenuOpen} aria-haspopup="menu">
          <span className={`profile-avatar profile-avatar-${profile.avatar || 'blue'}`}>{String(profile.displayName || 'Profile').slice(0, 1).toUpperCase()}</span><span><strong>{profile.displayName}</strong><small>Profile</small></span><ChevronDown size={15} />
        </button>
        {profileMenuOpen ? <div className="sidebar-profile-menu" role="menu">
          <div className="sidebar-profile-menu-heading">{profile.displayName}</div>
          <button type="button" role="menuitem" onClick={() => { setProfileMenuOpen(false); onOpenProfileChooser?.(); }}>Switch Profile</button>
          <button type="button" role="menuitem" onClick={() => { setProfileMenuOpen(false); onOpenProfileManager?.(); }}>Manage Profiles</button>
          <button type="button" role="menuitem" onClick={() => { setProfileMenuOpen(false); onOpenAccount?.(); }}>Account</button>
          <button type="button" role="menuitem" className="danger" onClick={() => { setProfileMenuOpen(false); onSignOut?.(); }}>Sign Out</button>
        </div> : null}
      </div> : null}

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

      {nowPlaying ? (
        <button type="button" className="sidebar-now-playing" onClick={onResumePlayer} aria-label={`Return to ${nowPlaying.title || 'now playing'}`}>
          <span className="sidebar-now-playing-dot" aria-hidden="true" />
          <span><strong>{nowPlaying.title || 'Now playing'}</strong><small>{nowPlaying.presentation || 'Playing'}</small></span>
        </button>
      ) : null}

      {showPremium ? <div className={`sidebar-bottom-actions${isPremium ? ' is-active' : ''}`}>
        <div className="sidebar-premium-card">
          <div className="sidebar-premium-heading"><Crown size={19} aria-hidden="true" /><span><strong>Premium</strong><small>{isPremium ? 'Plan Active' : 'Unlock more features'}</small></span></div>
          <button type="button" onClick={onOpenPremium}>{isPremium ? 'View plan' : 'Explore Premium'}</button>
        </div>
      </div> : null}
    </aside>
  );
}
