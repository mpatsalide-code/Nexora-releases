import {
  AlertTriangle,
  ChevronLeft,
  Expand,
  LoaderCircle,
  RotateCcw,
  Settings as SettingsIcon,
  WifiOff,
} from 'lucide-react';

function StateIcon({ kind }) {
  if (kind === 'loading') return <LoaderCircle size={26} aria-hidden="true" />;
  if (kind === 'offline') return <WifiOff size={26} aria-hidden="true" />;
  return <AlertTriangle size={26} aria-hidden="true" />;
}
export function PlayerStateCard({
  kind = 'error',
  eyebrow = 'Nexora Playback',
  title,
  message,
  mediaType,
  onRetry,
  retryLabel = 'Try another source',
  onBack,
  onSettings,
  onFullscreen,
}) {
  const isLoading = kind === 'loading';

  return (
    <section
      className={`nexora-player-state-card is-${kind}`}
      role={isLoading ? 'status' : 'alert'}
      aria-live={isLoading ? 'polite' : 'assertive'}
    >
      <span className="nexora-player-state-icon"><StateIcon kind={kind} /></span>
      <div className="nexora-player-state-copy">
        <span className="eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
        {message ? <p>{message}</p> : null}
        {mediaType ? <span className="nexora-player-state-type">{mediaType === 'live' ? 'Live TV' : mediaType}</span> : null}
      </div>
      {!isLoading && (onRetry || onBack || onSettings || onFullscreen) ? (
        <div className="nexora-player-state-actions">
          {onRetry ? (
            <button type="button" className="nexora-player-state-primary" onClick={onRetry}>
              <RotateCcw size={17} />
              {retryLabel}
            </button>
          ) : null}
          {onBack ? (
            <button type="button" onClick={onBack}>
              <ChevronLeft size={17} />
              Back to details
            </button>
          ) : null}
          {onSettings ? (
            <button type="button" onClick={onSettings}>
              <SettingsIcon size={17} />
              Settings
            </button>
          ) : null}
          {onFullscreen ? (
            <button type="button" onClick={onFullscreen} aria-label="Fullscreen">
              <Expand size={17} />
              Fullscreen
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export function PlayerShellState({
  kind = 'loading',
  title = 'Preparing player',
  message = 'Connecting to the selected source…',
  mediaType = 'video',
  mediaTitle = 'Nexora Player',
  onBack,
  onRetry,
}) {
  return (
    <main className="player-page player-page-shell-state">
      <section className={`hls-player content-${mediaType === 'series' ? 'series' : mediaType === 'live' ? 'live' : 'movie'} engine-html5 desktop-mode state-${kind} controls-visible`}>
        <div className="video-surface nexora-player-state-surface" aria-hidden="true" />
        <div className="player-chrome">
          <header className="player-topbar">
            {onBack ? (
              <button type="button" className="player-icon-button" onClick={onBack} aria-label="Back to library">
                <ChevronLeft size={22} />
              </button>
            ) : null}
            <div>
              <h1>{mediaTitle}</h1>
              <p>{kind === 'loading' ? 'Preparing playback' : 'Player unavailable'}</p>
            </div>
          </header>
          <div className="player-center">
            <PlayerStateCard
              kind={kind}
              title={title}
              message={message}
              mediaType={mediaType}
              onBack={onBack}
              onRetry={onRetry}
              retryLabel="Retry"
            />
          </div>
          <footer className="nexora-player-state-footer" aria-label="Player state">
            <span>{mediaType === 'live' ? 'LIVE' : mediaType}</span>
            <strong>{kind === 'loading' ? 'Connecting' : 'Playback unavailable'}</strong>
          </footer>
        </div>
      </section>
    </main>
  );
}
