import { motion } from 'framer-motion';
import {
  CircleAlert,
  CircleCheck,
  Database,
  FileText,
  Film,
  KeyRound,
  Link,
  MonitorPlay,
  Radio,
  RefreshCw,
  Satellite,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { fetchM3uPlaylist, getPlaylistSourceSummary, importM3uText } from '../services/playlistService.js';
import { extractXtreamCredentialsFromUrl, testXtreamConnection } from '../services/xtreamService.js';
import AnimatedPlaylistUpload from './AnimatedPlaylistUpload.jsx';

const IMPORT_TABS = [
  { id: 'url', label: 'URL', Icon: Link },
  { id: 'file', label: 'File', Icon: FileText },
  { id: 'xtream', label: 'Xtream', Icon: KeyRound },
];
const IMPORT_MOVIE_FACTS = [
  'The word “movie” comes from “moving picture.”',
  'Many movie sound effects are made with everyday objects in a recording studio.',
  'The clapperboard helps synchronize picture and sound during filming.',
  'Film editors shape a scene by choosing when not to cut.',
  'Movie credits reveal hundreds of crafts behind one scene.',
];

function formatSyncedAgo(updatedAt) {
  if (!updatedAt) return '';
  const elapsedMs = Date.now() - new Date(updatedAt).getTime();
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return '';
  const minutes = Math.floor(elapsedMs / 60000);
  if (minutes < 1) return 'Synced just now';
  if (minutes < 60) return `Synced ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Synced ${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `Synced ${days}d ago`;
}

function normalizeM3uUrl(value) {
  const trimmedValue = value.trim();
  if (!trimmedValue) return '';
  if (/^https?:\/\//i.test(trimmedValue)) return trimmedValue;
  return `http://${trimmedValue}`;
}

function getPlaylistTypeLabel(playlist) {
  if (playlist.sourceType === 'xtream') return 'XTREAM';
  if (playlist.sourceType === 'm3u-file') return 'M3U FILE';
  if (playlist.sourceType === 'm3u-text') return 'M3U TEXT';
  return 'M3U URL';
}

function getXtreamAccountSummary(playlist) {
  const userInfo = playlist.accountInfo?.user_info;
  if (!userInfo) return '';

  const status = userInfo.status ? `Status: ${userInfo.status}` : '';
  const expiry = userInfo.exp_date
    ? `Expires: ${new Date(Number(userInfo.exp_date) * 1000).toLocaleDateString()}`
    : '';
  const connections = userInfo.max_connections
    ? `Connections: ${userInfo.active_cons || 0}/${userInfo.max_connections}`
    : '';

  return [status, expiry, connections].filter(Boolean).join(' · ');
}

function getDefaultXtreamName(serverUrl) {
  try {
    return new URL(/^https?:\/\//i.test(serverUrl) ? serverUrl : `http://${serverUrl}`).hostname || 'Xtream Provider';
  } catch {
    return 'Xtream Provider';
  }
}

function getStreamFormatFromUrl(url) {
  try {
    const output = new URL(url).searchParams.get('output')?.toLowerCase() || '';
    if (output === 'm3u8') return 'm3u8';
    return 'ts';
  } catch {
    return 'ts';
  }
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new globalThis.FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read this playlist file.'));
    reader.readAsText(file);
  });
}

