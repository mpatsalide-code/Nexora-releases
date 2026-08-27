const EMPTY_STATE = Object.freeze({
  currentTime: 0,
  duration: 0,
  volume: 1,
  muted: false,
  subtitleTracks: [],
  audioTracks: [],
  playbackState: 'idle',
  error: '',
});

function normalizeState(state = {}) {
  return {
    ...EMPTY_STATE,
    ...state,
    currentTime: Math.max(0, Number(state.currentTime) || 0),
    duration: Math.max(0, Number(state.duration) || 0),
    volume: Math.min(1, Math.max(0, Number(state.volume ?? 1) || 0)),
    muted: Boolean(state.muted),
    subtitleTracks: Array.isArray(state.subtitleTracks) ? state.subtitleTracks : [],
    audioTracks: Array.isArray(state.audioTracks) ? state.audioTracks : [],
    playbackState: String(state.playbackState || 'idle'),
    error: String(state.error || ''),
  };
}

export function createLibmpvPrototypeController(api = globalThis.window?.nexora) {
  if (!api) throw new Error('Nexora playback bridge is unavailable.');
  let state = { ...EMPTY_STATE };
  let destroyed = false;

  const ensureActive = () => {
    if (destroyed) throw new Error('Playback controller has been destroyed.');
  };
  const command = async (action, value = 0) => {
    ensureActive();
    return api.libmpvPrototypeCommand(action, value);
  };

  return {
    kind: 'embedded-libmpv-prototype',
    async load(payload) {
      ensureActive();
      return api.loadLibmpvPrototype(payload);
    },
    play: () => command('play'),
    pause: () => command('pause'),
    seek: (seconds) => command('seek', Math.max(0, Number(seconds) || 0)),
    setVolume: (volume) => command('volume', Math.min(100, Math.max(0, (Number(volume) || 0) * 100))),
    setMuted: (muted) => command('mute', muted ? 1 : 0),
    selectSubtitle: (trackId) => command('selectSubtitle', Number(trackId) || 0),
    selectAudio: (trackId) => command('selectAudio', Number(trackId) || 0),
    async refresh() {
      ensureActive();
      state = normalizeState(await api.getLibmpvPrototypeState());
      return state;
    },
    get currentTime() { return state.currentTime; },
    get duration() { return state.duration; },
    get volume() { return state.volume; },
    get muted() { return state.muted; },
    get subtitleTracks() { return state.subtitleTracks; },
    get audioTracks() { return state.audioTracks; },
    get playbackState() { return state.playbackState; },
    get error() { return state.error; },
    get state() { return state; },
    async destroy() {
      if (destroyed) return { ok: true };
      destroyed = true;
      state = { ...EMPTY_STATE };
      return api.destroyLibmpvPrototype();
    },
  };
}

export { EMPTY_STATE, normalizeState };
