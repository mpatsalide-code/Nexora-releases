const path = require('node:path');

function normalizeBounds(frame = {}) {
  const finite = (value, fallback) => Number.isFinite(Number(value)) ? Math.round(Number(value)) : fallback;
  return {
    x: Math.max(0, finite(frame.x, 0)),
    y: Math.max(0, finite(frame.y, 0)),
    width: Math.max(1, finite(frame.width, 1)),
    height: Math.max(1, finite(frame.height, 1)),
  };
}

function sanitizeOverlayConfig(payload = {}) {
  const text = (value, limit = 180) => String(value || '').slice(0, limit);
  const episodes = Array.isArray(payload.episodes) ? payload.episodes.slice(0, 24).map((episode) => ({
    id: text(episode?.id, 120),
    title: text(episode?.title, 160),
    label: text(episode?.label, 100),
    artworkUrl: /^(https?:|file:)/i.test(String(episode?.artworkUrl || '')) ? text(episode.artworkUrl, 2048) : '',
    active: Boolean(episode?.active),
  })) : [];
  return {
    title: text(payload.title || 'Nexora Player'),
    subtitle: text(payload.subtitle),
    contentType: ['movie', 'series', 'live'].includes(payload.contentType) ? payload.contentType : 'movie',
    episodes,
  };
}

class LibmpvOverlayManager {
  constructor({
    enabled = false,
    getWindow = () => null,
    WebContentsViewClass = null,
    BrowserWindowClass = null,
    surface = 'view',
    preloadPath = path.join(__dirname, 'libmpv-overlay-preload.cjs'),
    devUrl = '',
    productionFile = path.join(__dirname, '../dist/libmpv-overlay.html'),
  } = {}) {
    this.enabled = Boolean(enabled);
    this.getWindow = getWindow;
    this.WebContentsViewClass = WebContentsViewClass;
    this.BrowserWindowClass = BrowserWindowClass;
    this.surface = surface === 'window' ? 'window' : 'view';
    this.preloadPath = preloadPath;
    this.devUrl = devUrl;
    this.productionFile = productionFile;
    this.view = null;
    this.bounds = null;
    this.config = sanitizeOverlayConfig();
    this.fullscreen = false;
  }

  getSupport() {
    return {
      enabled: this.enabled,
      available: this.enabled && Boolean(this.surface === 'window' ? this.BrowserWindowClass : this.WebContentsViewClass),
      mode: this.enabled ? `${this.surface === 'window' ? 'child-window' : 'same-window'}-transparent-webcontents-overlay` : 'disabled',
    };
  }

  async ensure() {
    if (!this.getSupport().available) return { ok: false, error: 'libmpv overlay prototype is disabled.' };
    if (this.view && !this.view.webContents?.isDestroyed?.()) return { ok: true };
    const window = this.getWindow();
    if (!window || window.isDestroyed?.()) return { ok: false, error: 'Nexora window is unavailable.' };

    const webPreferences = {
      preload: this.preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: false,
    };
    this.view = this.surface === 'window' ? new this.BrowserWindowClass({
      parent: window,
      modal: false,
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      fullscreenable: false,
      show: false,
      backgroundColor: '#00000000',
      webPreferences,
    }) : new this.WebContentsViewClass({
      webPreferences: {
        ...webPreferences,
      },
    });
    this.view.setBackgroundColor?.('#00000000');
    this.view.webContents.setWindowOpenHandler?.(() => ({ action: 'deny' }));
    this.view.webContents.on?.('will-navigate', (event) => event.preventDefault());
    if (this.surface === 'view') window.contentView.addChildView(this.view);
    if (this.devUrl) await this.view.webContents.loadURL(this.devUrl);
    else await this.view.webContents.loadFile(this.productionFile);
    if (this.bounds) this.applyBounds();
    if (this.surface === 'window') this.view.showInactive();
    else this.view.setVisible(true);
    this.view.webContents.send?.('nexora:libmpv-overlay:config', this.config);
    return { ok: true };
  }

  async show(frame, config = {}) {
    this.bounds = normalizeBounds(frame);
    this.config = sanitizeOverlayConfig({ ...this.config, ...config });
    const result = await this.ensure();
    if (!result.ok) return result;
    this.applyBounds();
    if (this.surface === 'window') this.view.showInactive();
    else this.view.setVisible(true);
    this.view.webContents.send?.('nexora:libmpv-overlay:config', this.config);
    return { ok: true, bounds: this.bounds, mode: this.getSupport().mode };
  }

  applyBounds() {
    if (!this.view || !this.bounds) return;
    if (this.surface === 'window') {
      const window = this.getWindow();
      const content = window?.getContentBounds?.() || { x: 0, y: 0 };
      this.view.setBounds({
        x: content.x + this.bounds.x,
        y: content.y + this.bounds.y,
        width: this.bounds.width,
        height: this.bounds.height,
      }, false);
      return;
    }
    this.view.setBounds(this.bounds);
  }

  setFrame(frame) {
    this.bounds = normalizeBounds(frame);
    this.applyBounds();
    return { ok: true, bounds: this.bounds };
  }

  configure(payload = {}) {
    this.config = sanitizeOverlayConfig(payload);
    this.view?.webContents.send?.('nexora:libmpv-overlay:config', this.config);
    return { ok: true, config: this.config };
  }

  setFullscreen(enabled) {
    const window = this.getWindow();
    if (!window || window.isDestroyed?.()) return { ok: false, error: 'Nexora window is unavailable.' };
    this.fullscreen = Boolean(enabled);
    window.setFullScreen(this.fullscreen);
    const [width, height] = window.getContentSize();
    if (this.fullscreen) this.setFrame({ x: 0, y: 0, width, height });
    return { ok: true, fullscreen: this.fullscreen };
  }

  handleWindowResize() {
    if (this.surface === 'window' && !this.fullscreen) {
      this.applyBounds();
      return;
    }
    if (!this.fullscreen) return;
    const window = this.getWindow();
    if (!window || window.isDestroyed?.()) return;
    const [width, height] = window.getContentSize();
    this.setFrame({ x: 0, y: 0, width, height });
  }

  hide() {
    if (this.surface === 'window') this.view?.hide?.();
    else this.view?.setVisible(false);
    return { ok: true };
  }

  destroy() {
    const window = this.getWindow();
    if (this.view) {
      if (this.surface === 'view') {
        try { window?.contentView?.removeChildView?.(this.view); } catch { /* best effort */ }
        try { this.view.webContents?.close?.(); } catch { /* best effort */ }
      } else {
        try { this.view.destroy?.(); } catch { /* best effort */ }
      }
    }
    this.view = null;
    this.bounds = null;
    this.fullscreen = false;
    return { ok: true };
  }
}

module.exports = { LibmpvOverlayManager, normalizeBounds, sanitizeOverlayConfig };
