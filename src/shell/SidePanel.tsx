import { Show } from 'solid-js';
import { X } from '@/components/symbols/SfIcons';
import { QueueList } from '@/components/QueueList';
import { LyricsView } from './LyricsView';
import { uiStore } from '@/store/ui';
import { playerStore as p } from '@/store/player';
export function SidePanel() {
  return (
    <Show when={uiStore.sidePanel()}>
      <aside class="pc-side-panel pc-reading-glass">
        <header>
          <div class="pc-capsule">
            <button
              aria-pressed={uiStore.sidePanel() === 'lyrics'}
              onClick={() => uiStore.setSidePanel('lyrics')}
            >
              Lyrics
            </button>
            <button
              aria-pressed={uiStore.sidePanel() === 'up-next'}
              onClick={() => uiStore.setSidePanel('up-next')}
            >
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
        <Show when={uiStore.sidePanel() === 'lyrics'} fallback={<QueueList compact />}>
          <LyricsView />
          <small class="pc-provider-caption">{p.lyrics()?.source || 'Automatic'}</small>
        </Show>
      </aside>
    </Show>
  );
}
