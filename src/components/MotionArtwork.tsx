import { createEffect, createSignal, onCleanup, onMount, Show } from 'solid-js';
import { validArtworkPlaylist, appleManifestUrl, selectSilentVariant } from '@/lib/motionArtwork';
import { appearance } from '@/store/appearance';

export function MotionArtwork(props: {
  url: string;
  poster?: string | null;
  class?: string;
  active?: boolean;
}) {
  let video!: HTMLVideoElement;
  const [ready, setReady] = createSignal(false);
  const [visible, setVisible] = createSignal(!document.hidden);
  const [reduce, setReduce] = createSignal(matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [failedUrl, setFailedUrl] = createSignal('');
  const failed = () => failedUrl() === props.url;
  const enabled = () => !reduce() && !appearance.still() && !appearance.opaque() && !failed();
  onMount(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduce(media.matches),
      visibility = () => setVisible(!document.hidden);
    media.addEventListener('change', change);
    document.addEventListener('visibilitychange', visibility);
    onCleanup(() => {
      media.removeEventListener('change', change);
      document.removeEventListener('visibilitychange', visibility);
    });
  });
  createEffect(() => {
    const url = props.url;
    if (!enabled()) {
      video?.pause();
      return;
    }
    let disposed = false;
    const controller = new AbortController();
    let destroy: (() => void) | undefined;
    setReady(false);
    void (async () => {
      try {
        if (!appleManifestUrl(url)) throw Error('Unknown visual artwork manifest');
        const response = await fetch(url, {
          signal: controller.signal,
          redirect: 'error',
          credentials: 'omit',
        });
        if (!response.ok || /^(audio|video)\//i.test(response.headers.get('content-type') || ''))
          throw Error('Artwork manifest unavailable');
        const master = await response.text();
        if (master.length > 500_000) throw Error('Artwork manifest too large');
        const variant = selectSilentVariant(master, url);
        if (!variant || disposed) throw Error('No verified video-only artwork');
        // Check that the chosen playlist is a media playlist and its segments
        // point to the same trusted artwork CDN (not another master/audio group).
        const res = await fetch(variant, {
          signal: controller.signal,
          redirect: 'error',
          credentials: 'omit',
        });
        if (!res.ok || /^(audio|video)\//i.test(res.headers.get('content-type') || ''))
          throw Error('Artwork variant unavailable');
        const playlist = await res.text();
        if (!validArtworkPlaylist(playlist, variant)) throw Error('Unsupported artwork playlist');
        if (disposed) return;
        // WebView2 can advertise native HLS yet stall on byte-range fMP4.
        const { default: Hls } = await import('hls.js/light');
        if (disposed) return;
        if (Hls.isSupported()) {
          const hls = new Hls({
            enableWorker: true,
            maxBufferLength: 8,
            maxMaxBufferLength: 15,
            backBufferLength: 4,
          });
          destroy = () => hls.destroy();
          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (data.fatal && !disposed) setFailedUrl(props.url);
          });
          hls.attachMedia(video);
          hls.loadSource(variant);
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = variant;
        } else throw Error('Motion artwork unsupported');
        if (disposed) return;
        video.muted = true;
        if (visible() && props.active !== false) await video.play().catch(() => {});
      } catch {
        if (!disposed && !controller.signal.aborted) setFailedUrl(props.url);
      }
    })();
    onCleanup(() => {
      disposed = true;
      controller.abort();
      destroy?.();
      video.pause();
      video.removeAttribute('src');
      video.load();
      setReady(false);
    });
  });
  createEffect(() => {
    if (!enabled() || !visible() || props.active === false) video?.pause();
    else if (video?.src || video?.currentSrc) void video.play().catch(() => {});
  });
  return (
    <div class={props.class || 'pc-motion-cover'} data-ready={ready() && !failed()} aria-hidden="true">
      <Show when={props.poster}>
        <img src={props.poster!} alt="" referrerPolicy="no-referrer" />
      </Show>
      <video
        ref={video}
        muted
        playsinline
        loop
        preload="none"
        onPlaying={() => setReady(true)}
        onError={() => {
          if (enabled()) setFailedUrl(props.url);
        }}
      />
    </div>
  );
}
