import { For, Show } from 'solid-js';
import { Heart, Play } from 'lucide-solid';
import { TrackRow } from '@/components/TrackRow';
import { libraryStore } from '@/store/library';
import { playerStore } from '@/store/player';

export default function FavoritesPage() {
  const favs = () => libraryStore.favorites();

  return (
    <div class="flex flex-col gap-6 px-6 pt-3 pb-28">
      <div class="flex items-end justify-between gap-4">
        <div class="flex items-center gap-4">
          <div class="grid size-16 place-items-center rounded-[14px] bg-gradient-to-br from-[#c11b2e] to-[#6d0d18] shadow-lg">
            <Heart size={28} fill="white" class="text-white" />
          </div>
          <div>
            <h1 class="text-[28px] font-bold tracking-[-0.03em] text-white">Favorite Songs</h1>
            <p class="text-[13px] text-white/55">{favs().length} saved locally in SQLite</p>
          </div>
        </div>
        <Show when={favs().length > 0}>
          <button
            type="button"
            class="vy-btn vy-btn-primary"
            onClick={() => void playerStore.playTrack(favs()[0], favs())}
          >
            <Play size={15} fill="currentColor" />
            Play All
          </button>
        </Show>
      </div>

      <Show
        when={favs().length > 0}
        fallback={
          <div class="grid h-64 place-items-center text-center text-[13.5px] text-white/50">
            Songs you heart will appear here instantly — stored offline in SQLite.
          </div>
        }
      >
        <div class="flex flex-col gap-0.5">
          <For each={favs()}>
            {(track) => <TrackRow track={track} queue={favs()} showAlbum />}
          </For>
        </div>
      </Show>
    </div>
  );
}
