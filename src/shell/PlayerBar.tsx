import { A } from '@solidjs/router';
import { artistPath, trackPath } from '@/lib/navigation';
import { createSignal, For, Show } from 'solid-js';
import { Artwork } from '@/components/Artwork';
import { playerStore as p } from '@/store/player';
import { uiStore } from '@/store/ui';
import { Favorite, TrackMenu, Transport, VolumeControl, Scrubber } from '@/components/PlayerControls';
import { List, LyricsSymbol, Volume2, VyuneMark } from '@/components/symbols/SfIcons';
export function PlayerBar() {
  const [volumeOpen, setVolumeOpen] = createSignal(false);
  return (
    <footer class="pc-dock pc-dock-glass" aria-label="Audio player">
      <Transport compact />
      <Show
        when={p.current()}
        fallback={
          <div class="pc-dock-idle" aria-label="Ready to play">
            <VyuneMark />
          </div>
        }
      >
        {(track) => (
          <div class="pc-dock-credit">
            <button
              aria-label={'Open full screen player for ' + track().title}
              onClick={() => uiStore.setFullscreen(true)}
            >
              <Artwork src={track().thumb} alt="" size={38} class="rounded-[8px]" />
            </button>
            <span>
              <strong>
                <A
                  href={trackPath(track()) || '#'}
                  onClick={(e) => {
                    if (!trackPath(track())) e.preventDefault();
                  }}
                >
                  {track().title}
                </A>
              </strong>
              <small>
                <For each={track().artists}>
                  {(name, i) => (
                    <>
                      <Show when={i() > 0}>, </Show>
                      <A href={artistPath(name, track().artistIds?.[i()])}>{name}</A>
                    </>
                  )}
                </For>
              </small>
            </span>
          </div>
        )}
      </Show>
      <div class="pc-dock-tools">
        <Show when={p.current()}>
          <Favorite />
          <button
            class="pc-icon"
            aria-label="Toggle lyrics panel"
            aria-pressed={uiStore.sidePanel() === 'lyrics'}
            onClick={() => uiStore.toggleSidePanel('lyrics')}
          >
            <LyricsSymbol size={21} active={uiStore.sidePanel() === 'lyrics'} />
          </button>
          <TrackMenu />
        </Show>
        <button
          class="pc-icon"
          aria-label="Toggle queue panel"
          aria-pressed={uiStore.sidePanel() === 'up-next'}
          onClick={() => uiStore.toggleSidePanel('up-next')}
        >
          <List size={21} />
        </button>
        <div
          class="pc-menu-anchor"
          onFocusOut={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setVolumeOpen(false);
          }}
        >
          <button
            class="pc-icon"
            aria-label="Volume and progress"
            aria-expanded={volumeOpen()}
            onClick={() => setVolumeOpen((v) => !v)}
          >
            <Volume2 size={22} />
          </button>
          <Show when={volumeOpen()}>
            <div class="pc-volume-pop pc-reading-glass">
              <VolumeControl />
              <Show when={p.current()}>
                <Scrubber />
              </Show>
            </div>
          </Show>
        </div>
      </div>
    </footer>
  );
}