export default function SourceManager({
  user,
  activeProfileId = 'default',
  playlists = [],
  onImportPlaylist,
  onReloadPlaylist,
  onRemovePlaylist,
  variant = 'standalone',
}) {
  const [activeTab, setActiveTab] = useState('url');
  const [m3uUrl, setM3uUrl] = useState('');
  const [textName, setTextName] = useState('Pasted M3U');
  const [m3uText, setM3uText] = useState('');
  const [xtream, setXtream] = useState({
    name: '',
    serverUrl: '',
    username: '',
    password: '',
    streamFormat: 'ts',
  });
  const [status, setStatus] = useState('');
  const [busyMode, setBusyMode] = useState('');
  const [reloadingId, setReloadingId] = useState('');
  const [catalogManifests, setCatalogManifests] = useState(() => new Map());
  const [importFact, setImportFact] = useState(() => IMPORT_MOVIE_FACTS[Math.floor(Math.random() * IMPORT_MOVIE_FACTS.length)]);

  // Source forms are profile-owned UI state. Clear them immediately when the
  // active profile changes so a URL typed for one profile cannot appear in
  // another profile's settings screen.
  useEffect(() => {
    setM3uUrl('');
    setM3uText('');
    setXtream({ name: '', serverUrl: '', username: '', password: '', streamFormat: 'ts' });
    setStatus('');
    setBusyMode('');
  }, [activeProfileId]);

  const manifestIdentity = (playlist) => ({
    accountId: user?.id || 'anonymous',
    profileId: playlist?.profileId || activeProfileId || 'default',
    playlistId: playlist?.id,
  });
  async function loadManifest(playlist) {
    if (playlist?.sourceType !== 'xtream' || !playlist.id || !window.nexora?.catalog?.getManifest) return null;
    const manifest = await window.nexora.catalog.getManifest(manifestIdentity(playlist));
    setCatalogManifests((current) => { const next = new Map(current); if (manifest) next.set(playlist.id, manifest); else next.delete(playlist.id); return next; });
    return manifest;
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(playlists.filter((playlist) => playlist.sourceType === 'xtream').map(async (playlist) => [playlist.id, await window.nexora?.catalog?.getManifest?.(manifestIdentity(playlist))]));
      if (cancelled) return;
      setCatalogManifests(new Map(entries.filter(([, manifest]) => manifest)));
    })();
    return () => { cancelled = true; };
  }, [playlists, user?.id, activeProfileId]);

  async function refreshXtreamCatalog(credentials, name) {
    if (!window.nexora?.catalog?.refresh) throw new Error('Catalog refresh is unavailable in this build.');
    const playlistId = `playlist-${Date.now()}`;
    const manifest = await window.nexora.catalog.refresh({
      accountId: user?.id || 'anonymous',
      profileId: activeProfileId || 'default',
      playlistId,
      credentials,
    });
    return { playlistId, manifest, name };
  }

  function updateXtreamField(field, value) {
    setXtream((current) => {
      const detected = field === 'serverUrl' ? extractXtreamCredentialsFromUrl(value) : null;
      if (!detected || current.username || current.password) {
        return { ...current, [field]: value };
      }
      return {
        ...current,
        serverUrl: detected.serverUrl,
        username: detected.username,
        password: detected.password,
        name: current.name || getDefaultXtreamName(detected.serverUrl),
      };
    });
  }

  async function importM3u(event) {
    event.preventDefault();
    const normalizedUrl = normalizeM3uUrl(m3uUrl);
    if (!normalizedUrl) {
      setStatus('Paste your M3U playlist URL first.');
      return;
    }

    setBusyMode('url');
    setStatus('Loading playlist...');
    try {
      const playlistName = new URL(normalizedUrl).hostname || 'M3U Playlist';
      const xtreamCredentials = extractXtreamCredentialsFromUrl(normalizedUrl);

      if (xtreamCredentials) {
        const xtreamImport = {
          ...xtreamCredentials,
          streamFormat: getStreamFormatFromUrl(normalizedUrl),
        };
        setStatus('Detected Xtream playlist URL. Loading provider catalog like IPTVnator...');
        const { playlistId, manifest } = await refreshXtreamCatalog(xtreamImport, playlistName);
        setCatalogManifests((current) => new Map(current).set(playlistId, manifest));
        const itemCount = Object.values(manifest?.counts || {}).reduce((sum, count) => sum + count, 0);
        onImportPlaylist({
          id: playlistId,
          name: playlistName,
          sourceType: 'xtream',
          sourceUrl: xtreamCredentials.serverUrl,
          xtream: xtreamImport,
          autoUpdate: false,
          itemCount,
          items: [],
        });
        setM3uUrl('');
        setStatus(`Imported ${itemCount} Xtream entries.`);
        return;
      }

      const items = await fetchM3uPlaylist(normalizedUrl, playlistName);
      onImportPlaylist({
        name: playlistName,
        sourceType: 'm3u-url',
        sourceUrl: normalizedUrl,
        autoUpdate: false,
        itemCount: items.length,
        items,
      });
      setM3uUrl('');
      setStatus(`Imported ${items.length} M3U entries.`);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusyMode('');
    }
  }

  async function importText(event) {
    event.preventDefault();
    if (!m3uText.trim()) {
      setStatus('Paste M3U text first.');
      return;
    }

    setBusyMode('text');
    setStatus('Parsing M3U text...');
    try {
      const playlistName = textName.trim() || 'Pasted M3U';
      const items = await importM3uText(m3uText, playlistName);
      onImportPlaylist({
        name: playlistName,
        sourceType: 'm3u-text',
        autoUpdate: false,
        itemCount: items.length,
        items,
      });
      setM3uText('');
      setStatus(`Imported ${items.length} entries from pasted M3U text.`);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusyMode('');
    }
  }

  async function importFile(file) {
    setBusyMode('file');
    setStatus(`Reading ${file.name}...`);
    try {
      const sourceText = await readFileAsText(file);
      const playlistName = file.name.replace(/\.(m3u8?|txt)$/i, '') || 'M3U File';
      const items = await importM3uText(sourceText, playlistName);
      onImportPlaylist({
        name: playlistName,
        sourceType: 'm3u-file',
        fileName: file.name,
        autoUpdate: false,
        itemCount: items.length,
        items,
      });
      setStatus(`Imported ${items.length} entries from ${file.name}.`);
      return { count: items.length, name: playlistName };
    } catch (error) {
      setStatus(error.message);
      throw error;
    } finally {
      setBusyMode('');
    }
  }

  async function testXtream(event) {
    event.preventDefault();
    setBusyMode('xtream-test');
    setStatus('Testing Xtream connection...');
    try {
      const result = await testXtreamConnection(xtream);
      const expires = result.expiresAt ? ` Expires ${new Date(result.expiresAt).toLocaleDateString()}.` : '';
      setStatus(`Xtream status: ${result.status}.${expires}`);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusyMode('');
    }
  }

  async function importXtream(event) {
    event.preventDefault();
    setBusyMode('xtream');
    setStatus('Loading Xtream catalog...');
    try {
      const playlistName = xtream.name.trim() || getDefaultXtreamName(xtream.serverUrl);
      const { playlistId, manifest } = await refreshXtreamCatalog(xtream, playlistName);
      const itemCount = Object.values(manifest?.counts || {}).reduce((sum, count) => sum + count, 0);
      onImportPlaylist({
        id: playlistId,
        name: playlistName,
        sourceType: 'xtream',
        sourceUrl: xtream.serverUrl,
        xtream: {
          serverUrl: xtream.serverUrl,
          username: xtream.username,
          password: xtream.password,
          streamFormat: xtream.streamFormat || 'ts',
        },
        autoUpdate: false,
        itemCount,
        items: [],
      });
      setXtream({ name: '', serverUrl: '', username: '', password: '', streamFormat: 'ts' });
      setStatus(`Imported ${itemCount} Xtream entries.`);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusyMode('');
    }
  }

  async function reloadPlaylist(playlist) {
    setReloadingId(playlist.id);
    setStatus(`Reloading ${playlist.name}...`);
    try {
      const count = await onReloadPlaylist(playlist);
      await loadManifest(playlist);
      setStatus(`Reloaded ${playlist.name}. Imported ${count} entries with updated metadata.`);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setReloadingId('');
    }
  }

  async function removePlaylist(playlist) {
    const result = await window.nexora?.confirmDialog?.({
      title: 'Remove Source',
      message: `Remove "${playlist.name}" from Nexora on this device?`,
      detail: 'Watchlist, watch history, saved progress, downloads, and settings will be kept. Items from this source may not resolve again unless the source is reimported.',
      confirmLabel: 'Remove Source',
      cancelLabel: 'Cancel',
    });
    if (!result?.confirmed) return;
    onRemovePlaylist?.(playlist.id);
    setStatus(`Removed ${playlist.name}. Your Watchlist, history, progress, downloads, and settings were kept.`);
  }

  const busy = Boolean(busyMode);
  useEffect(() => {
    if (!busy) return undefined;
    setImportFact(IMPORT_MOVIE_FACTS[Math.floor(Math.random() * IMPORT_MOVIE_FACTS.length)]);
    const timer = window.setInterval(() => {
      setImportFact((current) => {
        const choices = IMPORT_MOVIE_FACTS.filter((fact) => fact !== current);
        return choices[Math.floor(Math.random() * choices.length)] || current;
      });
    }, 3600);
    return () => window.clearInterval(timer);
  }, [busy]);
  const sourceSummaries = useMemo(
    () => new Map(playlists.map((playlist) => {
      const summary = getPlaylistSourceSummary(playlist);
      const manifest = catalogManifests.get(playlist.id);
      if (playlist.sourceType !== 'xtream' || !manifest) return [playlist.id, summary];
      const counts = { live: Number(manifest.counts?.live || 0), movie: Number(manifest.counts?.movie || 0), series: Number(manifest.counts?.series || 0) };
      counts.total = counts.live + counts.movie + counts.series;
      const epg = counts.live === 0
        ? { state: 'not-applicable', label: 'No live channels', detail: 'This source does not currently contain Live TV channels.' }
        : summary.epg.state === 'not-applicable'
          ? { state: 'on-demand', label: 'EPG available on demand', detail: 'Programme data is requested through the existing Xtream guide cache when a channel is selected.' }
          : summary.epg;
      return [playlist.id, { ...summary, counts, connection: { state: counts.total > 0 ? 'connected' : 'empty', label: counts.total > 0 ? 'Catalog loaded' : 'No catalog loaded' }, epg }];
    })),
    [playlists, catalogManifests],
  );
  const connectedItemCount = useMemo(
    () => playlists.reduce((total, playlist) => total + (sourceSummaries.get(playlist.id)?.counts.total || 0), 0),
    [playlists, sourceSummaries],
  );

  return (
    <motion.section
      className={`source-manager${variant === 'settings' ? ' settings-source-manager' : ''}`}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.16, duration: 0.36 }}
    >
      <header className="source-manager-header">
        <div>
          <span className="eyebrow"><Database size={15} /> Library sources</span>
          <h2>Sources &amp; Playlists</h2>
          <p>Connect M3U playlists or Xtream providers. Xtream credentials continue through Nexora&apos;s secure desktop storage.</p>
        </div>
        <div className="source-count" aria-label={`${playlists.length} connected sources`}>
          <Satellite size={16} />
          <span><strong>{playlists.length}</strong> connected</span>
          <small>{connectedItemCount.toLocaleString()} catalog items</small>
        </div>
      </header>

      <div className="playlist-manager" aria-label="Connected sources">
        {playlists.length ? (
          playlists.map((playlist) => {
            const summary = sourceSummaries.get(playlist.id);
            const connectionAttention = summary?.connection.state === 'attention';
            return (
              <article className="playlist-manager-item" key={playlist.id}>
                <div className="playlist-source-main">
                  <span className={`playlist-source-icon is-${summary?.connection.state || 'empty'}`} aria-hidden="true">
                    {connectionAttention ? <CircleAlert size={18} /> : <CircleCheck size={18} />}
                  </span>
                  <div className="playlist-source-copy">
                    <div className="playlist-source-title">
                      <strong>{playlist.name}</strong>
                      <span>{getPlaylistTypeLabel(playlist)}</span>
                    </div>
                    <small className={`playlist-connection-status is-${summary?.connection.state || 'empty'}`}>
                      {summary?.connection.label || 'No catalog loaded'}
                    </small>
                    {playlist.sourceType === 'xtream' && getXtreamAccountSummary(playlist) ? (
                      <small>{getXtreamAccountSummary(playlist)}</small>
                    ) : null}
                    {formatSyncedAgo(playlist.updatedAt) ? (
                      <small className="playlist-synced-label">{formatSyncedAgo(playlist.updatedAt)}</small>
                    ) : null}
                  </div>
                </div>

                <div className="playlist-source-metrics" aria-label={`${playlist.name} catalog counts`}>
                  <span><Radio size={14} /> <strong>{summary?.counts.live.toLocaleString() || '0'}</strong> Live</span>
                  <span><Film size={14} /> <strong>{summary?.counts.movie.toLocaleString() || '0'}</strong> Movies</span>
                  <span><MonitorPlay size={14} /> <strong>{summary?.counts.series.toLocaleString() || '0'}</strong> Series</span>
                </div>

                <div className={`playlist-epg-status is-${summary?.epg.state || 'unavailable'}`}>
                  <span>EPG</span>
                  <div>
                    <strong>{summary?.epg.label || 'No EPG data detected'}</strong>
                    <small>{summary?.epg.detail || 'Live playback remains available without programme information.'}</small>
                  </div>
                </div>

                <div className="playlist-actions">
                  <button
                    type="button"
                    className="settings-source-secondary compact-action"
                    disabled={reloadingId === playlist.id || !summary?.refreshable}
                    onClick={() => reloadPlaylist(playlist)}
                  >
                    <RefreshCw size={16} />
                    {reloadingId === playlist.id ? 'Refreshing…' : 'Refresh'}
                  </button>
                  <button type="button" className="settings-source-danger compact-action" onClick={() => removePlaylist(playlist)}>
                    <Trash2 size={16} />
                    Remove
                  </button>
                </div>
              </article>
            );
          })
        ) : (
          <div className="playlist-empty">
            <Database size={22} aria-hidden="true" />
            <div>
              <strong>No sources connected</strong>
              <span>Add an M3U URL, local playlist file, pasted M3U text, or Xtream provider below.</span>
            </div>
          </div>
        )}
      </div>

      <section className="source-import-region" aria-labelledby="source-import-heading">
        <header>
          <div>
            <span className="eyebrow">Add source</span>
            <h3 id="source-import-heading">Import a playlist or provider</h3>
          </div>
          <small>Provider credentials are never shown after import.</small>
        </header>

        <div className="source-tabs" role="tablist" aria-label="Source type">
          {IMPORT_TABS.map(({ id, label, Icon }) => (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              className={activeTab === id ? 'active' : ''}
              key={id}
              onClick={() => setActiveTab(id)}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </div>

        <div className="source-grid">
          {activeTab === 'url' ? (
            <form onSubmit={importM3u} className="source-form">
              <label htmlFor="settings-source-m3u-url">M3U playlist URL</label>
              <div className="source-inline">
                <input
                  id="settings-source-m3u-url"
                  value={m3uUrl}
                  onChange={(event) => setM3uUrl(event.target.value)}
                  placeholder="https://provider.example/playlist.m3u"
                  type="text"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                  autoComplete="off"
                  required
                />
                <button type="submit" className="settings-primary-button" disabled={busy}>
                  <UploadCloud size={17} />
                  {busyMode === 'url' ? 'Loading…' : 'Import URL'}
                </button>
              </div>
              <small className="source-form-help">Xtream-style URLs with username and password parameters are detected automatically and stored through the credential vault.</small>
            </form>
          ) : null}

          {activeTab === 'file' ? (
            <div className="source-file-grid">
              <form onSubmit={importText} className="source-form">
                <label htmlFor="settings-source-text-name">Playlist name</label>
                <input id="settings-source-text-name" value={textName} onChange={(event) => setTextName(event.target.value)} type="text" />
                <label htmlFor="settings-source-m3u-text">M3U text</label>
                <textarea
                  id="settings-source-m3u-text"
                  value={m3uText}
                  onChange={(event) => setM3uText(event.target.value)}
                  placeholder="#EXTM3U"
                  spellCheck="false"
                />
                <button type="submit" className="settings-primary-button" disabled={busy}>
                  <UploadCloud size={17} />
                  {busyMode === 'text' ? 'Parsing…' : 'Import Text'}
                </button>
              </form>

              <AnimatedPlaylistUpload onImport={importFile} disabled={busy && busyMode !== 'file'} />
            </div>
          ) : null}

          {activeTab === 'xtream' ? (
            <form onSubmit={importXtream} className="source-form">
              <div className="source-two-column">
                <div>
                  <label htmlFor="settings-source-xtream-name">Provider name</label>
                  <input id="settings-source-xtream-name" value={xtream.name} onChange={(event) => updateXtreamField('name', event.target.value)} type="text" />
                </div>
                <div>
                  <label htmlFor="settings-source-xtream-url">Server URL</label>
                  <input
                    id="settings-source-xtream-url"
                    value={xtream.serverUrl}
                    onChange={(event) => updateXtreamField('serverUrl', event.target.value)}
                    placeholder="http://provider.example:8080"
                    type="text"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck="false"
                    autoComplete="off"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="settings-source-xtream-username">Username</label>
                  <input
                    id="settings-source-xtream-username"
                    value={xtream.username}
                    onChange={(event) => updateXtreamField('username', event.target.value)}
                    type="text"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck="false"
                    autoComplete="off"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="settings-source-xtream-password">Password</label>
                  <input
                    id="settings-source-xtream-password"
                    value={xtream.password}
                    onChange={(event) => updateXtreamField('password', event.target.value)}
                    type="password"
                    autoComplete="new-password"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="settings-source-xtream-format">Live format</label>
                  <select id="settings-source-xtream-format" value={xtream.streamFormat} onChange={(event) => updateXtreamField('streamFormat', event.target.value)}>
                    <option value="ts">TS</option>
                    <option value="m3u8">M3U8</option>
                  </select>
                </div>
              </div>
              <div className="source-actions-row">
                <button type="button" className="settings-source-secondary" onClick={testXtream} disabled={busy}>
                  <Satellite size={17} />
                  {busyMode === 'xtream-test' ? 'Testing…' : 'Test connection'}
                </button>
                <button type="submit" className="settings-primary-button" disabled={busy}>
                  <UploadCloud size={17} />
                  {busyMode === 'xtream' ? 'Loading…' : 'Import Xtream'}
                </button>
              </div>
            </form>
          ) : null}
        </div>

        {status ? <p className="source-status" role="status">{status}</p> : null}
        {busy ? (
          <div className="source-import-progress-overlay" role="status" aria-live="polite">
            <div className="source-import-progress-card">
              <div className="source-import-progress-brand"><img src="./assets/logos/nexora-symbol-transparent.png" alt="Nexora" /></div>
              <div className="source-import-progress-copy">
                <strong>{busyMode === 'xtream' ? 'Loading provider catalog' : busyMode === 'url' ? 'Loading playlist' : busyMode === 'file' ? 'Reading playlist file' : 'Parsing playlist'}</strong>
                <span>{status || 'Preparing your source…'}</span>
              </div>
              <div className="source-import-progress-percent" aria-label="Import progress">Loading</div>
              <div className="source-import-progress-bar" role="progressbar" aria-label="Playlist import progress" aria-valuetext="Loading; exact progress unavailable" aria-valuemin="0" aria-valuemax="100"><span /></div>
              <p className="source-import-progress-fact" aria-live="polite">{importFact}</p>
            </div>
          </div>
        ) : null}
      </section>
    </motion.section>
  );
}
