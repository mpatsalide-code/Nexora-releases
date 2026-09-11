const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { buildElectronArgs } = require('./electron-download-e2e.cjs');

test('Electron E2E args put app target first and userData in one switch', () => {
  const appTarget = '/tmp/nexora new';
  const userData = '/tmp/nexora-e2e-userdata';
  const args = buildElectronArgs({ appTarget, userData, debugPort: 65123 });
  assert.equal(args[0], path.resolve(appTarget));
  assert.equal(args[2], `--user-data-dir=${path.resolve(userData)}`);
  assert.equal(args.some((arg) => arg === userData), false);
  assert.equal(args.at(-1), '--remote-debugging-port=65123');
});
