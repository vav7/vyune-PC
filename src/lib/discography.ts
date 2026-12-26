import type { MediaCard } from './types';
export function releaseYear(card: MediaCard): number {
  return Number(card.subtitle.match(/\b(?:19|20)\d{2}\b/g)?.at(-1) ?? 0);
}
// Identity, not title, so editions and deluxe releases remain distinct.
export function orderedReleases(items: readonly MediaCard[]): MediaCard[] {
  const seen = new Set<string>();
  return items
    .filter((card) => {
      if (card.kind !== 'album' || !card.id || seen.has(card.id)) return false;
      seen.add(card.id);
      return true;
    })
    .sort((a, b) => releaseYear(b) - releaseYear(a));
}
