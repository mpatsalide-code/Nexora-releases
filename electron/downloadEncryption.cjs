// At-rest encryption for downloaded media files.
//
// Scope, deliberately: this raises the bar against casual/moderate access
// (browsing the Downloads folder outside the app, an accidental cloud
// backup of userData, another local account on the same machine) — it is
// NOT DRM and cannot defend against a determined attacker with debugging
// tools, since the app itself must hold the key to play the content back.
//
// Format: each encrypted file is a small header followed by a sequence of
// independently-encrypted fixed-size chunks (AES-256-GCM), so playback can
// decrypt only the chunks covering a requested byte range instead of the
// whole file — this is what makes seeking in a multi-GB movie fast and
// keeps memory usage bounded regardless of file size.
//
//   [ header: 32 bytes ]
//   [ chunk 0: 12-byte IV | ciphertext (<= CHUNK_SIZE bytes) | 16-byte tag ]
//   [ chunk 1: ... ]
//   ...
//
// Header layout (32 bytes):
//   bytes 0-7   magic "NEXENC01"
//   byte  8     format version (1)
//   bytes 9-12  chunk size, uint32 LE (plaintext bytes per chunk)
//   bytes 13-20 original (plaintext) file size, uint64 LE
//   bytes 21-31 reserved, zero
//
// All non-final chunks encrypt exactly CHUNK_SIZE plaintext bytes, so any
// chunk's on-disk offset/size is computable from its index without reading
// the chunks before it — required for Range-request decryption.

const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const MAGIC = Buffer.from('NEXENC01', 'ascii');
const VERSION = 1;
const HEADER_SIZE = 32;
const IV_SIZE = 12;
const TAG_SIZE = 16;
const CHUNK_SIZE = 1024 * 1024; // 1MB
const RECORD_OVERHEAD = IV_SIZE + TAG_SIZE;
const LOCAL_SECRET_FILE_NAME = 'download-key-local.bin';
const KEY_SCHEME_MARKER_FILE_NAME = 'download-key-scheme.json';
const HKDF_INFO = Buffer.from('nexora-download-key-v1', 'utf8');

let cachedKey = null;
let cachedUnavailable = false;

function getDatabaseDir(userDataPath) {
  const dir = path.join(userDataPath, 'database');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// A random 256-bit secret, generated once and stored as a plain file
// (owner-only permissions) in userData — deliberately NOT OS Keychain/
// safeStorage. userData is scoped by app name, not code signature, so this
// survives every rebuild/reinstall of an unsigned app, unlike a
// Keychain-wrapped secret (see the "download-key.enc" incident this
// replaces: every unsigned rebuild got a new ad-hoc code signature, macOS
// Keychain ties safeStorage-protected items to that identity, and every
// rebuild silently orphaned every previously-downloaded file).
function getOrCreateLocalSecret(userDataPath) {
  const secretPath = path.join(getDatabaseDir(userDataPath), LOCAL_SECRET_FILE_NAME);
  if (fs.existsSync(secretPath)) {
    const existing = fs.readFileSync(secretPath);
    if (existing.length === 32) return existing;
    console.error('Nexora download encryption: local secret file has unexpected length, generating a new one.');
  }
  const secret = crypto.randomBytes(32);
  fs.writeFileSync(secretPath, secret, { mode: 0o600 });
  return secret;
}

// Best-effort stable hardware identifier, used to device-bind the derived
// key (so copying encrypted downloads + the local secret file to a
// different machine still doesn't decrypt). Returns null on any failure —
// callers must degrade gracefully (key still works, just not device-bound)
// rather than blocking downloads. The Windows path is unverified — this
// project has never actually produced a tested Windows build — but a
// failure there just falls through to the non-hardware-bound derivation.
function getMachineId() {
  try {
    if (process.platform === 'darwin') {
      const output = execFileSync('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], { encoding: 'utf8', timeout: 5000 });
      const match = output.match(/"IOPlatformUUID"\s*=\s*"([^"]+)"/);
      if (match) return match[1];
    } else if (process.platform === 'win32') {
      const output = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { encoding: 'utf8', timeout: 5000 });
      const match = output.match(/MachineGuid\s+REG_SZ\s+([0-9a-fA-F-]+)/);
      if (match) return match[1];
    } else {
      for (const candidate of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
        if (fs.existsSync(candidate)) return fs.readFileSync(candidate, 'utf8').trim();
      }
    }
  } catch (error) {
    console.warn('Nexora download encryption: could not read a stable machine identifier, key will not be hardware-bound:', error.message);
  }
  return null;
}

