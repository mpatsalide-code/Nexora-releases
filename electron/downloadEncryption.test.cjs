const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  CHUNK_SIZE,
  createDecryptedRangeStream,
  decryptWholeFile,
  encryptBufferToFile,
  isEncryptedSync,
  readHeader,
  resolveResumeState,
} = require('./downloadEncryption.cjs');

async function readStream(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

test('encrypted output round-trips and is not a normal media file', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-encryption-'));
  const filePath = path.join(directory, 'content.nexora');
  const key = crypto.randomBytes(32);
  const plaintext = Buffer.from('Nexora protected media payload'.repeat(1000));

  await encryptBufferToFile(plaintext, filePath, key);
  assert.equal(isEncryptedSync(filePath), true);
  assert.deepEqual(await decryptWholeFile(filePath, await readHeader(filePath), key), plaintext);
  const stored = await fs.readFile(filePath);
  assert.equal(stored.includes(plaintext), false);
  assert.equal(stored.subarray(0, 8).toString('ascii'), 'NEXENC01');
});

test('wrong keys and modified authentication data fail closed', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-encryption-'));
  const filePath = path.join(directory, 'content.nexora');
  const key = crypto.randomBytes(32);
  await encryptBufferToFile(Buffer.from('protected payload'), filePath, key);
  const header = await readHeader(filePath);

  await assert.rejects(
    () => decryptWholeFile(filePath, header, crypto.randomBytes(32)),
  );

  const stored = await fs.readFile(filePath);
  stored[stored.length - 1] ^= 0xff;
  await fs.writeFile(filePath, stored);
  const tamperedHeader = await readHeader(filePath);
  await assert.rejects(() => decryptWholeFile(filePath, tamperedHeader, key));
});

test('range decryption stays bounded and truncated files expose only complete chunks', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-encryption-'));
  const filePath = path.join(directory, 'content.nexora');
  const key = crypto.randomBytes(32);
  const plaintext = crypto.randomBytes(CHUNK_SIZE + 100);
  await encryptBufferToFile(plaintext, filePath, key);
  const originalSize = (await fs.stat(filePath)).size;
  await fs.truncate(filePath, originalSize - 7);
  const resume = await resolveResumeState(filePath);
  assert.equal(resume.plaintextOffset, CHUNK_SIZE);
  const header = await readHeader(filePath);
  const range = await readStream(createDecryptedRangeStream(filePath, header, key, 0, CHUNK_SIZE - 1));
  assert.deepEqual(range, plaintext.subarray(0, CHUNK_SIZE));
});
