import { For, Show } from 'solid-js';
import { Trash2, X } from 'lucide-solid';
import { Artwork } from '@/components/Artwork';
import { joinArtists } from '@/lib/format';
import { playerStore } from '@/store/player';
import { uiStore } from '@/store/ui';
import { LyricsView } from './LyricsView';

export function SidePanel() {
  const mode = () => uiStore.sidePanel();

  return (
    <Show when={mode()}>
      <aside class="vy-pane vy-panel-enter flex h-full min-h-0 flex-col overflow-hidden">
        <div class="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.08] px-4">
          <div class="flex gap-1">
            <button
              type="button"
              onClick={() => uiStore.setSidePanel('lyrics')}
              class={`rounded-md px-2.5 py-1 text-[12.5px] font-semibold transition-colors ${
                mode() === 'lyrics' ? 'bg-white/12 text-white' : 'text-white/55 hover:text-white'
              }`}
            >
              Lyrics
            </button>
            <button
              type="button"
              onClick={() => uiStore.setSidePanel('up-next')}
              class={`rounded-md px-2.5 py-1 text-[12.5px] font-semibold transition-colors ${
                mode() === 'up-next' ? 'bg-white/12 text-white' : 'text-white/55 hover:text-white'
              }`}
            >
              Up Next
            </button>
          </div>
          <button
            type="button"
            aria-label="Close side panel"
            class="vy-icon-btn !h-7 !w-7"
            onClick={() => uiStore.setSidePanel(null)}
          >
            <X size={15} />
          </button>
        </div>

        <div class="min-h-0 flex-1 overflow-hidden">
          <Show when={mode() === 'lyrics'} fallback={<QueueList />}>
            <LyricsView />
          </Show>
        </div>
      </aside>
    </Show>
  );
}

function QueueList() {
  return (
    <div class="vy-scroll px-2.5 py-3">
      <Show
        when={playerStore.queue().length > 0}
        fallback={<div class="grid h-40 place-items-center text-[13px] text-white/45">Your queue is empty.</div>}
      >
        <For each={playerStore.queue()}>
          {(track, idx) => {
            const active = () => idx() === playerStore.index();
            return (
              <div
                class={`group flex items-center gap-2.5 rounded-[8px] p-2 transition-colors hover:bg-white/[0.07] ${
                  active() ? 'bg-white/[0.09]' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => void playerStore.playAt(idx())}
                  class="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <Artwork src={track.thumb} alt={track.title} size={38} class="rounded-[5px]" />
                  <div class="min-w-0 flex-1">
                    <div class={`truncate text-[13px] font-medium ${active() ? 'text-[#ff4f62]' : 'text-white/90'}`}>
                      {track.title}
                    </div>
                    <div class="truncate text-[11px] text-white/50">{joinArtists(track.artists)}</div>
                  </div>
                </button>
                <button
                  type="button"
                  aria-label="Remove from queue"
                  class="vy-icon-btn !h-7 !w-7 opacity-0 group-hover:opacity-100"
                  onClick={() => playerStore.removeFromQueue(idx())}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          }}
        </For>
      </Show>
    </div>
  );
}
