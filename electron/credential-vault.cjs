const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const KEY_FILE_NAME = 'credential-vault-key.json';
const ENVELOPE_FIELD = '__nexoraCredentialVault';
const KEY_FILE_VERSION = 1;
const ENVELOPE_VERSION = 1;

class CredentialVaultError extends Error {
  constructor(message, cause) {
    super(message, { cause });
    this.name = 'CredentialVaultError';
    this.code = 'NEXORA_CREDENTIAL_VAULT_LOCKED';
  }
}

async function atomicWrite(filePath, payload, mode = 0o600) {
  const temporaryPath = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    await fsp.writeFile(temporaryPath, payload, { mode });
    await fsp.rename(temporaryPath, filePath);
    await fsp.chmod(filePath, mode).catch(() => {});
  } finally {
    await fsp.rm(temporaryPath, { force: true }).catch(() => {});
  }
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

async function cleanupOrphanedAtomicWrites(filePath) {
  const directory = path.dirname(filePath);
  const baseName = path.basename(filePath);
  const entries = await fsp.readdir(directory, { withFileTypes: true }).catch(() => []);
  let removed = 0;
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const match = entry.name.match(new RegExp(`^${baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.(\\d+)\\.\\d+\\.[a-f0-9]+\\.tmp$`, 'i'));
    if (!match || isProcessAlive(Number(match[1]))) continue;
    await fsp.rm(path.join(directory, entry.name), { force: true }).catch(() => {});
    removed += 1;
  }
  return removed;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isProtectedXtream(value) {
  return isPlainObject(value?.[ENVELOPE_FIELD]);
}

function hasCredentialPair(value) {
  return isPlainObject(value) && typeof value.username === 'string' && typeof value.password === 'string'
    && value.username.length > 0 && value.password.length > 0;
}

function hasXtreamCredentials(value) {
  return hasCredentialPair(value) && typeof value.serverUrl === 'string' && value.serverUrl.length > 0;
}

function sanitizeXtreamSourceUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return value;
  try {
    const parsed = new URL(value);
    const hasEmbeddedCredentials = parsed.searchParams.has('username') || parsed.searchParams.has('password');
    if (!hasEmbeddedCredentials) return value;
    if (/\/(?:player_api|get)\.php$/i.test(parsed.pathname)) parsed.pathname = '/';
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString().replace(/\/$/, '');
  } catch {
    return value;
  }
}

class CredentialVault {
  constructor({ secureStorage, databaseDirectory, enabled = true } = {}) {
    this.secureStorage = secureStorage;
    this.databaseDirectory = databaseDirectory;
    this.enabled = Boolean(enabled);
    this.masterKey = null;
  }

  isAvailable() {
    return this.enabled && this.isEncryptionAvailable();
  }

  isEncryptionAvailable() {
    return Boolean(
      this.secureStorage
      && typeof this.secureStorage.isEncryptionAvailable === 'function'
      && this.secureStorage.isEncryptionAvailable(),
    );
  }

  getKeyPath() {
    return path.join(this.databaseDirectory, KEY_FILE_NAME);
  }

  async getMasterKey({ create = true } = {}) {
    if (this.masterKey) return this.masterKey;
    if (!this.isEncryptionAvailable()) return null;
    await fsp.mkdir(this.databaseDirectory, { recursive: true, mode: 0o700 });
    const keyPath = this.getKeyPath();

    if (fs.existsSync(keyPath)) {
      try {
        const record = JSON.parse(await fsp.readFile(keyPath, 'utf8'));
        if (record.version !== KEY_FILE_VERSION || typeof record.wrappedKey !== 'string') {
          throw new Error('Unsupported credential key record.');
        }
        const plaintext = this.secureStorage.decryptString(Buffer.from(record.wrappedKey, 'base64'));
        const key = Buffer.from(plaintext, 'base64');
        if (key.length !== 32) throw new Error('Credential master key has an invalid length.');
        this.masterKey = key;
        return key;
      } catch (error) {
        throw new CredentialVaultError(
          'Nexora could not unlock saved provider credentials. The encrypted cache was left unchanged.',
          error,
        );
      }
    }

    if (!create || !this.enabled) return null;

    const key = crypto.randomBytes(32);
    const wrappedKey = this.secureStorage.encryptString(key.toString('base64')).toString('base64');
    await atomicWrite(keyPath, JSON.stringify({ version: KEY_FILE_VERSION, wrappedKey }));
    this.masterKey = key;
    return key;
  }

