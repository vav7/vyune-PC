import { createSignal, Show } from 'solid-js';
import { Disc3 } from 'lucide-solid';

export function Artwork(props: {
  src?: string | null;
  alt: string;
  size?: number;
  class?: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = createSignal(false);

  return (
    <div
      class={`relative overflow-hidden bg-white/[0.06] ring-1 ring-inset ring-white/10 ${props.class ?? 'rounded-[6px]'}`}
      style={props.size ? { width: `${props.size}px`, height: `${props.size}px` } : undefined}
    >
      <Show
        when={props.src && !failed()}
        fallback={
          <div class="grid size-full place-items-center text-white/25">
            <Disc3 size={props.size ? Math.max(16, Math.round(props.size * 0.42)) : 28} />
          </div>
        }
      >
        <img
          src={props.src!}
          alt={props.alt}
          width={props.size}
          height={props.size}
          loading={props.priority ? 'eager' : 'lazy'}
          fetchpriority={props.priority ? 'high' : undefined}
          decoding="async"
          referrerPolicy="no-referrer"
          class="size-full object-cover"
          onError={() => setFailed(true)}
        />
      </Show>
    </div>
  );
}
