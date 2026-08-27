const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');

process.env.NODE_ENV = 'test';
process.env.NEXORA_ALLOW_LOCAL_API_DEMO = 'true';
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const { createApiServer } = require('./server.cjs');

let baseUrl;
let server;

before(async () => {
  server = createApiServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('health endpoint is available without authentication', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, service: 'nexora-api' });
});

test('rejects requests from untrusted browser origins', async () => {
  const response = await fetch(`${baseUrl}/api/favorites`, {
    headers: { Origin: 'https://attacker.example' },
  });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
});

test('ignores ownership and server-managed fields from request bodies', async () => {
  const response = await fetch(`${baseUrl}/api/favorites`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' },
    body: JSON.stringify({
      media_id: 'movie-1',
      media_type: 'movie',
      title: 'Example',
      user_id: 'attacker-controlled',
      created_at: '2000-01-01T00:00:00.000Z',
      privileged: true,
    }),
  });
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.equal(data.user_id, 'local-demo-user');
  assert.equal(data.created_at, undefined);
  assert.equal(data.privileged, undefined);
});

test('updates the current user record without accepting a replacement id', async () => {
  const first = await fetch(`${baseUrl}/api/favorites`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ media_id: 'movie-2', media_type: 'movie', title: 'First title' }),
  });
  const firstRecord = (await first.json()).data;

  const second = await fetch(`${baseUrl}/api/favorites`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'attacker-selected-id',
      media_id: 'movie-2',
      media_type: 'movie',
      title: 'Updated title',
    }),
  });
  const secondRecord = (await second.json()).data;

  assert.equal(secondRecord.id, firstRecord.id);
  assert.equal(secondRecord.user_id, 'local-demo-user');
});

test('rejects malformed JSON and oversized bodies', async () => {
  const malformed = await fetch(`${baseUrl}/api/history`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{not-json',
  });
  assert.equal(malformed.status, 400);

  const oversized = await fetch(`${baseUrl}/api/history`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'x'.repeat(1024 * 1024) }),
  });
  assert.equal(oversized.status, 413);
});

test('cloud playlist endpoints are not exposed', async () => {
  const response = await fetch(`${baseUrl}/api/playlists`);
  assert.equal(response.status, 404);
});

test('production never enables the local demo identity fallback', async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const response = await fetch(`${baseUrl}/api/favorites`);
    assert.equal(response.status, 503);
  } finally {
    process.env.NODE_ENV = previousNodeEnv;
  }
});
