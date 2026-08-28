const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { DownloadKeyStore } = require('./download-key-store.cjs');

function createVault(directory) {
  const masterKey = Buffer.alloc(32, 7);
  return {
    async getMasterKey() {
      return masterKey;
    },
    directory,
  };
}

test('creates a unique per-download key and round-trips encrypted metadata', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-download-key-'));
  const store = new DownloadKeyStore({
    credentialVault: createVault(directory),
    databaseDirectory: directory,
  });

  const first = await store.getOrCreate('download-a', 'user-a', {
    sourceUrl: 'https://provider.example/movie',
    headers: { Authorization: 'Bearer secret' },
  });
  const second = await store.getOrCreate('download-b', 'user-a');
  assert.equal(first.length, 32);
  assert.equal(second.length, 32);
  assert.notDeepEqual(first, second);
  assert.deepEqual(await store.get('download-a', 'user-a'), first);
  assert.deepEqual(await store.getMetadata('download-a', 'user-a'), {
    sourceUrl: 'https://provider.example/movie',
    headers: { Authorization: 'Bearer secret' },
  });

  const onDisk = await fs.readFile(path.join(directory, 'download-keys.json'), 'utf8');
  assert.doesNotMatch(onDisk, /Bearer secret/);
  assert.equal(onDisk.includes(first.toString('hex')), false);
});

test('rejects wrong-account access and tampered key metadata', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-download-key-'));
  const store = new DownloadKeyStore({
    credentialVault: createVault(directory),
    databaseDirectory: directory,
  });
  await store.getOrCreate('download-a', 'user-a');
  await assert.rejects(() => store.get('download-a', 'user-b'), { code: 'NEXORA_DOWNLOAD_ACCOUNT_MISMATCH' });

  const storePath = path.join(directory, 'download-keys.json');
  const parsed = JSON.parse(await fs.readFile(storePath, 'utf8'));
  const ciphertext = parsed.entries['download-a'].key.ciphertext;
  parsed.entries['download-a'].key.ciphertext = `${ciphertext[0] === 'A' ? 'B' : 'A'}${ciphertext.slice(1)}`;
  await fs.writeFile(storePath, JSON.stringify(parsed));
  const tamperedStore = new DownloadKeyStore({
    credentialVault: createVault(directory),
    databaseDirectory: directory,
  });
  await assert.rejects(() => tamperedStore.get('download-a', 'user-a'), { code: 'NEXORA_DOWNLOAD_INTEGRITY_FAILED' });
});

test('removes protected key metadata when a download is deleted', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-download-key-'));
  const store = new DownloadKeyStore({
    credentialVault: createVault(directory),
    databaseDirectory: directory,
  });
  await store.getOrCreate('download-a', 'user-a');
  assert.equal(await store.remove('download-a'), true);
  assert.equal(await store.has('download-a', 'user-a'), false);
});

test('removes retired device-wide key artifacts without touching download records', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-download-key-'));
  const store = new DownloadKeyStore({
    credentialVault: createVault(directory),
    databaseDirectory: directory,
  });
  const legacyFiles = ['download-key-local.bin', 'download-key.enc', 'download-key-scheme.json'];
  await Promise.all(legacyFiles.map((fileName) => fs.writeFile(path.join(directory, fileName), 'legacy')));
  await store.getOrCreate('download-a', 'user-a');

  const removed = await store.removeLegacyArtifacts();
  assert.equal(removed, legacyFiles.length);
  for (const fileName of legacyFiles) {
    await assert.rejects(() => fs.access(path.join(directory, fileName)));
  }
  assert.equal(await store.has('download-a', 'user-a'), true);
});
