const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const mainSource = fs.readFileSync(path.join(__dirname, 'main.cjs'), 'utf8');
const preloadSource = fs.readFileSync(path.join(__dirname, 'preload.cjs'), 'utf8');
const downloadsSource = fs.readFileSync(path.join(root, 'src', 'components', 'DownloadsSection.jsx'), 'utf8');
const proxySource = fs.readFileSync(path.join(root, 'backend', 'proxy', 'proxy-server.cjs'), 'utf8');

test('completed downloads require a signed-in owner and encrypted sink', () => {
  assert.match(mainSource, /A signed-in Nexora account is required for offline downloads/);
  assert.match(mainSource, /downloadKeyStore\.getOrCreate/);
  assert.match(mainSource, /Secure download encryption is unavailable/);
  assert.match(mainSource, /content\.nexora/);
  assert.match(mainSource, /manifest\.nexora/);
  assert.doesNotMatch(mainSource, /new downloadEncryption\.EncryptedFileWriter\(encryptionKey\)[\s\S]*createWriteStream\(filePath/);
  assert.match(mainSource, /removeLegacyArtifacts/);
});

test('renderer does not receive source credentials or direct local file playback paths', () => {
  assert.match(preloadSource, /getLocalPlaybackUrl: \(downloadId, ownerId\)/);
  assert.match(preloadSource, /retryDownload: \(downloadId, ownerId\)/);
  assert.doesNotMatch(downloadsSource, /localFilePath/);
  assert.doesNotMatch(downloadsSource, /sourceUrl/);
  assert.doesNotMatch(downloadsSource, /headers/);
});

test('local proxy rejects direct path access and requires a playback grant', () => {
  assert.match(proxySource, /Offline playback authorization is required/);
  assert.match(proxySource, /resolveLocalRequest/);
  assert.match(proxySource, /failed its integrity check/);
  assert.doesNotMatch(proxySource, /readFile\(filePath, 'utf8'\)/);
  assert.doesNotMatch(proxySource, /createReadStream\(filePath, \{ start, end \}\)/);
});
