import { motion } from 'framer-motion';
import { Database, FileText, KeyRound, Link, RefreshCw, Satellite, Trash2, UploadCloud } from 'lucide-react';
import { useState } from 'react';
import { fetchM3uPlaylist, importM3uText } from '../services/playlistService.js';
import { describeXtreamImportWarning, extractXtreamCredentialsFromUrl, fetchXtreamPlaylist, testXtreamConnection } from '../services/xtreamService.js';

const IMPORT_TABS = [
  { id: 'url', label: 'URL', Icon: Link },
  { id: 'file', label: 'File', Icon: FileText },
  { id: 'xtream', label: 'Xtream', Icon: KeyRound },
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

export default function SourceManager({ playlists, onImportPlaylist, onReloadPlaylist, onRemovePlaylist }) {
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
        const items = await fetchXtreamPlaylist(xtreamImport, playlistName);
        onImportPlaylist({
          name: playlistName,
          sourceType: 'xtream',
          sourceUrl: normalizedUrl,
          xtream: xtreamImport,
          autoUpdate: false,
          itemCount: items.length,
          items,
          accountInfo: items.importInfo?.account || null,
        });
        setM3uUrl('');
        const importWarning = describeXtreamImportWarning(items.importInfo?.failedCategories);
        setStatus(importWarning || `Imported ${items.length} Xtream entries.`);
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

  async function importFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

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
    } catch (error) {
      setStatus(error.message);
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
      const items = await fetchXtreamPlaylist(xtream, playlistName);
      onImportPlaylist({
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
        itemCount: items.length,
        items,
        accountInfo: items.importInfo?.account || null,
      });
      setXtream({ name: '', serverUrl: '', username: '', password: '', streamFormat: 'ts' });
      const importWarning = describeXtreamImportWarning(items.importInfo?.failedCategories);
      setStatus(importWarning || `Imported ${items.length} Xtream entries.`);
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
      setStatus(`Reloaded ${playlist.name}. Imported ${count} entries with updated metadata.`);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setReloadingId('');
    }
  }

  const busy = Boolean(busyMode);

  return (
    <motion.section
      className="source-manager"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.16, duration: 0.36 }}
    >
      <header>
        <div>
          <span className="eyebrow"><Database size={15} /> Sources</span>
          <h2>Playlists and providers</h2>
        </div>
        <div className="source-count">
          <Satellite size={16} />
          {playlists.length} connected
        </div>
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
            <label>M3U playlist URL</label>
            <div className="source-inline">
              <input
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
              <button type="submit" className="tool-button" disabled={busy}>
                <UploadCloud size={17} />
                {busyMode === 'url' ? 'Loading...' : 'Import'}
              </button>
            </div>
          </form>
        ) : null}

        {activeTab === 'file' ? (
          <div className="source-file-grid">
            <form onSubmit={importText} className="source-form">
              <label>Playlist name</label>
              <input value={textName} onChange={(event) => setTextName(event.target.value)} type="text" />
              <label>M3U text</label>
              <textarea
                value={m3uText}
                onChange={(event) => setM3uText(event.target.value)}
                placeholder="#EXTM3U"
                spellCheck="false"
              />
              <button type="submit" className="tool-button" disabled={busy}>
                <UploadCloud size={17} />
                {busyMode === 'text' ? 'Parsing...' : 'Import Text'}
              </button>
            </form>

            <form className="source-form">
              <label>M3U file</label>
              <input
                className="file-input"
                type="file"
                accept=".m3u,.m3u8,.txt,audio/x-mpegurl,audio/mpegurl"
                onChange={importFile}
                disabled={busy}
              />
            </form>
          </div>
        ) : null}

        {activeTab === 'xtream' ? (
          <form onSubmit={importXtream} className="source-form">
            <div className="source-two-column">
              <div>
                <label>Provider name</label>
                <input value={xtream.name} onChange={(event) => updateXtreamField('name', event.target.value)} type="text" />
              </div>
              <div>
                <label>Server URL</label>
                <input
                  value={xtream.serverUrl}
                  onChange={(event) => updateXtreamField('serverUrl', event.target.value)}
                  placeholder="http://provider.example:8080"
                  type="text"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                  required
                />
              </div>
              <div>
                <label>Username</label>
                <input value={xtream.username} onChange={(event) => updateXtreamField('username', event.target.value)} type="text" required />
              </div>
              <div>
                <label>Password</label>
                <input value={xtream.password} onChange={(event) => updateXtreamField('password', event.target.value)} type="password" required />
              </div>
              <div>
                <label>Live format</label>
                <select value={xtream.streamFormat} onChange={(event) => updateXtreamField('streamFormat', event.target.value)}>
                  <option value="ts">TS</option>
                  <option value="m3u8">M3U8</option>
                </select>
              </div>
            </div>
            <div className="source-actions-row">
              <button type="button" className="ghost-button" onClick={testXtream} disabled={busy}>
                <Satellite size={17} />
                {busyMode === 'xtream-test' ? 'Testing...' : 'Test'}
              </button>
              <button type="submit" className="tool-button" disabled={busy}>
                <UploadCloud size={17} />
                {busyMode === 'xtream' ? 'Loading...' : 'Import Xtream'}
              </button>
            </div>
          </form>
        ) : null}
      </div>

      {status ? <p className="source-status">{status}</p> : null}

      <div className="playlist-manager">
        {playlists.length ? (
          playlists.map((playlist) => (
            <div className="playlist-manager-item" key={playlist.id}>
              <div>
                <strong>{playlist.name}</strong>
                <span>{getPlaylistTypeLabel(playlist)} · {playlist.itemCount || playlist.items?.length || 0} items</span>
                {playlist.sourceType === 'xtream' && getXtreamAccountSummary(playlist) ? (
                  <small>{getXtreamAccountSummary(playlist)}</small>
                ) : null}
                {formatSyncedAgo(playlist.updatedAt) ? (
                  <small className="playlist-synced-label">{formatSyncedAgo(playlist.updatedAt)}</small>
                ) : null}
              </div>
              <div className="playlist-actions">
                <button
                  type="button"
                  className="tool-button compact-action"
                  disabled={reloadingId === playlist.id || (!playlist.sourceUrl && playlist.sourceType !== 'xtream')}
                  onClick={() => reloadPlaylist(playlist)}
                >
                  <RefreshCw size={16} />
                  {reloadingId === playlist.id ? 'Reloading...' : 'Reload'}
                </button>
                <button type="button" className="danger-button compact-action" onClick={() => onRemovePlaylist(playlist.id)}>
                  <Trash2 size={16} />
                  Remove
                </button>
              </div>
            </div>
          ))
        ) : (
          <div className="playlist-empty">
            No playlists imported yet. Add an M3U URL, M3U file, or Xtream provider.
          </div>
        )}
      </div>
    </motion.section>
  );
}
