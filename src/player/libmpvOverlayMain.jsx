import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Captions, ChevronLeft, Expand, Languages, Minimize, Pause, Play,
  RotateCcw, RotateCw, Volume2, VolumeX,
} from 'lucide-react';
import '../styles/tokens.css';
import './libmpvOverlayPrototype.css';

const api = window.nexoraLibmpvOverlay;
const EMPTY = {
  currentTime: 0, duration: 0, volume: 1, paused: true, buffering: false,
  playbackState: 'idle', audioTracks: [], subtitleTracks: [], renderedFrames: 0,
};

function formatTime(value) {
  const seconds = Math.max(0, Math.round(Number(value) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${minutes}:${String(remainder).padStart(2, '0')}`;
}

function TrackMenu({ title, tracks, onSelect, onClose, includeOff = false }) {
  return (
    <section className="nx-mpv-track-menu" role="dialog" aria-label={title}>
      <header><strong>{title}</strong><button type="button" onClick={onClose}>Close</button></header>
      {includeOff ? <button type="button" onClick={() => onSelect(0)}>Off</button> : null}
      {tracks.map((track) => (
        <button key={track.id} type="button" className={track.selected ? 'active' : ''} onClick={() => onSelect(track.id)}>
          <strong>{track.title || track.language || `Track ${track.id}`}</strong>
          <span>{[track.language, track.codec].filter(Boolean).join(' · ')}</span>
        </button>
      ))}
    </section>
  );
}

function LibmpvOverlayPrototype() {
  const [state, setState] = useState(EMPTY);
  const [config, setConfig] = useState({ title: 'Nexora Player', subtitle: '', contentType: 'movie', episodes: [] });
  const [visible, setVisible] = useState(true);
  const [fullscreen, setFullscreenState] = useState(false);
  const [menu, setMenu] = useState('');
  const [scrubTime, setScrubTime] = useState(null);
  const hideTimer = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  const reveal = useCallback(() => {
    setVisible(true);
    window.clearTimeout(hideTimer.current);
    if (stateRef.current.playbackState === 'playing' && !menu) {
      hideTimer.current = window.setTimeout(() => setVisible(false), 2600);
    }
  }, [menu]);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const next = await api?.getState?.();
        if (!cancelled && next) setState((current) => ({ ...current, ...next }));
      } catch { /* the development prototype can disappear during teardown */ }
    };
    void poll();
    const timer = window.setInterval(poll, 200);
    const removeConfig = api?.onConfig?.((next) => setConfig(next));
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.clearTimeout(hideTimer.current);
      removeConfig?.();
    };
  }, []);

  useEffect(() => { reveal(); }, [reveal, state.playbackState]);

  const command = useCallback((action, value = 0) => api?.command?.(action, value), []);
  const currentTime = scrubTime ?? state.currentTime ?? 0;
  const duration = Math.max(0, state.duration || 0);
  const isLive = config.contentType === 'live' || !duration;
  const progress = duration ? Math.min(100, (currentTime / duration) * 100) : 100;
  const isPlaying = state.playbackState === 'playing' && !state.paused;

  const seekBy = useCallback((delta) => {
    if (isLive) return;
    void command('seek', Math.min(duration, Math.max(0, (stateRef.current.currentTime || 0) + delta)));
    reveal();
  }, [command, duration, isLive, reveal]);

  const togglePlayback = useCallback(() => {
    void command(isPlaying ? 'pause' : 'play');
    reveal();
  }, [command, isPlaying, reveal]);

  const toggleFullscreen = useCallback(async () => {
    const next = !fullscreen;
    const result = await api?.setFullscreen?.(next);
    if (result?.ok) setFullscreenState(next);
  }, [fullscreen]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(event.target?.tagName || '')) return;
      if (event.code === 'Space') { event.preventDefault(); togglePlayback(); }
      else if (event.key === 'ArrowLeft') seekBy(-10);
      else if (event.key === 'ArrowRight') seekBy(10);
      else if (event.key.toLowerCase() === 'f') void toggleFullscreen();
      else if (event.key.toLowerCase() === 'm') void command('mute', stateRef.current.muted ? 0 : 1);
      else if (event.key === 'Escape' && fullscreen) void toggleFullscreen();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [command, fullscreen, seekBy, toggleFullscreen, togglePlayback]);

  const activeEpisode = useMemo(() => config.episodes.find((episode) => episode.active), [config.episodes]);

  return (
    <main
      className={`nx-mpv-overlay ${visible || menu ? 'controls-visible' : 'controls-hidden'} ${fullscreen ? 'is-fullscreen' : ''}`}
      onPointerMove={reveal}
      onPointerDown={reveal}
    >
      <header className="nx-mpv-header">
        <button type="button" onClick={() => api?.close?.()} aria-label="Back to library"><ChevronLeft size={24} /></button>
        <div><h1>{config.title}</h1><p>{config.subtitle || state.mediaTitle || (config.contentType === 'live' ? 'Live TV' : 'Nexora Player')}</p></div>
      </header>

      <div className="nx-mpv-center" aria-label="Playback controls">
        {!isLive ? <button type="button" onClick={() => seekBy(-10)} aria-label="Back 10 seconds"><RotateCcw /><span>10</span></button> : null}
        <button type="button" className="primary" onClick={togglePlayback} aria-label={isPlaying ? 'Pause' : 'Play'}>
          {isPlaying ? <Pause size={38} fill="currentColor" /> : <Play size={38} fill="currentColor" />}
        </button>
        {!isLive ? <button type="button" onClick={() => seekBy(10)} aria-label="Forward 10 seconds"><RotateCw /><span>10</span></button> : null}
      </div>

      <footer className="nx-mpv-controls">
        {isLive ? (
          <div className="nx-mpv-live"><i /> LIVE <span>{state.buffering ? 'Buffering' : 'Playing'}</span></div>
        ) : (
          <div className="nx-mpv-timeline-row">
            <span>{formatTime(currentTime)}</span>
            <input
              type="range" min="0" max={duration || 1} step="0.1" value={currentTime}
              aria-label="Playback position" aria-valuetext={`${formatTime(currentTime)} of ${formatTime(duration)}`}
              style={{ '--played': `${progress}%` }}
              onInput={(event) => setScrubTime(Number(event.currentTarget.value))}
              onChange={(event) => { const value = Number(event.currentTarget.value); setScrubTime(null); void command('seek', value); }}
            />
            <span>{formatTime(duration)}</span>
          </div>
        )}
        <div className="nx-mpv-bottom-row">
          <button type="button" onClick={togglePlayback} aria-label={isPlaying ? 'Pause' : 'Play'}>{isPlaying ? <Pause /> : <Play />}</button>
          <button type="button" onClick={() => command('mute', state.muted ? 0 : 1)} aria-label={state.muted ? 'Unmute' : 'Mute'}>
            {state.muted ? <VolumeX /> : <Volume2 />}
          </button>
          <input
            className="nx-mpv-volume" type="range" min="0" max="1" step="0.01" value={state.volume ?? 1}
            aria-label="Volume" onChange={(event) => command('volume', Number(event.currentTarget.value) * 100)}
          />
          <span className="nx-mpv-engine-state">{state.buffering ? 'Buffering' : state.hardwareDecoder || 'libmpv'}</span>
          <span className="nx-mpv-spacer" />
          {state.subtitleTracks?.length ? <button type="button" onClick={() => setMenu(menu === 'subtitles' ? '' : 'subtitles')} aria-label="Subtitles"><Captions /></button> : null}
          {state.audioTracks?.length > 1 ? <button type="button" onClick={() => setMenu(menu === 'audio' ? '' : 'audio')} aria-label="Audio tracks"><Languages /></button> : null}
          <button type="button" onClick={toggleFullscreen} aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}>{fullscreen ? <Minimize /> : <Expand />}</button>
        </div>
      </footer>

      {menu === 'subtitles' ? <TrackMenu title="Subtitles" tracks={state.subtitleTracks || []} includeOff onSelect={(id) => { void command('selectSubtitle', id); setMenu(''); }} onClose={() => setMenu('')} /> : null}
      {menu === 'audio' ? <TrackMenu title="Audio" tracks={state.audioTracks || []} onSelect={(id) => { void command('selectAudio', id); setMenu(''); }} onClose={() => setMenu('')} /> : null}

      {config.contentType === 'series' && config.episodes.length && !fullscreen ? (
        <aside className="nx-mpv-series-rail" aria-label="Up next">
          <header><h2>Up Next</h2><span>{activeEpisode?.label || 'Episodes'}</span></header>
          {config.episodes.map((episode, index) => (
            <button type="button" key={episode.id || index} className={episode.active ? 'active' : ''} onClick={() => !episode.active && api?.selectEpisode?.(episode.id)}>
              <span className="art">{episode.artworkUrl ? <img src={episode.artworkUrl} alt="" /> : <Play size={18} />}</span>
              <span><strong>{index + 1}. {episode.title || 'Episode'}</strong><small>{episode.label}{episode.active ? ' · Playing' : ''}</small></span>
            </button>
          ))}
        </aside>
      ) : null}
    </main>
  );
}

createRoot(document.getElementById('libmpv-overlay-root')).render(<LibmpvOverlayPrototype />);
