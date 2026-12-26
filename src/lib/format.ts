export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function formatRemaining(position: number, duration: number): string {
  if (!Number.isFinite(duration) || duration <= 0) return '-0:00';
  const left = Math.max(0, duration - position);
  return `-${formatTime(left)}`;
}

export function joinArtists(artists: string[] | undefined): string {
  if (!artists?.length) return 'Unknown Artist';
  return artists.filter(Boolean).join(', ');
}
