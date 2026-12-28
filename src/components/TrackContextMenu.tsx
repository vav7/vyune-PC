import { createSignal, onCleanup, onMount, Show } from 'solid-js';
import { Portal } from 'solid-js/web';
import { useNavigate } from '@solidjs/router';
import { Album, UserRound, Pause } from 'lucide-solid';
import { GlassPopup } from './GlassPopup';
import { ListStart, List, Star, Play } from './symbols/SfIcons';
import { albumPath, artistPath } from '@/lib/navigation';
import { libraryStore } from '@/store/library';
import { playerStore } from '@/store/player';
import type { Track } from '@/lib/types';

interface Anchor {
  x: number;
  y: number;
  origin: HTMLElement;
}

export function TrackContextMenu(props: {
  track: Track;
  anchor: Anchor;
  play: () => void;
  dismiss: () => void;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = createSignal(true);
  let host!: HTMLDivElement;
  let timer = 0;
  const liked = () => libraryStore.isFavorite(props.track.id);
  const playing = () => playerStore.current()?.id === props.track.id && playerStore.playing();
  const album = () => albumPath(props.track);
  function close(restore = false) {
    if (!open()) return;
    setOpen(false);
    if (restore) props.anchor.origin.focus({ preventScroll: true });
    timer = window.setTimeout(props.dismiss, 175);
  }
  onMount(() => {
    const place = () => {
      const menu = host.querySelector<HTMLElement>('.pc-popup');
      if (!menu) return;
      const { x, y } = props.anchor;
      const above = y + menu.offsetHeight > innerHeight - 12;
      const left = x + menu.offsetWidth > innerWidth - 12;
      host.style.left = Math.max(12, left ? x - menu.offsetWidth : x) + 'px';
      host.style.top = Math.max(12, above ? y - menu.offsetHeight : y) + 'px';
      menu.style.transformOrigin = (above ? 'bottom' : 'top') + (left ? ' right' : ' left');
      menu.querySelector('button')?.focus({ preventScroll: true });
    };
    const outside = (e: Event) => {
      if (!host.contains(e.target as Node)) close();
    };
    const dismiss = () => close();
    const frame = requestAnimationFrame(place);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    window.addEventListener('resize', dismiss);
    window.addEventListener('scroll', outside, true);
    window.addEventListener('blur', dismiss);
    onCleanup(() => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('scroll', outside, true);
      window.removeEventListener('blur', dismiss);
    });
  });
  return (
    <Portal>
      <div
        class="pc-context-anchor"
        ref={host}
        onClick={(e) => {
          e.stopPropagation();
          if ((e.target as Element).closest('button')) close(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            e.preventDefault();
            close(true);
          }
        }}
      >
        <GlassPopup class="pc-track-menu" label="Song actions" open={open()}>
          <strong class="pc-menu-title">{props.track.title}</strong>
          <button onClick={props.play}>
            <Show
              when={playing()}
              fallback={
                <>
                  <Play size={19} /> Play
                </>
              }
            >
              <Pause size={19} /> Pause
            </Show>
          </button>
          <button onClick={() => playerStore.playNext(props.track)}>
            <ListStart size={20} /> Play next
          </button>
          <button onClick={() => playerStore.addToQueue(props.track)}>
            <List size={20} /> Add to queue
          </button>
          <button onClick={() => void libraryStore.toggleFavorite(props.track)}>
            <Star size={20} selected={liked()} />
            {liked() ? 'Remove from Favorites' : 'Add to Favorites'}
          </button>
          <Show when={album()}>
            {(path) => (
              <button onClick={() => navigate(path())}>
                <Album size={19} /> Go to album
              </button>
            )}
          </Show>
          <Show when={props.track.artists[0]}>
            {(name) => (
              <button onClick={() => navigate(artistPath(name(), props.track.artistIds?.[0]))}>
                <UserRound size={19} /> Go to artist
              </button>
            )}
          </Show>
        </GlassPopup>
      </div>
    </Portal>
  );
}
