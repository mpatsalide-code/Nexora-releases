const assert = require('node:assert/strict');
const test = require('node:test');
const { LibmpvOverlayManager, normalizeBounds, sanitizeOverlayConfig } = require('./libmpv-overlay-manager.cjs');

class FakeView {
  constructor(options) {
    this.options = options;
    this.events = [];
    this.webContents = {
      isDestroyed: () => false,
      setWindowOpenHandler: (handler) => { this.openHandler = handler; },
      on: (name, handler) => { this.events.push([name, handler]); },
      loadURL: async (url) => { this.url = url; },
      loadFile: async (file) => { this.file = file; },
      send: (channel, payload) => { this.sent = [channel, payload]; },
      close: () => { this.closed = true; },
    };
  }
  setBackgroundColor(color) { this.background = color; }
  setBounds(bounds) { this.bounds = bounds; }
  setVisible(visible) { this.visible = visible; }
}

class FakeBrowserWindow extends FakeView {
  showInactive() { this.visible = true; }
  hide() { this.visible = false; }
  destroy() { this.closed = true; }
}

function createHarness(enabled = true, surface = 'view') {
  const children = [];
  const window = {
    isDestroyed: () => false,
    contentView: {
      addChildView: (view) => children.push(view),
      removeChildView: (view) => children.splice(children.indexOf(view), 1),
    },
    setFullScreen: (value) => { window.fullscreen = value; },
    getContentSize: () => [1536, 960],
    getContentBounds: () => ({ x: 100, y: 80, width: 1440, height: 920 }),
  };
  const manager = new LibmpvOverlayManager({
    enabled,
    getWindow: () => window,
    WebContentsViewClass: FakeView,
    BrowserWindowClass: FakeBrowserWindow,
    surface,
    devUrl: 'http://localhost:3000/libmpv-overlay.html',
  });
  return { manager, window, children };
}

test('overlay is disabled unless both development flags enable it', async () => {
  const { manager } = createHarness(false);
  assert.deepEqual(manager.getSupport(), {
    enabled: false,
    available: false,
    mode: 'disabled',
  });
  assert.equal((await manager.show({ width: 800, height: 450 })).ok, false);
});

test('same-window overlay is transparent, sandboxed, bounded and destroyable', async () => {
  const { manager, children } = createHarness();
  const result = await manager.show({ x: 12.4, y: 72, width: 900.2, height: 506.8 }, { title: 'Real MKV' });
  assert.equal(result.ok, true);
  assert.equal(children.length, 1);
  assert.equal(manager.view.background, '#00000000');
  assert.equal(manager.view.options.webPreferences.sandbox, true);
  assert.equal(manager.view.options.webPreferences.contextIsolation, true);
  assert.equal(manager.view.options.webPreferences.nodeIntegration, false);
  assert.deepEqual(manager.view.bounds, { x: 12, y: 72, width: 900, height: 507 });
  assert.equal(manager.view.openHandler().action, 'deny');
  manager.destroy();
  assert.equal(children.length, 0);
  assert.equal(manager.view, null);
});

test('fullscreen keeps video and controls on the same content bounds', async () => {
  const { manager, window } = createHarness();
  await manager.show({ x: 20, y: 70, width: 800, height: 450 });
  const result = manager.setFullscreen(true);
  assert.equal(window.fullscreen, true);
  assert.deepEqual(manager.bounds, { x: 0, y: 0, width: 1536, height: 960 });
  assert.equal(result.fullscreen, true);
});

test('child-window experiment translates content coordinates and remains sandboxed', async () => {
  const { manager, children } = createHarness(true, 'window');
  await manager.show({ x: 14, y: 72, width: 1100, height: 620 });
  assert.equal(children.length, 0);
  assert.equal(manager.view.visible, true);
  assert.deepEqual(manager.view.bounds, { x: 114, y: 152, width: 1100, height: 620 });
  assert.equal(manager.view.options.parent.isDestroyed(), false);
  assert.equal(manager.view.options.transparent, true);
  assert.equal(manager.view.options.webPreferences.sandbox, true);
  manager.hide();
  assert.equal(manager.view.visible, false);
  manager.destroy();
  assert.equal(manager.view, null);
});

test('overlay configuration is bounded and strips unsafe artwork schemes', () => {
  const config = sanitizeOverlayConfig({
    title: 'x'.repeat(300),
    contentType: 'series',
    episodes: [{ id: '1', title: 'Episode', artworkUrl: 'javascript:alert(1)', active: true }],
  });
  assert.equal(config.title.length, 180);
  assert.equal(config.contentType, 'series');
  assert.equal(config.episodes[0].artworkUrl, '');
});

test('bounds reject negative and non-finite coordinates', () => {
  assert.deepEqual(normalizeBounds({ x: -20, y: Infinity, width: 0, height: '720.4' }), {
    x: 0, y: 0, width: 1, height: 720,
  });
});
