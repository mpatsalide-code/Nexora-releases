import { Component, memo, useEffect } from 'react';
import HlsPlayer from '../player/HlsPlayer.jsx';
import { PlayerShellState } from '../player/PlayerShellState.jsx';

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
  return <PlayerShellState kind="error" title={title} message={message} onBack={onBack} />;
}

function PlayerPage({ user, media, settings, isFavorite, exitRequest, onBack, onProgress, onChangeMedia, onUpdateSettings, onDownloadComplete, onToggleFavorite, liveChannels = [] }) {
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
          user={user}
          media={media}
          settings={settings}
          isFavorite={isFavorite}
          exitRequest={exitRequest}
          onBack={onBack}
          onProgress={onProgress}
          onChangeMedia={onChangeMedia}
          onUpdateSettings={onUpdateSettings}
          onDownloadComplete={onDownloadComplete}
          onToggleFavorite={onToggleFavorite}
          liveChannels={liveChannels}
        />
      </PlayerErrorBoundary>
    </main>
  );
}

export default memo(PlayerPage);
