import { CheckCircle, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import SourceManager from './SourceManager.jsx';

function playlistItemCount(playlist) {
  return playlist.itemCount || playlist.items?.length || 0;
}

function playlistStatus(playlist) {
  if (playlist.sourceType === 'xtream') return 'Downloaded';
  if (playlist.sourceType === 'm3u-file') return 'Local file';
  if (playlist.sourceType === 'm3u-text') return 'Imported text';
  return 'Downloaded';
}

export default function IptvPlaylistsModal({
  playlists,
  onClose,
  onImportPlaylist,
  onReloadPlaylist,
  onRemovePlaylist,
}) {
  const [importOpen, setImportOpen] = useState(false);

  async function handleRemovePlaylist(playlist) {
    const result = await window.nexora?.confirmDialog?.({
      title: 'Remove Playlist',
      message: `Remove "${playlist.name}" from your local playlists?`,
      detail: 'This only removes the playlist from Nexora on this device.',
      confirmLabel: 'Remove',
      cancelLabel: 'Cancel',
    });
    if (!result?.confirmed) return;
    onRemovePlaylist(playlist.id);
  }

  return (
    <div className="iptv-modal-backdrop" role="presentation" onClick={onClose}>
      <section className={`iptv-sheet iptv-playlists-sheet ${importOpen ? 'import-open' : ''}`} role="dialog" aria-modal="true" aria-label="Playlists" onClick={(event) => event.stopPropagation()}>
        <header className="iptv-sheet-header">
          <button type="button" onClick={onClose}>Close</button>
          <strong>Playlists</strong>
          <span />
        </header>

        <div className="iptv-playlists-content">
          <span className="iptv-section-label">Local Playlists</span>
          <div className="iptv-playlist-list">
            {playlists.length ? playlists.map((playlist) => (
              <div className="iptv-playlist-row" key={playlist.id}>
                <CheckCircle size={22} fill="currentColor" />
                <span>
                  <strong>{playlist.name}</strong>
                  <small>{playlistStatus(playlist)} · {playlistItemCount(playlist)} items</small>
                </span>
                <button type="button" title={`Remove ${playlist.name}`} aria-label={`Remove ${playlist.name}`} onClick={() => handleRemovePlaylist(playlist)}>
                  <Trash2 size={18} />
                </button>
              </div>
            )) : (
              <div className="iptv-playlist-empty">No local playlists yet.</div>
            )}
          </div>

          <button type="button" className="iptv-import-row" onClick={() => setImportOpen((current) => !current)}>
            <Plus size={22} />
            <span>Import Playlist</span>
          </button>

          {importOpen ? (
            <div className="iptv-import-panel">
              <SourceManager
                playlists={playlists}
                onImportPlaylist={onImportPlaylist}
                onReloadPlaylist={onReloadPlaylist}
                onRemovePlaylist={onRemovePlaylist}
              />
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
