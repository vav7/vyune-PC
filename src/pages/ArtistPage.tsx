import { createEffect, createResource, createSignal, onCleanup, For, Show } from 'solid-js';
import { useParams, useSearchParams } from '@solidjs/router';
import { Play, Shuffle } from '@/components/symbols/SfIcons';
import { MediaCard } from '@/components/MediaCard';
import { TrackRow } from '@/components/TrackRow';
import { appearance } from '@/store/appearance';
import { api } from '@/lib/api';
import { playerStore } from '@/store/player';

export default function ArtistPage() {
  const params = useParams();
  const [search] = useSearchParams();
  const [showFullBio, setShowFullBio] = createSignal(false);

  const [artist] = createResource(
    () => ({ id: params.id ?? '', name: typeof search.name === 'string' ? search.name : '' }),
    (p) => api.getArtist(p.id, p.name || undefined),
  );

  createEffect(() => appearance.setArtistArt(artist()?.banner || artist()?.thumb || null));
  onCleanup(() => appearance.setArtistArt(null));
  return (
    <div class="flex flex-col gap-8 pb-28">
      <Show
        when={artist()}
        fallback={
          <div class="flex flex-col gap-6 px-6 pt-4">
            <div class="h-[300px] w-full animate-pulse rounded-[16px] bg-white/[0.05]" />
            <div class="grid gap-2">
              <For each={[1, 2, 3, 4, 5]}>
                {() => <div class="h-14 animate-pulse rounded-[8px] bg-white/[0.05]" />}
              </For>
            </div>
          </div>
        }
      >
        {(data) => (
          <>
            {/* Apple Music–inspired wide hero banner */}
            <header class="pc-artist-banner relative flex items-end overflow-hidden px-7 pb-7">
              <Show when={data().banner || data().thumb}>
                <img
                  src={(data().banner || data().thumb)!}
                  alt={data().name}
                  class="pc-artist-cover-source absolute inset-0 size-full object-cover object-top"
                  referrerPolicy="no-referrer"
                />
              </Show>
              <div class="pc-artist-hero-shade absolute inset-0" />

              <div class="relative z-10 flex w-full flex-wrap items-end justify-between gap-4">
                <div class="min-w-0">
                  <h1 class="text-[48px] leading-[1.02] font-bold tracking-[-0.035em] text-white drop-shadow-[0_6px_24px_rgba(0,0,0,0.65)]">
                    {data().name}
                  </h1>
                  <Show when={data().followers}>
                    <p class="mt-2 text-[13.5px] font-medium text-white/78">{data().followers}</p>
                  </Show>
                </div>

                <Show when={data().topTracks.length > 0}>
                  <div class="flex items-center gap-2.5">
                    <button
                      type="button"
                      class="vy-btn vy-btn-primary"
                      onClick={() => void playerStore.playTrack(data().topTracks[0], data().topTracks)}
                    >
                      <Play size={15} fill="currentColor" />
                      Play
                    </button>
                    <button
                      type="button"
                      class="vy-btn"
                      onClick={() => {
                        const list = [...data().topTracks];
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
                </Show>
              </div>
            </header>

            <div class="flex flex-col gap-9 px-6">
              {/* Top Songs */}
              <Show when={data().topTracks.length > 0}>
                <section class="flex flex-col gap-2">
                  <h2 class="text-[20px] font-bold tracking-[-0.02em] text-white">Top Songs</h2>
                  <div class="flex flex-col gap-0.5">
                    <For each={data().topTracks}>
                      {(track) => <TrackRow track={track} queue={data().topTracks} showAlbum />}
                    </For>
                  </div>
                </section>
              </Show>

              {/* Albums */}
              <Show when={data().albums.length > 0}>
                <section class="flex flex-col gap-3">
                  <h2 class="text-[20px] font-bold tracking-[-0.02em] text-white">Albums</h2>
                  <div class="vy-shelf-row">
                    <For each={data().albums}>{(item) => <MediaCard item={item} />}</For>
                  </div>
                </section>
              </Show>

              {/* Singles & EPs */}
              <Show when={(data().singles?.length ?? 0) > 0}>
                <section class="flex flex-col gap-3">
                  <h2 class="text-[20px] font-bold tracking-[-0.02em] text-white">Singles & EPs</h2>
                  <div class="vy-shelf-row">
                    <For each={data().singles}>{(item) => <MediaCard item={item} />}</For>
                  </div>
                </section>
              </Show>

              {/* Related Artists */}
              <Show when={(data().relatedArtists?.length ?? 0) > 0}>
                <section class="flex flex-col gap-3">
                  <h2 class="text-[20px] font-bold tracking-[-0.02em] text-white">Fans Also Like</h2>
                  <div class="vy-shelf-row">
                    <For each={data().relatedArtists}>
                      {(item) => <MediaCard item={item} width={152} />}
                    </For>
                  </div>
                </section>
              </Show>

              {/* About / Bio */}
              <Show when={data().description}>
                <section class="max-w-[740px] rounded-[14px] border border-white/10 bg-white/[0.04] p-5">
                  <h2 class="mb-2 text-[17px] font-bold text-white">About {data().name}</h2>
                  <p
                    class={`text-[13.5px] leading-relaxed text-white/68 ${showFullBio() ? '' : 'line-clamp-3'}`}
                  >
                    {data().description}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowFullBio((v) => !v)}
                    class="mt-2 text-[12px] font-semibold text-[#ff4f62] hover:underline"
                  >
                    {showFullBio() ? 'Show less' : 'Read more'}
                  </button>
                </section>
              </Show>
            </div>
          </>
        )}
      </Show>
    </div>
  );
}
