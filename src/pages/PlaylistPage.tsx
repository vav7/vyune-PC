import { createEffect, createResource, For, Show } from 'solid-js';
import { useParams, useSearchParams } from '@solidjs/router';
import { Play, Shuffle } from '@/components/symbols/SfIcons';
import { Artwork } from '@/components/Artwork';
import { TrackRow } from '@/components/TrackRow';
import { appearance } from '@/store/appearance';
import { api } from '@/lib/api';
import { playerStore } from '@/store/player';

export default function PlaylistPage() {
  const params = useParams();
  const [search] = useSearchParams();
  const [playlist] = createResource(
    () => ({
      id: params.id ?? '',
      source: typeof search.source === 'string' ? search.source : undefined,
    }),
    (p) => api.getPlaylist(p.id, p.source),
  );

  createEffect(() => appearance.reportArt(playlist()?.thumb));
  return (
    <div class="pc-catalog">
      <Show
        when={playlist()}
        fallback={<div class="py-12 text-[13px] text-white/50">Loading playlist…</div>}
      >
        {(data) => (
          <>
            <header class="flex flex-wrap items-end gap-6">
              <div class="overflow-hidden rounded-[12px] shadow-2xl">
                <Artwork
                  src={data().thumb}
                  alt={data().title}
                  size={210}
                  class="rounded-[12px]"
                  priority
                />
              </div>
              <div class="flex min-w-0 flex-1 flex-col gap-2">
                <span class="text-[11px] font-bold tracking-[0.12em] text-white/50 uppercase">
                  Playlist
                </span>
                <h1 class="text-[32px] leading-tight font-bold tracking-[-0.03em] text-white">
                  {data().title}
                </h1>
                <p class="text-[14px] text-white/60">
                  {data().subtitle}
                  {` · ${data().tracks.length} songs`}
                </p>
                <div class="mt-3 flex gap-3">
                  <button
                    type="button"
                    class="vy-btn vy-btn-primary"
                    onClick={() =>
                      data().tracks.length && void playerStore.playTrack(data().tracks[0], data().tracks)
                    }
                  >
                    <Play size={15} fill="currentColor" />
                    Play
                  </button>
                  <button
                    type="button"
                    class="vy-btn"
                    onClick={() => {
                      const list = [...data().tracks];
                      if (!list.length) return;
                      for (let i = list.length - 1; i > 0; i--) {
                        const j = Math.floor(Math.random() * (i + 1));
                        [list[i], list[j]] = [list[j], list[i]];
                      }
                      void playerStore.playTrack(list[0], list);
                    }}
                  >
                    <Shuffle size={15} />
                    Shuffle
                  </button>
                </div>
              </div>
            </header>

            <div class="flex flex-col gap-0.5">
              <For each={data().tracks}>
                {(track) => <TrackRow track={track} queue={data().tracks} showAlbum />}
              </For>
            </div>
          </>
        )}
      </Show>
    </div>
  );
}
