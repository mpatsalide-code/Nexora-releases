import assert from 'node:assert/strict';
import test from 'node:test';
import { getFreshSupabaseAccessToken } from './sessionToken.js';

function createClient({ session, refreshedSession = null, refreshError = null, userError = null, refreshedUserError = null }) {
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
      async getUser(token) {
        calls.push(`getUser:${token}`);
        const rejected = token === 'revoked-token' || token === 'stale-token' ? userError : refreshedUserError;
        return {
          data: rejected ? { user: null } : { user: { id: 'user-id' } },
          error: rejected,
        };
      },
    },
  };
}

test('uses the current session token when it is still valid', async () => {
  const client = createClient({
    session: { access_token: 'current-token', expires_at: Math.floor(Date.now() / 1000) + 3600 },
  });
  assert.equal(await getFreshSupabaseAccessToken(client), 'current-token');
  assert.deepEqual(client.calls, ['getSession', 'getUser:current-token']);
});

test('refreshes an expiring session immediately before billing requests', async () => {
  const client = createClient({
    session: { access_token: 'stale-token', expires_at: Math.floor(Date.now() / 1000) + 10 },
    refreshedSession: { access_token: 'fresh-token', expires_at: Math.floor(Date.now() / 1000) + 3600 },
  });
  assert.equal(await getFreshSupabaseAccessToken(client), 'fresh-token');
  assert.deepEqual(client.calls, ['getSession', 'refreshSession', 'getUser:fresh-token']);
});

test('refreshes when the persisted session is missing but a refresh session exists', async () => {
  const client = createClient({
    session: null,
    refreshedSession: { access_token: 'recovered-token', expires_at: Math.floor(Date.now() / 1000) + 3600 },
  });
  assert.equal(await getFreshSupabaseAccessToken(client), 'recovered-token');
  assert.deepEqual(client.calls, ['getSession', 'refreshSession', 'getUser:recovered-token']);
});

test('returns null only when no session can be recovered', async () => {
  const client = createClient({ session: null, refreshedSession: null });
  assert.equal(await getFreshSupabaseAccessToken(client), null);
});

test('refreshes a locally valid but server-rejected token before billing', async () => {
  const client = createClient({
    session: { access_token: 'revoked-token', expires_at: Math.floor(Date.now() / 1000) + 3600 },
    refreshedSession: { access_token: 'server-valid-token', expires_at: Math.floor(Date.now() / 1000) + 3600 },
    userError: new Error('Invalid JWT'),
  });
  assert.equal(await getFreshSupabaseAccessToken(client), 'server-valid-token');
  assert.deepEqual(client.calls, ['getSession', 'getUser:revoked-token', 'refreshSession', 'getUser:server-valid-token']);
});
