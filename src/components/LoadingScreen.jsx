import { useEffect, useRef, useState } from 'react';

const WORDMARK_SRC = './assets/logos/nexora-wordmark-master.png';

// Kept visible at least this long so a fast (cached) load doesn't flash the
// screen for a couple of frames, and faded over this window once ready.
const MIN_VISIBLE_MS = 500;
const FADE_MS = 300;

function formatCount(value) {
  return Number(value || 0).toLocaleString();
}

function stageLabel(progress) {
  const stage = progress?.stage;
  const total = progress?.total || 0;
  if (stage === 'ready') return 'Ready';
  if (stage === 'indexing') return 'Indexing categories…';
  if (stage === 'parsing') {
    return total > 0 ? `Preparing ${formatCount(total)} titles…` : 'Preparing your catalog…';
  }
  return 'Loading your library…';
}

// Branded catalog-loading screen shown after the intro video while the library
// is still parsing. The progress bar is tied to the real hydration progress
// reported by loadUserData (items parsed / total), not a fake timer.
export default function LoadingScreen({ progress, ready, onHidden }) {
  const [fading, setFading] = useState(false);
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

  const total = progress?.total || 0;
  const loaded = progress?.loaded || 0;
  // A small floor while "fetching" (total unknown yet) keeps the bar visible.
  const rawPercent = ready ? 100 : total > 0 ? (loaded / total) * 100 : 6;
  const percent = Math.min(100, Math.max(0, Math.round(rawPercent)));

  return (
    <div className={`app-loading-screen${fading ? ' app-loading-screen-fading' : ''}`}>
      <div className="app-loading-inner">
        <img className="app-loading-logo" src={WORDMARK_SRC} alt="Nexora" />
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
      </div>
    </div>
  );
}
