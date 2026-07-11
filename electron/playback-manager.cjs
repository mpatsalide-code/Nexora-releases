const { chmodSync, existsSync, unlinkSync } = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const MPV_CONNECT_RETRIES = 50;
const MPV_CONNECT_DELAY_MS = 80;
const MPV_MISSING_MESSAGE = 'Nexora Player is not included in this build.';
const VLC_MISSING_MESSAGE = 'VLC fallback is not installed or could not be opened.';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeString(value) {
  return value == null ? '' : String(value).trim();
}

function sanitizeTitle(value = 'Nexora') {
  return safeString(value).replace(/[\r\n]/g, ' ').slice(0, 160) || 'Nexora';
}

function uniqueCandidates(candidates) {
  return Array.from(new Set(candidates.filter(Boolean)));
}

function getResourcesPath() {
  return process.resourcesPath || process.cwd();
}

function getBundledMpvCandidates() {
  const resourcesPath = getResourcesPath();
  if (process.platform === 'darwin') {
    return uniqueCandidates([
      path.join(process.cwd(), 'resources', 'mpv', 'macos', 'mpv'),
      path.join(resourcesPath, 'mpv', 'macos', 'mpv'),
    ]);
  }
  if (process.platform === 'win32') {
    return uniqueCandidates([
      path.join(resourcesPath, 'mpv', 'win', 'mpv.exe'),
      path.join(process.cwd(), 'resources', 'mpv', 'win', 'mpv.exe'),
    ]);
  }
  return uniqueCandidates([
    path.join(resourcesPath, 'mpv', 'linux', 'mpv'),
    path.join(process.cwd(), 'resources', 'mpv', 'linux', 'mpv'),
  ]);
}

function ensureExecutable(candidate) {
  if (!candidate.includes(path.sep)) return true;
  if (!existsSync(candidate)) return false;
  if (process.platform !== 'win32') {
    try {
      chmodSync(candidate, 0o755);
    } catch {
      // If chmod fails, spawn will report a safe classified error below.
    }
  }
  return true;
}

function getFirstExecutableCandidate(candidates) {
  for (const candidate of candidates) {
    if (ensureExecutable(candidate)) return candidate;
  }
  return '';
}

function getAdvancedPlaybackSupport() {
  const bundledMpv = getFirstExecutableCandidate(getBundledMpvCandidates());
  if (bundledMpv) {
    return {
      ok: true,
      supported: true,
      engine: 'mpv',
      mode: 'bundled',
      platform: process.platform,
      message: 'Nexora Player is available.',
      capabilities: {
        commands: true,
        audioTracks: true,
        subtitles: true,
        playbackSpeed: true,
      },
    };
  }

  return {
    ok: false,
    supported: false,
    engine: 'mpv',
    mode: 'bundled',
    platform: process.platform,
    message: MPV_MISSING_MESSAGE,
    reason: 'Bundled mpv runtime was not found in this Nexora build.',
  };
}

function logMpvLifecycle(label, details = {}) {
  console.info(label, {
    at: new Date().toISOString(),
    ...details,
  });
}

function classifyError(message = '') {
  const text = String(message || '').toLowerCase();
  if (text.includes('mpv') && (text.includes('not found') || text.includes('spawn') || text.includes('enoent'))) return MPV_MISSING_MESSAGE;
  if (text.includes('vlc') && (text.includes('not found') || text.includes('spawn') || text.includes('enoent'))) return VLC_MISSING_MESSAGE;
  if (text.includes('403') || text.includes('forbidden')) return '403 Forbidden: the provider blocked this stream or the account is not allowed to access it.';
  if (text.includes('404') || text.includes('not found')) return '404 Not Found: the provider lists this item, but the stream URL is dead.';
  if (text.includes('401') || text.includes('unauthorized') || text.includes('auth')) return 'Unauthorized stream: provider login may be expired or invalid.';
  if (text.includes('timeout') || text.includes('timed out')) return 'Stream timeout: the provider did not send media fast enough.';
  if (text.includes('connection refused') || text.includes('network')) return 'Network/provider error: the stream could not be reached.';
  if (text.includes('invalid data') || text.includes('codec') || text.includes('demux')) return 'Unsupported or broken stream format.';
  return 'The stream could not be played by Nexora Player.';
}

class PlaybackManager {
  constructor({ getWindow }) {
    this.getWindow = getWindow;
    this.mpv = null;
  }

