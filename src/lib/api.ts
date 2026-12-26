import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  AlbumDetail,
  ArtistDetail,
  GenreCategory,
  HomeFeed,
  LyricsPayload,
  PlaybackState,
  PlaylistDetail,
  RichSuggestions,
  SearchResults,
  Track,
} from './types';

export const api = {
  getHomeFeed: () => invoke<HomeFeed>('get_home_feed'),
  searchAll: (query: string) => invoke<SearchResults>('search_all', { query }),
  getSuggestions: (query: string) => invoke<RichSuggestions>('get_suggestions', { query }),
  getRadio: (videoId: string) => invoke<Track[]>('get_radio', { videoId }),
  getAlbum: (id: string, title?: string, subtitle?: string) =>
    invoke<AlbumDetail>('get_album', { id, title, subtitle }),
  getPlaylist: (id: string, source?: string) =>
    invoke<PlaylistDetail>('get_playlist', { id, source }),
  getArtist: (id: string, name?: string) => invoke<ArtistDetail>('get_artist', { id, name }),
  getGenres: () => invoke<GenreCategory[]>('get_genres'),
  getLyrics: (title: string, artist: string, duration: number) =>
    invoke<LyricsPayload | null>('get_lyrics', { title, artist, duration }),

  prefetchTrack: (track: Track) => invoke<void>('prefetch_track', { track }),
  playTrack: (track: Track) => invoke<void>('play_track', { track }),
  pause: () => invoke<void>('audio_pause'),
  resume: () => invoke<void>('audio_resume'),
  seek: (seconds: number) => invoke<void>('audio_seek', { seconds }),
  stop: () => invoke<void>('audio_stop'),
  setVolume: (volume: number) => invoke<void>('audio_set_volume', { volume }),
  getPlaybackState: () => invoke<PlaybackState>('audio_get_state'),

  listFavorites: () => invoke<Track[]>('list_favorites'),
  toggleFavorite: (track: Track) => invoke<boolean>('toggle_favorite', { track }),
  listHistory: (limit = 24) => invoke<Track[]>('list_history', { limit }),

  getCacheStats: () =>
    invoke<{ entries: number; dbBytes: number; streamEntries: number }>('get_cache_stats'),
  clearCache: () => invoke<number>('clear_cache'),
  clearHistory: () => invoke<number>('clear_history'),

  onPlaybackState: (cb: (state: PlaybackState) => void): Promise<UnlistenFn> =>
    listen<PlaybackState>('playback:state', (e) => cb(e.payload)),
};
