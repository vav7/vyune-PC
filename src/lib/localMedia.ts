import type { Track } from './types';

// Files stay in this window. Blob URLs never enter the catalog or history.
const files = new Map<string, File>();
export function chooseFiles(accept: (tracks: Track[]) => void) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'audio/*,video/*';
  input.multiple = true;
  input.onchange = () => {
    const selected = Array.from(input.files ?? []);
    if (!selected.length) return;
    const tracks = selected.map((file): Track => {
      const id = crypto.randomUUID();
      files.set(id, file);
      return {
        source: 'local',
        id,
        title: file.name.replace(/\.[^.]+$/, ''),
        artists: [],
        duration: 0,
        explicit: false,
        playCount: 0,
        isVideo: file.type.startsWith('video/') || /\.(mp4|m4v|webm|mov)$/i.test(file.name),
      };
    });
    accept(tracks);
  };
  input.click();
}
export function releaseFiles(queue: Track[]) {
  const keep = new Set(queue.map((t) => t.id));
  for (const id of files.keys()) if (!keep.has(id)) files.delete(id);
}

export function loadFile(
  track: Track,
  volume: number,
  events: {
    progress: (position: number, duration: number) => void;
    playing: () => void;
    shouldPlay: () => boolean;
    ended: () => void;
    failed: () => void;
  },
) {
  const file = files.get(track.id);
  if (!file) throw new Error('Reopen this file to play it.');
  const media = document.createElement('video');
  const url = URL.createObjectURL(file);
  media.volume = volume;
  media.playsInline = true;
  media.src = url;
  // Detaching a video when collapsing the stage may pause it in WebView2.
  media.onpause = () => {
    if (track.isVideo && !media.isConnected && !media.ended && events.shouldPlay())
      void media.play().catch(() => events.failed());
  };
  media.onplaying = events.playing;
  media.onended = events.ended;
  media.onerror = events.failed;
  media.onloadedmetadata = media.ontimeupdate = () => {
    if (Number.isFinite(media.duration)) events.progress(media.currentTime, media.duration);
  };
  return {
    media,
    play: () =>
      media.play().catch((e: DOMException) => {
        if (e.name !== 'AbortError') events.failed();
      }),
    dispose() {
      media.onpause =
        media.onplaying =
        media.onended =
        media.onerror =
        media.onloadedmetadata =
        media.ontimeupdate =
          null;
      media.pause();
      media.removeAttribute('src');
      media.load();
      URL.revokeObjectURL(url);
    },
  };
}
