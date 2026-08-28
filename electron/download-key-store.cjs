const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { atomicWrite } = require('./credential-vault.cjs');

const STORE_VERSION = 1;
const STORE_FILE_NAME = 'download-keys.json';
const WRAP_ALGORITHM = 'aes-256-gcm';
const IV_SIZE = 12;
const LEGACY_KEY_ARTIFACTS = [
  'download-key-local.bin',
  'download-key.enc',
  'download-key-scheme.json',
];

class DownloadKeyStoreError extends Error {
  constructor(message, code = 'NEXORA_DOWNLOAD_KEY_ERROR', cause) {
    super(message, { cause });
    this.name = 'DownloadKeyStoreError';
    this.code = code;
  }
}

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeId(value) {
  return String(value || '').trim().slice(0, 240);
}

function makeAad(downloadId, ownerId, purpose) {
  return Buffer.from(`nexora-download:${purpose}:${downloadId}:${ownerId}`, 'utf8');
}

class DownloadKeyStore {
  constructor({ credentialVault, databaseDirectory } = {}) {
    this.credentialVault = credentialVault;
    this.databaseDirectory = databaseDirectory;
    this.storePath = path.join(databaseDirectory || '', STORE_FILE_NAME);
    this.entries = null;
    this.writeQueue = Promise.resolve();
  }

