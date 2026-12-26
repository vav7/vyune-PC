import { Show } from 'solid-js';
import { Heart, Pause, Play, Plus } from 'lucide-solid';
import { Artwork } from './Artwork';
import { formatTime, joinArtists } from '@/lib/format';
import type { Track } from '@/lib/types';
import { playerStore } from '@/store/player';
import { libraryStore } from '@/store/library';

export function TrackRow(props: {
  track: Track;
  index?: number;
  queue?: Track[];
  showAlbum?: boolean;
}) {
  const isActive = () => playerStore.current()?.id === props.track.id;
  const isPlaying = () => isActive() && playerStore.playing();
  const liked = () => libraryStore.isFavorite(props.track.id);

  const onPlay = () => {
    if (isActive()) {
      void playerStore.toggle();
    } else {
      void playerStore.playTrack(props.track, props.queue);
    }
  };

  return (
    <div
      class={`vy-track-row group grid h-14 items-center gap-3 rounded-[8px] px-2.5 transition-colors hover:bg-white/[0.07] ${
        props.showAlbum ? 'grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_auto_auto_44px]' : 'grid-cols-[auto_minmax(0,1fr)_auto_auto_44px]'
      } ${isActive() ? 'bg-white/[0.08]' : ''}`}
    >
      <button
        type="button"
        onClick={onPlay}
        aria-label={isPlaying() ? `Pause ${props.track.title}` : `Play ${props.track.title}`}
        class="relative flex shrink-0 items-center justify-center rounded-[5px] focus-visible:outline-offset-2"
      >
        <Artwork src={props.track.thumb} alt={props.track.title} size={40} class="rounded-[5px]" />
        <span
          class={`absolute inset-0 grid place-items-center rounded-[5px] bg-black/55 text-white transition-opacity ${
            isActive() ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
          }`}
        >
          <Show when={isPlaying()} fallback={<Play size={15} fill="currentColor" />}>
            <Pause size={15} fill="currentColor" />
          </Show>
        </span>
      </button>

      <button type="button" onClick={onPlay} class="flex min-w-0 flex-col items-start text-left">
        <span class={`flex w-full items-center gap-1.5 truncate text-[13.5px] font-medium ${isActive() ? 'text-[#ff4f62]' : 'text-white/92'}`}>
          <span class="truncate">{props.track.title}</span>
          <Show when={props.track.explicit}>
            <span class="shrink-0 rounded-[3px] bg-white/15 px-1 text-[9px] font-bold text-white/75">E</span>
          </Show>
        </span>
        <span class="w-full truncate text-[12px] text-white/55">{joinArtists(props.track.artists)}</span>
      </button>

      <Show when={props.showAlbum}>
        <span class="truncate text-[12.5px] text-white/48">{props.track.album ?? ''}</span>
      </Show>

      <button
        type="button"
        aria-label={liked() ? 'Remove from favorites' : 'Add to favorites'}
        aria-pressed={liked()}
        class={`vy-icon-btn !h-8 !w-8 ${liked() ? '!text-[#ff4f62]' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'}`}
        onClick={(e) => {
          e.stopPropagation();
          void libraryStore.toggleFavorite(props.track);
        }}
      >
        <Heart size={14} fill={liked() ? 'currentColor' : 'none'} />
      </button>

      <button
        type="button"
        aria-label={`Add ${props.track.title} to queue`}
        class="vy-icon-btn !h-8 !w-8 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
        onClick={(e) => {
          e.stopPropagation();
          playerStore.addToQueue(props.track);
        }}
      >
        <Plus size={15} />
      </button>

      <span class="text-right text-[12px] tabular-nums text-white/45">{formatTime(props.track.duration)}</span>
    </div>
  );
}
