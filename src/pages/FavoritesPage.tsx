import { A } from '@solidjs/router';
import { For, Show } from 'solid-js';
import { Play } from '@/components/symbols/SfIcons';
import { TrackRow } from '@/components/TrackRow';
import { libraryStore } from '@/store/library';
import { playerStore } from '@/store/player';

export default function FavoritesPage() {
  const favs = () => libraryStore.favorites();

  return (
    <div class="pc-catalog">
      <div class="flex items-end justify-between gap-4">
        <h1>Favorites</h1>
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
          <div class="pc-empty">
            <p>Favorite a song to save it here.</p>
            <A class="pc-section-link" href="/search">Find songs</A>
          </div>
        }
      >
        <div class="flex flex-col gap-0.5">
          <For each={favs()}>{(track) => <TrackRow track={track} queue={favs()} showAlbum />}</For>
        </div>
      </Show>
    </div>
  );
}
