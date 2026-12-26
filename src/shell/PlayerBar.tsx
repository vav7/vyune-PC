import { Show } from 'solid-js';
import {
  ListMusic,
  Maximize2,
  MicVocal,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-solid';
import { Artwork } from '@/components/Artwork';
import { formatRemaining, formatTime, joinArtists } from '@/lib/format';
import { playerStore } from '@/store/player';
import { uiStore } from '@/store/ui';

export function PlayerBar() {
  const cur = () => playerStore.current();
  const progress = () => {
    const d = playerStore.durationSec();
    if (d <= 0) return 0;
    return Math.max(0, Math.min(1, playerStore.positionSec() / d));
  };

  const onSeek = (e: MouseEvent) => {
    const d = playerStore.durationSec();
    if (d <= 0) return;
    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    void playerStore.seek(frac * d);
  };

  return (
    <div class="pointer-events-none fixed inset-x-0 bottom-[16px] z-50 flex justify-center px-4">
      <footer
        aria-label="Audio player"
        class="vy-pill pointer-events-auto flex w-full max-w-[780px] flex-col px-4 pt-2 pb-2"
      >
        <div class="grid grid-cols-[minmax(0,1.2fr)_auto_minmax(0,1fr)] items-center gap-3">
          {/* Active track readout */}
          <Show
            when={cur()}
            fallback={
              <div class="flex items-center gap-2.5 text-white/45">
                <div class="size-10 rounded-[6px] bg-white/[0.06]" />
                <span class="text-[12.5px]">Pick a song to start listening</span>
              </div>
            }
          >
            {(track) => (
              <button
                type="button"
                onClick={() => uiStore.setFullscreen(true)}
                class="group flex min-w-0 items-center gap-2.5 text-left"
                aria-label={`Open full screen player for ${track().title}`}
              >
                <div class="relative shrink-0">
                  <Artwork src={track().thumb} alt={track().title} size={40} class="rounded-[6px]" />
                  <span class="absolute inset-0 grid place-items-center rounded-[6px] bg-black/55 opacity-0 transition-opacity group-hover:opacity-100">
                    <Maximize2 size={13} />
                  </span>
                </div>
                <div class="flex min-w-0 flex-col">
                  <span class="truncate text-[13px] font-semibold text-white">{track().title}</span>
                  <span class="truncate text-[11.5px] text-white/55">{joinArtists(track().artists)}</span>
                </div>
              </button>
            )}
          </Show>

          {/* Transport controls */}
          <div class="flex items-center gap-1">
            <button
              type="button"
              aria-label="Shuffle"
              aria-pressed={playerStore.shuffle()}
              class="vy-icon-btn !h-8 !w-8"
              onClick={() => playerStore.toggleShuffle()}
            >
              <Shuffle size={15} />
            </button>
            <button
              type="button"
              aria-label="Previous"
              disabled={!cur()}
              class="vy-icon-btn"
              onClick={() => void playerStore.prev()}
            >
              <SkipBack size={18} fill="currentColor" />
            </button>
            <button
              type="button"
              aria-label={playerStore.playing() ? 'Pause' : 'Play'}
              disabled={!cur()}
              class="grid size-10 place-items-center rounded-full bg-white text-[#0c0c0e] shadow-md transition-transform hover:scale-105 active:scale-95"
              onClick={() => void playerStore.toggle()}
            >
              <Show
                when={playerStore.loading()}
                fallback={
                  <Show when={playerStore.playing()} fallback={<Play size={18} fill="currentColor" class="translate-x-[1px]" />}>
                    <Pause size={18} fill="currentColor" />
                  </Show>
                }
              >
                <span class="size-4 animate-spin rounded-full border-2 border-black/20 border-t-black" />
              </Show>
            </button>
            <button
              type="button"
              aria-label="Next"
              disabled={!cur()}
              class="vy-icon-btn"
              onClick={() => void playerStore.next(false)}
            >
              <SkipForward size={18} fill="currentColor" />
            </button>
            <button
              type="button"
              aria-label={playerStore.repeat() === 2 ? 'Repeat one' : playerStore.repeat() === 1 ? 'Repeat all' : 'Repeat'}
              aria-pressed={playerStore.repeat() !== 0}
              class="vy-icon-btn !h-8 !w-8"
              onClick={() => playerStore.cycleRepeat()}
            >
              <Show when={playerStore.repeat() === 2} fallback={<Repeat size={15} />}>
                <Repeat1 size={15} />
              </Show>
            </button>
          </div>

          {/* Right tools: Lyrics, Queue, Volume */}
          <div class="flex items-center justify-end gap-1">
            <button
              type="button"
              aria-label="Toggle lyrics panel"
              aria-pressed={uiStore.sidePanel() === 'lyrics'}
              class="vy-icon-btn !h-8 !w-8"
              onClick={() => uiStore.toggleSidePanel('lyrics')}
            >
              <MicVocal size={15} />
            </button>
            <button
              type="button"
              aria-label="Toggle queue panel"
              aria-pressed={uiStore.sidePanel() === 'up-next'}
              class="vy-icon-btn !h-8 !w-8"
              onClick={() => uiStore.toggleSidePanel('up-next')}
            >
              <ListMusic size={15} />
            </button>
            <button
              type="button"
              aria-label={playerStore.muted() ? 'Unmute' : 'Mute'}
              class="vy-icon-btn !h-8 !w-8"
              onClick={() => void playerStore.toggleMute()}
            >
              <Show when={playerStore.muted() || playerStore.volume() === 0} fallback={<Volume2 size={15} />}>
                <VolumeX size={15} />
              </Show>
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={playerStore.muted() ? 0 : playerStore.volume()}
              aria-label="Volume"
              onInput={(e) => void playerStore.setVolume(Number(e.currentTarget.value))}
              class="h-1 w-20 cursor-pointer accent-white"
            />
          </div>
        </div>

        {/* Inline scrubber */}
        <Show when={cur()}>
          <div class="mt-1.5 flex items-center gap-2 px-1">
            <span class="w-9 text-[10.5px] tabular-nums text-white/50">{formatTime(playerStore.positionSec())}</span>
            <div
              role="slider"
              tabIndex={0}
              aria-label="Seek position"
              aria-valuemin={0}
              aria-valuemax={Math.floor(playerStore.durationSec())}
              aria-valuenow={Math.floor(playerStore.positionSec())}
              onClick={onSeek}
              class="group relative flex h-3 flex-1 cursor-pointer items-center"
            >
              <div class="h-[3px] w-full overflow-hidden rounded-full bg-white/15 transition-[height] group-hover:h-[5px]">
                <div
                  class="h-full rounded-full bg-white transition-[width] duration-75"
                  style={{ width: `${progress() * 100}%` }}
                />
              </div>
            </div>
            <span class="w-9 text-right text-[10.5px] tabular-nums text-white/50">
              {formatRemaining(playerStore.positionSec(), playerStore.durationSec())}
            </span>
          </div>
        </Show>
      </footer>
    </div>
  );
}
