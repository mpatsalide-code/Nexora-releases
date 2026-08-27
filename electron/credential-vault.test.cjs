const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  CredentialVault,
  CredentialVaultError,
  ENVELOPE_FIELD,
} = require('./credential-vault.cjs');

function createSecureStorage() {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(`wrapped:${value}`, 'utf8'),
    decryptString: (value) => {
      const plaintext = value.toString('utf8');
      if (!plaintext.startsWith('wrapped:')) throw new Error('Invalid wrapped key.');
      return plaintext.slice('wrapped:'.length);
    },
  };
}

async function createVault(t, options = {}) {
  const databaseDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-vault-test-'));
  t.after(() => fs.rm(databaseDirectory, { recursive: true, force: true }));
  return new CredentialVault({
    secureStorage: options.secureStorage || createSecureStorage(),
    databaseDirectory,
    enabled: options.enabled !== false,
  });
}

function createCache() {
  return {
    playlists: [{
      id: 'playlist-1',
      sourceType: 'xtream',
      sourceUrl: 'https://provider.example/get.php?username=demo-user&password=demo-password&type=m3u_plus&output=m3u8',
      xtream: {
        serverUrl: 'https://provider.example',
        username: 'demo-user',
        password: 'demo-password',
        userAgent: 'Nexora',
      },
    }],
    history: [{
      id: 'episode-1',
      metadata: {
        xtream: {
          serverUrl: 'https://provider.example',
          username: 'history-user',
          password: 'history-password',
        },
      },
    }],
    account: { username: 'profile-name', password: 'not-provider-auth' },
  };
}

test('protects all Xtream credential copies and round-trips the cache', async (t) => {
  const vault = await createVault(t);
  const cache = createCache();
  const protectedCache = await vault.protectCache(cache);

  assert.equal(protectedCache.changed, true);
  assert.ok(protectedCache.value.playlists[0].xtream[ENVELOPE_FIELD]);
  assert.equal(protectedCache.value.playlists[0].sourceUrl, 'https://provider.example');
  assert.ok(protectedCache.value.history[0].metadata.xtream[ENVELOPE_FIELD]);
  assert.deepEqual(protectedCache.value.account, cache.account);
  const serialized = JSON.stringify(protectedCache.value);
  assert.doesNotMatch(serialized, /demo-user|demo-password|history-user|history-password/);

  const revealed = await vault.revealCache(protectedCache.value);
  assert.equal(revealed.changed, true);
  assert.deepEqual(revealed.value, {
    ...cache,
    playlists: [{
      ...cache.playlists[0],
      sourceUrl: 'https://provider.example',
    }],
  });
});

test('does not re-encrypt an already protected cache', async (t) => {
  const vault = await createVault(t);
  const first = await vault.protectCache(createCache());
  const second = await vault.protectCache(first.value);

  assert.equal(second.changed, false);
  assert.strictEqual(second.value, first.value);
});

test('rejects tampered ciphertext without returning partial credentials', async (t) => {
  const vault = await createVault(t);
  const protectedCache = await vault.protectCache(createCache());
  protectedCache.value.playlists[0].xtream[ENVELOPE_FIELD].ciphertext = Buffer.from('tampered').toString('base64');

  await assert.rejects(
    vault.revealCache(protectedCache.value),
    (error) => error instanceof CredentialVaultError && error.code === 'NEXORA_CREDENTIAL_VAULT_LOCKED',
  );
});

test('keeps the credential object usable but strips credentials from source URLs when secure storage is unavailable', async (t) => {
  const vault = await createVault(t, {
    secureStorage: { isEncryptionAvailable: () => false },
  });
  const cache = createCache();
  const result = await vault.protectCache(cache);

  assert.equal(result.changed, true);
  assert.strictEqual(result.value.playlists[0].xtream, cache.playlists[0].xtream);
  assert.equal(result.value.playlists[0].xtream.username, 'demo-user');
  assert.equal(result.value.playlists[0].sourceUrl, 'https://provider.example');
});

test('disabled migration can still decrypt an existing vault', async (t) => {
  const databaseDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-vault-test-'));
  t.after(() => fs.rm(databaseDirectory, { recursive: true, force: true }));
  const secureStorage = createSecureStorage();
  const writer = new CredentialVault({ secureStorage, databaseDirectory, enabled: true });
  const protectedCache = await writer.protectCache(createCache());
  const reader = new CredentialVault({ secureStorage, databaseDirectory, enabled: false });

  const revealed = await reader.revealCache(protectedCache.value);
  const expected = createCache();
  expected.playlists[0].sourceUrl = 'https://provider.example';
  assert.deepEqual(revealed.value, expected);
});
