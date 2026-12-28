import { FolderOpen, Search } from 'lucide-solid';
import { libraryStore } from '@/store/library';
import { Popover } from '@kobalte/core/popover';
import { ToolButton } from '@/components/ToolButton';
import { playerPull } from '@/lib/playerMotion';
import { A } from '@solidjs/router';
import { artistPath, trackPath } from '@/lib/navigation';
import { For, Show } from 'solid-js';
import { Artwork } from '@/components/Artwork';
import { playerStore as p } from '@/store/player';
import { uiStore } from '@/store/ui';
import {
  Favorite,
  TrackMenu,
  Transport,
  VolumeControl,
  Scrubber,
} from '@/components/PlayerControls';
import { opticalGlass } from '@/lib/opticalGlass';
import { List, LyricsSymbol, Volume2, VolumeX, Play } from '@/components/symbols/SfIcons';
export function PlayerBar() {
  const recent = () => p.queue()[0] ?? libraryStore.history()[0];

  return (
    <footer
      use:opticalGlass="dock"
      data-empty={!p.current()}
      class="pc-dock pc-dock-glass"
      aria-label="Audio player"
    >
      <Show when={p.current()}>
        <Transport compact />
      </Show>
      <Show
        when={p.current()}
        fallback={
          <div class="pc-dock-idle">
            <Show
              when={recent()}
              fallback={
                <button onClick={() => uiStore.setPaletteOpen(true)}>
                  <Search size={19} /> Find music
                </button>
              }
            >
              {(track) => (
                <button
                  title={track().title}
                  onClick={() =>
                    void p.playTrack(track(), p.queue().length ? p.queue() : libraryStore.history())
                  }
                >
                  <Artwork src={track().thumb} alt="" size={32} class="rounded-[7px]" />
                  <span>
                    <small>{p.queue().length ? 'Up Next' : 'Play again'}</small>
                    <strong>{track().title}</strong>
                  </span>
                  <Play size={17} />
                </button>
              )}
            </Show>
          </div>
        }
      >
        {(track) => (
          <div class="pc-dock-media">
            <div class="pc-dock-credit">
              <button
                title="Open Now Playing · Drag up to expand or sideways to change tracks"
                aria-label={'Open full screen player for ' + track().title}
                {...playerPull(
                  true,
                  () => uiStore.setFullscreen(true),
                  (forward) => void (forward ? p.next(false) : p.prev()),
                )}
              >
                <Artwork src={track().thumb} alt="" class="pc-dock-cover" />
              </button>
              <span>
                <strong>
                  <A
                    href={trackPath(track()) || '#'}
                    onClick={(e) => {
                      if (!trackPath(track())) {
                        e.preventDefault();
                        uiStore.setFullscreen(true);
                      }
                    }}
                  >
                    {track().title}
                  </A>
                </strong>
                <small>
                  <Show
                    when={p.status() === 'error' && track().source === 'yt'}
                    fallback={
                      <>
                        <Show when={p.local()}>This device</Show>
                        <For each={track().artists}>
                          {(name, i) => (
                            <>
                              <Show when={i() > 0}>, </Show>
                              <A href={artistPath(name, track().artistIds?.[i()])}>{name}</A>
                            </>
                          )}
                        </For>
                      </>
                    }
                  >
                    <button onClick={() => p.watch(track())}>Open video player</button>
                  </Show>
                </small>
              </span>
              <TrackMenu class="pc-dock-options" />
            </div>
            <Scrubber />
          </div>
        )}
      </Show>
      <div class="pc-dock-tools">
        <ToolButton label="Open media file" hint="Open audio or video" action={p.openFile}>
          <FolderOpen size={19} />
        </ToolButton>
        <Show when={p.current()}>
          <Show when={p.current()?.source !== 'local'}>
            <Favorite />
          </Show>
          <ToolButton
            label="Toggle lyrics panel"
            hint="Lyrics"
            pressed={uiStore.sidePanel() === 'lyrics'}
            action={() => uiStore.toggleSidePanel('lyrics')}
          >
            <LyricsSymbol size={23} active={uiStore.sidePanel() === 'lyrics'} />
          </ToolButton>
        </Show>
        <ToolButton
          label="Toggle queue panel"
          hint="Up Next"
          pressed={uiStore.sidePanel() === 'up-next'}
          action={() => uiStore.toggleSidePanel('up-next')}
        >
          <List size={21} />
        </ToolButton>
        <Popover placement="top-end" gutter={14} modal={false}>
          <Popover.Trigger class="pc-icon" aria-label="Show volume controls">
            <Show when={p.muted() || p.volume() === 0} fallback={<Volume2 size={22} />}>
              <VolumeX size={22} />
            </Show>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content class="pc-volume-pop" aria-label="Volume controls">
              <div class="pc-reading-glass pc-popup" data-open="true" use:opticalGlass="reading">
                <VolumeControl />
              </div>
            </Popover.Content>
          </Popover.Portal>
        </Popover>
      </div>
    </footer>
  );
}
