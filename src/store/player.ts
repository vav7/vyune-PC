import { createSignal } from 'solid-js';
import { api } from '@/lib/api';
import { extractDominantColor } from '@/lib/color';
import type { LyricsPayload, Track } from '@/lib/types';
import { uiStore } from './ui';
import { libraryStore } from './library';

const [queue, setQueue] = createSignal<Track[]>([]);
const [index, setIndex] = createSignal<number>(-1);
const [status, setStatus] = createSignal<'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'>('idle');
const [positionSec, setPositionSec] = createSignal<number>(0);
const [durationSec, setDurationSec] = createSignal<number>(0);
const [volume, setVolumeSignal] = createSignal<number>(0.85);
const [muted, setMuted] = createSignal<boolean>(false);
const [shuffle, setShuffle] = createSignal<boolean>(false);
const [repeat, setRepeat] = createSignal<0 | 1 | 2>(0); // 0=off, 1=all, 2=one
const [lyrics, setLyrics] = createSignal<LyricsPayload | null>(null);
const [lyricsLoading, setLyricsLoading] = createSignal<boolean>(false);

const prefetched = new Set<string>();
if (typeof window !== 'undefined') {
  window.addEventListener('vyune:cache-cleared', () => prefetched.clear());
}
let lastVolume = 0.85;
let lyricsRequestId = 0;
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

async function applyAmbientColor(thumb?: string | null) {
  const [r, g, b] = await extractDominantColor(thumb);
  const root = document.documentElement.style;
  root.setProperty('--ambient-r', String(r));
  root.setProperty('--ambient-g', String(g));
  root.setProperty('--ambient-b', String(b));
}

async function loadLyricsFor(track: Track) {
  const reqId = ++lyricsRequestId;
  setLyrics(null);
  setLyricsLoading(true);
  try {
    const artist = track.artists[0] ?? '';
    const res = await api.getLyrics(track.title, artist, track.duration);
    if (reqId === lyricsRequestId) setLyrics(res);
  } catch {
    if (reqId === lyricsRequestId) setLyrics(null);
  } finally {
    if (reqId === lyricsRequestId) setLyricsLoading(false);
  }
}

let radioLoadedFor: string | null = null;

async function extendWithRadio(track: Track) {
  if (track.source !== 'yt' || radioLoadedFor === track.id) return;
  radioLoadedFor = track.id;
  try {
    const recs = await api.getRadio(track.id);
    if (!recs.length) return;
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

  const track = q[newIndex];
  setIndex(newIndex);
  setStatus('loading');
  setPositionSec(0);
  setDurationSec(track.duration || 0);

  void applyAmbientColor(track.thumb);
  void loadLyricsFor(track);

  try {
    await api.playTrack(track);
    void libraryStore.refreshHistory();
    // Pre-resolve the next track in queue so transitions are instantaneous,
    // and auto-fill YouTube Music Radio recommendations when the queue is short!
    const nextIdx = newIndex + 1;
    if (nextIdx >= 0 && nextIdx < queue().length) {
      prefetchTrack(queue()[nextIdx]);
    } else if (queue().length <= 2) {
      void extendWithRadio(track);
    }
  } catch (err) {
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

function removeFromQueue(idx: number) {
  const q = queue();
  if (idx < 0 || idx >= q.length) return;
  const nextQ = q.filter((_, i) => i !== idx);
  setQueue(nextQ);
  if (idx < index()) setIndex(index() - 1);
  else if (idx === index()) setIndex(nextQ.length ? Math.min(idx, nextQ.length - 1) : -1);
}

async function toggle() {
  const st = status();
  if (st === 'playing') {
    await api.pause();
  } else if (st === 'paused') {
    await api.resume();
  } else if (current()) {
    await playAt(index());
  }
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
    if (st.trackId && cur && st.trackId !== cur.id) return;
    setStatus((st.status as ReturnType<typeof status>) || 'idle');
    setPositionSec(st.positionSec ?? 0);
    if (st.durationSec > 0) setDurationSec(st.durationSec);
    if (st.status === 'error' && st.error) {
      uiStore.showToast(`Playback error: ${st.error}`);
    }
    if (st.status === 'ended') {
      void next(true);
    }
  });
}

export const playerStore = {
  queue,
  index,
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
  cycleRepeat: () => setRepeat((r) => (((r + 1) % 3) as 0 | 1 | 2)),
  initListeners,
};
