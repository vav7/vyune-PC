import { createResource, For, Show } from 'solid-js';
import { useParams } from '@solidjs/router';
import { Play } from 'lucide-solid';
import { MediaCard } from '@/components/MediaCard';
import { TrackRow } from '@/components/TrackRow';
import { api } from '@/lib/api';
import { playerStore } from '@/store/player';

export default function ArtistPage() {
  const params = useParams();
  const [artist] = createResource(() => params.id, (id) => api.getArtist(id));

  return (
    <div class="flex flex-col gap-7 pb-28">
      <Show when={artist()} fallback={<div class="px-6 py-12 text-[13px] text-white/50">Loading artist…</div>}>
        {(data) => (
          <>
            <header class="relative flex h-[280px] items-end overflow-hidden px-7 pb-7">
              <Show when={data().banner || data().thumb}>
                <img
                  src={(data().banner || data().thumb)!}
                  alt={data().name}
                  class="absolute inset-0 size-full object-cover object-center opacity-60"
                  referrerPolicy="no-referrer"
                />
              </Show>
              <div class="absolute inset-0 bg-gradient-to-t from-[#0a0a0c] via-[#0a0a0c]/50 to-transparent" />
              <div class="relative z-10 flex w-full items-end justify-between gap-4">
                <div>
                  <h1 class="text-[40px] leading-none font-bold tracking-[-0.03em] text-white drop-shadow-lg">
                    {data().name}
                  </h1>
                  <Show when={data().followers}>
                    <p class="mt-2 text-[13px] text-white/70">{data().followers} followers</p>
                  </Show>
                </div>
                <Show when={data().topTracks.length > 0}>
                  <button
                    type="button"
                    class="vy-btn vy-btn-primary"
                    onClick={() => void playerStore.playTrack(data().topTracks[0], data().topTracks)}
                  >
                    <Play size={15} fill="currentColor" />
                    Play
                  </button>
                </Show>
              </div>
            </header>

            <div class="flex flex-col gap-8 px-6">
              <Show when={data().topTracks.length > 0}>
                <section class="flex flex-col gap-2">
                  <h2 class="text-[20px] font-bold tracking-[-0.02em] text-white">Top Songs</h2>
                  <For each={data().topTracks}>
                    {(track) => <TrackRow track={track} queue={data().topTracks} showAlbum />}
                  </For>
                </section>
              </Show>

              <Show when={data().albums.length > 0}>
                <section class="flex flex-col gap-3">
                  <h2 class="text-[20px] font-bold tracking-[-0.02em] text-white">Albums</h2>
                  <div class="vy-shelf-row">
                    <For each={data().albums}>
                      {(item) => <MediaCard item={item} />}
                    </For>
                  </div>
                </section>
              </Show>
            </div>
          </>
        )}
      </Show>
    </div>
  );
}
