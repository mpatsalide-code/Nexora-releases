import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDownloadBytes, formatDownloadEta, formatDownloadSpeed, getOfflineStorageBytes, resolveDownloadProgress } from './downloadProgressModel.js';

test('keeps HLS segment progress visible when total bytes are unknown', () => {
  assert.equal(resolveDownloadProgress({ status: 'downloading', totalBytes: 0, bytesDownloaded: 250000, percent: 42 }), 42);
});

test('uses an indeterminate bar only when no progress signal exists', () => {
  assert.equal(resolveDownloadProgress({ status: 'downloading', totalBytes: 0, bytesDownloaded: 0, percent: null }), null);
});

test('does not turn an unknown-size initial zero into determinate 0%', () => {
  assert.equal(resolveDownloadProgress({ status: 'downloading', totalBytes: 0, bytesDownloaded: 0, percent: 0 }), null);
});

test('formats transfer sizes for the download UI', () => {
  assert.equal(formatDownloadBytes(12.4 * 1024 ** 2), '12 MB');
  assert.equal(formatDownloadBytes(742 * 1024 ** 2), '742 MB');
});

test('paused progress retains the last known percentage', () => {
  assert.equal(resolveDownloadProgress({ status: 'paused', totalBytes: 783, bytesDownloaded: 214, percent: 27 }), 27);
});

test('derives progress from bytes when a total is available', () => {
  assert.ok(Math.abs(resolveDownloadProgress({ status: 'downloading', totalBytes: 300, bytesDownloaded: 100, percent: null }) - (100 / 3)) < 0.000001);
});

test('formats calm speed and ETA labels', () => {
  assert.equal(formatDownloadSpeed(1.3 * 1024 ** 2), '1.3 MB/s');
  assert.equal(formatDownloadEta(424), '7 min left');
  assert.equal(formatDownloadEta(42), '42 sec left');
});

test('storage header includes local partial and completed bytes exactly once', () => {
  assert.equal(getOfflineStorageBytes([
    { status: 'downloading', bytesDownloaded: 169 * 1024 ** 2 },
    { status: 'completed', fileSize: 308 * 1024 ** 2 },
  ]), 477 * 1024 ** 2);
});
