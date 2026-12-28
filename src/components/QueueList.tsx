import { ConfirmAction } from './ConfirmAction';
import { createSignal, For, onCleanup, Show } from 'solid-js';
import { Artwork } from './Artwork';
import { playerStore as p } from '@/store/player';
import { formatTime, joinArtists } from '@/lib/format';
import { ArrowUp, ArrowDown, QueueGrip, X } from './symbols/SfIcons';
export function QueueList(props: { compact?: boolean }) {
  const [edit, setEdit] = createSignal(false);
  const [drag, setDrag] = createSignal<{ from: number; to: number } | null>(null);
  let cancel = () => {};
  onCleanup(() => cancel());
  function begin(e: PointerEvent, from: number) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    cancel();
    const row = (e.currentTarget as HTMLElement).closest('.pc-queue-row') as HTMLElement | null;
    const rect = row?.getBoundingClientRect();
    if (!row || !rect) return;
    const list = row.parentElement!,
      snapshot = p.queue(),
      y0 = e.clientY,
      startScroll = list.scrollTop;
    let to = from,
      active = false,
      ghost: HTMLElement | null = null;
    const hold = window.setTimeout(() => activate(), 140);
    function activate() {
      if (active) return;
      active = true;
      ghost = row!.cloneNode(true) as HTMLElement;
      ghost.className += ' pc-drag-ghost';
      Object.assign(ghost.style, {
        top: rect!.top + 'px',
        left: rect!.left + 'px',
        width: rect!.width + 'px',
        height: rect!.height + 'px',
      });
      ghost.setAttribute('aria-hidden', 'true');
      document.body.append(ghost);
      setDrag({ from, to });
    }
    function move(ev: PointerEvent) {
      if (ev.pointerId !== e.pointerId) return;
      if (Math.abs(ev.clientY - y0) > 5) activate();
      if (!active) return;
      ev.preventDefault();
      to = Math.max(
        0,
        Math.min(
          snapshot.length - 1,
          from +
            Math.round(
              (ev.clientY - y0 + list.scrollTop - startScroll) / Math.max(1, rect!.height),
            ),
        ),
      );
      setDrag({ from, to });
      if (ghost) ghost.style.transform = `translateY(${ev.clientY - y0}px) scale(1.01)`;
      const bounds = list.getBoundingClientRect();
      if (ev.clientY < bounds.top + 32) list.scrollTop -= 8;
      else if (ev.clientY > bounds.bottom - 32) list.scrollTop += 8;
    }
    function end(commit: boolean) {
      clearTimeout(hold);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', abort, true);
      window.removeEventListener('blur', abort);
      window.removeEventListener('keydown', key, true);
      ghost?.remove();
      if (commit && active && snapshot === p.queue()) p.moveInQueue(from, to);
      setDrag(null);
      cancel = () => {};
    }
    function up(ev: PointerEvent) {
      if (ev.pointerId === e.pointerId) end(true);
    }
    function abort() {
      end(false);
    }
    function key(ev: KeyboardEvent) {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        ev.preventDefault();
        end(false);
      }
    }
    cancel = abort;
    window.addEventListener('pointermove', move, { capture: true, passive: false });
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', abort, true);
    window.addEventListener('blur', abort);
    window.addEventListener('keydown', key, true);
  }
  function shift(i: number) {
    const d = drag();
    if (!d || d.from === i) return '';
    return d.from < d.to && i > d.from && i <= d.to
      ? 'up'
      : d.from > d.to && i >= d.to && i < d.from
        ? 'down'
        : '';
  }
  return (
    <div class="pc-queue-list-shell">
      <header class="pc-queue-heading">
        <h2>Up Next</h2>
        <Show when={p.queue().length}>
          <button class="pc-text-action" aria-pressed={edit()} onClick={() => setEdit((v) => !v)}>
            {edit() ? 'Done' : 'Edit'}
          </button>
          <ConfirmAction
            label="Clear"
            title="Clear Up Next?"
            detail="Playback will stop and all songs will be removed from this queue."
            confirm={() => {
              setEdit(false);
              p.clearQueue();
            }}
          />
        </Show>
      </header>
      <Show
        when={p.queue().length}
        fallback={<div class="pc-empty">Play a song to start your queue.</div>}
      >
        <div class="pc-queue-list">
          <For each={p.queue()}>
            {(track, i) => (
              <div
                class="pc-queue-row"
                data-current={i() === p.index()}
                data-dragging={drag()?.from === i()}
                data-shift={shift(i())}
              >
                <button class="pc-queue-credit" onClick={() => void p.playAt(i())}>
                  <Artwork src={track.thumb} alt={track.title} size={42} class="rounded-[6px]" />
                  <span>
                    <strong>{track.title}</strong>
                    <small>{joinArtists(track.artists)}</small>
                  </span>
                </button>
                <small>{formatTime(track.duration)}</small>
                <Show when={edit()}>
                  <button
                    class="pc-icon"
                    aria-label="Move up"
                    disabled={i() === 0}
                    onClick={() => p.moveInQueue(i(), i() - 1)}
                  >
                    <ArrowUp size={17} />
                  </button>
                  <button
                    class="pc-icon"
                    aria-label="Move down"
                    disabled={i() === p.queue().length - 1}
                    onClick={() => p.moveInQueue(i(), i() + 1)}
                  >
                    <ArrowDown size={17} />
                  </button>
                  <button
                    class="pc-icon"
                    aria-label="Remove from queue"
                    onClick={() => p.removeFromQueue(i())}
                  >
                    <X size={17} />
                  </button>
                </Show>
                <button
                  class="pc-queue-grip"
                  aria-label={'Reorder ' + track.title}
                  onPointerDown={(e) => begin(e, i())}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                      e.preventDefault();
                      e.stopPropagation();
                      p.moveInQueue(i(), i() + (e.key === 'ArrowUp' ? -1 : 1));
                    }
                  }}
                >
                  <QueueGrip size={20} />
                </button>
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