function deriveKey(localSecret, machineId) {
  const ikm = machineId ? Buffer.concat([localSecret, Buffer.from(machineId, 'utf8')]) : localSecret;
  return Buffer.from(crypto.hkdfSync('sha256', ikm, Buffer.alloc(0), HKDF_INFO, 32));
}

// Returns a 32-byte device-bound AES key, establishing (and persisting the
// inputs for) one on first use. Returns null only if even writing the local
// secret file fails outright (e.g. userData itself is unwritable) — callers
// must fall back to unencrypted writes in that case rather than failing
// downloads outright.
function getOrCreateDeviceKey(userDataPath) {
  if (cachedKey) return cachedKey;
  if (cachedUnavailable) return null;
  try {
    const localSecret = getOrCreateLocalSecret(userDataPath);
    const machineId = getMachineId();
    cachedKey = deriveKey(localSecret, machineId);
    const markerPath = path.join(getDatabaseDir(userDataPath), KEY_SCHEME_MARKER_FILE_NAME);
    if (!fs.existsSync(markerPath)) {
      fs.writeFileSync(markerPath, JSON.stringify({ scheme: 'local-v1' }));
    }
    return cachedKey;
  } catch (error) {
    cachedUnavailable = true;
    console.error('Nexora download encryption: failed to establish a local encryption key; new downloads will not be encrypted:', error.message);
    return null;
  }
}

// True the first time this runs after updating to the local-secret key
// scheme (i.e. the marker file doesn't exist yet) — signals that any
// already-encrypted download on disk was necessarily encrypted under the
// old, now-unrecoverable Keychain-based key and needs to be purged. Must be
// called BEFORE getOrCreateDeviceKey (which creates the marker).
function isFirstRunUnderLocalKeyScheme(userDataPath) {
  const markerPath = path.join(getDatabaseDir(userDataPath), KEY_SCHEME_MARKER_FILE_NAME);
  return !fs.existsSync(markerPath);
}

function encryptChunk(plaintext, key) {
  const iv = crypto.randomBytes(IV_SIZE);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, ciphertext, tag]);
}

function decryptRecord(record, key, plainSize) {
  const iv = record.subarray(0, IV_SIZE);
  const ciphertext = record.subarray(IV_SIZE, IV_SIZE + plainSize);
  const tag = record.subarray(IV_SIZE + plainSize, IV_SIZE + plainSize + TAG_SIZE);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function makeHeader(chunkSize, originalSize) {
  const header = Buffer.alloc(HEADER_SIZE);
  MAGIC.copy(header, 0);
  header.writeUInt8(VERSION, 8);
  header.writeUInt32LE(chunkSize, 9);
  header.writeBigUInt64LE(BigInt(originalSize), 13);
  return header;
}

// readHeader() is called on every /local request (serveLocalFile), including
// every Range request a scrub/seek fires — so for a playing file it can run
// many times a second. The header is static for the life of the file (only
// the in-progress write path touches it, and that changes mtime), so cache
// the parsed result per path and only re-read from disk when mtime/size
// change. Negative results (legacy unencrypted files) are cached too, so
// those don't pay a stat+open+read on every request forever.
const headerCache = new Map();

// Reads and validates the header of a file that may or may not be in our
// encrypted format. Returns null if it isn't (too short, wrong magic) —
// callers use that to fall back to serving/treating the file as legacy
// plaintext, which is the whole migration strategy: format-detect, don't
// force re-encryption of anything downloaded before this feature shipped.
async function readHeader(filePath) {
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    headerCache.delete(filePath);
    return null;
  }

  const cached = headerCache.get(filePath);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached.header;
  }

  const header = await readHeaderUncached(filePath, stat);
  headerCache.set(filePath, { mtimeMs: stat.mtimeMs, size: stat.size, header });
  return header;
}

async function readHeaderUncached(filePath, stat) {
  if (stat.size < HEADER_SIZE) return null;
  let fh;
  try {
    fh = await fsp.open(filePath, 'r');
    const buf = Buffer.alloc(HEADER_SIZE);
    await fh.read(buf, 0, HEADER_SIZE, 0);
    if (!buf.subarray(0, 8).equals(MAGIC)) return null;
    const version = buf.readUInt8(8);
    if (version !== VERSION) return null;
    const chunkSize = buf.readUInt32LE(9);
    const originalSize = Number(buf.readBigUInt64LE(13));
    return { chunkSize, originalSize, diskSize: stat.size };
  } catch {
    return null;
  } finally {
    if (fh) await fh.close().catch(() => {});
  }
}

