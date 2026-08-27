import { useCallback, useEffect, useRef, useState } from 'react';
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

function getNow() {
  return typeof globalThis.performance !== 'undefined' && typeof globalThis.performance.now === 'function'
    ? globalThis.performance.now()
    : Date.now();
}

export function useUserData() {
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
    loadUserData(handleProgress).then((cache) => {
      if (!cancelled) {
        setData(cache);
        // Parse is done, but the dashboard still groups the catalog in a worker;
        // reflect that as "indexing" until the app signals content is ready.
        setLoadProgress({ stage: 'indexing', loaded: 1, total: 1 });
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(progressFrame);
    };
  }, []);

  useEffect(() => {
    if (!window.nexora?.onDownloadProgress) return undefined;

    return window.nexora.onDownloadProgress((event = {}) => {
      const record = event.downloadRecord;
      if (!record?.id && !event.mediaId) return;

      if (event.status === 'cancelled') {
        setData((current) => {
          const existing = (current.downloads || []).find((download) => download.mediaId === event.mediaId);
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
          (record?.id && download.id === record.id) ||
          (event.mediaId && download.mediaId === event.mediaId)
        ));

        const nextRecord = {
          ...(existing || {}),
          ...(record || {}),
          id: record?.id || existing?.id || `download-${event.mediaId || Date.now()}`,
          mediaId: record?.mediaId || event.mediaId || existing?.mediaId || '',
          status: record?.status || (event.status === 'completed' ? 'downloaded' : event.status) || existing?.status || 'downloading',
          localFilePath: record?.localFilePath || event.filePath || existing?.localFilePath || '',
          fileSize: record?.fileSize || event.bytesDownloaded || existing?.fileSize || 0,
          percent: Number.isFinite(record?.percent)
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
  }, []);

  const persist = useCallback(async (updater) => {
    setData((current) => {
      const next = typeof updater === 'function' ? updater(current) : updater;
      saveUserData(next).catch(console.error);
      return next;
    });
  }, []);

  const persistFavorites = useCallback((favorites, startedAt, sequence) => {
    if (favoritePersistTimerRef.current) {
      window.clearTimeout(favoritePersistTimerRef.current);
    }

    favoritePersistTimerRef.current = window.setTimeout(() => {
      saveFavoritesData(favorites)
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
  }, []);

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
        const favorites = toggleFavorite(current.favorites, item);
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
      saveHistoryData(history).catch(console.error);
    }, 400);
  }, []);

  useEffect(() => () => {
    if (historyPersistTimerRef.current) {
      window.clearTimeout(historyPersistTimerRef.current);
    }
  }, []);

  const saveProgress = useCallback(
    (item, progressSeconds, durationSeconds) => {
      setData((current) => {
        const history = upsertHistory(current.history, item, progressSeconds, durationSeconds);
        scheduleHistoryPersist(history);
        return { ...current, history };
      });
    },
    [scheduleHistoryPersist],
  );

  const removeHistoryEntry = useCallback(
    (itemId) => {
      setData((current) => {
        const history = removeHistoryItem(current.history, itemId);
        scheduleHistoryPersist(history);
        return { ...current, history };
      });
    },
    [scheduleHistoryPersist],
  );

  const addDownloadRecord = useCallback(
    (record) => {
      persist((current) => ({
        ...current,
        downloads: upsertDownload(current.downloads, record),
      }));
    },
    [persist],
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
        const next = {
          ...current,
          playlists: [
            {
              id: playlist.id || `playlist-${Date.now()}`,
              updatedAt: new Date().toISOString(),
              autoUpdate: true,
              ...playlist,
            },
            ...current.playlists,
          ],
        };
        savePlaylistsData(next).catch(console.error);
        return next;
      });
    },
    [],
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
            savePlaylistsData(next).then(resolve, reject);
          }
          return next;
        });
      });
    },
    [],
  );

  const removePlaylist = useCallback(
    (playlistId) => {
      setData((current) => {
        const next = removePlaylistFromUserData(current, playlistId);
        savePlaylistsData(next).catch(console.error);
        return next;
      });
    },
    [],
  );

  const updateSettings = useCallback(
    (settings) => {
      // Settings changes (theme, display mode, etc.) must feel instant, so this
      // updates React state directly and persists via a dedicated lightweight
      // IPC path instead of `persist`, which would re-serialize every playlist
      // item on disk for a change that never touches playlists.
      setData((current) => ({
        ...current,
        settings: {
          ...current.settings,
          ...settings,
        },
      }));
      saveSettingsData(settings).catch(console.error);
    },
    [],
  );

  return {
    data,
    loading,
    loadProgress,
    favorites: data.favorites,
    history: data.history,
    downloads: data.downloads || [],
    playlists: data.playlists,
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
