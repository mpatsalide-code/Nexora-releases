import { useEffect, useMemo, useRef, useState } from 'react';
import NexoraWordmark from './NexoraWordmark.jsx';

// Kept visible at least this long so a fast (cached) load doesn't flash the
// screen for a couple of frames, and faded over this window once ready.
const MIN_VISIBLE_MS = 500;
const FADE_MS = 300;
const MOVIE_FACTS = [
  'The word “movie” comes from “moving picture.”',
  'The first feature-length films were often released with live musical accompaniment.',
  'Some classic films used miniature sets to create their biggest scenes.',
  'Many movie sound effects are made with everyday objects in a recording studio.',
  'Film editors often shape a scene by choosing when not to cut.',
  'A “cameo” is a brief appearance by a notable performer or creator.',
  'Movie credits can reveal hundreds of different crafts behind one scene.',
  'The familiar clapperboard helps synchronize picture and sound during filming.',
];

function formatCount(value) {
  return Number(value || 0).toLocaleString();
}

function stageLabel(progress) {
  const stage = progress?.stage;
  const total = progress?.total || 0;
  if (stage === 'ready') return 'Ready';
  if (stage === 'indexing') return 'Finishing category index…';
  if (stage === 'parsing') {
    return total > 0 ? `Preparing ${formatCount(total)} titles…` : 'Preparing your catalog…';
  }
  return 'Loading your library…';
}

// Branded catalog-loading screen shown after the intro video while the library
// is still parsing. The progress bar is tied to the real hydration progress
// reported by loadUserData (items parsed / total), not a fake timer.
export default function LoadingScreen({ progress, ready, onHidden, recovery = false, canContinue = false, onRetry, onContinue }) {
  const [fading, setFading] = useState(false);
  const facts = useMemo(() => [...MOVIE_FACTS].sort(() => Math.random() - 0.5), []);
  const [factIndex, setFactIndex] = useState(0);
  const mountedAtRef = useRef(Date.now());
  const fadeStartedRef = useRef(false);

  useEffect(() => {
    if (!ready || fadeStartedRef.current) return undefined;
    fadeStartedRef.current = true;
    const elapsed = Date.now() - mountedAtRef.current;
    const wait = Math.max(0, MIN_VISIBLE_MS - elapsed);
    const startFade = window.setTimeout(() => setFading(true), wait);
    const finish = window.setTimeout(() => onHidden?.(), wait + FADE_MS);
    return () => {
      window.clearTimeout(startFade);
      window.clearTimeout(finish);
    };
  }, [ready, onHidden]);

  useEffect(() => {
    if (facts.length < 2) return undefined;
    const timer = window.setInterval(() => setFactIndex((index) => (index + 1) % facts.length), 4200);
    return () => window.clearInterval(timer);
  }, [facts.length]);

  const total = progress?.total || 0;
  const loaded = progress?.loaded || 0;
  // A small floor while "fetching" (total unknown yet) keeps the bar visible.
  const rawPercent = ready ? 100 : recovery ? 100 : total > 0 ? (loaded / total) * 100 : 6;
  const percent = Math.min(100, Math.max(0, Math.round(rawPercent)));

  return (
    <div className={`app-loading-screen${fading ? ' app-loading-screen-fading' : ''}`}>
      <div className="app-loading-inner">
        <NexoraWordmark className="app-loading-logo" />
        <div
          className="app-loading-bar"
          role="progressbar"
          aria-label="Loading library"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
        <p className="app-loading-text">{stageLabel(progress)}</p>
        {recovery ? (
          <div className="app-loading-recovery" role="alert">
            <p>Could not finish preparing this source.</p>
            <div className="app-loading-actions">
              <button type="button" className="primary-button" onClick={onRetry}>Retry</button>
              <button type="button" className="ghost-button" onClick={onContinue} disabled={!canContinue}>Continue with available data</button>
            </div>
          </div>
        ) : null}
        <p className="app-loading-fact" aria-live="polite">{facts[factIndex]}</p>
      </div>
    </div>
  );
}
