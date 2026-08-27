import assert from 'node:assert/strict';
import test from 'node:test';
import { getFreshSupabaseAccessToken } from './sessionToken.js';

function createClient({ session, refreshedSession = null, refreshError = null }) {
  const calls = [];
  return {
    calls,
    auth: {
      async getSession() {
        calls.push('getSession');
        return { data: { session }, error: null };
      },
      async refreshSession() {
        calls.push('refreshSession');
        return { data: { session: refreshedSession }, error: refreshError };
      },
    },
  };
}

test('uses the current session token when it is still valid', async () => {
  const client = createClient({
    session: { access_token: 'current-token', expires_at: Math.floor(Date.now() / 1000) + 3600 },
  });
  assert.equal(await getFreshSupabaseAccessToken(client), 'current-token');
  assert.deepEqual(client.calls, ['getSession']);
});

test('refreshes an expiring session immediately before billing requests', async () => {
  const client = createClient({
    session: { access_token: 'stale-token', expires_at: Math.floor(Date.now() / 1000) + 10 },
    refreshedSession: { access_token: 'fresh-token', expires_at: Math.floor(Date.now() / 1000) + 3600 },
  });
  assert.equal(await getFreshSupabaseAccessToken(client), 'fresh-token');
  assert.deepEqual(client.calls, ['getSession', 'refreshSession']);
});

test('refreshes when the persisted session is missing but a refresh session exists', async () => {
  const client = createClient({
    session: null,
    refreshedSession: { access_token: 'recovered-token', expires_at: Math.floor(Date.now() / 1000) + 3600 },
  });
  assert.equal(await getFreshSupabaseAccessToken(client), 'recovered-token');
  assert.deepEqual(client.calls, ['getSession', 'refreshSession']);
});

test('returns null only when no session can be recovered', async () => {
  const client = createClient({ session: null, refreshedSession: null });
  assert.equal(await getFreshSupabaseAccessToken(client), null);
});
