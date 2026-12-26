import { createSignal, Show } from 'solid-js';
import {
  ChevronDown,
  Heart,
  MicVocal,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
} from 'lucide-solid';
import { Artwork } from '@/components/Artwork';
import { formatRemaining, formatTime, joinArtists } from '@/lib/format';
import { libraryStore } from '@/store/library';
import { playerStore } from '@/store/player';
import { uiStore } from '@/store/ui';
import { LyricsView } from './LyricsView';

export function FullScreenPlayer() {
  const [showLyrics, setShowLyrics] = createSignal(true);
  const cur = () => playerStore.current();

  const progress = () => {
    const d = playerStore.durationSec();
    return d > 0 ? Math.max(0, Math.min(1, playerStore.positionSec() / d)) : 0;
  };

  const onSeek = (e: MouseEvent) => {
    const d = playerStore.durationSec();
    if (d <= 0) return;
    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    void playerStore.seek(frac * d);
  };

  return (
    <Show when={uiStore.fullscreen() && cur()}>
      {(track) => {
        const liked = () => libraryStore.isFavorite(track().id);
        return (
          <div class="vy-fs-enter fixed inset-0 z-[100] flex flex-col overflow-hidden bg-[#07060a]">
            {/* Clean non-grainy drifting cover-art mesh */}
            <div class="vy-ambient-bg" aria-hidden="true">
              <div class="vy-orb vy-orb-a" style={{ opacity: '0.58' }} />
              <div class="vy-orb vy-orb-b" style={{ opacity: '0.42' }} />
              <div class="vy-orb vy-orb-c" style={{ opacity: '0.18' }} />
              <div class="vy-ambient-scrim" />
            </div>

            {/* Top bar */}
            <div class="relative z-10 flex h-14 shrink-0 items-center justify-between px-6">
              <button
                type="button"
                aria-label="Exit full screen player"
                class="vy-icon-btn bg-white/[0.08]"
                onClick={() => uiStore.setFullscreen(false)}
              >
                <ChevronDown size={20} />
              </button>
              <button
                type="button"
                aria-label="Toggle lyrics"
                aria-pressed={showLyrics()}
                class="vy-icon-btn bg-white/[0.08]"
                onClick={() => setShowLyrics((v) => !v)}
              >
                <MicVocal size={16} />
              </button>
            </div>

            {/* Stage */}
            <div
              class={`vy-fs-grid relative z-10 mx-auto grid min-h-0 w-full max-w-[1160px] flex-1 items-center gap-12 px-10 pb-10 ${
                showLyrics() ? 'grid-cols-[minmax(300px,420px)_minmax(0,1fr)]' : 'grid-cols-1 place-items-center'
              }`}
            >
              {/* Artwork + controls column */}
              <div class="flex w-full max-w-[400px] flex-col gap-6">
                <div
                  data-playing={playerStore.playing() ? 'true' : 'false'}
                  class="vy-fs-art overflow-hidden rounded-[16px] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.85)]"
                >
                  <Artwork src={track().thumb} alt={track().title} class="aspect-square w-full rounded-[16px]" priority />
                </div>

                <div class="flex items-center justify-between gap-4">
                  <div class="min-w-0">
                    <h2 class="truncate text-[22px] font-bold tracking-[-0.02em] text-white">{track().title}</h2>
                    <p class="truncate text-[14.5px] text-white/60">{joinArtists(track().artists)}</p>
                  </div>
                  <button
                    type="button"
                    aria-label={liked() ? 'Remove from favorites' : 'Add to favorites'}
                    aria-pressed={liked()}
                    class={`vy-icon-btn ${liked() ? '!text-[#ff4f62]' : ''}`}
                    onClick={() => void libraryStore.toggleFavorite(track())}
                  >
                    <Heart size={20} fill={liked() ? 'currentColor' : 'none'} />
                  </button>
                </div>

                {/* Scrubber */}
                <div>
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label="Seek position"
                    onClick={onSeek}
                    class="flex h-4 cursor-pointer items-center"
                  >
                    <div class="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                      <div class="h-full rounded-full bg-white" style={{ width: `${progress() * 100}%` }} />
                    </div>
                  </div>
                  <div class="mt-1 flex justify-between text-[11.5px] tabular-nums text-white/50">
                    <span>{formatTime(playerStore.positionSec())}</span>
                    <span>{formatRemaining(playerStore.positionSec(), playerStore.durationSec())}</span>
                  </div>
                </div>

                {/* Transport */}
                <div class="flex items-center justify-center gap-4">
                  <button
                    type="button"
                    aria-label="Shuffle"
                    aria-pressed={playerStore.shuffle()}
                    class="vy-icon-btn"
                    onClick={() => playerStore.toggleShuffle()}
                  >
                    <Shuffle size={18} />
                  </button>
                  <button type="button" aria-label="Previous" class="vy-icon-btn !h-12 !w-12" onClick={() => void playerStore.prev()}>
                    <SkipBack size={26} fill="currentColor" />
                  </button>
                  <button
                    type="button"
                    aria-label={playerStore.playing() ? 'Pause' : 'Play'}
                    class="grid size-16 place-items-center rounded-full bg-white text-[#0c0c0e] shadow-xl transition-transform hover:scale-105 active:scale-95"
                    onClick={() => void playerStore.toggle()}
                  >
                    <Show when={playerStore.playing()} fallback={<Play size={28} fill="currentColor" class="translate-x-[2px]" />}>
                      <Pause size={28} fill="currentColor" />
                    </Show>
                  </button>
                  <button type="button" aria-label="Next" class="vy-icon-btn !h-12 !w-12" onClick={() => void playerStore.next(false)}>
                    <SkipForward size={26} fill="currentColor" />
                  </button>
                  <button
                    type="button"
                    aria-label="Repeat"
                    aria-pressed={playerStore.repeat() !== 0}
                    class="vy-icon-btn"
                    onClick={() => playerStore.cycleRepeat()}
                  >
                    <Show when={playerStore.repeat() === 2} fallback={<Repeat size={18} />}>
                      <Repeat1 size={18} />
                    </Show>
                  </button>
                </div>
              </div>

              {/* Lyrics column */}
              <Show when={showLyrics()}>
                <div class="h-full min-h-0 overflow-hidden">
                  <LyricsView large />
                </div>
              </Show>
            </div>
          </div>
        );
      }}
    </Show>
  );
}
