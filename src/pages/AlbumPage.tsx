import { createEffect, createResource, For, Show } from 'solid-js';
import { A, useParams, useSearchParams } from '@solidjs/router';
import { Play, Shuffle } from '@/components/symbols/SfIcons';
import { Artwork } from '@/components/Artwork';
import { TrackRow } from '@/components/TrackRow';
import { appearance } from '@/store/appearance';
import { api } from '@/lib/api';
import { playerStore } from '@/store/player';

export default function AlbumPage() {
  const params = useParams();
  const [search] = useSearchParams();
  const [album] = createResource(
    () => ({
      id: params.id ?? '',
      title: String(search.title ?? ''),
      subtitle: String(search.subtitle ?? ''),
    }),
    (p) => api.getAlbum(p.id, p.title || undefined, p.subtitle || undefined),
  );

  createEffect(() => appearance.reportArt(album()?.thumb));
  return (
    <div class="pc-catalog">
      <Show when={album()} fallback={<div class="py-12 text-[13px] text-white/50">Loading album…</div>}>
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
                  Album
                </span>
                <h1 class="text-[32px] leading-tight font-bold tracking-[-0.03em] text-white">
                  {data().title}
                </h1>
                <p class="text-[14.5px] text-white/65">
                  <Show when={data().artistId} fallback={<span>{data().artist}</span>}>
                    <A
                      href={`/artist/${encodeURIComponent(data().artistId!)}?name=${encodeURIComponent(data().artist)}`}
                      class="font-medium text-white/85 hover:text-white hover:underline"
                    >
                      {data().artist}
                    </A>
                  </Show>
                  <Show when={data().year}> · {data().year}</Show>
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
                {(track) => <TrackRow track={track} queue={data().tracks} />}
              </For>
            </div>
          </>
        )}
      </Show>
    </div>
  );
}
