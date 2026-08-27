import { memo } from 'react';
import { ChevronRight, Crown, Search } from 'lucide-react';

function DashboardTopBar({ user, profileAvatar = '', onSearch, onOpenAccount, onOpenPremium }) {
  const displayName = user?.user_metadata?.display_name || user?.email?.split?.('@')?.[0] || 'Nexora User';
  const avatarUrl = profileAvatar || user?.user_metadata?.avatar_url || '';

  return (
    <header className="reference-home-topbar nexora-topbar">
      <button type="button" className="reference-global-search nexora-topbar__search" onClick={onSearch}>
        <Search size={17} />
        <span>Search for movies, series, channels...</span>
        <kbd>⌘ K</kbd>
      </button>
      <div className="reference-topbar-actions nexora-topbar__actions">
        <button type="button" className="reference-premium-button" onClick={onOpenPremium}>
          <Crown size={18} />
          <span>Premium<small>Plan Active</small></span>
        </button>
        <button type="button" className="reference-profile" onClick={onOpenAccount}>
          {avatarUrl ? <img src={avatarUrl} alt="" /> : <span>{displayName.slice(0, 1).toUpperCase()}</span>}
          <strong>{displayName}</strong>
          <ChevronRight size={15} />
        </button>
      </div>
    </header>
  );
}

export default memo(DashboardTopBar);
