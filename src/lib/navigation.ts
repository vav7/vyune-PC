import type { Track } from './types';
export function artistPath(name: string, id?: string) {
  return '/artist/' + encodeURIComponent(id || 'search') + '?' + new URLSearchParams({ name });
}
export function albumPath(track: Track) {
  if (!track.albumId && !track.album) return null;
  return (
    '/album/' +
    encodeURIComponent(track.albumId || 'search') +
    '?' +
    new URLSearchParams({ title: track.album || track.title, subtitle: track.artists.join(', ') })
  );
}
export function trackPath(track: Track) {
  return (
    albumPath(track) || (track.artists[0] ? artistPath(track.artists[0], track.artistIds?.[0]) : null)
  );
}
