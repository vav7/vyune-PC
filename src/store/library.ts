import { createSignal } from 'solid-js';
import { api } from '@/lib/api';
import type { Track } from '@/lib/types';
import { uiStore } from './ui';

const [favorites, setFavorites] = createSignal<Track[]>([]);
const [history, setHistory] = createSignal<Track[]>([]);

async function load() {
  try {
    const [favs, hist] = await Promise.all([api.listFavorites(), api.listHistory(24)]);
    setFavorites(favs);
    setHistory(hist);
  } catch {
    // non-fatal during initial mount
  }
}

async function refreshHistory() {
  try {
    setHistory(await api.listHistory(24));
  } catch {
    // ignore
  }
}

function isFavorite(id: string): boolean {
  return favorites().some((t) => t.id === id);
}

async function toggleFavorite(track: Track) {
  try {
    const added = await api.toggleFavorite(track);
    if (added) {
      setFavorites([track, ...favorites().filter((t) => t.id !== track.id)]);
      uiStore.showToast(`Added "${track.title}" to Favorites`);
    } else {
      setFavorites(favorites().filter((t) => t.id !== track.id));
      uiStore.showToast(`Removed from Favorites`);
    }
  } catch (err) {
    uiStore.showToast(`Could not update Favorites: ${String(err)}`);
  }
}

export const libraryStore = {
  favorites,
  history,
  load,
  refreshHistory,
  isFavorite,
  toggleFavorite,
};
