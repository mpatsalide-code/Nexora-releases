const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createCacheSliceStore } = require('./cache-slice-store.cjs');
const { cleanupOrphanedAtomicWrites } = require('./credential-vault.cjs');

test('cache slice store persists only the requested small slice and restores protected values', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-history-store-'));
  const filePath = path.join(directory, 'history.json');
  const writes = [];
  const vault = {
    async protectCache(value) {
      return { value: { history: value.history.map((entry) => ({ ...entry, secret: 'protected' })) } };
    },
    async revealCache(value) {
      return { value: { history: value.history.map((entry) => ({ ...entry, secret: 'revealed' })) } };
    },
  };
  const store = createCacheSliceStore({
    filePath,
    key: 'history',
    credentialVault: vault,
    atomicWriter: async (target, payload) => {
      writes.push({ target, payload });
      await fs.writeFile(target, payload);
    },
  });

  await store.write([{ id: 'movie-1', progressSeconds: 30, secret: 'plain' }]);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].target, filePath);
  assert.deepEqual(JSON.parse(writes[0].payload), [{ id: 'movie-1', progressSeconds: 30, secret: 'protected' }]);
  assert.deepEqual(await store.read(), [{ id: 'movie-1', progressSeconds: 30, secret: 'revealed' }]);
  await fs.rm(directory, { recursive: true, force: true });
});

test('cache slice store serializes rapid writes and leaves the newest value on disk', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-history-queue-'));
  const filePath = path.join(directory, 'history.json');
  const store = createCacheSliceStore({ filePath, key: 'history' });
  await Promise.all([
    store.write([{ id: 'first' }]),
    store.write([{ id: 'second' }]),
    store.write([{ id: 'latest' }]),
  ]);
  assert.deepEqual(JSON.parse(await fs.readFile(filePath, 'utf8')), [{ id: 'latest' }]);
  await fs.rm(directory, { recursive: true, force: true });
});

test('cache slice reads wait for an earlier queued write instead of returning stale data', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-history-read-queue-'));
  const filePath = path.join(directory, 'history.json');
  await fs.writeFile(filePath, JSON.stringify([{ id: 'stale' }]));
  let releaseWrite;
  const writeGate = new Promise((resolve) => { releaseWrite = resolve; });
  const store = createCacheSliceStore({
    filePath,
    key: 'history',
    atomicWriter: async (target, payload) => {
      await writeGate;
      await fs.writeFile(target, payload);
    },
  });

  const pendingWrite = store.write([{ id: 'latest' }]);
  const pendingRead = store.read();
  releaseWrite();
  await pendingWrite;
  assert.deepEqual(await pendingRead, [{ id: 'latest' }]);
  await fs.rm(directory, { recursive: true, force: true });
});

test('orphaned atomic temp cleanup removes dead-owner files but preserves a live owner', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-atomic-cleanup-'));
  const filePath = path.join(directory, 'local-cache.json');
  const deadPath = `${filePath}.2147483647.1234567890.abcdef.tmp`;
  const livePath = `${filePath}.${process.pid}.1234567891.abcdef.tmp`;
  await Promise.all([fs.writeFile(deadPath, 'partial'), fs.writeFile(livePath, 'active')]);
  assert.equal(await cleanupOrphanedAtomicWrites(filePath), 1);
  await assert.rejects(fs.access(deadPath));
  await fs.access(livePath);
  await fs.rm(directory, { recursive: true, force: true });
});
