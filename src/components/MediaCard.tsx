import { A } from '@solidjs/router';
import { Play } from 'lucide-solid';
import { Artwork } from './Artwork';
import type { MediaCard as MediaCardType } from '@/lib/types';

export function MediaCard(props: { item: MediaCardType; width?: number }) {
  const w = () => props.width ?? 168;
  const href = () => {
    if (props.item.kind === 'album') {
      const qs = new URLSearchParams({ title: props.item.title, subtitle: props.item.subtitle });
      return `/album/${encodeURIComponent(props.item.id)}?${qs.toString()}`;
    }
    if (props.item.kind === 'artist') {
      const qs = new URLSearchParams({ name: props.item.title });
      return `/artist/${encodeURIComponent(props.item.id)}?${qs.toString()}`;
    }
    return `/playlist/${encodeURIComponent(props.item.id)}?source=${props.item.source}`;
  };

  return (
    <A
      href={href()}
      class="vy-card group flex flex-col gap-2 rounded-[10px] p-1.5 transition-colors hover:bg-white/[0.05] focus-visible:bg-white/[0.06]"
      style={{ width: `${w()}px` }}
    >
      <div class="relative overflow-hidden shadow-[0_6px_20px_-6px_rgba(0,0,0,0.65)]" style={{ 'border-radius': props.item.kind === 'artist' ? '9999px' : '8px' }}>
        <Artwork
          src={props.item.thumb}
          alt={props.item.title}
          size={w() - 12}
          class={props.item.kind === 'artist' ? 'rounded-full' : 'rounded-[8px]'}
        />
        <span
          aria-hidden="true"
          class="vy-card-platter absolute bottom-2.5 left-2.5 grid size-9 place-items-center rounded-full bg-white/95 text-[#0b0b0e] shadow-lg"
        >
          <Play size={16} fill="currentColor" class="translate-x-[1px]" />
        </span>
      </div>
      <div class="flex min-w-0 flex-col px-0.5">
        <span class="truncate text-[13px] font-semibold tracking-[-0.01em] text-white/92">{props.item.title}</span>
        <span class="truncate text-[11.5px] text-white/55">{props.item.subtitle}</span>
      </div>
    </A>
  );
}
