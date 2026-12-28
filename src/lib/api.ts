import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  AlbumDetail,
  ArtistDetail,
  GenreCategory,
  HomeFeed,
  LyricsPayload,
  MediaCard,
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
  getArtistShelf: (id: string, params?: string | null) =>
    invoke<MediaCard[]>('get_artist_shelf', { id, params: params ?? null }),
  getArtistSocials: (id: string) => invoke<string[]>('get_artist_socials', { id }),
  getArtistMotion: (name: string, song?: string) =>
    invoke<{ motion?: string | null; preview?: string | null; logo?: string | null } | null>(
      'get_artist_motion',
      { name, song },
    ),
  getArtistDiscography: (id: string) =>
    invoke<{ albums: MediaCard[]; singles: MediaCard[]; partial: boolean }>(
      'get_artist_discography',
      {
        id,
      },
    ),
  getGenres: () => invoke<GenreCategory[]>('get_genres'),
  hasLocalLyrics: () => invoke<boolean>('has_local_lyrics'),
  getLyrics: (title: string, artist: string, duration: number, provider?: string) =>
    invoke<LyricsPayload | null>('get_lyrics', { title, artist, duration, provider }),
  getAlbumMotion: (track: Track) =>
    invoke<string | null>('get_album_motion', {
      title: track.title,
      artist: track.artists[0] ?? '',
      album: track.album ?? '',
    }),
  getWebLyrics: (origin: string, track: Track, provider?: string) =>
    invoke<unknown>('get_web_lyrics', {
      origin,
      title: track.title,
      artist: track.artists.join(', '),
      album: track.album ?? '',
      duration: track.duration,
      videoId: track.source === 'yt' ? track.id : undefined,
      provider,
    }),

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
