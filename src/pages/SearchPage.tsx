import { createEffect, createSignal, For, Show } from 'solid-js';
import { useSearchParams } from '@solidjs/router';
import { Search, X } from 'lucide-solid';
import { MediaCard } from '@/components/MediaCard';
import { TrackRow } from '@/components/TrackRow';
import { api } from '@/lib/api';
import type { SearchResults } from '@/lib/types';

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = createSignal(typeof params.q === 'string' ? params.q : '');
  const [results, setResults] = createSignal<SearchResults | null>(null);
  const [suggestions, setSuggestions] = createSignal<string[]>([]);
  const [loading, setLoading] = createSignal(false);
  let timer: number | undefined;
  let reqId = 0;

  const runSearch = async (q: string) => {
    const clean = q.trim();
    if (!clean) {
      setResults(null);
      setSuggestions([]);
      return;
    }
    const id = ++reqId;
    setLoading(true);
    try {
      const [res, sug] = await Promise.all([api.searchAll(clean), api.getSuggestions(clean)]);
      if (id === reqId) {
        setResults(res);
        setSuggestions(sug.slice(0, 6));
      }
    } catch {
      if (id === reqId) setResults(null);
    } finally {
      if (id === reqId) setLoading(false);
    }
  };

  createEffect(() => {
    const initial = typeof params.q === 'string' ? params.q : '';
    if (initial && initial !== query()) {
      setQuery(initial);
      void runSearch(initial);
    } else if (initial && !results()) {
      void runSearch(initial);
    }
  });

  const onInput = (val: string) => {
    setQuery(val);
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      setParams({ q: val || undefined });
      void runSearch(val);
    }, 220);
  };

  return (
    <div class="flex flex-col gap-6 px-6 pt-3 pb-28">
      <div class="flex flex-col gap-3">
        <h1 class="text-[28px] font-bold tracking-[-0.03em] text-white">Search</h1>
        <div class="relative flex h-12 max-w-[560px] items-center gap-3 rounded-full border border-white/14 bg-white/[0.07] px-4 focus-within:border-white/35 focus-within:bg-white/[0.10]">
          <Search size={17} class="shrink-0 text-white/55" />
          <input
            type="search"
            value={query()}
            onInput={(e) => onInput(e.currentTarget.value)}
            placeholder="Songs, artists, albums, or playlists…"
            autofocus
            class="w-full bg-transparent text-[14.5px] text-white outline-none placeholder:text-white/40"
          />
          <Show when={query()}>
            <button
              type="button"
              aria-label="Clear search"
              class="vy-icon-btn !h-7 !w-7"
              onClick={() => {
                setQuery('');
                setParams({ q: undefined });
                setResults(null);
                setSuggestions([]);
              }}
            >
              <X size={14} />
            </button>
          </Show>
        </div>

        <Show when={suggestions().length > 0}>
          <div class="flex flex-wrap gap-2">
            <For each={suggestions()}>
              {(s) => (
                <button
                  type="button"
                  onClick={() => {
                    setQuery(s);
                    setParams({ q: s });
                    void runSearch(s);
                  }}
                  class="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[12px] text-white/75 transition-colors hover:bg-white/[0.12] hover:text-white"
                >
                  {s}
                </button>
              )}
            </For>
          </div>
        </Show>
      </div>

      <Show when={loading()}>
        <div class="py-12 text-[13px] text-white/50">Searching…</div>
      </Show>

      <Show when={results()}>
        {(data) => (
          <div class="flex flex-col gap-9">
            <Show when={data().tracks.length > 0}>
              <section class="flex flex-col gap-2">
                <h2 class="text-[19px] font-bold tracking-[-0.02em] text-white">Songs</h2>
                <div class="flex flex-col gap-0.5">
                  <For each={data().tracks}>
                    {(track) => <TrackRow track={track} queue={data().tracks} showAlbum />}
                  </For>
                </div>
              </section>
            </Show>

            <Show when={data().artists.length > 0}>
              <section class="flex flex-col gap-3">
                <h2 class="text-[19px] font-bold tracking-[-0.02em] text-white">Artists</h2>
                <div class="vy-shelf-row">
                  <For each={data().artists}>
                    {(item) => <MediaCard item={item} width={152} />}
                  </For>
                </div>
              </section>
            </Show>

            <Show when={data().albums.length > 0}>
              <section class="flex flex-col gap-3">
                <h2 class="text-[19px] font-bold tracking-[-0.02em] text-white">Albums</h2>
                <div class="vy-shelf-row">
                  <For each={data().albums}>
                    {(item) => <MediaCard item={item} />}
                  </For>
                </div>
              </section>
            </Show>

            <Show when={data().playlists.length > 0}>
              <section class="flex flex-col gap-3">
                <h2 class="text-[19px] font-bold tracking-[-0.02em] text-white">Playlists</h2>
                <div class="vy-shelf-row">
                  <For each={data().playlists}>
                    {(item) => <MediaCard item={item} />}
                  </For>
                </div>
              </section>
            </Show>
          </div>
        )}
      </Show>
    </div>
  );
}
