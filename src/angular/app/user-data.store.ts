import { Injectable, signal } from '@angular/core';
import {
  loadUserData,
  removeHistoryItem,
  saveUserData,
  toggleFavorite,
  upsertHistory,
} from '../../services/userDataService.js';

@Injectable({ providedIn: 'root' })
export class UserDataStore {
  readonly loading = signal(true);
  readonly data = signal<any>({
    favorites: [],
    history: [],
    playlists: [],
    settings: { theme: 'dark' },
  });

  async init() {
    const loadedData = await loadUserData();
    this.data.set({
      ...loadedData,
      settings: {
        ...(loadedData.settings || {}),
        theme: 'dark',
      },
    });
    this.loading.set(false);
  }

  persist(updater: any) {
    const current = this.data();
    const next = typeof updater === 'function' ? updater(current) : updater;
    this.data.set(next);
    void saveUserData(next);
  }

  toggleFavoriteItem(item: any) {
    this.persist((current: any) => ({
      ...current,
      favorites: toggleFavorite(current.favorites || [], item),
    }));
  }

  saveProgress(item: any, progressSeconds: number, durationSeconds: number) {
    this.persist((current: any) => ({
      ...current,
      history: upsertHistory(current.history || [], item, progressSeconds, durationSeconds),
    }));
  }

  removeHistoryEntry(itemId: string) {
    this.persist((current: any) => ({
      ...current,
      history: removeHistoryItem(current.history || [], itemId),
    }));
  }

  addPlaylist(playlist: any) {
    this.persist((current: any) => ({
      ...current,
      playlists: [
        {
          id: playlist.id || `playlist-${Date.now()}`,
          updatedAt: new Date().toISOString(),
          autoUpdate: true,
          ...playlist,
        },
        ...(current.playlists || []),
      ],
    }));
  }

  updatePlaylist(playlist: any) {
    this.persist((current: any) => ({
      ...current,
      playlists: (current.playlists || []).map((item: any) => (item.id === playlist.id ? playlist : item)),
    }));
  }

  removePlaylist(playlistId: string) {
    this.persist((current: any) => ({
      ...current,
      playlists: (current.playlists || []).filter((playlist: any) => playlist.id !== playlistId),
    }));
  }

  updateSettings(settings: any) {
    this.persist((current: any) => ({
      ...current,
      settings: {
        ...(current.settings || {}),
        ...settings,
      },
    }));
  }
}
