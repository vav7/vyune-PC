import { createEffect, createSignal, onCleanup } from 'solid-js';
import { api } from '@/lib/api';
import { readTtml } from '@/lib/timedLyrics';
import type { LyricsPayload, Track } from '@/lib/types';
import { uiStore } from './ui';
import { libraryStore } from './library';

const [queue, setQueue] = createSignal<Track[]>([]);
const [index, setIndex] = createSignal<number>(-1);
const [status, setStatus] = createSignal<'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'>(
  'idle',
);
const [positionSec, setPositionSec] = createSignal<number>(0);
const [durationSec, setDurationSec] = createSignal<number>(0);
const [volume, setVolumeSignal] = createSignal<number>(0.85);
const [muted, setMuted] = createSignal<boolean>(false);
const [shuffle, setShuffle] = createSignal<boolean>(false);
const [repeat, setRepeat] = createSignal<0 | 1 | 2>(0); // 0=off, 1=all, 2=one
const [autoplay, setAutoplaySignal] = createSignal(localStorage.getItem('vy-autoplay') !== 'false');
const [visualPosition, setVisualPosition] = createSignal(0);
const [sleepMinutes, setSleepMinutes] = createSignal(0);
let sleepTimeout: number | undefined;
function setSleepTimer(minutes: number) {
  clearTimeout(sleepTimeout);
  setSleepMinutes(minutes);
  if (minutes > 0)
    sleepTimeout = window.setTimeout(() => {
      void pause();
      setSleepMinutes(0);
    }, minutes * 60000);
}
let playRevision = 0,
  wantsPlay = true,
  observedAt = 0,
  observedPosition = 0,
  seekGuardUntil = 0;
const [providerLyrics, setLyrics] = createSignal<LyricsPayload | null>(null);
const [providerLoading, setLyricsLoading] = createSignal<boolean>(false);

const prefetched = new Set<string>();
if (typeof window !== 'undefined') {
  window.addEventListener('vyune:cache-cleared', () => prefetched.clear());
}
let lastVolume = 0.85;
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

let initialized = false;

function prefetchTrack(track: Track) {
  if (!track?.id || prefetched.has(track.id)) return;
  prefetched.add(track.id);
  if (prefetched.size > 120) prefetched.clear();
  void api.prefetchTrack(track).catch(() => {
    prefetched.delete(track.id);
  });
}

const current = (): Track | null => {
  const q = queue();
  const i = index();
  return i >= 0 && i < q.length ? q[i] : null;
};

async function loadLyricsFor(track: Track) {
  const reqId = ++lyricsRequestId;
  setLyrics(null);
  setLyricsLoading(true);
  try {
    const artist = track.artists[0] ?? '';
    const res = await api.getLyrics(track.title, artist, track.duration);
    if (reqId === lyricsRequestId) {
      const timed = res?.ttml ? readTtml(res.ttml) : null;
      setLyrics(timed && res ? { ...res, synced: true, lines: timed.lines } : res);
    }
  } catch {
    if (reqId === lyricsRequestId) setLyrics(null);
  } finally {
    if (reqId === lyricsRequestId) setLyricsLoading(false);
  }
}

let radioLoadedFor: string | null = null;

async function extendWithRadio(track: Track, revision: number) {
  if (track.source !== 'yt' || radioLoadedFor === track.id) return;
  radioLoadedFor = track.id;
  try {
    const recs = await api.getRadio(track.id);
    if (revision !== playRevision || current()?.id !== track.id || !autoplay() || !recs.length) return;
    const existing = queue();
    const seen = new Set(existing.map((t) => t.id));
    const fresh = recs.filter((t) => !seen.has(t.id));
    if (fresh.length) {
      setQueue([...existing, ...fresh]);
      prefetchTrack(fresh[0]);
    }
  } catch {
    // non-fatal
  }
}

