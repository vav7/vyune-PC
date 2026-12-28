import { chooseFiles, loadFile, releaseFiles } from '@/lib/localMedia';
import { batch, createEffect, createSignal, onCleanup } from 'solid-js';
import { api } from '@/lib/api';
import { createLyricsStore } from './lyrics';
import type { Track } from '@/lib/types';
import { uiStore } from './ui';
import { libraryStore } from './library';

const [queue, setQueue] = createSignal<Track[]>([]);
type Video = Pick<Track, 'id' | 'title'> & { subtitle?: string };
const [local, setLocal] = createSignal<ReturnType<typeof loadFile>>();
function openFile() {
  chooseFiles((tracks) => {
    setPlayingFrom('This device');
    void playAt(0, tracks);
  });
}
function releaseLocal() {
  local()?.dispose();
  setLocal(undefined);
}

const [video, setVideo] = createSignal<Video | null>(null);

function watch(item: Video) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(item.id)) return;
  if (status() === 'playing' || status() === 'loading') void pause();
  setVideo({ id: item.id, title: item.title, subtitle: item.subtitle });
  uiStore.setFullscreen(true);
}

const [playingFrom, setPlayingFrom] = createSignal('Up Next');
function queueOrigin() {
  const query = new URLSearchParams(location.search);
  const page = location.pathname.split('/')[1];
  switch (page) {
    case 'search':
      return query.get('q') ? 'Search  •  “' + query.get('q') + '”' : 'Search';
    case 'album':
      return 'Album';
    case 'artist':
      return query.get('name') || 'Artist';
    case 'playlist':
      return 'Playlist';
    case 'favorites':
      return 'Favorites';
    case 'browse':
      return 'Browse';
    case '':
      return 'Home';
    default:
      return 'Up Next';
  }
}
const [index, setIndex] = createSignal<number>(-1);
const [status, setStatus] = createSignal<
  'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'
>('idle');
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
const prefetched = new Set<string>();
if (typeof window !== 'undefined') {
  window.addEventListener('vyune:cache-cleared', () => prefetched.clear());
}
let lastVolume = 0.85;
let initialized = false;

