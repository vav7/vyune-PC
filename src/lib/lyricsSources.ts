import type { LyricLine, LyricsPayload, Track } from './types';
import { readTtml } from './timedLyrics';
export const WEB_PROVIDERS = [
  ['lyricsplus', 'LyricsPlus'],
  ['lrc.red', 'lrc.red'],
  ['betterlyrics-ttml', 'Better Lyrics'],
  ['betterlyrics-qq', 'Better Lyrics QQ'],
  ['betterlyrics-kugou', 'Better Lyrics KuGou'],
  ['musixmatch', 'Musixmatch'],
  ['lrcmux', 'LRCMux'],
  ['soda', 'Soda / Luna'],
  ['petitlyrics', 'PetitLyrics'],
  ['megalobiz', 'Megalobiz'],
  ['qq', 'QQ Music'],
  ['lrclib', 'LRCLIB'],
  ['unison', 'Unison'],
  ['amll', 'AMLL'],
  ['bini', 'BiniLyrics'],
  ['netease', 'NetEase'],
  ['kugou', 'KuGou'],
  ['yt', 'YouTube Music'],
] as const;
export type LyricMatch = 'word' | 'line' | 'plain';
export type ProviderChoice = { id: string; label: string; configured: boolean };
export const nativeProvider = (id: string) => id === 'lrclib' || id === 'netease';
export function validatedLyricsOrigin(raw: string): string | null {
  if (!raw.trim()) return '';
  try {
    const u = new URL(raw.trim());
    if (u.username || u.password || u.search || u.hash || !['', '/', '/api/lyrics'].includes(u.pathname))
      return null;
    if (
      u.protocol !== 'https:' &&
      !(u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))
    )
      return null;
    return u.origin;
  } catch {
    return null;
  }
}
export function preferLyrics(next: LyricsPayload, current: LyricsPayload | null) {
  if (!current) return true;
  // A fragment can have word timestamps while covering only a single phrase.
  if (next.synced && current.synced) {
    if (next.lines.length <= 2 && current.lines.length >= 8) return false;
    if (current.lines.length <= 2 && next.lines.length >= 8) return true;
  }
  return lyricQuality(next) > lyricQuality(current);
}

export function lyricQuality(p: LyricsPayload | null): number {
  if (!p) return 0;
  if (p.synced && p.lines.some((line) => line.words && line.words.length > 1)) return 4;
  if (p.ttml && p.synced) return 3;
  return p.synced ? 2 : 1;
}
type WireToken = { text?: unknown; timestamp?: unknown; endtime?: unknown };
type WireLine = {
  text?: WireToken[] | string;
  timestamp?: unknown;
  endtime?: unknown;
  section?: boolean;
  background?: boolean;
};
type WireResult = {
  primary?: {
    source?: unknown;
    providerId?: unknown;
    isSynced?: boolean;
    isWordSynced?: boolean;
    estimated?: boolean;
    lines?: WireLine[];
  };
  ttml?: unknown;
  providers?: ProviderChoice[];
  available?: { id: string; sync: string }[];
};
export function lyricsQuery(track: Track): Track {
  const clean = (value: string) => value.trim().replace(/\s+/g, ' ');
  const title = clean(track.title)
    .replace(
      /\s*[(\[](?:official\s+)?(?:music\s+video|video|lyric(?:s)?(?:\s+video)?|audio|visualizer|hd|4k)[)\]]/gi,
      '',
    )
    .trim();
  return {
    ...track,
    title: title || track.title,
    artists: [...new Set(track.artists.map(clean).filter(Boolean))],
    duration: Number.isFinite(track.duration) ? Math.max(0, Math.round(track.duration)) : 0,
  };
}

export function providerMatches(raw: unknown): Record<string, LyricMatch> {
  const value = raw as WireResult | null;
  const matches: Record<string, LyricMatch> = {};
  for (const entry of Array.isArray(value?.available) ? value.available : []) {
    if (
      entry &&
      typeof entry.id === 'string' &&
      ['syllable', 'word', 'line', 'plain'].includes(entry.sync)
    ) {
      matches[entry.id] = entry.sync === 'line' || entry.sync === 'plain' ? entry.sync : 'word';
    }
  }
  return matches;
}

export function normalizeWebLyrics(
  raw: unknown,
  track: Track,
): { payload: LyricsPayload | null; providers: ProviderChoice[] } {
  const value = raw as WireResult | null;
  const providers = Array.isArray(value?.providers)
    ? value.providers
        .filter(
          (x) =>
            x &&
            typeof x.id === 'string' &&
            typeof x.label === 'string' &&
            typeof x.configured === 'boolean',
        )
        .slice(0, 64)
    : [];
  const p = value?.primary;
  if (!p || !Array.isArray(p.lines) || typeof p.source !== 'string') return { payload: null, providers };
  const source = p.source.trim();
  const sameSource = (label: string) => label.toLowerCase() === source.toLowerCase();
  const providerId =
    typeof p.providerId === 'string'
      ? p.providerId
      : (providers.find((entry) => sameSource(entry.label))?.id ??
        WEB_PROVIDERS.find(([id, label]) => sameSource(id) || sameSource(label))?.[0]);
  const getText = (l: WireLine) =>
    typeof l.text === 'string'
      ? l.text
      : Array.isArray(l.text)
        ? l.text.map((t) => (typeof t?.text === 'string' ? t.text : '')).join('')
        : '';
  if (p.isSynced && !p.estimated) {
    const accepted = typeof value?.ttml === 'string' ? readTtml(value.ttml) : null;
    if (accepted && (accepted.lines.length > 2 || p.lines.length < 8))
      return { payload: { ...accepted, source, providerId }, providers };
    const lines = p.lines
      .filter(
        (l) =>
          l &&
          !l.section &&
          !l.background &&
          typeof l.timestamp === 'number' &&
          Number.isFinite(l.timestamp) &&
          l.timestamp >= 0 &&
          (!track.duration || l.timestamp < track.duration * 1000 + 3000),
      )
      .map((l) => {
        const timeMs = l.timestamp as number;
        const endMs =
          typeof l.endtime === 'number' && Number.isFinite(l.endtime) && l.endtime > timeMs
            ? l.endtime
            : undefined;
        const words: NonNullable<LyricLine['words']> = [];
        let valid = p.isWordSynced === true && !!endMs && Array.isArray(l.text);
        for (const t of Array.isArray(l.text) ? l.text : []) {
          if (
            typeof t?.text !== 'string' ||
            typeof t.timestamp !== 'number' ||
            typeof t.endtime !== 'number' ||
            !Number.isFinite(t.timestamp) ||
            !Number.isFinite(t.endtime) ||
            t.timestamp < (words.at(-1)?.endMs ?? timeMs) ||
            t.endtime <= t.timestamp ||
            t.endtime > (endMs ?? 0)
          ) {
            valid = false;
            break;
          }
          words.push({ text: t.text, timeMs: t.timestamp, endMs: t.endtime });
        }
        return { timeMs, text: getText(l), endMs, words: valid && words.length > 1 ? words : undefined };
      })
      .filter((l) => l.text.trim())
      .sort((a, b) => a.timeMs - b.timeMs);
    if (lines.length) return { payload: { source, providerId, synced: true, lines }, providers };
  }
  const plain = p.lines
    .filter((l) => l && !l.background)
    .map(getText)
    .filter(Boolean)
    .join('\n');
  return { payload: plain ? { source, providerId, synced: false, lines: [], plain } : null, providers };
}
