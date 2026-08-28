const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const mainSource = fs.readFileSync(path.join(__dirname, 'main.cjs'), 'utf8');
const preloadSource = fs.readFileSync(path.join(__dirname, 'preload.cjs'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('production Electron entry points do not depend on libmpv experiments', () => {
  assert.doesNotMatch(mainSource, /Libmpv|libmpv-prototype|libmpv-overlay|WebContentsView/);
  assert.doesNotMatch(preloadSource, /Libmpv|libmpv-prototype|libmpv-overlay/);
});

test('Electron Builder uses an explicit production runtime allowlist', () => {
  const files = packageJson.build?.files || [];
  for (const required of [
    'dist/**/*',
    'electron/main.cjs',
    'electron/preload.cjs',
    'electron/playback-manager.cjs',
    'electron/transcode-manager.cjs',
    'electron/downloadEncryption.cjs',
    'electron/download-key-store.cjs',
    'backend/proxy/proxy-server.cjs',
  ]) {
    assert.equal(files.includes(required), true, `missing allowlisted runtime file: ${required}`);
  }
  for (const excluded of [
    '!electron/libmpv*',
    '!electron/**/*.test.cjs',
    '!backend/**/*.test.cjs',
    '!electron/native-airplay-helper.swift',
    '!dist/libmpv-overlay.html',
  ]) {
    assert.equal(files.includes(excluded), true, `missing production exclusion: ${excluded}`);
  }
  assert.equal(files.some((entry) => entry.includes('resources/mpv')), false);
  assert.equal(files.includes('electron/**/*'), false);
  assert.equal(files.includes('backend/proxy/**/*'), false);
});
