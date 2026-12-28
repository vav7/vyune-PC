import { TrackContextMenu } from './TrackContextMenu';
import { createSignal, For, Show } from 'solid-js';
import { A } from '@solidjs/router';
import { artistPath, albumPath, trackPath } from '@/lib/navigation';
import { Plus } from 'lucide-solid';
import { Star, Play, TransportSymbol } from './symbols/SfIcons';
import { Artwork } from './Artwork';
import { formatTime } from '@/lib/format';
import type { Track } from '@/lib/types';
import { playerStore } from '@/store/player';
import { libraryStore } from '@/store/library';

export function TrackRow(props: {
  track: Track;
  index?: number;
  queue?: Track[];
  showAlbum?: boolean;
  numbered?: boolean;
}) {
  const isActive = () => playerStore.current()?.id === props.track.id;
  const isPlaying = () => isActive() && playerStore.playing();
  const liked = () => libraryStore.isFavorite(props.track.id);

  const [anchor, setAnchor] = createSignal<{ x: number; y: number; origin: HTMLElement }>();
  const onPlay = () => {
    if (isActive()) {
      void playerStore.toggle();
    } else {
      void playerStore.playTrack(props.track, props.queue);
    }
  };

  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        const origin =
          (e.target as Element).closest('button') || e.currentTarget.querySelector('button')!;
        const bounds = origin.getBoundingClientRect();
        setAnchor({ x: e.clientX || bounds.right, y: e.clientY || bounds.bottom, origin });
      }}
      onKeyDown={(e) => {
        if (e.key !== 'F10' || !e.shiftKey) return;
        e.preventDefault();
        const origin = e.target as HTMLElement;
        const bounds = origin.getBoundingClientRect();
        setAnchor({ x: bounds.right, y: bounds.bottom, origin });
      }}
      onDblClick={(e) => {
        if (!(e.target as HTMLElement).closest('a,button')) onPlay();
      }}
      class={`vy-track-row pc-track-row group grid h-[58px] items-center gap-3.5 rounded-[10px] px-3 transition-colors duration-150 hover:bg-white/[0.075] ${
        props.showAlbum
          ? 'grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_auto_auto_44px]'
          : 'grid-cols-[auto_minmax(0,1fr)_auto_auto_44px]'
      } ${isActive() ? 'bg-white/[0.09]' : ''}`}
    >
      <button
        data-numbered={!!props.numbered}
        type="button"
        onClick={onPlay}
        aria-label={isPlaying() ? `Pause ${props.track.title}` : `Play ${props.track.title}`}
        class="relative flex shrink-0 items-center justify-center rounded-[5px] focus-visible:outline-offset-2"
      >
        <Show when={!props.numbered} fallback={<span class="pc-track-number">{props.index}</span>}>
          <Artwork
            src={props.track.thumb}
            alt={props.track.title}
            size={40}
            class="rounded-[5px]"
          />
        </Show>
        <span
          class={`absolute inset-0 grid place-items-center rounded-[5px] bg-black/55 text-white transition-opacity ${
            isActive()
              ? 'opacity-100'
              : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
          }`}
        >
          <Show
            when={isPlaying()}
            fallback={<Play size={15} fill="currentColor" class="translate-x-[1px]" />}
          >
            <span class="flex items-end gap-[2.5px] group-hover:hidden">
              <span class="vy-eq-bar" />
              <span class="vy-eq-bar" />
              <span class="vy-eq-bar" />
            </span>
            <span class="hidden group-hover:block size-4">
              <TransportSymbol name="pause" />
            </span>
          </Show>
        </span>
      </button>

      <div class="flex min-w-0 flex-col items-start">
        <A
          href={trackPath(props.track) || '#'}
          onClick={(e) => {
            if (!trackPath(props.track)) e.preventDefault();
          }}
          class={`flex w-full items-center gap-1.5 truncate text-left text-[13.5px] font-medium hover:underline ${
            isActive() ? 'text-[#ff4f62]' : 'text-white/92 hover:text-white'
          }`}
        >
          <span class="truncate">{props.track.title}</span>
          <Show when={props.track.explicit}>
            <span class="shrink-0 rounded-[3px] bg-white/15 px-1 text-[9px] font-bold text-white/75">
              E
            </span>
          </Show>
        </A>
        <div class="flex w-full items-center gap-1 truncate text-[12px] text-white/55">
          <For each={props.track.artists.slice(0, 3)}>
            {(name, i) => (
              <>
                <Show when={i() > 0}>
                  <span>, </span>
                </Show>
                <A
                  href={artistPath(name, props.track.artistIds?.[i()])}
                  onClick={(e) => e.stopPropagation()}
                  class="truncate transition-colors hover:text-white hover:underline"
                >
                  {name}
                </A>
              </>
            )}
          </For>
        </div>
      </div>

      <Show when={props.showAlbum}>
        <Show
          when={albumPath(props.track)}
          fallback={
            <span class="truncate text-[12.5px] text-white/48">{props.track.album ?? ''}</span>
          }
        >
          <A
            href={albumPath(props.track)!}
            class="truncate text-[12.5px] text-white/48 transition-colors hover:text-white hover:underline"
          >
            {props.track.album ?? ''}
          </A>
        </Show>
      </Show>

      <button
        type="button"
        aria-label={liked() ? 'Remove from favorites' : 'Add to favorites'}
        aria-pressed={liked()}
        class={`vy-icon-btn !h-8 !w-8 ${liked() ? '!text-[#ff4f62]' : 'opacity-70 group-hover:opacity-100 focus-visible:opacity-100'}`}
        onClick={(e) => {
          e.stopPropagation();
          void libraryStore.toggleFavorite(props.track);
        }}
      >
        <Star size={18} selected={liked()} />
      </button>

      <button
        type="button"
        aria-label={`Add ${props.track.title} to queue`}
        class="vy-icon-btn !h-8 !w-8 opacity-70 group-hover:opacity-100 focus-visible:opacity-100"
        onClick={(e) => {
          e.stopPropagation();
          playerStore.addToQueue(props.track);
        }}
      >
        <Plus size={15} />
      </button>

      <span class="text-right text-[12px] tabular-nums text-white/45">
        {formatTime(props.track.duration)}
      </span>
      <Show when={anchor()} keyed>
        {(point) => (
          <TrackContextMenu
            anchor={point}
            track={props.track}
            play={onPlay}
            dismiss={() => setAnchor(undefined)}
          />
        )}
      </Show>
    </div>
  );
}
