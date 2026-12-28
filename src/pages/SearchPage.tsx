import { opticalGlass } from '@/lib/opticalGlass';
import { ShelfRail } from '@/components/ShelfRail';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  onMount,
  on,
  Show,
} from 'solid-js';
import { useNavigate, useSearchParams } from '@solidjs/router';
import { Search, X } from '@/components/symbols/SfIcons';
import { Artwork } from '@/components/Artwork';
import { MediaCard } from '@/components/MediaCard';
import { TrackRow } from '@/components/TrackRow';
import { api } from '@/lib/api';
import { joinArtists } from '@/lib/format';
import type { RichSuggestions, SearchResults, Track, MediaCard as Card } from '@/lib/types';
import { playerStore } from '@/store/player';
import { appearance } from '@/store/appearance';
import BrowsePage from './BrowsePage';
type Choice =
  { kind: 'query'; text: string } | { kind: 'track'; track: Track } | { kind: 'card'; card: Card };
const searchCache = new Map<string, SearchResults>(),
  sugCache = new Map<string, RichSuggestions>();
window.addEventListener('vyune:cache-cleared', () => {
  searchCache.clear();
  sugCache.clear();
});
function put<T>(map: Map<string, T>, key: string, value: T) {
  map.set(key, value);
  while (map.size > 60) map.delete(map.keys().next().value!);
}
const href = (item: Card) =>
  item.kind === 'artist'
    ? '/artist/' + encodeURIComponent(item.id) + '?name=' + encodeURIComponent(item.title)
    : item.kind === 'album'
      ? '/album/' +
        encodeURIComponent(item.id) +
        '?title=' +
        encodeURIComponent(item.title) +
        '&subtitle=' +
        encodeURIComponent(item.subtitle)
      : '/playlist/' + encodeURIComponent(item.id) + '?source=' + encodeURIComponent(item.source);