async function playAt(newIndex: number, newQueue?: Track[]) {
  const q = newQueue ?? queue();
  if (newQueue) setQueue(newQueue);
  if (newIndex < 0 || newIndex >= q.length) return;

  const revision = ++playRevision;
  wantsPlay = true;
  seekGuardUntil = 0;
  uiStore.clearToast();
  const track = q[newIndex];
  setIndex(newIndex);
  setStatus('loading');
  setPositionSec(0);
  setVisualPosition(0);
  observedPosition = 0;
  observedAt = performance.now();
  setDurationSec(track.duration || 0);

  try {
    const playback = api.playTrack(track);
    void loadLyricsFor(track);
    await playback;
    if (revision !== playRevision) return;
    if (!wantsPlay) await api.pause();
    if (revision !== playRevision) return;
    void libraryStore.refreshHistory();
    const upcoming = queue()[index() + 1];
    if (upcoming) prefetchTrack(upcoming);
    if (autoplay() && queue().length <= 2) void extendWithRadio(track, revision);
  } catch (err) {
    if (revision !== playRevision) return;
    setStatus('error');
    uiStore.showToast(`Playback failed: ${String(err)}`);
  }
}

async function playTrack(track: Track, contextQueue?: Track[]) {
  if (contextQueue && contextQueue.length > 0) {
    const idx = contextQueue.findIndex((t) => t.id === track.id);
    if (idx >= 0) {
      await playAt(idx, contextQueue);
      return;
    }
    await playAt(0, [track, ...contextQueue]);
    return;
  }
  await playAt(0, [track]);
}

function addToQueue(track: Track) {
  const q = queue();
  if (q.some((t) => t.id === track.id)) {
    uiStore.showToast('Already in Up Next');
    return;
  }
  setQueue([...q, track]);
  uiStore.showToast(`Added "${track.title}" to Up Next`);
}

function playNext(track: Track) {
  const q = [...queue()];
  const i = index();
  const insertAt = i >= 0 ? i + 1 : 0;
  q.splice(insertAt, 0, track);
  setQueue(q);
  uiStore.showToast(`Playing "${track.title}" next`);
}

function moveInQueue(from: number, to: number) {
  const q = [...queue()];
  if (from < 0 || to < 0 || from >= q.length || to >= q.length || from === to) return;
  const active = index();
  const [item] = q.splice(from, 1);
  q.splice(to, 0, item);
  setQueue(q);
  if (active === from) setIndex(to);
  else if (from < active && to >= active) setIndex(active - 1);
  else if (from > active && to <= active) setIndex(active + 1);
}
function clearQueue() {
  clearLocalLyrics();
  ++playRevision;
  ++lyricsRequestId;
  wantsPlay = false;
  setQueue([]);
  setIndex(-1);
  setStatus('idle');
  setPositionSec(0);
  setVisualPosition(0);
  setDurationSec(0);
  setLyrics(null);
  setLyricsLoading(false);
  void api.stop();
}
function removeFromQueue(idx: number) {
  const q = queue();
  if (idx < 0 || idx >= q.length) return;
  const active = index();
  const updated = q.filter((_, i) => i !== idx);
  if (!updated.length) {
    clearQueue();
    return;
  }
  setQueue(updated);
  if (idx < active) setIndex(active - 1);
  else if (idx === active) void playAt(Math.min(idx, updated.length - 1), updated);
}
async function pause() {
  wantsPlay = false;
  setStatus('paused');
  await api.pause();
}
async function toggle() {
  const st = status();
  if (st === 'playing' || st === 'loading') {
    await pause();
  } else if (st === 'paused') {
    wantsPlay = true;
    await api.resume();
  } else if (current()) await playAt(index());
}
async function next(auto = false) {
  const q = queue();
  if (!q.length) return;
  if (repeat() === 2 && auto) {
    await playAt(index());
    return;
  }
  if (shuffle() && q.length > 1) {
    let pick = index();
    while (pick === index()) pick = Math.floor(Math.random() * q.length);
    await playAt(pick);
    return;
  }
  const n = index() + 1;
  if (n < q.length) {
    await playAt(n);
  } else if (repeat() === 1) {
    await playAt(0);
  } else if (!auto) {
    await playAt(0);
  }
}

