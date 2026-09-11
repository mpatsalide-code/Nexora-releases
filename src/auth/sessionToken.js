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

  // A persisted session can outlive server-side revocation or token rotation.
  // Validate the exact bearer that will be sent to sensitive backends and
  // recover once through Supabase's normal refresh flow when it is rejected.
  if (typeof client.auth.getUser === 'function') {
    const { data: userData, error: userError } = await client.auth.getUser(currentSession.access_token);
    if (userError || !userData?.user?.id) {
      const { data: refreshed, error: refreshError } = await client.auth.refreshSession();
      if (refreshError) throw refreshError;
      currentSession = refreshed.session;
      if (!currentSession?.access_token) return null;
      const { data: refreshedUser, error: refreshedUserError } = await client.auth.getUser(currentSession.access_token);
      if (refreshedUserError || !refreshedUser?.user?.id) {
        throw refreshedUserError || new Error('Supabase session validation failed.');
      }
    }
  }

  return currentSession?.access_token || null;
}
