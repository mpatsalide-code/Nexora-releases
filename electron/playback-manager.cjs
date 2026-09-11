const { chmodSync, existsSync, unlinkSync } = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { redactDiagnosticValue, redactText } = require('./diagnostic-redaction.cjs');

const MPV_CONNECT_RETRIES = 50;
const MPV_CONNECT_DELAY_MS = 80;
// --idle=yes (see playMpvCandidate) deliberately keeps mpv running across
// minor recoverable hiccups instead of exiting — but that also means a
// genuinely dead candidate (404, dead CDN URL, unreadable file) never makes
// mpv exit at all, so handleMpvExit/handleMpvFailure's retry/fallback chain
// would never trigger and mpv would just sit idle indefinitely. This
// watchdog treats "no file-loaded event within this long" the same as a
// process exit.
const MPV_LOAD_TIMEOUT_MS = 12000;
// Height (px) of Nexora's own control strip at the bottom of the player —
// see getMpvWindowBounds below. Must match .mpv-control-strip in
// src/styles/index.css.
const MPV_STRIP_HEIGHT_PX = 100;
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

function buildMpvIpcPath() {
  if (process.platform === 'win32') {
    return `\\\\.\\pipe\\nexora-mpv-${process.pid}-${Date.now()}`;
  }
  return path.join(os.tmpdir(), `nexora-mpv-${process.pid}-${Date.now()}.sock`);
}

// mpv wants a single --http-header-fields=k: v,k2: v2 style string.
function buildHttpHeaderArg(headers = {}) {
  const entries = Object.entries(headers || {})
    .filter(([name, value]) => name && value)
    .map(([name, value]) => `${name}: ${value}`);
  return entries.length ? entries.join(',') : '';
}

