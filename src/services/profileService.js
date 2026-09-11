const DEFAULT_PROFILE_ID = 'default';
export const PROFILE_SETTING_KEYS = Object.freeze(['autoNextEpisode', 'subtitleLanguage', 'subtitleSize', 'playerKeybinds']);
export const PROFILE_AVATARS = ['blue', 'violet', 'teal', 'amber', 'rose'];
const PROFILE_PASSWORD_PREFIX = 'nexora-profile-password-v1';
function profileCrypto() { return globalThis.crypto || null; }
function profileSalt() { const c = profileCrypto(); if (c?.getRandomValues) { const b = new Uint8Array(16); c.getRandomValues(b); return Array.from(b, x => x.toString(16).padStart(2, '0')).join(''); } return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`; }
async function profileHash(value) { const c = profileCrypto(); if (!c?.subtle) throw new Error('Secure profile password hashing is unavailable.'); const digest = await c.subtle.digest('SHA-256', new globalThis.TextEncoder().encode(value)); return Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, '0')).join(''); }
export function hasProfilePassword(profile = {}) { return Boolean(profile.profilePasswordHash && profile.profilePasswordSalt); }
export async function createProfilePasswordRecord(password = '') { const value = String(password || ''); if (value.length < 4 || value.length > 128) throw new Error('Password must be between 4 and 128 characters.'); const salt = profileSalt(); return { profilePasswordSalt: salt, profilePasswordHash: await profileHash(`${PROFILE_PASSWORD_PREFIX}:${salt}:${value}`), profilePasswordSetAt: new Date().toISOString() }; }
export async function verifyProfilePassword(profile = {}, password = '') { if (!hasProfilePassword(profile)) return true; if (!String(password || '')) return false; const candidate = await profileHash(`${PROFILE_PASSWORD_PREFIX}:${profile.profilePasswordSalt}:${String(password)}`); return candidate === profile.profilePasswordHash; }
export function createDefaultProfile(now = new Date().toISOString()) { return { profileId: DEFAULT_PROFILE_ID, displayName: 'Main Profile', avatar: 'blue', createdAt: now, updatedAt: now }; }
export function migrateProfiles(data = {}) { if (Array.isArray(data.profiles) && data.profiles.length) return data; const profile = createDefaultProfile(); return { ...data, profiles: [profile], activeProfileId: DEFAULT_PROFILE_ID }; }
export function createProfile(displayName, avatar = PROFILE_AVATARS[0], now = new Date().toISOString()) { return { profileId: `profile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, displayName: String(displayName || 'Profile').trim().slice(0, 40) || 'Profile', avatar: PROFILE_AVATARS.includes(avatar) ? avatar : PROFILE_AVATARS[0], createdAt: now, updatedAt: now }; }
export function removeProfile(profiles, profileId) { if (!Array.isArray(profiles) || profileId === DEFAULT_PROFILE_ID) return profiles || []; return profiles.filter((profile) => profile.profileId !== profileId); }
export function scopeCollection(items = [], profileId = DEFAULT_PROFILE_ID) { return (Array.isArray(items) ? items : []).filter((item) => (item.profileId || DEFAULT_PROFILE_ID) === profileId); }
export function withProfile(item = {}, profileId = DEFAULT_PROFILE_ID) { return { ...item, profileId }; }
export function switchProfile(data = {}, profileId = DEFAULT_PROFILE_ID) { const profiles = Array.isArray(data.profiles) && data.profiles.length ? data.profiles : [createDefaultProfile()]; const valid = profiles.some((profile) => profile.profileId === profileId) ? profileId : DEFAULT_PROFILE_ID; return { ...data, profiles, activeProfileId: valid, favorites: scopeCollection(data.favorites, valid), history: scopeCollection(data.history, valid) }; }
export function getProfileSettings(settings = {}, profileId = settings.activeProfileId || DEFAULT_PROFILE_ID) {
  const preferences = settings.profilePreferences?.[profileId] || {};
  return { ...settings, ...preferences, activeProfileId: profileId };
}

export function removeProfileData(data = {}, profileId) {
  if (!profileId || profileId === DEFAULT_PROFILE_ID) return data;
  const profiles = (data.profiles || []).filter((profile) => profile.profileId !== profileId);
  const activeProfileId = data.activeProfileId === profileId ? DEFAULT_PROFILE_ID : (data.activeProfileId || DEFAULT_PROFILE_ID);
  const profilePreferences = { ...(data.profilePreferences || {}) };
  delete profilePreferences[profileId];
  return {
    ...data,
    profiles: profiles.length ? profiles : [createDefaultProfile()],
    activeProfileId,
    profilePreferences,
    favorites: (data.favorites || []).filter((item) => (item.profileId || DEFAULT_PROFILE_ID) !== profileId),
    history: (data.history || []).filter((item) => (item.profileId || DEFAULT_PROFILE_ID) !== profileId),
  };
}
