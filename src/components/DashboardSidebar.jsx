import {
  Bug,
  Download,
  Film,
  Heart,
  ListVideo,
  Plus,
  RotateCw,
  Search,
  UserCircle,
  Tv,
} from 'lucide-react';

const SIDEBAR_GROUPS = [
  {
    id: 'main',
    items: [
      { id: 'movie', label: 'Movies', icon: Film, countKey: 'movie' },
      { id: 'series', label: 'TV Series', icon: ListVideo, countKey: 'series' },
      { id: 'live', label: 'Live TV', icon: Tv, countKey: 'live' },
      { id: 'favorites', label: 'My List', icon: Heart, countKey: 'favorites' },
      { id: 'downloads', label: 'Downloads', icon: Download, countKey: 'downloads' },
      { id: 'search', label: 'Search', icon: Search, countKey: null },
      { id: 'report-bug', label: 'Report a Bug', icon: Bug, countKey: null, action: true },
    ],
  },
];

export default function DashboardSidebar({ activeSection, counts, isCatalogLoading = false, onOpenAccount, onOpenAdd, onOpenBugReport, onSelectSection }) {
  return (
    <aside className="dashboard-sidebar">
      <div className="sidebar-brand">
        <img src="./assets/logos/nexora-sidebar-wordmark.png" alt="Nexora" />
      </div>

      <nav className="sidebar-nav" aria-label="Nexora library sections">
        {SIDEBAR_GROUPS.map((group) => (
          <div className="sidebar-nav-group" key={group.id}>
            {group.label ? <div className="sidebar-group-title">{group.label}</div> : null}
            {group.items.map(({ id, label, icon: Icon, countKey = id, action = false }) => (
              <button
                type="button"
                key={`${group.id}-${label}`}
                className={!action && activeSection === id ? 'active' : ''}
                onClick={() => (action ? onOpenBugReport?.() : onSelectSection(id))}
              >
                <Icon size={18} />
                <span>{label}</span>
                {countKey && !(isCatalogLoading && (countKey === 'movie' || countKey === 'series' || countKey === 'live')) ? (
                  <small>{counts[countKey] || 0}</small>
                ) : null}
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-bottom-actions">
        <button type="button" className="sidebar-pill-action" onClick={onOpenAccount}>
          <UserCircle size={16} />
          <span>Account</span>
        </button>
        <button type="button" className="sidebar-pill-action" onClick={onOpenAdd}>
          <Plus size={16} />
          <span>Add</span>
        </button>
        <button
          type="button"
          className="sidebar-pill-action sidebar-reload-action"
          onClick={() => window.location.reload()}
          title="Reload app"
          aria-label="Reload app"
        >
          <RotateCw size={16} />
        </button>
      </div>
    </aside>
  );
}
