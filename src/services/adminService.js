const OWNER_ADMIN_USERNAMES = new Set(['mpatsalide']);
const ADMIN_USERS_KEY = 'nexora:admin-users';

export function normalizeUsername(username) {
  return String(username || '').trim().toLowerCase().replace(/^@+/, '');
}

export function getAccountUsername(user) {
  const displayName = user?.user_metadata?.display_name || '';
  const emailName = user?.email?.split('@')[0] || '';
  return normalizeUsername(displayName || emailName);
}

export function getGrantedAdminUsers() {
  try {
    const users = JSON.parse(localStorage.getItem(ADMIN_USERS_KEY)) || [];
    return users.map(normalizeUsername).filter(Boolean);
  } catch {
    return [];
  }
}

export function getAdminUsernames() {
  return Array.from(new Set([...OWNER_ADMIN_USERNAMES, ...getGrantedAdminUsers()])).sort((a, b) => (
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  ));
}

export function isOwnerAdmin(username) {
  return OWNER_ADMIN_USERNAMES.has(normalizeUsername(username));
}

export function isAdminUser(user) {
  return getAdminUsernames().includes(getAccountUsername(user));
}

export function grantAdminAccess(username) {
  const normalized = normalizeUsername(username);
  if (!normalized) {
    throw new Error('Enter a valid username.');
  }
  const grantedUsers = new Set(getGrantedAdminUsers());
  if (!OWNER_ADMIN_USERNAMES.has(normalized)) {
    grantedUsers.add(normalized);
  }
  localStorage.setItem(ADMIN_USERS_KEY, JSON.stringify(Array.from(grantedUsers).sort()));
  return getAdminUsernames();
}

export function revokeAdminAccess(username) {
  const normalized = normalizeUsername(username);
  if (OWNER_ADMIN_USERNAMES.has(normalized)) {
    throw new Error('The owner admin account cannot be removed.');
  }
  const nextUsers = getGrantedAdminUsers().filter((adminUser) => adminUser !== normalized);
  localStorage.setItem(ADMIN_USERS_KEY, JSON.stringify(nextUsers));
  return getAdminUsernames();
}