function isPlayableUrl(url) {
  const text = safeString(url);
  if (!text) return false;
  try {
    const parsed = new URL(text);
    return ['http:', 'https:', 'file:'].includes(parsed.protocol);
  } catch {
    return false;
  }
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

function resolveNativePlayerRuntime() {
  const executablePath = getFirstExecutableCandidate(getBundledMpvCandidates());
  return executablePath
    ? { available: true, executablePath, environment: appEnvironment() }
    : { available: false, executablePath: '', environment: appEnvironment(), reason: 'Bundled mpv runtime was not found in this Nexora build.' };
}

function appEnvironment() {
  return process.resourcesPath && process.resourcesPath !== process.cwd() ? 'packaged' : 'development';
}

function getAdvancedPlaybackSupport() {
  const runtime = resolveNativePlayerRuntime();
  if (runtime.available) {
    return {
      ok: true,
      supported: true,
      engine: 'mpv',
      mode: 'bundled',
      platform: process.platform,
      message: 'Nexora Player is available.',
      executablePath: undefined,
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
    reason: runtime.reason,
  };
}

function logMpvLifecycle(label, details = {}) {
  console.info(label, {
    at: new Date().toISOString(),
    ...redactDiagnosticValue(details),
  });
}

function classifyError(message = '') {
  const text = String(message || '').toLowerCase();
  if (text.includes('dyld') || text.includes('lc_rpath') || text.includes('code signature')) return 'PLAYER_RUNTIME_DYLD_FAILURE';
  if (text.includes('enoent') || text.includes('no such file') || text.includes('runtime was not found')) return 'PLAYER_RUNTIME_MISSING';
  if (text.includes('spawn')) return 'PLAYER_SPAWN_FAILED';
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

  // Builds the initial per-launch state object (every field referenced
  // elsewhere in this class — handleMpvMessage/handleMpvExit/handleMpvFailure/
  // destroyMpvWindow all read from `this.mpv`) and kicks off the first
  // candidate. Candidates are tried in order by playMpvCandidate/
  // handleMpvFailure until one plays or the list is exhausted.
  async startMpv(payload = {}) {
    await this.stopMpv({ silent: true });

    const rawCandidates = Array.isArray(payload.candidates) && payload.candidates.length
      ? payload.candidates
      : [{ url: payload.url, headers: payload.headers, userAgent: payload.userAgent }];
    const candidates = rawCandidates
      .filter((candidate) => candidate && isPlayableUrl(candidate.url))
      .map((candidate) => ({
        url: safeString(candidate.url),
        headers: candidate.headers && typeof candidate.headers === 'object' ? candidate.headers : {},
        userAgent: safeString(candidate.userAgent),
      }));

    if (!candidates.length) {
      return { ok: false, error: 'No playable URL provided to Nexora Player.', code: 'MPV_NO_URL' };
    }

    const mpvPath = getFirstExecutableCandidate(getBundledMpvCandidates());
    if (!mpvPath) {
      return { ok: false, error: MPV_MISSING_MESSAGE, code: 'MPV_MISSING' };
    }

    this.mpv = {
      loaded: false,
      retries: 0,
      maxRetries: 3,
      candidates,
      baseIndex: 0,
      index: 0,
      ipcPath: '',
      socket: null,
      child: null,
      title: sanitizeTitle(payload.title),
      mediaType: safeString(payload.mediaType) || 'unknown',
      userStop: false,
      userClosedMpv: false,
      stderr: '',
      window: null,
      embedWid: '',
      _window_listeners: null,
      loadTimeoutId: null,
    };

    void this.playMpvCandidate(0);
    return { ok: true };
  }

  // (Re)launches the candidate at `index` as a fresh mpv child process —
  // called both for the initial launch (from startMpv) and for retries/
  // fallbacks (from handleMpvFailure, which already implements the
  // retry-then-next-candidate policy and just needs this to do the actual
  // spawn+connect).
  async playMpvCandidate(index) {
    if (!this.mpv) return;
    const candidate = this.mpv.candidates[index];
    if (!candidate || !isPlayableUrl(candidate.url)) {
      this.handleMpvFailure('No playable candidate URL for mpv.');
      return;
    }
    this.mpv.index = index;

    const mpvPath = getFirstExecutableCandidate(getBundledMpvCandidates());
    if (!mpvPath) {
      this.send({ engine: 'mpv', type: 'error', exhausted: true, message: MPV_MISSING_MESSAGE });
      this.mpv = null;
      return;
    }

    const ipcPath = buildMpvIpcPath();
    this.mpv.ipcPath = ipcPath;

    const bounds = this.getMpvWindowBounds();
    const args = [
      // No file argument here, deliberately — loaded via IPC's `loadfile`
      // once connectMpvIpc has attached the socket, so we can't miss the
      // file-loaded event to a startup race (see connectMpvIpc).
      `--input-ipc-server=${ipcPath}`,
      '--idle=yes',
      '--force-window=yes',
      '--osc=no',
      '--osd-level=0',
      '--no-input-default-bindings',
      '--input-vo-keyboard=no',
      '--no-border',
      // No --ontop: mpv's window is now sized to exactly the region above
      // the control strip (see getMpvWindowBounds), so it no longer
      // spatially overlaps Nexora's own controls at all — nothing to stay
      // "on top of" there, and --ontop was actually covering/blocking the
      // strip since it forced mpv above every window system-wide.
      '--keep-open=yes',
      `--title=${sanitizeTitle(this.mpv.title)}`,
      '--hwdec=auto-safe',
      // This build has no plain OpenGL/cocoa GPU context compiled in — only
      // `macvk` (Metal-backed Vulkan) and `displayvk` (confirmed via
      // `mpv --gpu-context=help`). macvk routes through Apple's native
      // Metal framework, not an external Vulkan ICD/MoltenVK install, so
      // this has no missing-driver risk despite the "Vulkan" name. `auto`
      // lets mpv pick the right context rather than hardcoding a name that
      // could change across mpv versions.
      '--vo=gpu',
      '--gpu-context=auto',
      `--geometry=${bounds.width}x${bounds.height}+${bounds.x}+${bounds.y}`,
      '--autofit-larger=100%x100%',
    ];

    const headerString = buildHttpHeaderArg(candidate.headers);
    if (headerString) args.push(`--http-header-fields=${headerString}`);
    if (candidate.userAgent) args.push(`--user-agent=${candidate.userAgent}`);
    // --cache=auto (mpv's own default) is supposed to enable this
    // automatically for network sources, but the candidate URL here is
    // always Nexora's local proxy (127.0.0.1:<port>/proxy?...) even for
    // remote provider content — an "imperfect heuristic" (mpv's own words)
    // may not recognize that as network-ish. Setting it explicitly for VOD
    // too removes the ambiguity and smooths out seeking on remote content.
    if (['live', 'movie', 'series'].includes(this.mpv.mediaType)) {
      args.push('--cache=yes', '--demuxer-max-bytes=64MiB');
    }

    logMpvLifecycle('MPV_SPAWN', {
      index,
      mediaType: this.mpv.mediaType,
      title: sanitizeTitle(this.mpv.title),
    });
    this.send({ engine: 'mpv', type: 'status', status: 'starting', candidateIndex: this.mpv.baseIndex + index });

    let child;
    try {
      child = spawn(mpvPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    } catch (error) {
      this.handleMpvFailure(`spawn failed: ${error.message}`);
      return;
    }

    this.mpv.child = child;
    this.mpv.stderr = '';
    child.stderr?.on('data', (chunk) => {
      if (!this.mpv) return;
      this.mpv.stderr = redactText(`${this.mpv.stderr}${chunk.toString()}`).slice(-4000);
    });
    child.on('error', (error) => this.handleMpvFailure(`mpv process error: ${redactText(error.message)}`));
    child.on('exit', (code, signal) => this.handleMpvExit(code, signal));

    // See MPV_LOAD_TIMEOUT_MS above: --idle=yes means a dead candidate never
    // makes mpv exit on its own, so nothing would otherwise catch this.
    const launchedMpvState = this.mpv;
    launchedMpvState.loadTimeoutId = setTimeout(() => {
      if (this.mpv !== launchedMpvState || this.mpv.loaded) return;
      this.handleMpvFailure('mpv did not report the stream as loaded within the expected time.');
    }, MPV_LOAD_TIMEOUT_MS);

    await this.connectMpvIpc(ipcPath);
  }

  clearMpvLoadTimeout() {
    if (this.mpv?.loadTimeoutId) {
      clearTimeout(this.mpv.loadTimeoutId);
      this.mpv.loadTimeoutId = null;
    }
  }

  // v1 positioning: mpv gets its own top-level (borderless) Cocoa window —
  // mpv's --wid embedding does not work on macOS, only X11/Windows. Sized to
  // the main Electron window's content area MINUS a fixed-height strip at
  // the bottom, where Nexora's own controls live (src/styles/index.css
  // .mpv-control-strip) — so the two windows never spatially overlap.
  // That's what makes the controls reliably clickable/hoverable without any
  // window-stacking (--ontop) or transparency trickery: in the strip's
  // screen region there's only ever one window (Electron's), so z-order
  // between it and mpv doesn't matter there. Verified empirically that
  // mpv's `geometry` property genuinely live-repositions/resizes an
  // already-open window at runtime (osd-width/osd-height reflect the new
  // size immediately after the set_property call), so no OS-level window
  // automation (e.g. AppleScript/Accessibility permissions) is needed.
  //
  // MPV_STRIP_HEIGHT_PX must match .mpv-control-strip's height in
  // src/styles/index.css — kept as a plain duplicated constant rather than
  // measured/passed over IPC since the strip is a fixed size, not dynamic.
  getMpvWindowBounds() {
    const window = this.getWindow();
    if (!window || window.isDestroyed()) return { x: 0, y: 0, width: 1280, height: 720 - MPV_STRIP_HEIGHT_PX };
    const bounds = window.getContentBounds();
    return {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: Math.max(0, bounds.height - MPV_STRIP_HEIGHT_PX),
    };
  }

  repositionMpvWindow() {
    if (!this.mpv?.socket || this.mpv.socket.destroyed) return;
    const bounds = this.getMpvWindowBounds();
    this.command(['set_property', 'geometry', `${bounds.width}x${bounds.height}+${bounds.x}+${bounds.y}`]);
  }

  // Deliberately not a static --ontop at spawn — that would keep mpv above
  // every other app system-wide, not just Nexora. Toggled live instead, in
  // response to the main window's focus/blur (see createWindow in main.cjs):
  // `ontop` only while Nexora itself is the active app, so mpv's window
  // reliably stays above Nexora's own (now correctly non-overlapping)
  // content when the user interacts with it, without rudely covering
  // unrelated apps once the user switches away. `ontop` is a genuine
  // runtime-settable IPC property here, not just a start-time option —
  // verified directly (set_property/get_property round-trip cleanly).
  setMpvOnTop(onTop) {
    if (!this.mpv?.socket || this.mpv.socket.destroyed) return;
    this.command(['set_property', 'ontop', Boolean(onTop)]);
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
        // mpv is spawned idle with no file argument specifically so this is
        // the first thing it's ever asked to load — issuing it only once
        // our socket is attached guarantees we can't miss the file-loaded
        // event to a race (mpv finishing "loading" before we've connected,
        // which happens easily for small/fast files like audio-only
        // candidates, since JSON IPC has no event replay).
        const candidate = this.mpv.candidates[this.mpv.index];
        if (candidate?.url) this.command(['loadfile', candidate.url, 'replace']);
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
      this.clearMpvLoadTimeout();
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
    this.clearMpvLoadTimeout();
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

module.exports = { PlaybackManager, launchExternalPlayer, resolveNativePlayerRuntime };