  send(event) {
    const window = this.getWindow();
    if (window && !window.isDestroyed()) {
      window.webContents.send('nexora:playback:event', {
        at: new Date().toISOString(),
        ...event,
      });
    }
  }

  destroyMpvWindow() {
    try {
      if (!this.mpv?.window) return;
      const parent = this.getWindow();
      if (parent && this.mpv._window_listeners?.onParentClosed) {
        parent.removeListener('closed', this.mpv._window_listeners.onParentClosed);
      }
      try { if (!this.mpv.window.isDestroyed()) this.mpv.window.close(); } catch (err) { void err; }
      this.mpv.window = null;
      this.mpv.embedWid = '';
      this.mpv._window_listeners = null;
      logMpvLifecycle('MPV_HELPER_WINDOW_DESTROYED', {
        reason: 'cleanup',
      });
    } catch {
      // ignore
    }
  }

  async startMpv(payload = {}) {
    void payload;
    return {
      ok: false,
      disabled: true,
      error: 'External mpv playback is disabled. Nexora uses the in-app HTML5 video player only.',
      code: 'MPV_DISABLED',
    };
  }

  async connectMpvIpc(ipcPath) {
    for (let attempt = 0; attempt < MPV_CONNECT_RETRIES; attempt += 1) {
      if (!this.mpv || this.mpv.ipcPath !== ipcPath) return;
      try {
        const socket = net.createConnection(ipcPath);
        await new Promise((resolve, reject) => {
          socket.once('connect', resolve);
          socket.once('error', reject);
        });
        if (!this.mpv || this.mpv.ipcPath !== ipcPath) {
          socket.destroy();
          return;
        }
        this.mpv.socket = socket;
        this.attachMpvSocket(socket);
        this.observeMpv();
        return;
      } catch {
        await sleep(MPV_CONNECT_DELAY_MS);
      }
    }
  }

