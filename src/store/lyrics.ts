import { createSignal, type Accessor } from 'solid-js';
import { api } from '@/lib/api';
import type { LyricsPayload, Track } from '@/lib/types';
import {
  WEB_PROVIDERS,
  lyricsQuery,
  providerMatches,
  type LyricMatch,
  nativeProvider,
  normalizeWebLyrics,
  preferLyrics,
  validatedLyricsOrigin,
  type ProviderChoice,
} from '@/lib/lyricsSources';

export function createLyricsStore(current: Accessor<Track | null>) {
  const [providerLyrics, setLyrics] = createSignal<LyricsPayload | null>(null);
  const [providerLoading, setLyricsLoading] = createSignal<boolean>(false);

  let lyricsRequestId = 0;
  const [localLyrics, setLocalLyrics] = createSignal<{ trackId: string; payload: LyricsPayload } | null>(
    null,
  );
  const localActive = () =>
    localLyrics()?.trackId === current()?.id ? localLyrics()?.payload : undefined;
  const lyrics = () => localActive() ?? providerLyrics();
  const lyricsLoading = () => !localActive() && providerLoading();
  function useLocalLyrics(trackId: string, payload: LyricsPayload) {
    if (current()?.id === trackId) setLocalLyrics({ trackId, payload });
  }
  function clearLocalLyrics() {
    setLocalLyrics(null);
  }

  const [lyricsOrigin, setLyricsOriginSignal] = createSignal(
    validatedLyricsOrigin(localStorage.getItem('vy-lyrics-origin') || '') || '',
  );
  const [localEngine, setLocalEngine] = createSignal(false);
  const detection = api
    .hasLocalLyrics()
    .then((found) => setLocalEngine(!!found))
    .catch(() => false);
  const [useEngine, setUseEngine] = createSignal(localStorage.getItem('vy-use-engine') !== 'false');
  const extendedLyrics = () => !!lyricsOrigin() || (localEngine() && useEngine());
  function enableLocalEngine(enabled: boolean) {
    setUseEngine(enabled);
    localStorage.setItem('vy-use-engine', String(enabled));
    setLyricsOrigin(lyricsOrigin());
  }
  const [lyricsSource, setLyricsSourceSignal] = createSignal('');
  const [lyricsServiceStatus, setLyricsServiceStatus] = createSignal<
    'native' | 'checking' | 'connected' | 'unavailable'
  >(lyricsOrigin() ? 'checking' : 'native');
  const [serverProviders, setServerProviders] = createSignal<ProviderChoice[]>([]);
  const [lyricsCached, setLyricsCached] = createSignal(false);
  const [lyricsUsingLocalFallback, setLyricsUsingLocalFallback] = createSignal(false);
  const [matches, setMatches] = createSignal<Record<string, LyricMatch>>({});
  let lastTrack = '';
  const lyricProviders = () => {
    const registry = new Map<string, ProviderChoice>(
      WEB_PROVIDERS.map(([id, label]) => [id, { id, label, configured: id !== 'musixmatch' }]),
    );
    for (const item of serverProviders()) registry.set(item.id, item);
    return [...registry.values()].map(({ id, label, configured }) => ({
      id,
      label,
      configured: nativeProvider(id) || (extendedLyrics() && configured),
      match: matches()[id],
    }));
  };
  function setLyricsOrigin(raw: string) {
    const valid = validatedLyricsOrigin(raw);
    if (valid === null) return false;
    setLyricsOriginSignal(valid);
    localStorage.setItem('vy-lyrics-origin', valid);
    setServerProviders([]);
    setMatches({});
    setLyricsServiceStatus(valid ? 'checking' : 'native');
    setLyricsSourceSignal('');
    const t = current();
    if (t) void loadLyricsFor(t);
    return true;
  }
  function chooseLyricsSource(id: string) {
    if (id && !lyricProviders().some((p) => p.id === id && p.configured)) return;
    clearLocalLyrics();
    setLyricsSourceSignal(id);
    const track = current();
    if (track) void loadLyricsFor(track);
  }
  async function loadLyricsFor(input: Track) {
    if (input.source === "local") return;
    const reqId = ++lyricsRequestId;
    const track = lyricsQuery(input);
    const key = JSON.stringify([track.source, track.id]);
    if (key !== lastTrack) {
      lastTrack = key;
      setMatches({});
      // A manually selected source can have no match on the next track.
      setLyricsSourceSignal('');
    }
    setLyricsCached(false);
    setLyricsUsingLocalFallback(false);
    setLyrics(null);
    setLyricsLoading(true);
    const origin = lyricsOrigin(),
      source = lyricsSource();
    const currentRequest = () => reqId === lyricsRequestId && current()?.id === track.id;
    const accept = (next: LyricsPayload | null, cached = false) => {
      if (!currentRequest() || !next) return;
      const id = next.providerId || next.source.toLowerCase();
      const tier: LyricMatch = !next.synced
        ? 'plain'
        : next.lines.some((l) => l.words?.length)
          ? 'word'
          : 'line';
      setMatches((old) => ({ ...old, [id]: old[id] === 'word' ? 'word' : tier }));
      if (preferLyrics(next, providerLyrics())) {
        setLyricsCached(cached);
        setLyrics(next);
        setLyricsLoading(false);
      }
    };
    const tasks: Promise<unknown>[] = [];
    if (!source || nativeProvider(source)) {
      tasks.push(
        api
          .getLyrics(track.title, track.artists[0] ?? '', track.duration, source || undefined)
          .then((res) => accept(res))
          .catch(() => {}),
      );
    }
    await detection;
    if (!currentRequest()) return;
    if (extendedLyrics()) {
      // Avoid starting provider workers for tracks skipped in quick succession.
      if (!origin && !source) await new Promise((resolve) => setTimeout(resolve, 300));
      if (!currentRequest()) return;
      setLyricsServiceStatus('checking');
      const lookup = async (endpoint: string) => {
        const raw = await api.getWebLyrics(endpoint, track, source || undefined);
        if (!currentRequest()) return;
        const data = normalizeWebLyrics(raw, track);
        setLyricsServiceStatus('connected');
        setLyricsUsingLocalFallback(!!origin && !endpoint);
        if (data.providers.length) setServerProviders(data.providers);
        setMatches((old) => ({ ...old, ...providerMatches(raw) }));
        if (source && data.payload?.providerId !== source) return;
        accept(data.payload, (raw as { cached?: boolean } | null)?.cached === true);
      };
      tasks.push(
        lookup(origin).catch(async () => {
          if (!currentRequest()) return;
          if (origin && localEngine() && useEngine()) {
            try {
              await lookup('');
              return;
            } catch {
              /* Both endpoints failed. */
            }
          }
          if (currentRequest()) setLyricsServiceStatus('unavailable');
        }),
      );
    }
    await Promise.allSettled(tasks);
    if (currentRequest()) setLyricsLoading(false);
  }

  function reset() {
    ++lyricsRequestId;
    lastTrack = '';
    setMatches({});
    setLyricsCached(false);
    setLyricsUsingLocalFallback(false);
    clearLocalLyrics();
    setLyrics(null);
    setLyricsLoading(false);
  }
  return {
    loadLyricsFor,
    reset,
    controls: {
      lyrics,
      lyricsOrigin,
      localEngine,
      useEngine,
      enableLocalEngine,
      extendedLyrics,
      lyricsServiceStatus,
      lyricsCached,
      lyricsUsingLocalFallback,
      setLyricsOrigin,
      lyricsSource,
      chooseLyricsSource,
      lyricProviders,
      useLocalLyrics,
      clearLocalLyrics,
      localActive,
      lyricsLoading,
    },
  };
}
