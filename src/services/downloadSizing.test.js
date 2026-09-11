import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDownloadBytes, normalizeStorageBytes, resolveDownloadEstimate } from './downloadSizing.js';

test('download size formatter keeps MB and GB units', () => {
  assert.equal(formatDownloadBytes(18 * 1024 ** 3), '18 GB');
  assert.equal(formatDownloadBytes(300 * 1024 ** 2), '300 MB');
});

test('estimate falls back from metadata to probe, manifest, and existing record', () => {
  assert.equal(resolveDownloadEstimate({ metadata: {} }, {}, 0, 12 * 1024 ** 2), 12 * 1024 ** 2);
  assert.equal(resolveDownloadEstimate({}, { totalBytes: 44 * 1024 ** 2 }), 44 * 1024 ** 2);
  assert.equal(resolveDownloadEstimate({ fileSize: 88 * 1024 ** 2 }, {}, 2), 88 * 1024 ** 2);
});

test('storage free bytes are bounded by the real filesystem total', () => {
  assert.equal(normalizeStorageBytes(872 * 1024 ** 3, 32 * 1024 ** 3), 32 * 1024 ** 3);
  assert.equal(normalizeStorageBytes(5.5 * 1024 ** 4, 0), 5.5 * 1024 ** 4);
  assert.equal(normalizeStorageBytes(-1, 32), null);
});
