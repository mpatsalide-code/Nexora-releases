const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { CatalogStore } = require('./catalog-store.cjs');

async function makeStore() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-catalog-'));
  return { root, store: new CatalogStore(root) };
}

test('stores provider category metadata separately and filters the full catalog', async () => {
  const { root, store } = await makeStore();
  const identity = { accountId: 'account-a', profileId: 'profile-a', playlistId: 'source-a' };
  const records = Array.from({ length: 8000 }, (_, index) => ({
    id: `live-${index}`,
    title: `Channel ${String(index).padStart(5, '0')}`,
    type: 'live',
    categoryId: index < 5000 ? 'gr' : 'cy',
  }));
  await store.replaceContext(identity, { live: records }, {
    live: [{ categoryId: 'gr', name: 'GR | Greece' }, { categoryId: 'cy', name: 'CYPRUS TV' }],
  });

  const categories = await store.getCategories(identity, 'live');
  assert.deepEqual(categories.map((category) => [category.categoryId, category.name, category.itemCount]), [
    ['all', 'All', 8000],
    ['cy', 'CYPRUS TV', 3000],
    ['gr', 'GR | Greece', 5000],
  ]);
  const categoryFile = path.join(store.contextPath(identity), 'categories.json');
  assert.equal((await fs.stat(categoryFile)).isFile(), true);

  const page = await store.getItems(identity, { type: 'live', categoryId: 'gr', offset: 4800, limit: 200, sort: 'title', withMeta: true });
  assert.equal(page.total, 5000);
  assert.equal(page.items.length, 200);
  assert.equal(page.items[0].id, 'live-4800');
  assert.equal(page.hasMore, false);
  assert.equal(page.generation, (await store.getManifest(identity)).updatedAt);

  await store.dispose(identity);
  await fs.rm(root, { recursive: true, force: true });
});

test('does not publish empty or stale provider categories', async () => {
  const { root, store } = await makeStore();
  const identity = { accountId: 'account-a', profileId: 'profile-a', playlistId: 'source-a' };
  await store.replaceContext(identity, { movie: [{ id: 'm1', title: 'Action One', categoryId: '1' }] }, {
    movie: [{ categoryId: '1', name: 'Action' }, { categoryId: '2', name: 'Empty' }],
  });
  assert.deepEqual((await store.getCategories(identity, 'movie')).map((entry) => entry.categoryId), ['all', '1']);
  await store.replaceContext(identity, { movie: [{ id: 'm2', title: 'Drama One', categoryId: '3' }] }, {
    movie: [{ categoryId: '1', name: 'Action' }, { categoryId: '3', name: 'Drama' }],
  });
  assert.deepEqual((await store.getCategories(identity, 'movie')).map((entry) => entry.categoryId), ['all', '3']);
  await fs.rm(root, { recursive: true, force: true });
});

test('preserves artwork metadata across deep, filtered catalog ranges', async () => {
  const { root, store } = await makeStore();
  const identity = { accountId: 'account-art', profileId: 'profile-art', playlistId: 'source-art' };
  const records = Array.from({ length: 1500 }, (_, index) => ({
    id: `movie-${index}`,
    title: `Action Movie ${String(index).padStart(4, '0')}`,
    type: 'movie',
    categoryId: 'action',
    posterUrl: index % 3 === 0 ? `https://images.example/${index}.jpg` : '',
  }));
  await store.replaceContext(identity, { movie: records }, { movie: [{ categoryId: 'action', name: 'Action' }] });

  const page = await store.getItems(identity, { type: 'movie', categoryId: 'action', offset: 1200, limit: 200, search: 'Action', sort: 'title', withMeta: true });
  assert.equal(page.total, 1500);
  assert.equal(page.items.length, 200);
  assert.equal(page.items.some((item) => item.posterUrl), true);
  assert.equal(page.items.every((item) => item.type === 'movie'), true);

  await fs.rm(root, { recursive: true, force: true });
});

test('legacy catalogs expose categories beyond the initial 200 items without metadata', async () => {
  const { root, store } = await makeStore();
  const identity = { accountId: 'legacy', profileId: 'profile', playlistId: 'source' };
  try {
    await store.replaceContext(identity, { series: Array.from({ length: 900 }, (_, index) => ({ id: String(index), categoryId: String(Math.floor(index / 3)) })) });
    await fs.unlink(path.join(store.contextPath(identity), 'categories.json'));
    const categories = await store.getCategories(identity, 'series');
    assert.equal(categories.length, 301);
    assert.equal(categories.find((entry) => entry.categoryId === '299').itemCount, 3);
    assert.equal((await store.getManifest(identity)).counts.series, 900);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('Live TV pages reuse the current sorted query and isolate category filters', async () => {
  const { root, store } = await makeStore();
  const identity = { accountId: 'paging', profileId: 'p', playlistId: 's' };
  try {
    await store.replaceContext(identity, { live: Array.from({ length: 450 }, (_, index) => ({ id: String(index), title: `Channel ${String(index).padStart(3, '0')}`, categoryId: index < 300 ? 'a' : 'b' })) });
    await store.getItems(identity, { type: 'live', limit: 200 });
    const cachedRows = store.liveQueryCache.rows;
    const next = await store.getItems(identity, { type: 'live', offset: 200, limit: 200, withMeta: true });
    assert.equal(store.liveQueryCache.rows, cachedRows);
    assert.equal(next.items[0].id, '200');
    assert.equal(next.total, 450);
    const filtered = await store.getItems(identity, { type: 'live', categoryId: 'b', withMeta: true });
    assert.equal(filtered.total, 150);
    assert.notEqual(store.liveQueryCache.rows, cachedRows);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('legacy movie pages resolve playback URLs while preserving working direct streams', async () => {
  const { root, store } = await makeStore();
  const identity = { accountId: 'movies', profileId: 'p', playlistId: 's' };
  try {
    await store.replaceContext(identity, { movie: [
      { id: 'm1', type: 'movie', title: 'A', metadata: { xtreamId: '42', extension: 'mkv', xtream: { serverUrl: 'https://example.test/', username: 'test user', password: 'test/password' } } },
      { id: 'm2', type: 'movie', title: 'B', streamUrl: 'https://example.test/direct.mp4' },
    ] });
    const page = await store.getItems(identity, { type: 'movie' });
    assert.equal(page[0].streamUrl, 'https://example.test/movie/test%20user/test%2Fpassword/42.mkv');
    assert.equal(page[1].streamUrl, 'https://example.test/direct.mp4');
    const next = await store.getItems(identity, { type: 'movie', offset: 0 });
    assert.equal(next[0].streamUrl, page[0].streamUrl);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
