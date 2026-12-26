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
      class="vy-palette"
      aria-label="Quick Actions"
      onClose={() => uiStore.setPaletteOpen(false)}
      onClick={(e) => {
        if (e.target === dialogRef) close();
      }}
    >
      <div class="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
        <Search size={17} class="shrink-0 text-white/50" />
        <input
          ref={inputRef}
          type="search"
          autocomplete="off"
          autocapitalize="off"
          spellcheck={false}
          value={query()}
          onInput={(e) => handleInput(e.currentTarget.value)}
          placeholder="Search songs or jump to a page..."
          class="w-full bg-transparent text-[14.5px] text-white outline-none placeholder:text-white/40"
        />
        <kbd class="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/55">ESC</kbd>
      </div>

      <div class="max-h-[380px] overflow-y-auto p-2">
        <Show when={results().length > 0}>
          <div class="px-2.5 py-1.5 text-[10.5px] font-semibold tracking-wider text-white/40 uppercase">Songs</div>
          <For each={results()}>
            {(track) => (
              <button
                type="button"
                class="flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left transition-colors hover:bg-white/10"
                onClick={() => {
                  void playerStore.playTrack(track, results());
                  close();
                }}
              >
                <Play size={14} class="shrink-0 text-[#ff4f62]" fill="currentColor" />
                <div class="min-w-0 flex-1">
                  <div class="truncate text-[13.5px] font-medium text-white">{track.title}</div>
                  <div class="truncate text-[11.5px] text-white/55">{joinArtists(track.artists)}</div>
                </div>
              </button>
            )}
          </For>
        </Show>

        <div class="px-2.5 py-1.5 text-[10.5px] font-semibold tracking-wider text-white/40 uppercase">Navigate</div>
        <For each={quickNav}>
          {(item) => (
            <button
              type="button"
              class="flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left text-[13.5px] text-white/85 transition-colors hover:bg-white/10 hover:text-white"
              onClick={() => {
                navigate(item.path);
                close();
              }}
            >
              <item.Icon size={15} class="text-white/55" />
              <span>{item.label}</span>
            </button>
          )}
        </For>
      </div>
    </dialog>
  );
}
