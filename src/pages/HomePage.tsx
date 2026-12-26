import { createSignal, For, onMount, Show } from 'solid-js';
import { Play } from 'lucide-solid';
import { Artwork } from '@/components/Artwork';
import { MediaCard } from '@/components/MediaCard';
import { TrackRow } from '@/components/TrackRow';
import { api } from '@/lib/api';
import { joinArtists } from '@/lib/format';
import { readSwr, writeSwr } from '@/lib/swr';
import type { HomeFeed } from '@/lib/types';
import { libraryStore } from '@/store/library';
import { playerStore } from '@/store/player';

const CACHE_KEY = 'home_feed';

export default function HomePage() {
  // Paint instantly from persisted SWR cache on frame 1 (0ms!)
  const cached = readSwr<HomeFeed>(CACHE_KEY, 30 * 60_000, true);
  const [feed, setFeed] = createSignal<HomeFeed | null>(cached);
  const [loading, setLoading] = createSignal(!cached);

  onMount(async () => {
    const initialHero = cached?.globalTracks?.[0];
    if (initialHero) playerStore.prefetchTrack(initialHero);
    try {
      const fresh = await api.getHomeFeed();
      if (fresh.globalTracks.length > 0) {
        setFeed(fresh);
        writeSwr(CACHE_KEY, fresh, true);
        // Pre-resolve top 3 tracks on Home so clicking feels instant
        for (const t of fresh.globalTracks.slice(0, 3)) {
          playerStore.prefetchTrack(t);
        }
      }
    } catch {
      // keep cached feed if offline
    } finally {
      setLoading(false);
    }
  });

  const heroTrack = () => feed()?.globalTracks?.[0] ?? null;

  return (
    <div class="flex flex-col gap-9 px-6 pt-3 pb-32">
      <Show
        when={!loading() || feed()}
        fallback={
          <div class="flex flex-col gap-7 pt-2">
            <div class="vy-skeleton h-[250px] w-full rounded-[16px]" />
            <div class="grid grid-cols-1 gap-2 lg:grid-cols-2">
              <For each={[1, 2, 3, 4, 5, 6]}>
                {() => <div class="vy-skeleton h-14 rounded-[8px]" />}
              </For>
            </div>
            <div class="flex gap-3.5 overflow-hidden">
              <For each={[1, 2, 3, 4, 5]}>
                {() => <div class="vy-skeleton h-[200px] w-[168px] shrink-0 rounded-[10px]" />}
              </For>
            </div>
          </div>
        }
      >
        {/* Hero spotlight */}
        <Show when={heroTrack()}>
          {(hero) => (
            <section class="vy-hero-card p-8">
              <div class="vy-hero-wash" aria-hidden="true" />
              <div class="relative z-10 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-8">
                <div class="flex min-w-0 flex-col items-start gap-3">
                  <span class="rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-[10.5px] font-semibold tracking-[0.08em] text-white/85 uppercase">
                    Global #1 Spotlight
                  </span>
                  <h1 class="line-clamp-2 text-[clamp(28px,3.8vw,44px)] leading-[1.04] font-bold tracking-[-0.035em] text-white">
                    {hero().title}
                  </h1>
                  <p class="text-[16px] font-medium text-white/70">{joinArtists(hero().artists)}</p>
                  <div class="mt-3 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      class="vy-btn vy-btn-primary"
                      onPointerEnter={() => playerStore.prefetchTrack(hero())}
                      onClick={() => void playerStore.playTrack(hero(), feed()?.globalTracks)}
                    >
                      <Play size={16} fill="currentColor" />
                      Play Now
                    </button>
                    <button
                      type="button"
                      class="vy-btn"
                      onClick={() => playerStore.addToQueue(hero())}
                    >
                      Add to Queue
                    </button>
                  </div>
                </div>
                <div class="vy-hero-art size-[218px] shrink-0 overflow-hidden rounded-[16px] shadow-[0_24px_56px_-14px_rgba(0,0,0,0.88)] transition-transform duration-300 hover:scale-[1.03]">
                  <Artwork src={hero().thumb} alt={hero().title} class="size-full rounded-[16px]" priority />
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
              <For each={libraryStore.history().slice(0, 14)}>
                {(track) => (
                  <button
                    type="button"
                    onClick={() => void playerStore.playTrack(track, libraryStore.history())}
                    class="vy-card group flex w-[144px] flex-col gap-2 rounded-[10px] p-1.5 text-left transition-colors hover:bg-white/[0.06]"
                  >
                    <div class="relative overflow-hidden rounded-[8px] shadow-md">
                      <Artwork src={track.thumb} alt={track.title} size={132} class="rounded-[8px] transition-transform duration-300 group-hover:scale-[1.04]" />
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
                class="text-[12.5px] font-medium text-[#ff4f62] transition-opacity hover:opacity-80"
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