  async _readEntries() {
    if (this.entries) return this.entries;
    let parsed = { version: STORE_VERSION, entries: {} };
    try {
      parsed = JSON.parse(await fsp.readFile(this.storePath, 'utf8'));
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        throw new DownloadKeyStoreError('Nexora could not read protected download metadata.', 'NEXORA_DOWNLOAD_KEY_STORE_INVALID', error);
      }
    }
    if (!isRecord(parsed) || parsed.version !== STORE_VERSION || !isRecord(parsed.entries)) {
      throw new DownloadKeyStoreError('Nexora could not read protected download metadata.', 'NEXORA_DOWNLOAD_KEY_STORE_INVALID');
    }
    this.entries = parsed.entries;
    return this.entries;
  }

  async _saveEntries(entries) {
    this.entries = entries;
    await fsp.mkdir(this.databaseDirectory, { recursive: true, mode: 0o700 });
    await atomicWrite(this.storePath, JSON.stringify({ version: STORE_VERSION, entries }, null, 2), 0o600);
  }

  async _mutate(mutator) {
    const operation = this.writeQueue.then(async () => {
      const entries = await this._readEntries();
      const result = await mutator(entries);
      if (result?.changed) await this._saveEntries(entries);
      return result?.value;
    });
    this.writeQueue = operation.catch(() => {});
    return operation;
  }

  async _getMasterKey() {
    const key = await this.credentialVault?.getMasterKey?.({ create: true });
    if (!Buffer.isBuffer(key) || key.length !== 32) {
      throw new DownloadKeyStoreError(
        'Secure storage is unavailable. Downloads cannot be saved without encryption.',
        'NEXORA_DOWNLOAD_ENCRYPTION_UNAVAILABLE',
      );
    }
    return key;
  }

  async _wrap(value, key, aad) {
    const iv = crypto.randomBytes(IV_SIZE);
    const cipher = crypto.createCipheriv(WRAP_ALGORITHM, key, iv);
    cipher.setAAD(aad);
    const ciphertext = Buffer.concat([cipher.update(value), cipher.final()]);
    return {
      version: STORE_VERSION,
      algorithm: WRAP_ALGORITHM,
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      ciphertext: ciphertext.toString('base64'),
    };
  }

  async _unwrap(envelope, key, aad) {
    if (!isRecord(envelope) || envelope.version !== STORE_VERSION || envelope.algorithm !== WRAP_ALGORITHM) {
      throw new DownloadKeyStoreError('Protected download metadata is invalid.', 'NEXORA_DOWNLOAD_KEY_STORE_INVALID');
    }
    try {
      const decipher = crypto.createDecipheriv(
        WRAP_ALGORITHM,
        key,
        Buffer.from(envelope.iv, 'base64'),
      );
      decipher.setAAD(aad);
      decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
      return Buffer.concat([
        decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
        decipher.final(),
      ]);
    } catch (error) {
      throw new DownloadKeyStoreError(
        'Protected download metadata could not be authenticated.',
        'NEXORA_DOWNLOAD_INTEGRITY_FAILED',
        error,
      );
    }
  }

  _validateIdentity(downloadId, ownerId) {
    const normalizedDownloadId = normalizeId(downloadId);
    const normalizedOwnerId = normalizeId(ownerId);
    if (!normalizedDownloadId || !normalizedOwnerId) {
      throw new DownloadKeyStoreError(
        'A signed-in Nexora account is required for offline downloads.',
        'NEXORA_DOWNLOAD_ACCOUNT_REQUIRED',
      );
    }
    return { downloadId: normalizedDownloadId, ownerId: normalizedOwnerId };
  }

  async getOrCreate(downloadId, ownerId, metadata = null) {
    const identity = this._validateIdentity(downloadId, ownerId);
    return this._mutate(async (entries) => {
      const existing = entries[identity.downloadId];
      if (existing && existing.ownerId !== identity.ownerId) {
        throw new DownloadKeyStoreError(
          'This download belongs to another Nexora account.',
          'NEXORA_DOWNLOAD_ACCOUNT_MISMATCH',
        );
      }
      const masterKey = await this._getMasterKey();
      if (existing) {
        const key = await this._unwrap(
          existing.key,
          masterKey,
          makeAad(identity.downloadId, identity.ownerId, 'key'),
        );
        if (key.length !== 32) {
          throw new DownloadKeyStoreError('Protected download key has an invalid length.', 'NEXORA_DOWNLOAD_KEY_STORE_INVALID');
        }
        if (metadata && isRecord(metadata)) {
          existing.metadata = await this._wrap(
            Buffer.from(JSON.stringify(metadata), 'utf8'),
            masterKey,
            makeAad(identity.downloadId, identity.ownerId, 'metadata'),
          );
          return { value: key, changed: true };
        }
        return { value: key, changed: false };
      }

      const key = crypto.randomBytes(32);
      entries[identity.downloadId] = {
        ownerId: identity.ownerId,
        createdAt: new Date().toISOString(),
        key: await this._wrap(key, masterKey, makeAad(identity.downloadId, identity.ownerId, 'key')),
        metadata: metadata && isRecord(metadata)
          ? await this._wrap(
            Buffer.from(JSON.stringify(metadata), 'utf8'),
            masterKey,
            makeAad(identity.downloadId, identity.ownerId, 'metadata'),
          )
          : null,
      };
      return { value: key, changed: true };
    });
  }

  async get(downloadId, ownerId) {
    const identity = this._validateIdentity(downloadId, ownerId);
    await this.writeQueue;
    const entries = await this._readEntries();
    const entry = entries[identity.downloadId];
    if (!entry) return null;
    if (entry.ownerId !== identity.ownerId) {
      throw new DownloadKeyStoreError(
        'This download belongs to another Nexora account.',
        'NEXORA_DOWNLOAD_ACCOUNT_MISMATCH',
      );
    }
    const masterKey = await this._getMasterKey();
    const key = await this._unwrap(
      entry.key,
      masterKey,
      makeAad(identity.downloadId, identity.ownerId, 'key'),
    );
    if (key.length !== 32) {
      throw new DownloadKeyStoreError('Protected download key has an invalid length.', 'NEXORA_DOWNLOAD_KEY_STORE_INVALID');
    }
    return key;
  }

  async getMetadata(downloadId, ownerId) {
    const identity = this._validateIdentity(downloadId, ownerId);
    await this.writeQueue;
    const entries = await this._readEntries();
    const entry = entries[identity.downloadId];
    if (!entry) return null;
    if (entry.ownerId !== identity.ownerId) {
      throw new DownloadKeyStoreError(
        'This download belongs to another Nexora account.',
        'NEXORA_DOWNLOAD_ACCOUNT_MISMATCH',
      );
    }
    if (!entry.metadata) return null;
    const masterKey = await this._getMasterKey();
    const plaintext = await this._unwrap(
      entry.metadata,
      masterKey,
      makeAad(identity.downloadId, identity.ownerId, 'metadata'),
    );
    try {
      const metadata = JSON.parse(plaintext.toString('utf8'));
      return isRecord(metadata) ? metadata : null;
    } catch (error) {
      throw new DownloadKeyStoreError('Protected download metadata is invalid.', 'NEXORA_DOWNLOAD_KEY_STORE_INVALID', error);
    }
  }

  async remove(downloadId) {
    const normalizedDownloadId = normalizeId(downloadId);
    if (!normalizedDownloadId) return false;
    return this._mutate(async (entries) => {
      if (!entries[normalizedDownloadId]) return { value: false, changed: false };
      delete entries[normalizedDownloadId];
      return { value: true, changed: true };
    });
  }

  /**
   * Remove key files from the retired device-wide download-key scheme.
   * These are generated key artifacts, not user media or catalog data. They
   * must not remain after the vault-backed per-download scheme is active.
   */
  async removeLegacyArtifacts() {
    let removed = 0;
    for (const fileName of LEGACY_KEY_ARTIFACTS) {
      try {
        const filePath = path.join(this.databaseDirectory || '', fileName);
        const exists = await fsp.stat(filePath).then(() => true).catch(() => false);
        if (!exists) continue;
        await fsp.rm(filePath, { force: true });
        removed += 1;
      } catch {
        // Best effort: a missing or locked legacy artifact is harmless to
        // active downloads and will be retried on the next startup.
      }
    }
    return removed;
  }

  async has(downloadId, ownerId) {
    const identity = this._validateIdentity(downloadId, ownerId);
    await this.writeQueue;
    const entries = await this._readEntries();
    const entry = entries[identity.downloadId];
    if (!entry) return false;
    if (entry.ownerId !== identity.ownerId) return false;
    return Boolean(entry.key);
  }

  async ownerIdFor(downloadId) {
    await this.writeQueue;
    const entries = await this._readEntries();
    return entries[normalizeId(downloadId)]?.ownerId || '';
  }
}

module.exports = {
  DownloadKeyStore,
  DownloadKeyStoreError,
  STORE_FILE_NAME,
};