  attachMpvSocket(socket) {
    let buffer = '';
    socket.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          this.handleMpvMessage(JSON.parse(line));
        } catch {
          // Ignore non-JSON output from mpv's IPC socket.
        }
      }
    });
  }

  observeMpv() {
    this.command(['observe_property', 1, 'time-pos']);
    this.command(['observe_property', 2, 'duration']);
    this.command(['observe_property', 3, 'pause']);
    this.command(['observe_property', 4, 'mute']);
    this.command(['observe_property', 5, 'volume']);
    this.command(['observe_property', 6, 'media-title']);
    this.command(['observe_property', 7, 'eof-reached']);
    this.command(['observe_property', 8, 'track-list']);
    this.command(['observe_property', 9, 'aid']);
    this.command(['observe_property', 10, 'sid']);
    this.command(['observe_property', 11, 'fullscreen']);
    this.command(['observe_property', 12, 'avsync']);
    this.command(['observe_property', 13, 'total-avsync-change']);
    this.command(['observe_property', 14, 'demuxer-cache-duration']);
    this.command(['observe_property', 15, 'cache-buffering-state']);
  }

  handleMpvMessage(message) {
    if (!message || !this.mpv) return;
    if (message.event === 'file-loaded') {
      this.mpv.loaded = true;
      this.mpv.retries = 0;
      logMpvLifecycle('NEXORA_PLAYER_READY', {
        backend: 'mpv',
        title: sanitizeTitle(this.mpv.title),
        mediaType: this.mpv.mediaType,
        candidateIndex: this.mpv.baseIndex + this.mpv.index,
      });
      this.send({ engine: 'mpv', type: 'loaded', status: 'playing', candidateIndex: this.mpv.baseIndex + this.mpv.index });
      return;
    }
    if (message.event === 'end-file') {
      const reason = message.reason || message.event;
      if (reason === 'quit') {
        this.mpv.userClosedMpv = true;
        this.mpv.userStop = true;
        logMpvLifecycle('MPV_USER_CLOSED', {
          reason,
          title: sanitizeTitle(this.mpv.title),
          mediaType: this.mpv.mediaType,
        });
        return;
      }
      if (reason !== 'eof') {
        this.handleMpvFailure(`mpv ended playback: ${reason}`);
      }
      return;
    }
    if (message.event === 'property-change') {
      this.send({ engine: 'mpv', type: 'property', name: message.name, value: message.data });
    }
  }

  handleMpvExit(code, signal) {
    if (!this.mpv) return;
    const state = this.mpv;
    const stderr = state.stderr;
    const wasLoaded = state.loaded;
    logMpvLifecycle('MPV_EXIT_CODE', {
      code,
      signal,
      wasLoaded,
      userStop: state.userStop,
      userClosedMpv: state.userClosedMpv,
      title: sanitizeTitle(state.title),
      mediaType: state.mediaType,
    });

    if (state.userStop || state.userClosedMpv || (wasLoaded && code === 0)) {
      state.userStop = true;
      state.userClosedMpv = state.userClosedMpv || wasLoaded;
      if (state.userClosedMpv) {
        logMpvLifecycle('MPV_USER_CLOSED', {
          code,
          signal,
          title: sanitizeTitle(state.title),
          mediaType: state.mediaType,
        });
      }
      this.send({ engine: 'mpv', type: 'stopped', userClosed: state.userClosedMpv === true });
      this.cleanupCurrentMpvProcess();
      this.mpv = null;
      return;
    }

    this.cleanupCurrentMpvProcess(false);
    this.handleMpvFailure(stderr || `mpv exited with code ${code ?? 'unknown'}.`);
  }

  handleMpvFailure(message) {
    if (!this.mpv) return false;
    if (this.mpv.userStop || this.mpv.userClosedMpv) {
      logMpvLifecycle('MPV_RETRY_BLOCKED', {
        reason: 'user-stop',
        title: sanitizeTitle(this.mpv.title),
        mediaType: this.mpv.mediaType,
      });
      return false;
    }
    const classified = classifyError(message);

    if (this.mpv.retries < this.mpv.maxRetries - 1) {
      this.mpv.retries += 1;
      this.send({
        engine: 'mpv',
        type: 'retry',
        message: classified,
        candidateIndex: this.mpv.baseIndex + this.mpv.index,
        attempt: this.mpv.retries + 1,
        maxAttempts: this.mpv.maxRetries,
      });
      setTimeout(() => {
        if (this.mpv && !this.mpv.userStop && !this.mpv.userClosedMpv) void this.playMpvCandidate(this.mpv.index);
        else logMpvLifecycle('MPV_RETRY_BLOCKED', { reason: 'user-stop-before-retry' });
      }, 650);
      return true;
    }

    const nextIndex = this.mpv.index + 1;
    if (nextIndex < this.mpv.candidates.length) {
      this.send({ engine: 'mpv', type: 'fallback', message: classified, candidateIndex: this.mpv.baseIndex + nextIndex });
      setTimeout(() => {
        if (this.mpv && !this.mpv.userStop && !this.mpv.userClosedMpv) void this.playMpvCandidate(nextIndex);
        else logMpvLifecycle('MPV_RETRY_BLOCKED', { reason: 'user-stop-before-fallback' });
      }, 450);
      return true;
    }

    this.send({
      engine: 'mpv',
      type: 'error',
      exhausted: true,
      message: classified,
      candidateIndex: this.mpv.baseIndex + this.mpv.index,
    });
    return false;
  }

  getAdvancedSupport() {
    return getAdvancedPlaybackSupport();
  }

  command(command) {
    if (!this.mpv?.socket || this.mpv.socket.destroyed) return { ok: false, error: 'mpv IPC is not connected.' };
    this.mpv.socket.write(`${JSON.stringify({ command })}\n`);
    return { ok: true };
  }

  async stopMpv({ silent = false } = {}) {
    if (!this.mpv) return { ok: true };
    this.mpv.userStop = true;
    this.command(['quit']);
    this.cleanupCurrentMpvProcess();
    this.mpv = null;
    if (!silent) this.send({ engine: 'mpv', type: 'stopped' });
    return { ok: true };
  }

  cleanupCurrentMpvProcess(clearSocket = true) {
    if (!this.mpv) return;
    if (clearSocket && this.mpv.socket) {
      this.mpv.socket.destroy();
      this.mpv.socket = null;
    }
    if (this.mpv.child && !this.mpv.child.killed) {
      this.mpv.child.removeAllListeners('exit');
      this.mpv.child.removeAllListeners('error');
      this.mpv.child.kill();
    }
    this.mpv.child = null;
    try { this.destroyMpvWindow(); } catch (err) { void err; }
    if (this.mpv.ipcPath && process.platform !== 'win32') {
      try {
        unlinkSync(this.mpv.ipcPath);
      } catch {
        // Socket may already be removed by mpv.
      }
    }
  }
}

async function launchExternalPlayer({ url, player = 'mpv', strict = false }) {
  void url;
  void player;
  void strict;
  return {
    ok: false,
    disabled: true,
    error: 'External player windows are disabled. Nexora uses the embedded player only.',
  };
}

module.exports = { PlaybackManager, launchExternalPlayer };
