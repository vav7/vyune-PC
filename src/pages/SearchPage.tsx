import { createSignal, For, onMount, Show } from 'solid-js';
import { A, useSearchParams } from '@solidjs/router';
import { Play, Search, X } from 'lucide-solid';
import { Artwork } from '@/components/Artwork';
import { MediaCard } from '@/components/MediaCard';
import { TrackRow } from '@/components/TrackRow';
import { api } from '@/lib/api';
import { joinArtists } from '@/lib/format';
import type { RichSuggestions, SearchResults } from '@/lib/types';
import { playerStore } from '@/store/player';

const searchCache = new Map<string, SearchResults>();
const sugCache = new Map<string, RichSuggestions>();
if (typeof window !== 'undefined') {
  window.addEventListener('vyune:cache-cleared', () => {
    searchCache.clear();
    sugCache.clear();
  });
}

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const initialQ = typeof params.q === 'string' ? params.q : '';
  const [query, setQuery] = createSignal(initialQ);
  const [results, setResults] = createSignal<SearchResults | null>(
    initialQ ? searchCache.get(initialQ.toLowerCase()) ?? null : null,
  );
  const [suggestions, setSuggestions] = createSignal<RichSuggestions | null>(
    initialQ ? sugCache.get(initialQ.toLowerCase()) ?? null : null,
  );
  const [showDropdown, setShowDropdown] = createSignal(false);
  const [loading, setLoading] = createSignal(false);

  let sugTimer: number | undefined;
  let searchTimer: number | undefined;
  let searchSeq = 0;
  let sugSeq = 0;

  const fetchSuggestions = async (q: string) => {
    const clean = q.trim();
    if (!clean) {
      setSuggestions(null);
      return;
    }
    const key = clean.toLowerCase();
    const hit = sugCache.get(key);
    if (hit) {
      setSuggestions(hit);
      if (hit.tracks[0]) playerStore.prefetchTrack(hit.tracks[0]);
      return;
    }
    const seq = ++sugSeq;
    try {
      const payload = await api.getSuggestions(clean);
      if (seq === sugSeq) {
        sugCache.set(key, payload);
        setSuggestions(payload);
        // Pre-warm the top 3 instant suggestions so clicking plays immediately
        for (const t of payload.tracks.slice(0, 3)) {
          playerStore.prefetchTrack(t);
        }
      }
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
    const cached = searchCache.get(key);
    if (cached) {
      setResults(cached);
      setLoading(false);
      if (cached.tracks[0]) playerStore.prefetchTrack(cached.tracks[0]);
      return;
    }

    const seq = ++searchSeq;
    setLoading(true);
    try {
      const res = await api.searchAll(clean);
      if (seq === searchSeq) {
        searchCache.set(key, res);
        setResults(res);
        if (res.tracks[0]) playerStore.prefetchTrack(res.tracks[0]);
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
      setSuggestions(null);
      setResults(null);
      setShowDropdown(false);
      setLoading(false);
      setParams({ q: undefined }, { replace: true });
      return;
    }

    setShowDropdown(true);
    // Fast live YouTube Music suggestions (queries + playable tracks + artists/albums)
    sugTimer = window.setTimeout(() => void fetchSuggestions(val), 80);
    // Full filtered search shortly after typing settles
    searchTimer = window.setTimeout(() => {
      setParams({ q: val }, { replace: true });
      void runSearch(val);
    }, 280);
  };

  const submitQuery = (q: string) => {
    window.clearTimeout(searchTimer);
    window.clearTimeout(sugTimer);
    setQuery(q);
    setShowDropdown(false);
    setParams({ q: q || undefined }, { replace: true });
    void runSearch(q);
  };

  const cardHref = (item: { kind: string; id: string; title: string; subtitle: string; source: string }) => {
    if (item.kind === 'artist') return `/artist/${encodeURIComponent(item.id)}?name=${encodeURIComponent(item.title)}`;
    if (item.kind === 'album') {
      return `/album/${encodeURIComponent(item.id)}?title=${encodeURIComponent(item.title)}&subtitle=${encodeURIComponent(item.subtitle)}`;
    }
    return `/playlist/${encodeURIComponent(item.id)}?source=${item.source}`;
  };

  return (
    <div class="flex flex-col gap-6 px-6 pt-3 pb-32">
      <div class="relative flex flex-col gap-3">
        <h1 class="text-[28px] font-bold tracking-[-0.03em] text-white">Search</h1>

        <div class="relative max-w-[600px]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitQuery(query());
            }}
            class="flex h-12 items-center gap-3 rounded-full border border-white/14 bg-white/[0.08] px-4 transition-colors focus-within:border-white/32 focus-within:bg-white/[0.11]"
          >
            <Search size={17} class="shrink-0 text-white/55" />
            <input
              type="search"
              autocomplete="off"
              autocapitalize="off"
              spellcheck={false}
              value={query()}
              onFocus={() => query().trim() && setShowDropdown(true)}
              onBlur={() => window.setTimeout(() => setShowDropdown(false), 160)}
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

          {/* Rich InnerTube Live Suggestions Dropdown */}
          <Show when={showDropdown() && suggestions()}>
            {(sug) => (
              <Show when={sug().queries.length > 0 || sug().tracks.length > 0 || sug().cards.length > 0}>
                <div class="absolute inset-x-0 top-[calc(100%+8px)] z-40 max-h-[62vh] overflow-y-auto rounded-[18px] border border-white/14 bg-[#141319]/95 p-2 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.85)] backdrop-blur-2xl">
                <For each={sug().queries.slice(0, 4)}>
                  {(q) => (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        submitQuery(q);
                      }}
                      class="flex h-9 w-full items-center gap-3 rounded-[10px] px-3 text-left text-[13.5px] text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white"
                    >
                      <Search size={14} class="shrink-0 text-white/45" />
                      <span class="truncate">{q}</span>
                    </button>
                  )}
                </For>

                <Show when={sug().tracks.length > 0}>
                  <div class="my-1 border-t border-white/[0.08]" />
                  <For each={sug().tracks.slice(0, 4)}>
                    {(track) => (
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setShowDropdown(false);
                          void playerStore.playTrack(track, sug().tracks);
                        }}
                        class="group flex w-full items-center gap-3 rounded-[10px] p-1.5 text-left transition-colors hover:bg-white/[0.08]"
                      >
                        <div class="relative shrink-0">
                          <Artwork src={track.thumb} alt={track.title} size={40} class="rounded-[6px]" />
                          <span class="absolute inset-0 grid place-items-center rounded-[6px] bg-black/55 opacity-0 group-hover:opacity-100">
                            <Play size={14} fill="currentColor" />
                          </span>
                        </div>
                        <div class="min-w-0 flex-1">
                          <div class="truncate text-[13.5px] font-medium text-white">{track.title}</div>
                          <div class="truncate text-[11.5px] text-white/55">Song · {joinArtists(track.artists)}</div>
                        </div>
                      </button>
                    )}
                  </For>
                </Show>

                <Show when={sug().cards.length > 0}>
                  <div class="my-1 border-t border-white/[0.08]" />
                  <For each={sug().cards.slice(0, 3)}>
                    {(card) => (
                      <A
                        href={cardHref(card)}
                        onMouseDown={() => setShowDropdown(false)}
                        class="flex w-full items-center gap-3 rounded-[10px] p-1.5 text-left transition-colors hover:bg-white/[0.08]"
                      >
                        <Artwork
                          src={card.thumb}
                          alt={card.title}
                          size={40}
                          class={card.kind === 'artist' ? 'rounded-full' : 'rounded-[6px]'}
                        />
                        <div class="min-w-0 flex-1">
                          <div class="truncate text-[13.5px] font-medium text-white">{card.title}</div>
                          <div class="truncate text-[11.5px] text-white/55 capitalize">{card.subtitle || card.kind}</div>
                        </div>
                      </A>
                    )}
                  </For>
                </Show>
                </div>
              </Show>
            )}
          </Show>
        </div>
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