  async encryptXtream(xtream) {
    if (!hasXtreamCredentials(xtream) || isProtectedXtream(xtream)) return xtream;
    const key = await this.getMasterKey();
    if (!key) return xtream;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const plaintext = Buffer.from(JSON.stringify({ username: xtream.username, password: xtream.password }), 'utf8');
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    const publicFields = { ...xtream };
    delete publicFields.username;
    delete publicFields.password;
    return {
      ...publicFields,
      [ENVELOPE_FIELD]: {
        version: ENVELOPE_VERSION,
        algorithm: 'aes-256-gcm',
        iv: iv.toString('base64'),
        tag: tag.toString('base64'),
        ciphertext: ciphertext.toString('base64'),
      },
    };
  }

  async decryptXtream(xtream) {
    if (!isProtectedXtream(xtream)) return xtream;
    const envelope = xtream[ENVELOPE_FIELD];
    try {
      if (envelope.version !== ENVELOPE_VERSION || envelope.algorithm !== 'aes-256-gcm') {
        throw new Error('Unsupported credential envelope.');
      }
      const key = await this.getMasterKey({ create: false });
      if (!key) throw new Error('Secure storage is unavailable.');
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64'));
      decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
      const plaintext = Buffer.concat([
        decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
        decipher.final(),
      ]);
      const credentials = JSON.parse(plaintext.toString('utf8'));
      if (!hasCredentialPair(credentials)) throw new Error('Credential payload is incomplete.');
      const publicFields = { ...xtream };
      delete publicFields[ENVELOPE_FIELD];
      return { ...publicFields, ...credentials };
    } catch (error) {
      if (error instanceof CredentialVaultError) throw error;
      throw new CredentialVaultError(
        'Nexora could not decrypt saved provider credentials. The encrypted cache was left unchanged.',
        error,
      );
    }
  }

  async transform(value, mode, seen = new WeakMap()) {
    if (!value || typeof value !== 'object') return { value, changed: false };
    if (seen.has(value)) return { value: seen.get(value), changed: false };

    if (hasXtreamCredentials(value) || isProtectedXtream(value)) {
      const transformed = mode === 'encrypt' ? await this.encryptXtream(value) : await this.decryptXtream(value);
      return { value: transformed, changed: transformed !== value };
    }

    const output = Array.isArray(value) ? [] : {};
    seen.set(value, output);
    let changed = false;
    for (const [key, child] of Object.entries(value)) {
      const result = await this.transform(child, mode, seen);
      output[key] = result.value;
      changed = changed || result.changed;
    }
    if (mode === 'encrypt' && value.sourceType === 'xtream' && typeof output.sourceUrl === 'string') {
      const safeSourceUrl = sanitizeXtreamSourceUrl(output.sourceUrl);
      if (safeSourceUrl !== output.sourceUrl) {
        output.sourceUrl = safeSourceUrl;
        changed = true;
      }
    }
    return { value: changed ? output : value, changed };
  }

  protectCache(cache) {
    return this.transform(cache, 'encrypt');
  }

  revealCache(cache) {
    return this.transform(cache, 'decrypt');
  }
}

module.exports = {
  CredentialVault,
  CredentialVaultError,
  ENVELOPE_FIELD,
  atomicWrite,
  cleanupOrphanedAtomicWrites,
  hasXtreamCredentials,
  isProtectedXtream,
  sanitizeXtreamSourceUrl,
};
