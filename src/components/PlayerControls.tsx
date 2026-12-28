import { MonitorPlay } from 'lucide-solid';
import { GlassPopup } from '@/components/GlassPopup';
import { opticalGlass } from '@/lib/opticalGlass';
import { createEffect, createSignal, Show, type JSX } from 'solid-js';
import { playerStore as p } from '@/store/player';
import { formatTime, formatRemaining } from '@/lib/format';
import {
  Shuffle,
  Repeat,
  Repeat1,
  TransportSymbol,
  Volume,
  Volume2,
  VolumeX,
  Ellipsis,
  Star,
  List,
  ListStart,
  Restart,
  Autoplay,
  Check,
} from './symbols/SfIcons';
import { libraryStore } from '@/store/library';
import { uiStore } from '@/store/ui';
export function Transport(props: { compact?: boolean }) {
  return (
    <div class={props.compact ? 'pc-transport pc-transport-compact' : 'pc-transport'}>
      <Show when={props.compact}>
        <ShuffleControl />
      </Show>
      <button aria-label="Previous" disabled={!p.current()} onClick={() => void p.prev()}>
        <TransportSymbol name="previous" />
      </button>
      <button
        class="pc-play"
        aria-label={p.playing() || p.loading() ? 'Pause' : 'Play'}
        disabled={!p.current()}
        onClick={() => void p.toggle()}
      >
        <Show
          when={p.loading()}
          fallback={<TransportSymbol name={p.playing() ? 'pause' : 'play'} />}
        >
          <span class="pc-spinner" />
        </Show>
      </button>
      <button aria-label="Next" disabled={!p.current()} onClick={() => void p.next(false)}>
        <TransportSymbol name="next" />
      </button>
      <Show when={props.compact}>
        <RepeatControl />
      </Show>
    </div>
  );
}
export function ShuffleControl() {
  return (
    <button aria-label="Shuffle" aria-pressed={p.shuffle()} onClick={() => p.toggleShuffle()}>
      <Shuffle size={21} />
    </button>
  );
}
export function RepeatControl() {
  return (
    <button aria-label="Repeat" aria-pressed={p.repeat() !== 0} onClick={() => p.cycleRepeat()}>
      <Show when={p.repeat() === 2} fallback={<Repeat size={21} />}>
        <Repeat1 size={21} />
      </Show>
    </button>
  );
}
function GlassRange(props: { progress: number; children: JSX.Element; visible?: boolean }) {
  const percent = () => Math.max(0, Math.min(1, props.progress || 0));
  return (
    <div
      class="pc-range-field relative min-w-0 w-full"
      data-thumb-visible={!!props.visible}
      style={{
        '--range-fill': percent() * 100 + '%',
        '--thumb-offset': (0.5 - percent()) * 16 + 'px',
      }}
    >
      {props.children}
      <span use:opticalGlass="thumb" aria-hidden="true" class="pc-range-lens" />
    </div>
  );
}
export function Favorite() {
  const liked = () => !!p.current() && libraryStore.isFavorite(p.current()!.id);
  return (
    <button
      class="pc-icon pc-favorite"
      aria-label="Favorite"
      aria-pressed={liked()}
      disabled={!p.current()}
      onClick={() => {
        const t = p.current();
        if (t) void libraryStore.toggleFavorite(t);
      }}
    >
      <Star size={23} selected={liked()} />
    </button>
  );
}
export function Scrubber() {
  const [drag, setDrag] = createSignal<number | null>(null);
  createEffect(() => {
    p.current()?.id;
    setDrag(null);
  });
  const pos = () => drag() ?? p.visualPosition(),
    duration = () => p.durationSec() || 0;
  return (
    <div class="pc-seek">
      <GlassRange progress={pos() / Math.max(1, duration())}>
        <input
          type="range"
          aria-label="Seek position"
          aria-valuetext={formatTime(pos()) + ' of ' + formatTime(duration())}
          onPointerCancel={() => setDrag(null)}
          min={0}
          max={duration() || 1}
          step=".1"
          value={pos()}
          disabled={!p.current() || !duration()}
          onInput={(e) => setDrag(Number(e.currentTarget.value))}
          onChange={(e) => {
            const v = Number(e.currentTarget.value);
            setDrag(null);
            void p.seek(v);
          }}
        />
      </GlassRange>
      <div class="pc-seek-times">
        <span>{formatTime(pos())}</span>
        <span>{formatRemaining(pos(), duration())}</span>
      </div>
    </div>
  );
}
export function VolumeControl() {
  return (
    <div class="pc-volume">
      <button aria-label={p.muted() ? 'Unmute' : 'Mute'} onClick={() => void p.toggleMute()}>
        <Show when={p.muted()} fallback={<Volume size={19} />}>
          <VolumeX size={19} />
        </Show>
      </button>
      <GlassRange progress={p.volume()} visible>
        <input
          type="range"
          min="0"
          max="1"
          step=".01"
          aria-label="Volume"
          aria-valuetext={Math.round(p.volume() * 100) + '%'}
          value={p.volume()}
          onInput={(e) => void p.setVolume(Number(e.currentTarget.value))}
        />
      </GlassRange>
      <Volume2 size={19} />
    </div>
  );
}
export function TrackMenu(props: { class?: string; onQueue?: () => void }) {
  let root!: HTMLDivElement;
  const [open, setOpen] = createSignal(false);
  const close = () => setOpen(false);
  const liked = () => !!p.current() && libraryStore.isFavorite(p.current()!.id);
  return (
    <div
      ref={root}
      class={`pc-menu-anchor ${props.class ?? ''}`}
      onFocusOut={(e) => {
        if (!root.contains(e.relatedTarget as Node)) close();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open()) {
          e.stopPropagation();
          close();
          root.querySelector('button')?.focus();
        }
      }}
    >
      <button
        aria-label="More options"
        aria-expanded={open()}
        use:opticalGlass="control"
        class="pc-icon pc-control-glass"
        disabled={!p.current()}
        onClick={() => setOpen(!open())}
      >
        <Ellipsis size={22} />
      </button>
      <GlassPopup open={open()} class="pc-track-menu" label="Track actions">
        <button
          onClick={() => {
            const t = p.current();
            if (t) p.playNext(t);
            close();
          }}
        >
          <ListStart size={20} /> Play next
        </button>
        <Show when={!p.local()}>
          <button
            onClick={() => {
              const t = p.current();
              if (t) void libraryStore.toggleFavorite(t);
              close();
            }}
          >
            <Star size={20} selected={liked()} />{' '}
            {liked() ? 'Remove from Favorites' : 'Add to Favorites'}
          </button>
        </Show>
        <button
          onClick={() => {
            if (props.onQueue) props.onQueue();
            else uiStore.toggleSidePanel('up-next');
            close();
          }}
        >
          <List size={20} /> Up Next
        </button>
        <Show when={p.current()?.source === 'yt'}>
          <button
            onClick={() => {
              const track = p.current();
              close();
              if (track) p.watch(track);
            }}
          >
            <MonitorPlay size={20} /> Open video player
          </button>
        </Show>
        <button aria-pressed={p.autoplay()} onClick={() => p.setAutoplay(!p.autoplay())}>
          <Autoplay size={20} /> Autoplay
          <Show when={p.autoplay()}>
            <Check size={16} />
          </Show>
        </button>
        <button
          onClick={() => {
            void p.seek(0);
            close();
          }}
        >
          <Restart size={20} /> Restart track
        </button>
      </GlassPopup>
    </div>
  );
}
