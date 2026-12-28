import { opticalGlass } from '@/lib/opticalGlass';
import { createEffect, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { Compass, Heart, Home, ListMusic, Play, Search } from 'lucide-solid';
import { api } from '@/lib/api';
import { joinArtists } from '@/lib/format';
import type { Track } from '@/lib/types';
import { playerStore } from '@/store/player';
import { uiStore } from '@/store/ui';

export function CommandPalette() {
  let dialogRef!: HTMLDialogElement;
  let inputRef!: HTMLInputElement;
  const navigate = useNavigate();

  const [query, setQuery] = createSignal('');
  const [results, setResults] = createSignal<Track[]>([]);
  let debounceTimer: number | undefined;

  const close = () => {
    uiStore.setPaletteOpen(false);
    if (dialogRef?.open) dialogRef.close();
  };

  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      if (playerStore.video() || document.querySelector('[role=alertdialog]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        uiStore.setPaletteOpen(!uiStore.paletteOpen());
      }
    };
    window.addEventListener('keydown', onKey);
    onCleanup(() => window.removeEventListener('keydown', onKey));
  });

  createEffect(() => {
    if (!dialogRef) return;
    if (uiStore.paletteOpen()) {
      if (!dialogRef.open) dialogRef.showModal();
      setQuery('');
      setResults([]);
      requestAnimationFrame(() => inputRef?.focus());
    } else if (dialogRef.open) {
      dialogRef.close();
    }
  });

  const handleInput = (val: string) => {
    setQuery(val);
    window.clearTimeout(debounceTimer);
    if (!val.trim()) {
      setResults([]);
      return;
    }
    debounceTimer = window.setTimeout(async () => {
      try {
        const res = await api.searchAll(val.trim());
        if (query() === val) setResults(res.tracks.slice(0, 6));
      } catch {
        // ignore transient search failures
      }
    }, 180);
  };

  const quickNav = [
    { label: 'Home', path: '/', Icon: Home },
    { label: 'Search', path: '/search', Icon: Search },
    { label: 'Browse', path: '/browse', Icon: Compass },
    { label: 'Favorites', path: '/favorites', Icon: Heart },
    { label: 'Up Next', path: '/queue', Icon: ListMusic },
  ];

  return (
    <dialog
      ref={dialogRef}
      use:opticalGlass="reading"
      class="vy-palette pc-reading-glass"
      aria-label="Quick actions"
      onClose={() => uiStore.setPaletteOpen(false)}
      onClick={(e) => {
        if (e.target === dialogRef) close();
      }}
    >
      <div class="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
        <Search size={17} class="shrink-0 text-[var(--opt-reading-muted)]" />
        <input
          ref={inputRef}
          aria-label="Quick search"
          type="search"
          autocomplete="off"
          autocapitalize="off"
          spellcheck={false}
          value={query()}
          onInput={(e) => handleInput(e.currentTarget.value)}
          placeholder="Search songs or open a page"
          class="w-full bg-transparent text-[14.5px] text-[var(--opt-reading-ink)] outline-none placeholder:text-[var(--opt-reading-muted)]"
        />
        <kbd class="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-[var(--opt-reading-muted)]">
          ESC
        </kbd>
      </div>

      <div class="max-h-[380px] overflow-y-auto p-2 [scrollbar-width:none]">
        <Show when={results().length > 0}>
          <div class="px-2.5 py-1.5 text-[10.5px] font-semibold  text-[var(--opt-reading-muted)] ">
            Songs
          </div>
          <For each={results()}>
            {(track) => (
              <button
                type="button"
                class="flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left transition-colors hover:bg-[var(--opt-hover)]"
                onClick={() => {
                  void playerStore.playTrack(track, results());
                  close();
                }}
              >
                <Play size={14} class="shrink-0 text-[#ff4f62]" fill="currentColor" />
                <div class="min-w-0 flex-1">
                  <div class="truncate text-[13.5px] font-medium text-[var(--opt-reading-ink)]">
                    {track.title}
                  </div>
                  <div class="truncate text-[11.5px] text-[var(--opt-reading-muted)]">
                    {joinArtists(track.artists)}
                  </div>
                </div>
              </button>
            )}
          </For>
        </Show>

        <div class="px-2.5 py-1.5 text-[10.5px] font-semibold  text-[var(--opt-reading-muted)] ">
          Navigate
        </div>
        <For each={quickNav}>
          {(item) => (
            <button
              type="button"
              class="flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left text-[13.5px] text-[var(--opt-reading-ink)] transition-colors hover:bg-[var(--opt-hover)] hover:text-[var(--opt-reading-ink)]"
              onClick={() => {
                navigate(item.path);
                close();
              }}
            >
              <item.Icon size={15} class="text-[var(--opt-reading-muted)]" />
              <span>{item.label}</span>
            </button>
          )}
        </For>
      </div>
    </dialog>
  );
}
