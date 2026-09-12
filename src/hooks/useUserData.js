import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getFavoriteKey,
  loadUserData,
  removeDownloadItem,
  removeHistoryItem,
  removePlaylistFromUserData,
  saveFavoritesData,
  saveHistoryData,
  savePlaylistsData,
  saveSettingsData,
  saveUserData,
  toggleFavorite,
  upsertDownload,
  upsertHistory,
} from '../services/userDataService.js';
import { getProfileSettings, migrateProfiles, PROFILE_SETTING_KEYS, removeProfileData, scopeCollection, withProfile } from '../services/profileService.js';

function getNow() {
  return typeof globalThis.performance !== 'undefined' && typeof globalThis.performance.now === 'function'
    ? globalThis.performance.now()
    : Date.now();
}

export function useUserData(ownerId = '') {
  const downloadGenerationRef = useRef(new Map());
  const [data, setData] = useState({
    favorites: [],
    history: [],
    downloads: [],
    playlists: [],
    settings: { theme: 'dark', displayMode: 'desktop', playbackEngine: 'auto', playbackEngineUserSelected: false },
  });
  const [loading, setLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState({ stage: 'fetching', loaded: 0, total: 0 });
  const favoritePersistTimerRef = useRef(0);
  const favoritePersistSequenceRef = useRef(0);
  const historyPersistTimerRef = useRef(0);
  const activeProfileId = data.settings?.activeProfileId || 'default';
  const scopedFavorites = useMemo(() => scopeCollection(data.favorites, activeProfileId), [data.favorites, activeProfileId]);
  const scopedHistory = useMemo(() => scopeCollection(data.history, activeProfileId), [data.history, activeProfileId]);
  const scopedDownloads = useMemo(
    () => (data.downloads || []).filter((download) => (download.profileId || 'default') === activeProfileId),
    [data.downloads, activeProfileId],
  );
  const scopedPlaylists = useMemo(
    () => (data.playlists || []).filter((playlist) => (playlist.profileId || 'default') === activeProfileId),
    [data.playlists, activeProfileId],
  );

  useEffect(() => {
    let cancelled = false;
    let progressFrame = 0;
    let latestProgress = null;
    // Coalesce the high-frequency chunk callbacks to one state write per frame
    // so the loading screen's progress bar can't itself add render pressure
    // during the catalog parse.
    const handleProgress = (progress) => {
      latestProgress = progress;
      if (progressFrame) return;
      progressFrame = window.requestAnimationFrame(() => {
        progressFrame = 0;
        if (!cancelled && latestProgress) setLoadProgress(latestProgress);
      });
    };
    setLoading(true);
    setData({ favorites: [], history: [], downloads: [], playlists: [], settings: { theme: 'dark', displayMode: 'desktop', playbackEngine: 'auto', playbackEngineUserSelected: false } });
    loadUserData(handleProgress, ownerId).then((cache) => {
      if (!cancelled) {
        const migrated = migrateProfiles(cache);
        const activeProfileId = migrated.activeProfileId || 'default';
        // A renderer restart cannot have an in-memory transfer still running.
        // Treat persisted active records as resumable so the UI never presents
        // an orphaned “Downloading 0%” job indefinitely after relaunch.
        const recoveredDownloads = (migrated.downloads || []).map((download) => {
          const status = String(download?.status || '').toLowerCase();
          return ['downloading', 'resuming', 'pausing'].includes(status)
            ? { ...download, status: 'paused', speedBytesPerSecond: 0, downloadSpeedBytesPerSecond: 0, etaSeconds: null, transferState: 'paused' }
            : download;
        });
        const taggedPlaylists = (migrated.playlists || []).map((playlist) => ({ ...playlist, profileId: playlist.profileId || 'default' }));
        const taggedFavorites = (migrated.favorites || []).map((item) => withProfile(item, item.profileId || 'default'));
        const taggedHistory = (migrated.history || []).map((item) => withProfile(item, item.profileId || 'default'));
        setData({ ...migrated, downloads: recoveredDownloads, playlists: taggedPlaylists, favorites: taggedFavorites, history: taggedHistory, settings: getProfileSettings({ ...migrated.settings, activeProfileId }, activeProfileId) });
        // Hydration is the critical startup boundary. Section grouping and
        // category enrichment may continue independently and must never keep
        // the whole app behind the blocking loader.
        setLoadProgress({ stage: 'ready', loaded: 1, total: 1 });
        console.info('CATEGORY_INDEX_SETTLED', { reason: 'catalog-usable' });
        setLoading(false);
      }
    }).catch((error) => {
      // A corrupt/unavailable local cache must not leave the authenticated
      // shell behind the indexing splash forever. Recover with an empty
      // account-scoped dataset so Home can render and the user can retry the
      // source operation from Settings.
      console.error('Nexora user-data hydration failed; continuing with an empty cache:', error);
      if (cancelled) return;
      setData({
        favorites: [],
        history: [],
        downloads: [],
        playlists: [],
        settings: { theme: 'dark', displayMode: 'desktop', playbackEngine: 'auto', playbackEngineUserSelected: false },
      });
      setLoadProgress({ stage: 'ready', loaded: 0, total: 0 });
      setLoading(false);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(progressFrame);
    };
  }, [ownerId]);

  useEffect(() => {
    if (!window.nexora?.onDownloadProgress) return undefined;

    return window.nexora.onDownloadProgress((event = {}) => {
      if (event.ownerId && event.ownerId !== ownerId) return;
      const record = event.downloadRecord;
      if (!record?.id && !event.mediaId) return;
      const eventAccountId = record?.accountId || event.accountId || event.ownerId || '';
      const eventProfileId = record?.profileId || event.profileId || '';
      if (!eventAccountId || eventAccountId !== ownerId || !eventProfileId || eventProfileId !== activeProfileId) return;
      const identity = record?.id || event.mediaId;
      const incomingGeneration = Number(event.generation);
      if (Number.isFinite(incomingGeneration)) {
        const previousGeneration = downloadGenerationRef.current.get(identity);
        if (Number.isFinite(previousGeneration) && incomingGeneration < previousGeneration) return;
        downloadGenerationRef.current.set(identity, incomingGeneration);
      }

      if (event.status === 'cancelled') {
        setData((current) => {
          const existing = (current.downloads || []).find((download) => (
            download.mediaId === event.mediaId
            && download.profileId === eventProfileId
          ));
          if (!existing) return current;
          return {
            ...current,
            downloads: removeDownloadItem(current.downloads, existing.id),
          };
        });
        return;
      }

      setData((current) => {
        const existing = (current.downloads || []).find((download) => (
          (record?.id && download.id === record.id && download.profileId === eventProfileId) ||
          (event.mediaId && download.mediaId === event.mediaId && download.profileId === eventProfileId
            && (!event.sourceId || !download.sourceId || download.sourceId === event.sourceId))
        ));

        const nextStatus = record?.status || (event.status === 'completed' ? 'downloaded' : event.status) || existing?.status || 'downloading';
        const terminalOrPaused = ['paused', 'downloaded', 'completed', 'failed', 'cancelled'].includes(String(nextStatus).toLowerCase());
        const hasRecordSpeed = record && Object.prototype.hasOwnProperty.call(record, 'speedBytesPerSecond');
        const hasEventSpeed = Object.prototype.hasOwnProperty.call(event, 'speedBytesPerSecond');
        const hasRecordEta = record && Object.prototype.hasOwnProperty.call(record, 'etaSeconds');
        const hasEventEta = Object.prototype.hasOwnProperty.call(event, 'etaSeconds');
        const nextRecord = {
          ...(existing || {}),
          ...(record || {}),
          id: record?.id || existing?.id || `download-${event.mediaId || Date.now()}`,
          mediaId: record?.mediaId || event.mediaId || existing?.mediaId || '',
          accountId: record?.accountId || event.accountId || event.ownerId || existing?.accountId || ownerId,
          profileId: record?.profileId || event.profileId || existing?.profileId || '',
          sourceId: record?.sourceId || event.sourceId || existing?.sourceId || '',
          status: nextStatus,
          storagePath: record?.storagePath || existing?.storagePath || '',
          fileSize: record?.fileSize || event.bytesDownloaded || existing?.fileSize || 0,
          bytesDownloaded: Number.isFinite(record?.bytesDownloaded)
            ? record.bytesDownloaded
            : Number.isFinite(event.bytesDownloaded)
              ? event.bytesDownloaded
              : existing?.bytesDownloaded || 0,
          totalBytes: Number.isFinite(record?.totalBytes)
            ? record.totalBytes
            : Number.isFinite(event.totalBytes)
              ? event.totalBytes
              : existing?.totalBytes || 0,
          error: record?.error || event.error || (event.status === 'failed' ? existing?.error || 'Download failed.' : existing?.error || ''),
          speedBytesPerSecond: terminalOrPaused ? 0 : hasRecordSpeed
            ? (Number.isFinite(record.speedBytesPerSecond) ? record.speedBytesPerSecond : 0)
            : hasEventSpeed
              ? (Number.isFinite(event.speedBytesPerSecond) ? event.speedBytesPerSecond : 0)
              : existing?.speedBytesPerSecond || 0,
          downloadSpeedBytesPerSecond: terminalOrPaused ? 0 : record && Object.prototype.hasOwnProperty.call(record, 'downloadSpeedBytesPerSecond')
            ? (Number.isFinite(record.downloadSpeedBytesPerSecond) ? record.downloadSpeedBytesPerSecond : 0)
            : Object.prototype.hasOwnProperty.call(event, 'downloadSpeedBytesPerSecond')
              ? (Number.isFinite(event.downloadSpeedBytesPerSecond) ? event.downloadSpeedBytesPerSecond : 0)
              : existing?.downloadSpeedBytesPerSecond || 0,
          etaSeconds: terminalOrPaused ? null : hasRecordEta
            ? (Number.isFinite(record.etaSeconds) ? record.etaSeconds : null)
            : hasEventEta
              ? (Number.isFinite(event.etaSeconds) ? event.etaSeconds : null)
              : existing?.etaSeconds || null,
          percent: record && Object.prototype.hasOwnProperty.call(record, 'percent') && record.percent == null
            ? null
            : Number.isFinite(record?.percent)
            ? record.percent
            : Number.isFinite(event.percent)
              ? event.percent
              : existing?.percent || 0,
          downloadedAt: record?.downloadedAt || existing?.downloadedAt || new Date().toISOString(),
        };

        return {
          ...current,
          downloads: upsertDownload(current.downloads, nextRecord),
        };
      });
    });
  }, [ownerId, activeProfileId]);

  const persist = useCallback(async (updater) => {
    setData((current) => {
      const next = typeof updater === 'function' ? updater(current) : updater;
      saveUserData(next, ownerId).catch(console.error);
      return next;
    });
  }, [ownerId]);

  const persistFavorites = useCallback((favorites, startedAt, sequence) => {
    if (favoritePersistTimerRef.current) {
      window.clearTimeout(favoritePersistTimerRef.current);
    }

    favoritePersistTimerRef.current = window.setTimeout(() => {
      saveFavoritesData(favorites, ownerId)
        .then(() => {
          const elapsedMs = Math.round(getNow() - startedAt);
          console.info('FAVORITE_PERSISTED', {
            count: favorites.length,
            elapsedMs,
            sequence,
          });
          console.info('FAVORITE_TOGGLE_DONE', {
            count: favorites.length,
            elapsedMs,
            sequence,
          });
        })
        .catch((error) => {
          console.error('FAVORITE_PERSIST_FAILED', error);
        });
    }, 120);
  }, [ownerId]);

  useEffect(() => () => {
    if (favoritePersistTimerRef.current) {
      window.clearTimeout(favoritePersistTimerRef.current);
    }
  }, []);

  const toggleFavoriteItem = useCallback(
    (item) => {
      const startedAt = getNow();
      const favoriteKey = getFavoriteKey(item);
      const sequence = favoritePersistSequenceRef.current + 1;
      favoritePersistSequenceRef.current = sequence;

      console.info('FAVORITE_TOGGLE_START', {
        favoriteKey,
        itemType: item?.type || 'item',
        sequence,
      });

      setData((current) => {
        const profileId = current.settings?.activeProfileId || 'default';
        const scoped = scopeCollection(current.favorites, profileId);
        const nextScoped = toggleFavorite(scoped, withProfile(item, profileId)).map((entry) => withProfile(entry, profileId));
        const favorites = [...nextScoped, ...(current.favorites || []).filter((entry) => (entry.profileId || 'default') !== profileId)];
        console.info('FAVORITE_STATE_UPDATED', {
          count: favorites.length,
          elapsedMs: Math.round(getNow() - startedAt),
          favoriteKey,
          sequence,
        });
        persistFavorites(favorites, startedAt, sequence);
        return {
          ...current,
          favorites,
        };
      });
    },
    [persistFavorites],
  );

  // Persist only the small history array via the dedicated lightweight channel,
  // debounced and scheduled off the React commit. Using `persist`/`saveUserData`
  // here re-serialized the entire 200k-item catalog on the renderer thread —
  // measured at ~4-5s per call — which froze the UI on every 5s progress
  // autosave (playback lag) and every Continue Watching removal (dismiss lag).
  const scheduleHistoryPersist = useCallback((history) => {
    if (historyPersistTimerRef.current) {
      window.clearTimeout(historyPersistTimerRef.current);
    }
    historyPersistTimerRef.current = window.setTimeout(() => {
      saveHistoryData(history, ownerId).catch(console.error);
    }, 400);
  }, [ownerId]);

  useEffect(() => () => {
    if (historyPersistTimerRef.current) {
      window.clearTimeout(historyPersistTimerRef.current);
    }
  }, []);

  const saveProgress = useCallback(
    (item, progressSeconds, durationSeconds) => {
      setData((current) => {
        const profileId = current.settings?.activeProfileId || 'default';
        const scoped = scopeCollection(current.history, profileId);
        const nextScoped = upsertHistory(scoped, withProfile(item, profileId), progressSeconds, durationSeconds).map((entry) => withProfile(entry, profileId));
        const history = [...nextScoped, ...(current.history || []).filter((entry) => (entry.profileId || 'default') !== profileId)];
        scheduleHistoryPersist(history);
        return { ...current, history };
      });
    },
    [scheduleHistoryPersist],
  );

  const removeHistoryEntry = useCallback(
    (itemId) => {
      setData((current) => {
        const profileId = current.settings?.activeProfileId || 'default';
        const history = [...removeHistoryItem(scopeCollection(current.history, profileId), itemId), ...(current.history || []).filter((entry) => (entry.profileId || 'default') !== profileId)];
        scheduleHistoryPersist(history);
        return { ...current, history };
      });
    },
    [scheduleHistoryPersist],
  );

  const addDownloadRecord = useCallback(
    (record) => {
      const profileId = record?.profileId || data.settings?.activeProfileId || 'default';
      persist((current) => ({
        ...current,
        downloads: upsertDownload(current.downloads, { ...record, accountId: ownerId, ownerId, profileId }),
      }));
    },
    [data.settings?.activeProfileId, ownerId, persist],
  );

  const removeDownloadRecord = useCallback(
    (downloadId) => {
      persist((current) => ({
        ...current,
        downloads: removeDownloadItem(current.downloads, downloadId),
      }));
    },
    [persist],
  );

  const addPlaylist = useCallback(
    (playlist) => {
      setData((current) => {
        const profileId = current.settings?.activeProfileId || 'default';
        const next = {
          ...current,
          playlists: [
            {
              id: playlist.id || `playlist-${Date.now()}`,
              profileId,
              updatedAt: new Date().toISOString(),
              autoUpdate: true,
              ...playlist,
            },
            ...current.playlists,
          ],
        };
        savePlaylistsData(next, ownerId).catch(console.error);
        return next;
      });
    },
    [ownerId],
  );

  const updatePlaylist = useCallback(
    (playlist) => {
      let persistenceStarted = false;
      return new Promise((resolve, reject) => {
        setData((current) => {
          const next = {
            ...current,
            playlists: current.playlists.map((currentPlaylist) => (currentPlaylist.id === playlist.id ? playlist : currentPlaylist)),
          };
          if (!persistenceStarted) {
            persistenceStarted = true;
            savePlaylistsData(next, ownerId).then(resolve, reject);
          }
          return next;
        });
      });
    },
    [ownerId],
  );

  const removePlaylist = useCallback(
    (playlistId) => {
      setData((current) => {
        const next = removePlaylistFromUserData(current, playlistId);
        savePlaylistsData(next, ownerId).catch(console.error);
        return next;
      });
    },
    [ownerId],
  );

  const updateSettings = useCallback(
    (settings) => {
      const requestedProfileId = settings?.activeProfileId;
      if (requestedProfileId && typeof window !== 'undefined') window.dispatchEvent(new window.CustomEvent('nexora-profile-switch', { detail: { profileId: requestedProfileId } }));
      // Settings changes (theme, display mode, etc.) must feel instant, so this
      // updates React state directly and persists via a dedicated lightweight
      // IPC path instead of `persist`, which would re-serialize every playlist
      // item on disk for a change that never touches playlists.
      setData((current) => {
        const currentProfileId = current.settings?.activeProfileId || 'default';
        const nextProfileId = requestedProfileId || currentProfileId;
        let nextSettings = { ...current.settings, ...settings, activeProfileId: nextProfileId };
        const profilePreferences = { ...(current.settings?.profilePreferences || {}) };
        const preferencePatch = Object.fromEntries(PROFILE_SETTING_KEYS.filter((key) => Object.hasOwn(settings || {}, key)).map((key) => [key, settings[key]]));
        if (Object.keys(preferencePatch).length) profilePreferences[currentProfileId] = { ...(profilePreferences[currentProfileId] || {}), ...preferencePatch };
        nextSettings = { ...nextSettings, profilePreferences };
        if (Array.isArray(settings?.profiles)) {
          const existingIds = new Set((current.settings?.profiles || []).map((profile) => profile.profileId));
          const nextIds = new Set(settings.profiles.map((profile) => profile.profileId));
          const removedIds = [...existingIds].filter((id) => id !== 'default' && !nextIds.has(id));
          let nextData = { ...current, settings: nextSettings };
          for (const removedId of removedIds) nextData = removeProfileData({ ...nextData, ...nextSettings }, removedId);
          if (!nextIds.has(nextProfileId)) nextSettings = { ...nextSettings, activeProfileId: 'default' };
          nextData.settings = getProfileSettings(nextSettings, nextSettings.activeProfileId);
          if (removedIds.length) {
            saveFavoritesData(nextData.favorites, ownerId).catch(console.error);
            saveHistoryData(nextData.history, ownerId).catch(console.error);
          }
          saveSettingsData(nextData.settings, ownerId).catch(console.error);
          return nextData;
        }
        return { ...current, settings: getProfileSettings(nextSettings, nextProfileId) };
      });
      if (!Array.isArray(settings?.profiles)) saveSettingsData(settings, ownerId).catch(console.error);
    },
    [ownerId],
  );

  return {
    ownerId,
    data,
    loading,
    loadProgress,
    favorites: scopedFavorites,
    history: scopedHistory,
    downloads: scopedDownloads,
    playlists: scopedPlaylists,
    settings: data.settings,
    toggleFavoriteItem,
    saveProgress,
    removeHistoryEntry,
    addDownloadRecord,
    removeDownloadRecord,
    addPlaylist,
    updatePlaylist,
    removePlaylist,
    updateSettings,
  };
}
