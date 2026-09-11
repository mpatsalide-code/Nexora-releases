const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_ADDON_PATH = path.join(
  __dirname,
  '../prototypes/libmpv/build/Release/nexora_libmpv.node',
);

function normalizeFrame(frame = {}) {
  const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  return {
    x: Math.max(0, finite(frame.x, 0)),
    y: Math.max(0, finite(frame.y, 0)),
    width: Math.max(1, finite(frame.width, 1)),
    height: Math.max(1, finite(frame.height, 1)),
  };
}

class LibmpvPrototypeManager {
  constructor({
    enabled = false,
    platform = process.platform,
    getWindow = () => null,
    addon = null,
    addonPath = DEFAULT_ADDON_PATH,
  } = {}) {
    this.enabled = Boolean(enabled) && platform === 'darwin';
    this.platform = platform;
    this.getWindow = getWindow;
    this.addonPath = addonPath;
    this.addon = addon;
    this.loadError = '';
    this.active = false;

    if (this.enabled && !this.addon) {
      try {
        if (!fs.existsSync(this.addonPath)) throw new Error('Native prototype addon has not been built.');
        this.addon = require(this.addonPath);
      } catch (error) {
        this.loadError = error?.message || 'Unable to load the native prototype addon.';
      }
    }
  }

  getSupport() {
    if (!this.enabled) {
      return {
        ok: true,
        enabled: false,
        available: false,
        platform: this.platform,
        mode: 'disabled',
      };
    }
    return {
      ok: !this.loadError && Boolean(this.addon),
      enabled: true,
      available: !this.loadError && Boolean(this.addon),
      platform: this.platform,
      architecture: process.arch,
      mode: 'embedded-opengl-cgl',
      error: this.loadError,
    };
  }

  getNativeHandle() {
    const window = this.getWindow();
    if (!window || window.isDestroyed?.()) throw new Error('Nexora window is unavailable.');
    return window.getNativeWindowHandle();
  }

  probe() {
    if (!this.getSupport().available) return this.getSupport();
    try {
      return this.addon.probe(this.getNativeHandle());
    } catch (error) {
      return { ok: false, error: error?.message || 'Native view probe failed.' };
    }
  }

  attach(frame, { overlayControls = false } = {}) {
    if (!this.getSupport().available) return this.getSupport();
    try {
      const result = this.addon.attach(this.getNativeHandle(), {
        ...normalizeFrame(frame),
        overlayControls: Boolean(overlayControls),
      });
      this.active = Boolean(result?.ok);
      return result;
    } catch (error) {
      this.active = false;
      return { ok: false, error: error?.message || 'Unable to attach embedded libmpv.' };
    }
  }

  load({ url = '', startTime = 0, headers = {} } = {}) {
    if (!this.active || !this.addon) return { ok: false, error: 'Embedded libmpv is not attached.' };
    try {
      return this.addon.load(String(url), Math.max(0, Number(startTime) || 0), {
        userAgent: String(headers['User-Agent'] || headers['user-agent'] || ''),
        referrer: String(headers.Referer || headers.referer || ''),
        origin: String(headers.Origin || headers.origin || ''),
      });
    } catch (error) {
      return { ok: false, error: error?.message || 'Embedded libmpv load failed.' };
    }
  }

  setFrame(frame) {
    if (!this.active || !this.addon) return { ok: false, error: 'Embedded libmpv is not attached.' };
    try {
      return this.addon.setFrame(normalizeFrame(frame));
    } catch (error) {
      return { ok: false, error: error?.message || 'Embedded libmpv frame update failed.' };
    }
  }

  setVisible(visible) {
    if (!this.active || !this.addon) return { ok: false, error: 'Embedded libmpv is not attached.' };
    try {
      return this.addon.setVisible(Boolean(visible));
    } catch (error) {
      return { ok: false, error: error?.message || 'Embedded libmpv visibility update failed.' };
    }
  }

  command(action, value = 0) {
    const allowed = new Set(['play', 'pause', 'seek', 'volume', 'mute', 'selectAudio', 'selectSubtitle']);
    if (!this.active || !this.addon) return { ok: false, error: 'Embedded libmpv is not attached.' };
    if (!allowed.has(action)) return { ok: false, error: 'Unsupported prototype command.' };
    try {
      return this.addon.command(action, Number(value) || 0);
    } catch (error) {
      return { ok: false, error: error?.message || 'Embedded libmpv command failed.' };
    }
  }

  getState() {
    if (!this.active || !this.addon) return { available: false, playbackState: 'idle' };
    try {
      return this.addon.getState();
    } catch (error) {
      return { available: false, playbackState: 'error', error: error?.message || 'Unable to read embedded libmpv state.' };
    }
  }

  destroy() {
    try {
      this.addon?.destroy?.();
    } catch {
      // Prototype cleanup must not prevent normal application shutdown.
    }
    this.active = false;
    return { ok: true };
  }
}

module.exports = {
  DEFAULT_ADDON_PATH,
  LibmpvPrototypeManager,
  normalizeFrame,
};