async function prev() {
  if (positionSec() > 3) {
    await seek(0);
    return;
  }
  const q = queue();
  if (!q.length) return;
  const p = index() - 1;
  await playAt(p >= 0 ? p : q.length - 1);
}

async function seek(sec: number) {
  const clamped = Math.max(0, Math.min(sec, durationSec() || sec));
  setPositionSec(clamped);
  setVisualPosition(clamped);
  observedPosition = clamped;
  observedAt = performance.now();
  seekGuardUntil = observedAt + 350;
  await api.seek(clamped);
}

async function setVolume(v: number) {
  const clamped = Math.max(0, Math.min(1, v));
  setVolumeSignal(clamped);
  setMuted(clamped === 0);
  if (clamped > 0) lastVolume = clamped;
  await api.setVolume(clamped);
}

async function toggleMute() {
  if (muted() || volume() === 0) {
    await setVolume(lastVolume > 0 ? lastVolume : 0.85);
  } else {
    lastVolume = volume();
    setMuted(true);
    setVolumeSignal(0);
    await api.setVolume(0);
  }
}

function initListeners() {
  if (initialized) return;
  initialized = true;
  void api.onPlaybackState((st) => {
    const cur = current();
    if (!cur || st.trackId !== cur.id) return;
    if (st.status === 'ended' && status() === 'ended') return;
    if (!wantsPlay && (st.status === 'playing' || st.status === 'loading')) {
      if (st.status === 'playing') void api.pause();
      return;
    }
    setStatus((st.status as ReturnType<typeof status>) || 'idle');
    const now = performance.now();
    if (now >= seekGuardUntil || Math.abs((st.positionSec ?? 0) - observedPosition) < 0.5) {
      observedPosition = st.positionSec ?? 0;
      observedAt = now;
      setPositionSec(observedPosition);
      setVisualPosition(observedPosition);
    }
    if (st.durationSec > 0) setDurationSec(st.durationSec);
    if (st.status === 'error' && st.error) {
      uiStore.showToast(`Playback error: ${st.error}`);
    }
    if (st.status === 'ended') {
      void next(true);
    }
  });
  createEffect(() => {
    if (status() !== 'playing') return;
    let frame = requestAnimationFrame(tick);
    function tick(now: number) {
      const elapsed = Math.min(0.24, Math.max(0, (now - observedAt) / 1000));
      setVisualPosition(Math.min(durationSec() || Infinity, observedPosition + elapsed));
      frame = requestAnimationFrame(tick);
    }
    onCleanup(() => cancelAnimationFrame(frame));
  });
}

export const playerStore = {
  queue,
  index,
  autoplay,
  setAutoplay: (v: boolean) => {
    setAutoplaySignal(v);
    localStorage.setItem('vy-autoplay', String(v));
  },
  visualPosition,
  pause,
  moveInQueue,
  clearQueue,
  sleepMinutes,
  setSleepTimer,
  current,
  status,
  playing: () => status() === 'playing',
  loading: () => status() === 'loading',
  positionSec,
  durationSec,
  volume,
  muted,
  shuffle,
  repeat,
  lyrics,
  useLocalLyrics,
  clearLocalLyrics,
  localActive,
  lyricsLoading,
  prefetchTrack,
  playTrack,
  playAt,
  addToQueue,
  playNext,
  removeFromQueue,
  toggle,
  next,
  prev,
  seek,
  setVolume,
  toggleMute,
  toggleShuffle: () => setShuffle((s) => !s),
  cycleRepeat: () => setRepeat((r) => ((r + 1) % 3) as 0 | 1 | 2),
  initListeners,
};