const filters = ['All', 'Songs', 'Artists', 'Albums', 'Playlists'] as const;
export default function SearchPage() {
  const [params, setParams] = useSearchParams(),
    nav = useNavigate();
  const readQuery = () => (typeof params.q === 'string' ? params.q : '');
  const [query, setQuery] = createSignal(readQuery());
  const [submittedQuery, setSubmittedQuery] = createSignal(readQuery());
  const [results, setResults] = createSignal<SearchResults | null>(null),
    [suggestions, setSuggestions] = createSignal<RichSuggestions | null>(null);
  const [loading, setLoading] = createSignal(false),
    [error, setError] = createSignal(false),
    [open, setOpen] = createSignal(false),
    [selected, setSelected] = createSignal(-1),
    [showAll, setShowAll] = createSignal(false);
  const filter = () => filters.find((f) => f.toLowerCase() === params.filter) || 'All';
  let rev = 0,
    sugTimer: number | undefined,
    blurTimer: number | undefined,
    box!: HTMLDivElement;
  let internalChange = false;
  const clean = () => query().trim(),
    choices = createMemo<Choice[]>(() => {
      const s = suggestions();
      if (!s) return [];
      return [
        ...s.queries.slice(0, 3).map((text) => ({ kind: 'query' as const, text })),
        ...s.tracks.slice(0, 6).map((track) => ({ kind: 'track' as const, track })),
        ...s.cards.slice(0, 2).map((card) => ({ kind: 'card' as const, card })),
      ];
    });
  const matches = (r: number, q: string) => r === rev && clean() === q;
  function clearTimers() {
    clearTimeout(sugTimer);
    clearTimeout(blurTimer);
  }
  async function runSearch(q: string, r: number) {
    if (!q || !matches(r, q)) return;
    const key = q.toLowerCase(),
      hit = searchCache.get(key);
    if (hit) {
      setResults(hit);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(false);
    try {
      const data = await api.searchAll(q);
      if (matches(r, q)) {
        put(searchCache, key, data);
        setResults(data);
      }
    } catch {
      if (matches(r, q)) {
        setError(true);
        setResults(null);
      }
    } finally {
      if (matches(r, q)) setLoading(false);
    }
  }
  async function runSuggestions(q: string, r: number) {
    if (!q || !matches(r, q)) return;
    try {
      const key = q.toLowerCase(),
        data = sugCache.get(key) || (await api.getSuggestions(q));
      if (matches(r, q)) {
        put(sugCache, key, data);
        setSuggestions(data);
        setSelected(-1);
      }
    } catch {}
  }
  function update(val: string, submitted = false) {
    const r = ++rev;
    clearTimers();
    setQuery(val);
    setSuggestions(null);
    setSelected(-1);
    setResults(null);
    setShowAll(false);
    setError(false);
    const q = val.trim();
    setLoading(submitted && !!q);
    setSubmittedQuery(submitted ? q : '');
    setOpen(!submitted && !!q);
    if (!q) {
      setLoading(false);
      internalChange = true;
      setParams({ q: undefined }, { replace: true });
      internalChange = false;
      return;
    }
    if (!submitted) sugTimer = window.setTimeout(() => void runSuggestions(q, r), 80);
    const execute = () => {
      if (!matches(r, q)) return;
      internalChange = true;
      setParams({ q, filter: filter().toLowerCase() }, { replace: true });
      internalChange = false;
      void runSearch(q, r);
    };
    if (submitted) execute();
  }
  // Back/forward and repeat route visits restore selected query and filter.
  onMount(() => {
    box?.closest('main')?.scrollTo({ top: 0 });
    const value = readQuery();
    if (value) update(value, true);
    else box.querySelector('input')?.focus({ preventScroll: true });
  });
  createEffect(
    on(
      readQuery,
      (value) => {
        if (!internalChange && value !== submittedQuery()) update(value, true);
      },
      { defer: true },
    ),
  );
  onCleanup(() => {
    ++rev;
    clearTimers();
    appearance.reportArt(null);
  });
  createEffect(() => {
    const data = results();
    appearance.reportArt(
      data?.tracks.find((t) => t.thumb)?.thumb || data?.albums.find((t) => t.thumb)?.thumb,
    );
  });
  function activate(choice: Choice) {
    setOpen(false);
    if (choice.kind === 'query') {
      update(choice.text, true);
      return;
    }
    if (choice.kind === 'track') {
      void playerStore.playTrack(choice.track, suggestions()?.tracks);
      return;
    }
    nav(href(choice.card));
  }
  function keys(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      setOpen(false);
      e.stopPropagation();
      return;
    }
    if (!open() || !choices().length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setSelected((i) =>
        Math.max(0, Math.min(choices().length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))),
      );
      document.getElementById('pc-suggestion-' + selected())?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && selected() >= 0) {
      e.preventDefault();
      activate(choices()[selected()]);
    }
  }
  const label = (c: Choice) =>
    c.kind === 'query' ? c.text : c.kind === 'track' ? c.track.title : c.card.title;
  return (
    <div class="pc-catalog pc-search-wrapper">
      <div
        class="pc-search-box"
        ref={box}
        onFocusOut={(e) => {
          if (!box.contains(e.relatedTarget as Node))
            blurTimer = window.setTimeout(() => setOpen(false), 120);
        }}
      >
        <form
          use:opticalGlass="control"
          class="pc-search-form"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            update(query(), true);
          }}
        >
          <Search size={19} />
          <input
            type="search"
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
            role="combobox"
            aria-label="Search music"
            aria-autocomplete="list"
            aria-controls="pc-suggestion-list"
            aria-expanded={open() && !!choices().length}
            aria-activedescendant={selected() >= 0 ? 'pc-suggestion-' + selected() : undefined}
            placeholder="Search songs, artists, albums"
            value={query()}
            onInput={(e) => update(e.currentTarget.value)}
            onKeyDown={keys}
            onFocus={() => {
              box?.closest('main')?.scrollTo({ top: 0 });
              if (clean()) {
                setOpen(true);
                void runSuggestions(clean(), rev);
              }
            }}
          />
          <Show when={query()}>
            <button type="button" aria-label="Clear search" onClick={() => update('')}>
              <X size={18} />
            </button>
          </Show>
        </form>
        <Show when={open() && choices().length}>
          <div
            id="pc-suggestion-list"
            role="listbox"
            use:opticalGlass="reading"
            class="pc-search-suggestions pc-reading-glass"
          >
            <For each={choices()}>
              {(choice, i) => (
                <div
                  role="option"
                  id={'pc-suggestion-' + i()}
                  aria-selected={selected() === i()}
                  data-highlighted={selected() === i()}
                  class="pc-suggestion-row"
                  data-kind={choice.kind}
                  onMouseMove={() => setSelected(i())}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => activate(choice)}
                >
                  <Show when={choice.kind !== 'query'} fallback={<Search size={15} />}>
                    <Artwork
                      src={
                        choice.kind === 'track'
                          ? choice.track.thumb
                          : choice.kind === 'card'
                            ? choice.card.thumb
                            : null
                      }
                      alt=""
                      size={44}
                      class="rounded-[6px]"
                    />
                  </Show>
                  <span>
                    <strong>{label(choice)}</strong>
                    <Show when={choice.kind !== 'query'}>
                      <small>
                        {choice.kind === 'track'
                          ? 'Song · ' + joinArtists(choice.track.artists)
                          : choice.kind === 'card'
                            ? choice.card.subtitle
                            : ''}
                      </small>
                    </Show>
                  </span>
                </div>
              )}
            </For>
          </div>
        </Show>
      </div>
      <Show when={submittedQuery()} fallback={<BrowsePage embedded />}>
        <div class="pc-search-filters">
          <For each={filters}>
            {(f) => (
              <button
                aria-pressed={filter() === f}
                onClick={() => {
                  setShowAll(false);
                  setParams({ filter: f.toLowerCase() }, { replace: true });
                }}
              >
                {f}
              </button>
            )}
          </For>
        </div>
        <Show
          when={!loading()}
          fallback={
            <div class="pc-loading">
              <i />
              <i />
            </div>
          }
        >
          <Show
            when={results()}
            fallback={
              <div class="pc-empty">
                {error() ? 'Couldn’t search.' : 'No results found.'}
                <Show when={error()}>
                  <button class="vy-btn" onClick={() => update(query(), true)}>
                    Try again
                  </button>
                </Show>
              </div>
            }
          >
            {(data) => (
              <>
                <Show when={['All', 'Songs'].includes(filter()) && data().tracks.length}>
                  <section class="pc-results-songs">
                    <h2>Songs</h2>
                    <For
                      each={data().tracks.slice(
                        0,
                        filter() === 'All' && !showAll() ? 5 : undefined,
                      )}
                    >
                      {(t) => <TrackRow track={t} queue={data().tracks} showAlbum />}
                    </For>
                    <Show when={filter() === 'All' && data().tracks.length > 5}>
                      <button class="pc-text-action" onClick={() => setShowAll((v) => !v)}>
                        {showAll() ? 'Show fewer songs' : 'Show more songs'}
                      </button>
                    </Show>
                  </section>
                </Show>
                <For
                  each={
                    [
                      ['Artists', data().artists],
                      ['Albums', data().albums],
                      ['Playlists', data().playlists],
                    ] as const
                  }
                >
                  {([name, items]) => (
                    <Show when={items.length && (filter() === 'All' || filter() === name)}>
                      <section>
                        <h2>{name}</h2>
                        <ShelfRail label={name}>
                          <For each={items}>{(item) => <MediaCard item={item} />}</For>
                        </ShelfRail>
                      </section>
                    </Show>
                  )}
                </For>
                <Show
                  when={
                    !data().tracks.length &&
                    !data().artists.length &&
                    !data().albums.length &&
                    !data().playlists.length
                  }
                >
                  <div class="pc-empty">No results found.</div>
                </Show>
              </>
            )}
          </Show>
        </Show>
      </Show>
    </div>
  );
}
