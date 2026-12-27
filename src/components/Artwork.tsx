import { createEffect, createSignal, Show } from 'solid-js';
import { Disc3 } from 'lucide-solid';

/** Right-size googleusercontent / ggpht artwork URLs to match rendered box size. */
function sizedArtUrl(url: string, size?: number, priority?: boolean): string {
  if (!url.includes('googleusercontent.com') && !url.includes('ggpht.com')) return url;
  const target = priority
    ? Math.min(
        1440,
        Math.max(800, Math.ceil((window.innerWidth * window.devicePixelRatio * 0.5) / 128) * 128),
      )
    : size
      ? Math.min(544, Math.max(120, Math.round(size * 2)))
      : 544;
  const base = url.split('=')[0].split('?')[0];
  return `${base}=w${target}-h${target}-l90-rj`;
}

export function Artwork(props: {
  src?: string | null;
  alt: string;
  size?: number;
  class?: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = createSignal(false);
  const [original, setOriginal] = createSignal(false);
  const src = () => (props.src ? sizedArtUrl(props.src, props.size, props.priority) : null);

  createEffect(() => {
    void src();
    setFailed(false);
    setOriginal(false);
  });
  return (
    <div
      class={`relative overflow-hidden bg-white/[0.06] ${props.class ?? 'rounded-[6px]'}`}
      style={props.size ? { width: `${props.size}px`, height: `${props.size}px` } : undefined}
    >
      <Show
        when={src() && !failed()}
        fallback={
          <div class="grid size-full place-items-center text-white/25">
            <Disc3 size={props.size ? Math.max(16, Math.round(props.size * 0.42)) : 28} />
          </div>
        }
      >
        <img
          src={original() ? props.src! : src()!}
          alt={props.alt}
          width={props.size}
          height={props.size}
          loading={props.priority ? 'eager' : 'lazy'}
          fetchpriority={props.priority ? 'high' : undefined}
          decoding="async"
          referrerPolicy="no-referrer"
          class="size-full object-cover"
          onError={() => {
            if (!original() && props.src && props.src !== src()) setOriginal(true);
            else setFailed(true);
          }}
        />
      </Show>
    </div>
  );
}
