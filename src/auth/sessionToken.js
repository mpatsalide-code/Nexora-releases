export async function getFreshSupabaseAccessToken(client) {
  if (!client?.auth) return null;

  const { data, error } = await client.auth.getSession();
  if (error) throw error;

  let currentSession = data.session;
  if (!currentSession) {
    const { data: refreshed, error: refreshError } = await client.auth.refreshSession();
    if (refreshError) throw refreshError;
    currentSession = refreshed.session;
  }
  if (!currentSession) return null;

  const expiresAtMs = (currentSession.expires_at || 0) * 1000;
  const isExpiringSoon = !currentSession.expires_at || expiresAtMs - Date.now() < 60_000;
  if (isExpiringSoon) {
    const { data: refreshed, error: refreshError } = await client.auth.refreshSession();
    if (refreshError) throw refreshError;
    currentSession = refreshed.session;
  }

  return currentSession?.access_token || null;
}
