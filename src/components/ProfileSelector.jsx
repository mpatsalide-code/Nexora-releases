import ProfileManager from './ProfileManager.jsx';

export default function ProfileSelector({ profiles = [], activeProfileId = 'default', onSelect, onManage, mode = 'choose', onChangeProfiles, onClose }) {
  const list = profiles.length ? profiles : [{ profileId: 'default', displayName: 'Main Profile', avatar: 'blue' }];
  if (mode === 'manage') {
    return <main className="profile-selector profile-selector-manage" aria-label="Manage profiles">
      <div className="profile-selector-heading"><button type="button" className="profile-selector-back" onClick={onClose}>Back</button><span className="eyebrow">Nexora account</span><h1>Manage profiles</h1><p>Keep every profile's sources, watchlist, and viewing history separate.</p></div>
      <ProfileManager profiles={list} activeProfileId={activeProfileId} onChange={onChangeProfiles} />
    </main>;
  }
  return <main className="profile-selector" aria-label="Choose profile">
    <div className="profile-selector-heading"><span className="eyebrow">Nexora</span><h1>Who's watching?</h1><p>Choose a profile to continue.</p></div>
    <div className="profile-selector-grid">
      {list.map((profile) => <button key={profile.profileId} type="button" className="profile-selector-card" onClick={() => onSelect?.(profile.profileId)} aria-label={`Use ${profile.displayName} profile`}><span className={`profile-avatar profile-avatar-${profile.avatar || 'blue'}`}>{String(profile.displayName || 'Profile').slice(0, 1).toUpperCase()}</span><strong>{profile.displayName}</strong><small>Continue watching</small></button>)}
      <button type="button" className="profile-selector-card profile-selector-add" onClick={onManage}><span className="profile-selector-add-icon">+</span><strong>Add Profile</strong><small>Create a separate space</small></button>
    </div>
    <button type="button" className="ghost-button" onClick={onManage}>Manage Profiles</button>
  </main>;
}
