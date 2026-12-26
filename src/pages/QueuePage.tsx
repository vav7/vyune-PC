import { For, Show } from 'solid-js';
import { Trash2 } from 'lucide-solid';
import { Artwork } from '@/components/Artwork';
import { formatTime, joinArtists } from '@/lib/format';
import { playerStore } from '@/store/player';

export default function QueuePage() {
  return (
    <div class="flex flex-col gap-6 px-6 pt-3 pb-28">
      <div>
        <h1 class="text-[28px] font-bold tracking-[-0.03em] text-white">Up Next</h1>
        <p class="text-[13px] text-white/55">{playerStore.queue().length} tracks in queue</p>
      </div>

      <Show
        when={playerStore.queue().length > 0}
        fallback={
          <div class="grid h-64 place-items-center text-[13.5px] text-white/50">
            Queue is empty. Play a song or click + on any track.
          </div>
        }
      >
        <div class="flex flex-col gap-1">
          <For each={playerStore.queue()}>
            {(track, idx) => {
              const active = () => idx() === playerStore.index();
              return (
                <div
                  class={`group flex items-center gap-3 rounded-[8px] px-2.5 py-2 transition-colors hover:bg-white/[0.07] ${
                    active() ? 'bg-white/[0.09]' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void playerStore.playAt(idx())}
                    class="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <Artwork src={track.thumb} alt={track.title} size={42} class="rounded-[5px]" />
                    <div class="min-w-0 flex-1">
                      <div class={`truncate text-[13.5px] font-medium ${active() ? 'text-[#ff4f62]' : 'text-white'}`}>
                        {track.title}
                      </div>
                      <div class="truncate text-[12px] text-white/55">{joinArtists(track.artists)}</div>
                    </div>
                  </button>
                  <span class="text-[12px] tabular-nums text-white/45">{formatTime(track.duration)}</span>
                  <button
                    type="button"
                    aria-label="Remove from queue"
                    class="vy-icon-btn !h-8 !w-8 opacity-0 group-hover:opacity-100"
                    onClick={() => playerStore.removeFromQueue(idx())}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            }}
          </For>
        </div>
      </Show>
    </div>
  );
}
