import { Component, useEffect } from 'react';
import HlsPlayer from '../player/HlsPlayer.jsx';

class PlayerErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('PLAYER_RENDER_ERROR', {
      message: error?.message || 'Unknown player render error',
      stack: error?.stack || '',
      componentStack: info?.componentStack || '',
    });
  }

  render() {
    if (this.state.error) {
      return (
        <PlayerFallback
          title="Player failed to load"
          message="Nexora could not render the player screen."
          onBack={this.props.onBack}
        />
      );
    }

    return this.props.children;
  }
}

function PlayerFallback({ title, message, onBack }) {
  return (
    <main className="player-page player-page-fallback">
      <section className="player-fallback-card" role="alert">
        <span className="eyebrow">Nexora Player</span>
        <h1>{title}</h1>
        <p>{message}</p>
        <button type="button" className="tool-button" onClick={onBack}>
          Back
        </button>
      </section>
    </main>
  );
}

export default function PlayerPage({ media, settings, onBack, onProgress, onChangeMedia, onUpdateSettings, onDownloadComplete }) {
  useEffect(() => {
    console.info('PLAYER_ROUTE_ENTERED', {
      mediaType: media?.type || 'unknown',
      title: media?.seriesTitle || media?.title || 'Nexora',
      hasMedia: Boolean(media),
    });
  }, [media]);

  if (!media) {
    console.error('PLAYER_RENDER_ERROR', {
      message: 'Player route opened without media.',
    });
    return (
      <PlayerFallback
        title="Player failed to load"
        message="No playable media was provided."
        onBack={onBack}
      />
    );
  }

  return (
    <main className="player-page">
      <PlayerErrorBoundary onBack={onBack}>
        <HlsPlayer
          media={media}
          settings={settings}
          onBack={onBack}
          onProgress={onProgress}
          onChangeMedia={onChangeMedia}
          onUpdateSettings={onUpdateSettings}
          onDownloadComplete={onDownloadComplete}
        />
      </PlayerErrorBoundary>
    </main>
  );
}
