import { beforeEach, expect, mock, test } from 'bun:test';
import { lyricsQuery, normalizeWebLyrics, providerMatches } from '../src/lib/lyricsSources';
import type { Track } from '../src/lib/types';

const song = {
  title: ' Test Song (Official Music Video) ',
  artists: [' TEST ', 'TEST'],
  duration: 202.09,
  id: 'one',
  source: 'yt',
} as Track;
const sheet = {
  cached: true,
  available: [{ id: 'bini', sync: 'syllable' }],
  primary: { source: 'BiniLyrics', isSynced: true, lines: [{ timestamp: 1000, text: 'Fixture' }] },
};
const api = {
  hasLocalLyrics: async () => true,
  getLyrics: async () => null,
  getWebLyrics: async (endpoint: string) => {
    if (endpoint) throw Error('Service unavailable');
    return sheet;
  },
};
mock.module('@/lib/api', () => ({ api }));
const { createLyricsStore } = await import('../src/store/lyrics');
beforeEach(() => {
  const settings = new Map([['vy-lyrics-origin', 'https://example.invalid']]);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => settings.get(key) ?? null,
      setItem: (key: string, value: string) => settings.set(key, value),
    },
  });
});
test('normalize recording metadata without changing the display or remix name', () => {
  expect(lyricsQuery(song)).toMatchObject({ title: 'Test Song', artists: ['TEST'], duration: 202 });
  expect(lyricsQuery({ ...song, title: 'Track (Acoustic)' }).title).toBe('Track (Acoustic)');
  expect(song.duration).toBe(202.09);
});
test('use exact source labels when older servers omit the provider id', () => {
  expect(normalizeWebLyrics(sheet, song).payload).toMatchObject({
    providerId: 'bini',
    lines: [{ text: 'Fixture', timeMs: 1000 }],
  });
  expect(providerMatches(sheet)).toEqual({ bini: 'word' });
});
test('fall back to the installed provider engine when a configured server fails', async () => {
  const store = createLyricsStore(() => song);
  await store.loadLyricsFor(song);
  expect(store.controls.lyrics()?.source).toBe('BiniLyrics');
  expect(store.controls.lyricsCached()).toBeTrue();
  expect(store.controls.lyricsUsingLocalFallback()).toBeTrue();
  expect(store.controls.lyricProviders().find((p) => p.id === 'bini')?.match).toBe('word');
});
test('do not attribute a result to the wrong provider or carry a miss to the next song', async () => {
  let current = song;
  const store = createLyricsStore(() => current);
  await store.loadLyricsFor(song);
  store.controls.chooseLyricsSource('lyricsplus');
  await store.loadLyricsFor(song);
  expect(store.controls.lyrics()).toBeNull();
  current = { ...song, id: 'two' };
  await store.loadLyricsFor(current);
  expect(store.controls.lyricsSource()).toBe('');
  expect(store.controls.lyrics()?.source).toBe('BiniLyrics');
});
