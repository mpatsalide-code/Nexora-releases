const assert = require('node:assert/strict');
const test = require('node:test');

const {
  LibmpvPrototypeManager,
  normalizeFrame,
} = require('./libmpv-prototype-manager.cjs');

test('prototype is unavailable unless its explicit feature flag is enabled', () => {
  const manager = new LibmpvPrototypeManager({ enabled: false, platform: 'darwin' });
  assert.deepEqual(manager.getSupport(), {
    ok: true,
    enabled: false,
    available: false,
    platform: 'darwin',
    mode: 'disabled',
  });
});

test('prototype remains macOS-only until Windows is separately implemented and tested', () => {
  const manager = new LibmpvPrototypeManager({ enabled: true, platform: 'win32', addon: {} });
  assert.equal(manager.getSupport().available, false);
  assert.equal(manager.getSupport().mode, 'disabled');
});

test('native frame coordinates are finite and bounded', () => {
  assert.deepEqual(normalizeFrame({ x: -8, y: 20, width: 0, height: Number.NaN }), {
    x: 0,
    y: 20,
    width: 1,
    height: 1,
  });
});

test('controller commands are explicitly allowlisted', () => {
  const calls = [];
  const addon = {
    attach: () => ({ ok: true }),
    command: (...args) => { calls.push(args); return { ok: true }; },
    destroy: () => ({ ok: true }),
  };
  const manager = new LibmpvPrototypeManager({
    enabled: true,
    platform: 'darwin',
    addon,
    getWindow: () => ({ isDestroyed: () => false, getNativeWindowHandle: () => Buffer.alloc(8) }),
  });
  assert.equal(manager.attach({ width: 100, height: 100 }).ok, true);
  assert.equal(manager.command('seek', 42).ok, true);
  assert.equal(manager.command('arbitrary-native-command', 0).ok, false);
  assert.deepEqual(calls, [['seek', 42]]);
});

test('prototype load passes only supported provider playback headers to native libmpv', () => {
  const calls = [];
  const addon = {
    attach: () => ({ ok: true }),
    load: (...args) => { calls.push(args); return { ok: true }; },
    destroy: () => ({ ok: true }),
  };
  const manager = new LibmpvPrototypeManager({
    enabled: true,
    platform: 'darwin',
    addon,
    getWindow: () => ({ isDestroyed: () => false, getNativeWindowHandle: () => Buffer.alloc(8) }),
  });
  manager.attach({ width: 100, height: 100 });
  manager.load({
    url: 'https://media.example/video.mkv',
    startTime: 12,
    headers: {
      'User-Agent': 'Nexora QA',
      Referer: 'https://media.example/',
      Origin: 'https://media.example',
      Authorization: 'must-not-cross-native-boundary',
    },
  });
  assert.deepEqual(calls, [[
    'https://media.example/video.mkv',
    12,
    {
      userAgent: 'Nexora QA',
      referrer: 'https://media.example/',
      origin: 'https://media.example',
    },
  ]]);
});
