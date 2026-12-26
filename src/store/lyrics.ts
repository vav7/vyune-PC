import { createSignal, type Accessor } from 'solid-js';
import { api } from '@/lib/api';
import type { LyricsPayload, Track } from '@/lib/types';
import { readTtml } from '@/lib/timedLyrics';
import {
  WEB_PROVIDERS,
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
  const lyricProviders = () =>
    WEB_PROVIDERS.map(([id, label]) => {
      const remote = serverProviders().find((p) => p.id === id);
      return {
        id,
        label,
        configured:
          nativeProvider(id) || (extendedLyrics() && (remote?.configured ?? id !== 'musixmatch')),
      };
    });
  function setLyricsOrigin(raw: string) {
    const valid = validatedLyricsOrigin(raw);
    if (valid === null) return false;
    setLyricsOriginSignal(valid);
    localStorage.setItem('vy-lyrics-origin', valid);
    setServerProviders([]);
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
  async function loadLyricsFor(track: Track) {
    const reqId = ++lyricsRequestId;
    setLyrics(null);
    setLyricsLoading(true);
    const origin = lyricsOrigin(),
      source = lyricsSource();
    const currentRequest = () => reqId === lyricsRequestId && current()?.id === track.id;
    const accept = (res: LyricsPayload | null) => {
      if (!currentRequest() || !res) return;
      const timed = res.ttml ? readTtml(res.ttml) : null;
      const next = timed ? { ...res, synced: true, lines: timed.lines } : res;
      if (preferLyrics(next, providerLyrics())) {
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
      tasks.push(
        api
          .getWebLyrics(origin, track, source || undefined)
          .then((raw) => {
            if (!currentRequest()) return;
            setLyricsServiceStatus('connected');
            const data = normalizeWebLyrics(raw, track);
            if (data.providers.length) setServerProviders(data.providers);
            if (source && data.payload?.providerId !== source) return;
            accept(data.payload);
          })
          .catch(() => {
            if (currentRequest()) setLyricsServiceStatus('unavailable');
          }),
      );
    }
    await Promise.allSettled(tasks);
    if (currentRequest()) setLyricsLoading(false);
  }

  function reset() {
    ++lyricsRequestId;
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