function isEncryptedSync(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    try {
      const buf = Buffer.alloc(8);
      const bytesRead = fs.readSync(fd, buf, 0, 8, 0);
      return bytesRead === 8 && buf.equals(MAGIC);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

function recordSizeFor(plainSize) {
  return plainSize + RECORD_OVERHEAD;
}

function chunkPlainSize(index, totalChunks, chunkSize, originalSize) {
  if (index < totalChunks - 1) return chunkSize;
  const remainder = originalSize - (totalChunks - 1) * chunkSize;
  return remainder > 0 ? remainder : chunkSize;
}

function chunkDiskOffset(index, chunkSize) {
  return HEADER_SIZE + index * recordSizeFor(chunkSize);
}

// --- Writing -----------------------------------------------------------

// Streaming, resumable encrypted-file writer. Buffers plaintext until it has
// a full CHUNK_SIZE, encrypts and writes that chunk via a positional write
// (so it can coexist with resuming an interrupted download), and patches
// the header's originalSize field once the true total is known at end().
class EncryptedFileWriter {
  constructor(key) {
    this.key = key;
    this.fh = null;
    this.chunkSize = CHUNK_SIZE;
    this.writeOffset = HEADER_SIZE;
    this.plaintextBytesWritten = 0;
    this.pending = Buffer.alloc(0);
  }

  // Opens the file fresh (truncating any existing content) and writes the
  // placeholder header.
  async openFresh(filePath) {
    this.fh = await fsp.open(filePath, 'w+');
    await this.fh.write(makeHeader(this.chunkSize, 0), 0, HEADER_SIZE, 0);
    this.writeOffset = HEADER_SIZE;
    this.plaintextBytesWritten = 0;
  }

  // Opens an existing encrypted file for resuming, having already truncated
  // any trailing incomplete chunk (see resolveResumeState below).
  async openForResume(filePath, resumeState) {
    this.fh = await fsp.open(filePath, 'r+');
    this.chunkSize = resumeState.chunkSize;
    this.writeOffset = resumeState.diskOffset;
    this.plaintextBytesWritten = resumeState.plaintextOffset;
  }

  async write(chunk) {
    this.pending = this.pending.length ? Buffer.concat([this.pending, chunk]) : chunk;
    while (this.pending.length >= this.chunkSize) {
      const plain = this.pending.subarray(0, this.chunkSize);
      this.pending = this.pending.subarray(this.chunkSize);
      await this._writeRecord(plain);
    }
  }

  async _writeRecord(plain) {
    const record = encryptChunk(plain, this.key);
    await this.fh.write(record, 0, record.length, this.writeOffset);
    this.writeOffset += record.length;
    this.plaintextBytesWritten += plain.length;
  }

  async end() {
    if (this.pending.length > 0) {
      await this._writeRecord(this.pending);
      this.pending = Buffer.alloc(0);
    }
    const sizeBuf = Buffer.alloc(8);
    sizeBuf.writeBigUInt64LE(BigInt(this.plaintextBytesWritten), 0);
    await this.fh.write(sizeBuf, 0, 8, 13);
    await this.fh.close();
    this.fh = null;
  }

  async abort() {
    if (this.fh) {
      await this.fh.close().catch(() => {});
      this.fh = null;
    }
  }
}

// Determines whether filePath is a resumable partial encrypted download,
// and if so, truncates any trailing incomplete chunk (left behind by an
// interruption mid-write) and returns the plaintext byte offset to resume
// from — which the caller sends as a Range request to the *origin* server,
// since the origin always serves plaintext regardless of our local format.
// Returns null if there's nothing valid to resume (caller should start
// fresh, deleting any stale partial file first).
async function resolveResumeState(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const header = await readHeader(filePath);
  if (!header) return null;

  const recordSize = recordSizeFor(header.chunkSize);
  const dataBytes = header.diskSize - HEADER_SIZE;
  const numCompleteChunks = Math.floor(dataBytes / recordSize);
  const validDiskSize = HEADER_SIZE + numCompleteChunks * recordSize;

  if (validDiskSize !== header.diskSize) {
    const fh = await fsp.open(filePath, 'r+');
    try {
      await fh.truncate(validDiskSize);
    } finally {
      await fh.close();
    }
  }

  return {
    plaintextOffset: numCompleteChunks * header.chunkSize,
    diskOffset: validDiskSize,
    chunkSize: header.chunkSize,
  };
}

// One-shot helper for the HLS segment/manifest download path, which already
// buffers the whole (typically small) file in memory before writing — no
// need for the streaming/resumable machinery above.
async function encryptBufferToFile(buffer, filePath, key) {
  const totalChunks = Math.max(1, Math.ceil(buffer.length / CHUNK_SIZE));
  const fh = await fsp.open(filePath, 'w');
  try {
    await fh.write(makeHeader(CHUNK_SIZE, buffer.length), 0, HEADER_SIZE, 0);
    let offset = HEADER_SIZE;
    for (let index = 0; index < totalChunks; index += 1) {
      const start = index * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, buffer.length);
      const plain = buffer.subarray(start, end);
      const record = encryptChunk(plain, key);
      await fh.write(record, 0, record.length, offset);
      offset += record.length;
    }
  } finally {
    await fh.close();
  }
}

// --- Reading / playback --------------------------------------------------

// Builds the list of chunks covering [start, end] (inclusive, plaintext
// byte offsets) needed to satisfy a read/Range request, each with its
// on-disk record location/size and the trim to apply after decrypting so
// the caller gets back exactly the requested plaintext bytes.
function planChunksForRange(header, start, end) {
  const totalChunks = Math.max(1, Math.ceil(header.originalSize / header.chunkSize));
  const firstIndex = Math.floor(start / header.chunkSize);
  const lastIndex = Math.min(totalChunks - 1, Math.floor(end / header.chunkSize));

  const plan = [];
  for (let index = firstIndex; index <= lastIndex; index += 1) {
    const plainSize = chunkPlainSize(index, totalChunks, header.chunkSize, header.originalSize);
    const chunkStart = index * header.chunkSize;
    const trimStart = Math.max(0, start - chunkStart);
    const trimEnd = Math.min(plainSize, end - chunkStart + 1);
    plan.push({
      index,
      diskOffset: chunkDiskOffset(index, header.chunkSize),
      recordSize: recordSizeFor(plainSize),
      plainSize,
      trimStart,
      trimEnd,
    });
  }
  return plan;
}

// Streams decrypted plaintext for [start, end] (inclusive) without ever
// holding more than one chunk in memory, regardless of how large the
// requested range is — this is what keeps seeking/scrubbing through a
// multi-GB file fast and memory-bounded.
function createDecryptedRangeStream(filePath, header, key, start, end) {
  const plan = planChunksForRange(header, start, end);
  if (!plan.length) {
    const { Readable } = require('node:stream');
    return Readable.from([]);
  }

  const diskStart = plan[0].diskOffset;
  const diskEnd = plan[plan.length - 1].diskOffset + plan[plan.length - 1].recordSize - 1;
  const fileStream = fs.createReadStream(filePath, { start: diskStart, end: diskEnd });

  async function* generate() {
    let buffer = Buffer.alloc(0);
    let planIndex = 0;
    for await (const piece of fileStream) {
      buffer = buffer.length ? Buffer.concat([buffer, piece]) : piece;
      while (planIndex < plan.length && buffer.length >= plan[planIndex].recordSize) {
        const current = plan[planIndex];
        const record = buffer.subarray(0, current.recordSize);
        buffer = buffer.subarray(current.recordSize);
        const plaintext = decryptRecord(record, key, current.plainSize);
        yield plaintext.subarray(current.trimStart, current.trimEnd);
        planIndex += 1;
      }
    }
  }

  const { Readable } = require('node:stream');
  return Readable.from(generate());
}

// Convenience for small files (HLS manifests) where the caller wants the
// whole decrypted content as a single buffer rather than a stream.
async function decryptWholeFile(filePath, header, key) {
  const stream = createDecryptedRangeStream(filePath, header, key, 0, Math.max(0, header.originalSize - 1));
  const pieces = [];
  for await (const piece of stream) {
    pieces.push(piece);
  }
  return Buffer.concat(pieces);
}

module.exports = {
  CHUNK_SIZE,
  HEADER_SIZE,
  decryptWholeFile,
  getOrCreateDeviceKey,
  isFirstRunUnderLocalKeyScheme,
  readHeader,
  isEncryptedSync,
  EncryptedFileWriter,
  resolveResumeState,
  encryptBufferToFile,
  createDecryptedRangeStream,
};
