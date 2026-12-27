import { createEffect, createSignal, Show } from 'solid-js';
import { X } from '@/components/symbols/SfIcons';
import { QueueList } from '@/components/QueueList';
import { LyricsSourceMenu } from './LyricsSourceMenu';
import { LyricsView } from './LyricsView';
import { uiStore } from '@/store/ui';
import { playerStore as p } from '@/store/player';
import { exitPresence } from '@/lib/exitPresence';
export function SidePanel() {
  const open = () => !!uiStore.sidePanel();
  const present = exitPresence(open);
  const [mode, setMode] = createSignal<'lyrics' | 'up-next'>('lyrics');
  createEffect(() => {
    const value = uiStore.sidePanel();
    if (value) setMode(value);
  });
  return (
    <Show when={present()}>
      <aside
        class="pc-side-panel pc-reading-glass"
        data-open={open()}
        inert={!open()}
        aria-label={mode() === 'lyrics' ? 'Lyrics panel' : 'Up Next panel'}
      >
        <header>
          <div class="pc-capsule">
            <button aria-pressed={mode() === 'lyrics'} onClick={() => uiStore.setSidePanel('lyrics')}>
              Lyrics
            </button>
            <button aria-pressed={mode() === 'up-next'} onClick={() => uiStore.setSidePanel('up-next')}>
              Up Next
            </button>
          </div>
          <button
            class="pc-icon"
            aria-label="Close side panel"
            onClick={() => uiStore.setSidePanel(null)}
          >
            <X size={20} />
          </button>
        </header>
        <div class="pc-side-content" data-mode={mode()}>
          <Show when={mode() === 'lyrics'} fallback={<QueueList compact />}>
            <Show
              when={p.current()}
              fallback={<p class="pc-lyrics-state">Play a song to see its lyrics.</p>}
            >
              <LyricsView />
              <LyricsSourceMenu />
            </Show>
          </Show>
        </div>
      </aside>
    </Show>
  );
}
