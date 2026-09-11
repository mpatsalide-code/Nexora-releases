const { contextBridge, ipcRenderer } = require('electron');

const allowedActions = new Set([
  'play', 'pause', 'seek', 'volume', 'mute', 'selectAudio', 'selectSubtitle',
]);

contextBridge.exposeInMainWorld('nexoraLibmpvOverlay', Object.freeze({
  getState: () => ipcRenderer.invoke('nexora:playback:libmpv-prototype:state'),
  command: (action, value = 0) => {
    const normalizedAction = String(action || '');
    if (!allowedActions.has(normalizedAction)) return Promise.resolve({ ok: false, error: 'Unsupported action.' });
    return ipcRenderer.invoke('nexora:playback:libmpv-prototype:command', normalizedAction, Number(value) || 0);
  },
  setFullscreen: (enabled) => ipcRenderer.invoke('nexora:playback:libmpv-overlay:fullscreen', Boolean(enabled)),
  close: () => ipcRenderer.invoke('nexora:playback:libmpv-overlay:close'),
  selectEpisode: (id) => ipcRenderer.invoke('nexora:playback:libmpv-overlay:episode', String(id || '').slice(0, 120)),
  onConfig: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('nexora:libmpv-overlay:config', listener);
    return () => ipcRenderer.removeListener('nexora:libmpv-overlay:config', listener);
  },
}));
