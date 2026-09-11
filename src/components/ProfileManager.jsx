import { useEffect, useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { createProfile, createProfilePasswordRecord, hasProfilePassword, PROFILE_AVATARS, removeProfile } from '../services/profileService.js';

function ProfileAvatar({ profile, large = false }) {
  return <span className={`profile-avatar profile-avatar-${profile.avatar || 'blue'}${large ? ' profile-avatar-large' : ''}`} aria-hidden="true">{String(profile.displayName || 'Profile').slice(0, 1).toUpperCase()}</span>;
}

export default function ProfileManager({ profiles = [], activeProfileId = 'default', onChange }) {
  const [editor, setEditor] = useState(null);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(PROFILE_AVATARS[0]);
  const [password, setPassword] = useState('');
  const [removePassword, setRemovePassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const list = profiles.length ? profiles : [{ profileId: 'default', displayName: 'Main Profile', avatar: 'blue' }];

  useEffect(() => {
    if (!editor) return undefined;
    const onKeyDown = (event) => { if (event.key === 'Escape') setEditor(null); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editor]);

  function openCreate() { setName(''); setAvatar(PROFILE_AVATARS[0]); setPassword(''); setRemovePassword(false); setError(''); setEditor({ mode: 'create' }); }
  function openEdit(profile) { setName(profile.displayName || ''); setAvatar(profile.avatar || PROFILE_AVATARS[0]); setPassword(''); setRemovePassword(false); setError(''); setEditor({ mode: 'edit', profile }); }
  async function save() {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 40) return;
    setSaving(true); setError('');
    try {
      const base = editor.mode === 'create' ? createProfile(trimmed, avatar) : { ...editor.profile, displayName: trimmed, avatar, updatedAt: new Date().toISOString() };
      if (removePassword) { delete base.profilePasswordHash; delete base.profilePasswordSalt; delete base.profilePasswordSetAt; }
      else if (password) Object.assign(base, await createProfilePasswordRecord(password));
      if (editor.mode === 'create') onChange?.([...list, base]);
      else onChange?.(list.map((item) => item.profileId === editor.profile.profileId ? base : item));
      setEditor(null);
    } catch (cause) { setError(cause?.message || 'Could not save profile.'); }
    finally { setSaving(false); }
  }
  function remove(profile) {
    if (profile.profileId === 'default' || list.length <= 1) return;
    if (window.confirm(`Delete profile “${profile.displayName}”?`)) onChange?.(removeProfile(list, profile.profileId));
  }

  return <div className="profile-manager" aria-label="Manage profiles">
    <div className="profile-manager-grid">
      {list.map((profile) => {
        const active = profile.profileId === activeProfileId;
        return <article key={profile.profileId} className={`profile-card${active ? ' active' : ''}`}>
          <div className="profile-card-heading"><ProfileAvatar profile={profile} />{active ? <span className="profile-active-badge"><Check size={13} /> Active</span> : null}</div>
          <strong>{profile.displayName}</strong>
          <div className="profile-card-actions">
            <button type="button" className="profile-action-button" onClick={() => openEdit(profile)}><Pencil size={14} /> Edit</button>
            {profile.profileId === 'default' ? <span className="profile-protected-label">Main profile</span> : <button type="button" className="profile-action-button danger" onClick={() => remove(profile)}><Trash2 size={14} /> Delete</button>}
          </div>
        </article>;
      })}
      <button type="button" className="profile-add-card" onClick={openCreate}><Plus size={22} /><strong>Add Profile</strong><small>Create a separate viewing space</small></button>
    </div>
    {editor ? <div className="profile-editor-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditor(null); }}>
      <section className="profile-editor-modal" role="dialog" aria-modal="true" aria-labelledby="profile-editor-title">
        <button type="button" className="profile-editor-close" onClick={() => setEditor(null)} aria-label="Close profile editor"><X size={18} /></button>
        <p className="reference-page-kicker">Profiles</p><h2 id="profile-editor-title">{editor.mode === 'create' ? 'Add profile' : 'Edit profile'}</h2><p className="profile-editor-copy">Profiles keep watchlists, progress, and playback preferences separate.</p>
        <label className="profile-editor-field"><span>Profile name</span><input autoFocus value={name} maxLength={40} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') save(); }} /></label>
        <fieldset className="profile-avatar-picker"><legend>Choose an avatar</legend><div>{PROFILE_AVATARS.map((option) => <button key={option} type="button" className={avatar === option ? 'selected' : ''} onClick={() => setAvatar(option)} aria-label={`${option} avatar`} aria-pressed={avatar === option}><ProfileAvatar profile={{ displayName: name || 'Profile', avatar: option }} /></button>)}</div></fieldset>
        <label className="profile-editor-field"><span>{hasProfilePassword(editor.profile || {}) ? 'Change password' : 'Optional password'}</span><input type="password" value={password} minLength={4} maxLength={128} placeholder={hasProfilePassword(editor.profile || {}) ? 'Leave blank to keep current' : 'At least 4 characters'} onChange={(event) => setPassword(event.target.value)} /></label>
        {editor.mode === 'edit' && hasProfilePassword(editor.profile || {}) ? <label className="profile-password-remove"><input type="checkbox" checked={removePassword} onChange={(event) => setRemovePassword(event.target.checked)} /> Remove profile password</label> : null}
        {error ? <p className="profile-editor-error" role="alert">{error}</p> : null}
        <div className="profile-editor-actions"><button type="button" className="ghost-button" onClick={() => setEditor(null)}>Cancel</button><button type="button" className="primary-button" disabled={!name.trim() || saving} onClick={save}>{saving ? 'Saving…' : editor.mode === 'create' ? 'Create Profile' : 'Save Changes'}</button></div>
      </section>
    </div> : null}
  </div>;
}