function prefetchTrack(track: Track) {
  if (!track?.id || track.source === 'local' || prefetched.has(track.id)) return;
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

const lyricStore = createLyricsStore(current);
let radioLoadedFor: string | null = null;

async function extendWithRadio(track: Track, revision: number) {
  if (!wantsPlay || track.source !== 'yt' || radioLoadedFor === track.id) return;
  radioLoadedFor = track.id;
  try {
    const recs = await api.getRadio(track.id);
    if (revision !== playRevision || current()?.id !== track.id || !autoplay() || !recs.length)
      return;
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
  if (newIndex < 0 || newIndex >= q.length) return;

  const revision = ++playRevision;
  wantsPlay = true;
  seekGuardUntil = 0;
  uiStore.clearToast();
  const track = q[newIndex];
  releaseLocal();
  if (newQueue) releaseFiles(newQueue);
  batch(() => {
    setVideo(null);
    if (newQueue) setQueue(newQueue);
    setIndex(newIndex);
    setStatus('loading');
    setPositionSec(0);
    setVisualPosition(0);
  });
  observedPosition = 0;
  observedAt = performance.now();
  setDurationSec(track.duration || 0);

  try {
    if (track.source === 'local') {
      void api.stop();
      lyricStore.reset();
      const session = loadFile(track, volume(), {
        progress(position, duration) {
          if (revision !== playRevision) return;
          observedAt = performance.now();
          observedPosition = position;
          setDurationSec(duration);
          setPositionSec(position);
          setVisualPosition(position);
        },
        shouldPlay: () => revision === playRevision && wantsPlay && status() === 'playing',
        playing() {
          if (revision === playRevision && wantsPlay) setStatus('playing');
        },
        ended() {
          if (revision === playRevision) {
            setStatus('ended');
            if (wantsPlay && !video()) void next(true);
          }
        },
        failed() {
          if (revision !== playRevision) return;
          setStatus('error');
          uiStore.showToast(
            'This file could not be decoded. Try a supported audio or video format.',
          );
        },
      });
      setLocal(session);
      if (track.isVideo) uiStore.setFullscreen(true);
      await session.play();
      return;
    }
    const playback = api.playTrack(track);
    void lyricStore.loadLyricsFor(track);
    await playback;
    if (revision !== playRevision) return;
    if (!wantsPlay) await api.pause();
    if (revision !== playRevision) return;
    void libraryStore.refreshHistory();
    const upcoming = queue()[index() + 1];
    if (upcoming && wantsPlay) prefetchTrack(upcoming);
    if (autoplay() && queue().length <= 2) void extendWithRadio(track, revision);
  } catch (err) {
    if (revision !== playRevision) return;
    setStatus('error');
    if (
      track.source === 'yt' &&
      wantsPlay &&
      !video() &&
      String(err).includes('No playable stream')
    )
      watch(track);
    else uiStore.showToast(`Playback failed: ${String(err)}`);
  }
}

async function playTrack(track: Track, contextQueue?: Track[]) {
  setPlayingFrom(queueOrigin());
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
  releaseLocal();
  releaseFiles([]);
  setVideo(null);
  lyricStore.reset();
  ++playRevision;
  wantsPlay = false;
  setQueue([]);
  setIndex(-1);
  setStatus('idle');
  setPositionSec(0);
  setVisualPosition(0);
  setDurationSec(0);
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
  releaseFiles(updated);
  setQueue(updated);
  if (idx < active) setIndex(active - 1);
  else if (idx === active) void playAt(Math.min(idx, updated.length - 1), updated);
}
async function pause() {
  wantsPlay = false;
  setStatus('paused');
  if (local()) local()!.media.pause();
  else await api.pause();
}
async function toggle() {
  const st = status();
  if (st === 'playing' || st === 'loading') {
    await pause();
  } else if (st === 'paused') {
    wantsPlay = true;
    if (local()) await local()!.play();
    else await api.resume();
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
  if (local()) local()!.media.currentTime = clamped;
  else await api.seek(clamped);
}

async function setVolume(v: number) {
  const clamped = Math.max(0, Math.min(1, v));
  setVolumeSignal(clamped);
  setMuted(clamped === 0);
  if (clamped > 0) lastVolume = clamped;
  if (local()) local()!.media.volume = clamped;
  await api.setVolume(clamped);
}

async function toggleMute() {
  if (muted() || volume() === 0) {
    await setVolume(lastVolume > 0 ? lastVolume : 0.85);
  } else {
    lastVolume = volume();
    await setVolume(0);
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
      if (cur.source === 'yt' && wantsPlay && !video() && !st.error.includes('output device'))
        watch(cur);
      else uiStore.showToast(`Playback error: ${st.error}`);
    }
    if (st.status === 'ended' && !video() && wantsPlay) {
      void next(true);
    }
  });
  createEffect(() => {
    if (status() !== 'playing' || (!uiStore.fullscreen() && uiStore.sidePanel() !== 'lyrics'))
      return;
    let previous = 0;
    let frame = requestAnimationFrame(tick);
    function tick(now: number) {
      frame = requestAnimationFrame(tick);
      if (now - previous < 15) return;
      previous = now;
      const elapsed = Math.min(0.24, Math.max(0, (now - observedAt) / 1000));
      setVisualPosition(Math.min(durationSec() || Infinity, observedPosition + elapsed));
    }
    onCleanup(() => cancelAnimationFrame(frame));
  });
}

export const playerStore = {
  local,
  openFile,
  video,
  watch,
  closeVideo: () => {
    uiStore.setFullscreen(false);
    setVideo(null);
  },
  playingFrom,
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
  ...lyricStore.controls,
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
