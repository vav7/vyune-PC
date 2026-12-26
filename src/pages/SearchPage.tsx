import { createSignal, For, onMount, Show } from 'solid-js';
import { useSearchParams } from '@solidjs/router';
import { Search, X } from 'lucide-solid';
import { MediaCard } from '@/components/MediaCard';
import { TrackRow } from '@/components/TrackRow';
import { api } from '@/lib/api';
import type { SearchResults } from '@/lib/types';

// Tiny in-memory cache for zero-lag repeat searches & instant back-navigation
const memCache = new Map<string, SearchResults>();

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const initialQ = typeof params.q === 'string' ? params.q : '';
  const [query, setQuery] = createSignal(initialQ);
  const [results, setResults] = createSignal<SearchResults | null>(
    initialQ ? memCache.get(initialQ.toLowerCase()) ?? null : null,
  );
  const [suggestions, setSuggestions] = createSignal<string[]>([]);
  const [loading, setLoading] = createSignal(false);

  let sugTimer: number | undefined;
  let searchTimer: number | undefined;
  let searchSeq = 0;
  let sugSeq = 0;

  const fetchSuggestions = async (q: string) => {
    const clean = q.trim();
    if (!clean) {
      setSuggestions([]);
      return;
    }
    const seq = ++sugSeq;
    try {
      const list = await api.getSuggestions(clean);
      if (seq === sugSeq) setSuggestions(list.slice(0, 6));
    } catch {
      // ignore transient errors
    }
  };

  const runSearch = async (q: string) => {
    const clean = q.trim();
    if (!clean) {
      setResults(null);
      setLoading(false);
      return;
    }
    const key = clean.toLowerCase();
    const cached = memCache.get(key);
    if (cached) {
      setResults(cached);
      setLoading(false);
      return;
    }

    const seq = ++searchSeq;
    setLoading(true);
    try {
      const res = await api.searchAll(clean);
      if (seq === searchSeq) {
        memCache.set(key, res);
        setResults(res);
      }
    } catch {
      if (seq === searchSeq) setResults(null);
    } finally {
      if (seq === searchSeq) setLoading(false);
    }
  };

  onMount(() => {
    if (initialQ) {
      void runSearch(initialQ);
      void fetchSuggestions(initialQ);
    }
  });

  const onInput = (val: string) => {
    setQuery(val);
    window.clearTimeout(sugTimer);
    window.clearTimeout(searchTimer);

    if (!val.trim()) {
      setSuggestions([]);
      setResults(null);
      setLoading(false);
      setParams({ q: undefined }, { replace: true });
      return;
    }

    // Fast autocomplete suggestions (90ms)
    sugTimer = window.setTimeout(() => void fetchSuggestions(val), 90);
    // Debounced full search (260ms) — zero redundant URL churn
    searchTimer = window.setTimeout(() => {
      setParams({ q: val }, { replace: true });
      void runSearch(val);
    }, 260);
  };

  const submitQuery = (q: string) => {
    window.clearTimeout(searchTimer);
    window.clearTimeout(sugTimer);
    setQuery(q);
    setParams({ q: q || undefined }, { replace: true });
    void runSearch(q);
  };

  return (
    <div class="flex flex-col gap-6 px-6 pt-3 pb-28">
      <div class="flex flex-col gap-3">
        <h1 class="text-[28px] font-bold tracking-[-0.03em] text-white">Search</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuery(query());
          }}
          class="relative flex h-12 max-w-[580px] items-center gap-3 rounded-full border border-white/14 bg-white/[0.07] px-4 transition-colors focus-within:border-white/35 focus-within:bg-white/[0.10]"
        >
          <Search size={17} class="shrink-0 text-white/55" />
          <input
            type="search"
            value={query()}
            onInput={(e) => onInput(e.currentTarget.value)}
            placeholder="Songs, artists, albums, or playlists…"
            autofocus
            class="w-full bg-transparent text-[14.5px] text-white outline-none placeholder:text-white/40"
          />
          <Show when={loading()}>
            <span class="size-4 shrink-0 animate-spin rounded-full border-2 border-white/20 border-t-white/80" />
          </Show>
          <Show when={query()}>
            <button
              type="button"
              aria-label="Clear search"
              class="vy-icon-btn !h-7 !w-7"
              onClick={() => onInput('')}
            >
              <X size={14} />
            </button>
          </Show>
        </form>

        <Show when={suggestions().length > 0}>
          <div class="flex flex-wrap gap-2">
            <For each={suggestions()}>
              {(s) => (
                <button
                  type="button"
                  onClick={() => submitQuery(s)}
                  class="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[12px] text-white/75 transition-colors hover:bg-white/[0.14] hover:text-white"
                >
                  {s}
                </button>
              )}
            </For>
          </div>
        </Show>
      </div>

      <Show when={results()}>
        {(data) => (
          <div class="flex flex-col gap-9">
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

            <Show when={data().albums.length > 0}>
              <section class="flex flex-col gap-3">
                <h2 class="text-[19px] font-bold tracking-[-0.02em] text-white">Albums & Singles</h2>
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
