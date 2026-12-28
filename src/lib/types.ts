export interface Track {
  id: string;
  source: string;
  title: string;
  artists: string[];
  artistIds?: string[];
  album?: string | null;
  albumId?: string | null;
  duration: number;
  thumb?: string | null;
  explicit: boolean;
  year?: number | null;
  playCount: number;
  streamUrl?: string | null;
  bitrateKbps?: number | null;
  isVideo: boolean;
}

export interface MediaCard {
  kind: 'album' | 'playlist' | 'artist' | string;
  id: string;
  title: string;
  subtitle: string;
  thumb?: string | null;
  source: string;
}

export interface Shelf {
  title: string;
  detail?: string | null;
  items: MediaCard[];
}

export interface HomeFeed {
  globalTracks: Track[];
  newReleases: MediaCard[];
  shelves: Shelf[];
}

export interface SearchResults {
  tracks: Track[];
  albums: MediaCard[];
  playlists: MediaCard[];
  artists: MediaCard[];
}

export interface AlbumDetail {
  id: string;
  source: string;
  title: string;
  subtitle: string;
  artist: string;
  artistId?: string | null;
  year?: number | null;
  thumb?: string | null;
  tracks: Track[];
}

export interface PlaylistDetail {
  id: string;
  source: string;
  title: string;
  subtitle: string;
  thumb?: string | null;
  tracks: Track[];
}

export interface ArtistShelf {
  title: string;
  items: MediaCard[];
  browseId?: string | null;
  params?: string | null;
}

export interface ArtistDetail {
  id: string;
  source: string;
  name: string;
  banner?: string | null;
  logo?: string | null;
  thumb?: string | null;
  followers?: string | null;
  description?: string | null;
  topTracks: Track[];
  albums: MediaCard[];
  singles?: MediaCard[];
  relatedArtists?: MediaCard[];
  shelves?: ArtistShelf[];
}

export interface LyricLine {
  timeMs: number;
  text: string;
  endMs?: number;
  words?: { text: string; timeMs: number; endMs: number }[];
}

export interface LyricsPayload {
  source: string;
  providerId?: string;
  synced: boolean;
  lines: LyricLine[];
  plain?: string | null;
  ttml?: string | null;
}

export interface PlaybackState {
  trackId?: string | null;
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error' | string;
  positionSec: number;
  durationSec: number;
  volume: number;
  error?: string | null;
}

export interface GenreCategory {
  id: string;
  title: string;
  query: string;
  color: string;
}

export interface RichSuggestions {
  queries: string[];
  tracks: Track[];
  cards: MediaCard[];
}
