import { createResource, For, Show } from 'solid-js';
import { Play } from 'lucide-solid';
import { Artwork } from '@/components/Artwork';
import { MediaCard } from '@/components/MediaCard';
import { TrackRow } from '@/components/TrackRow';
import { api } from '@/lib/api';
import { joinArtists } from '@/lib/format';
import { libraryStore } from '@/store/library';
import { playerStore } from '@/store/player';

export default function HomePage() {
  const [feed] = createResource(() => api.getHomeFeed());

  const heroTrack = () => feed()?.globalTracks?.[0] ?? null;

  return (
    <div class="flex flex-col gap-9 px-6 pt-3 pb-28">
      <Show
        when={!feed.loading || feed()}
        fallback={
          <div class="flex flex-col gap-6 pt-6">
            <div class="h-[260px] w-full animate-pulse rounded-[16px] bg-white/[0.05]" />
            <div class="grid grid-cols-2 gap-4">
              <For each={[1, 2, 3, 4]}>
                {() => <div class="h-14 animate-pulse rounded-[8px] bg-white/[0.05]" />}
              </For>
            </div>
          </div>
        }
      >
        {/* Hero spotlight */}
        <Show when={heroTrack()}>
          {(hero) => (
            <section class="relative overflow-hidden rounded-[16px] border border-white/10 bg-gradient-to-br from-white/[0.09] via-white/[0.03] to-black/30 p-7">
              <div class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-8">
                <div class="flex min-w-0 flex-col items-start gap-3">
                  <span class="rounded-full bg-[#c11b2e]/25 px-2.5 py-0.5 text-[10.5px] font-bold tracking-[0.1em] text-[#ff6f7d] uppercase">
                    Global #1 Spotlight
                  </span>
                  <h1 class="line-clamp-2 text-[34px] leading-[1.08] font-bold tracking-[-0.03em] text-white">
                    {hero().title}
                  </h1>
                  <p class="text-[15px] font-medium text-white/65">{joinArtists(hero().artists)}</p>
                  <div class="mt-2 flex items-center gap-3">
                    <button
                      type="button"
                      class="vy-btn vy-btn-primary"
                      onClick={() => void playerStore.playTrack(hero(), feed()?.globalTracks)}
                    >
                      <Play size={16} fill="currentColor" />
                      Play Now
                    </button>
                    <Show when={hero().bitrateKbps}>
                      <span class="rounded-md border border-white/12 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-semibold tracking-wide text-white/70">
                        {hero().bitrateKbps} kbps AAC
                      </span>
                    </Show>
                  </div>
                </div>
                <div class="shrink-0 overflow-hidden rounded-[14px] shadow-[0_20px_50px_-14px_rgba(0,0,0,0.85)]">
                  <Artwork src={hero().thumb} alt={hero().title} size={210} class="rounded-[14px]" priority />
                </div>
              </div>
            </section>
          )}
        </Show>

        {/* Recently Played */}
        <Show when={libraryStore.history().length > 0}>
          <section class="flex flex-col gap-3">
            <h2 class="text-[20px] font-bold tracking-[-0.02em] text-white">Recently Played</h2>
            <div class="vy-shelf-row">
              <For each={libraryStore.history().slice(0, 12)}>
                {(track) => (
                  <button
                    type="button"
                    onClick={() => void playerStore.playTrack(track, libraryStore.history())}
                    class="vy-card group flex w-[144px] flex-col gap-2 rounded-[10px] p-1.5 text-left transition-colors hover:bg-white/[0.05]"
                  >
                    <div class="relative overflow-hidden rounded-[8px] shadow-md">
                      <Artwork src={track.thumb} alt={track.title} size={132} class="rounded-[8px]" />
                      <span class="vy-card-platter absolute bottom-2 left-2 grid size-8 place-items-center rounded-full bg-white text-[#0b0b0e] shadow-md">
                        <Play size={14} fill="currentColor" class="translate-x-[1px]" />
                      </span>
                    </div>
                    <span class="truncate text-[12.5px] font-semibold text-white/92">{track.title}</span>
                    <span class="-mt-1.5 truncate text-[11px] text-white/50">{joinArtists(track.artists)}</span>
                  </button>
                )}
              </For>
            </div>
          </section>
        </Show>

        {/* Global Top Charts */}
        <Show when={(feed()?.globalTracks?.length ?? 0) > 0}>
          <section class="flex flex-col gap-3">
            <div class="flex items-baseline justify-between">
              <h2 class="text-[20px] font-bold tracking-[-0.02em] text-white">Global Top Tracks</h2>
              <button
                type="button"
                class="text-[12.5px] font-medium text-[#ff4f62] hover:underline"
                onClick={() => {
                  const list = feed()?.globalTracks ?? [];
                  if (list.length) void playerStore.playTrack(list[0], list);
                }}
              >
                Play All
              </button>
            </div>
            <div class="grid grid-cols-1 gap-1 lg:grid-cols-2">
              <For each={feed()?.globalTracks.slice(0, 12)}>
                {(track) => <TrackRow track={track} queue={feed()?.globalTracks} />}
              </For>
            </div>
          </section>
        </Show>

        {/* New Releases */}
        <Show when={(feed()?.newReleases?.length ?? 0) > 0}>
          <section class="flex flex-col gap-3">
            <h2 class="text-[20px] font-bold tracking-[-0.02em] text-white">New Releases</h2>
            <div class="vy-shelf-row">
              <For each={feed()?.newReleases}>
                {(item) => <MediaCard item={item} />}
              </For>
            </div>
          </section>
        </Show>

        {/* Curated shelves */}
        <For each={feed()?.shelves ?? []}>
          {(shelf) => (
            <section class="flex flex-col gap-3">
              <div>
                <h2 class="text-[20px] font-bold tracking-[-0.02em] text-white">{shelf.title}</h2>
                <Show when={shelf.detail}>
                  <p class="text-[12.5px] text-white/50">{shelf.detail}</p>
                </Show>
              </div>
              <div class="vy-shelf-row">
                <For each={shelf.items}>
                  {(item) => <MediaCard item={item} />}
                </For>
              </div>
            </section>
          )}
        </For>
      </Show>
    </div>
  );
}
