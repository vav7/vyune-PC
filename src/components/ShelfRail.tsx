import { opticalGlass } from '@/lib/opticalGlass';
import { createEffect, createSignal, onCleanup, onMount, Show, type JSX } from 'solid-js';
import { ChevronLeft, ChevronRight } from './symbols/SfIcons';
import { appearance } from '@/store/appearance';

type Props = {
  label: string;
  class?: string;
  children: JSX.Element;
  step?: 'card' | 'page';
  onOverflowChange?: (overflow: boolean) => void;
};

export function ShelfRail(props: Props) {
  let wrapper!: HTMLDivElement;
  let rail!: HTMLDivElement;
  let frame = 0;
  let observer: ResizeObserver | undefined;
  let observedCard: Element | undefined;
  const [left, setLeft] = createSignal(false);
  const [right, setRight] = createSignal(false);
  const hasOverflow = () => left() || right();

  const measure = () => {
    frame = 0;
    if (!rail) return;
    const max = Math.max(0, rail.scrollWidth - rail.clientWidth);
    setLeft(rail.scrollLeft > 2);
    setRight(rail.scrollLeft < max - 2);
    // Align navigation to the image, not the caption or section heading.
    const first = rail.firstElementChild as HTMLElement | null;
    const image = first?.classList.contains('pc-feature')
      ? first
      : ((first?.firstElementChild as HTMLElement | null) ?? first);
    if (image) {
      const r = image.getBoundingClientRect(),
        outer = wrapper.getBoundingClientRect();
      wrapper.style.setProperty('--shelf-arrow-y', `${r.top - outer.top + r.height / 2}px`);
    }
    if (first !== observedCard) {
      if (observedCard) observer?.unobserve(observedCard);
      observedCard = first ?? undefined;
      if (observedCard) observer?.observe(observedCard);
    }
  };
  const queue = () => {
    if (!frame) frame = requestAnimationFrame(measure);
  };
  onMount(() => {
    observer = new ResizeObserver(queue);
    observer.observe(rail);
    const changes = new MutationObserver(queue);
    changes.observe(rail, { childList: true });
    queue();
    onCleanup(() => {
      observer?.disconnect();
      changes.disconnect();
      cancelAnimationFrame(frame);
    });
  });
  createEffect(() => props.onOverflowChange?.(hasOverflow()));
  function move(direction: -1 | 1) {
    const card = rail.firstElementChild as HTMLElement | null;
    const gap = parseFloat(getComputedStyle(rail).columnGap) || 0;
    const step = (card?.offsetWidth || rail.clientWidth) + gap;
    const cards = props.step === 'card' ? 1 : Math.max(1, Math.floor(rail.clientWidth / step) - 1);
    const max = Math.max(0, rail.scrollWidth - rail.clientWidth);
    // At a clipped final card, move from the actual offset; don't snap into an unreachable position.
    const target = Math.max(0, Math.min(max, rail.scrollLeft + direction * step * cards));
    rail.scrollTo({
      left: target,
      behavior:
        appearance.still() || matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
    });
  }
  return (
    <div ref={wrapper} class="pc-edge-shelf" data-overflow={hasOverflow()}>
      <div
        ref={rail}
        class={props.class || 'pc-shelf'}
        aria-label={props.label}
        onScroll={queue}
        onFocusIn={queue}
      >
        {props.children}
      </div>
      <Show when={hasOverflow()}>
        <button
          use:opticalGlass="control"
          class="pc-edge-arrow pc-icon pc-control-glass"
          type="button"
          data-direction="previous"
          disabled={!left()}
          aria-label={'Previous ' + props.label}
          onClick={() => move(-1)}
        >
          <ChevronLeft size={21} />
        </button>
        <button
          use:opticalGlass="control"
          class="pc-edge-arrow pc-icon pc-control-glass"
          type="button"
          data-direction="next"
          disabled={!right()}
          aria-label={'Next ' + props.label}
          onClick={() => move(1)}
        >
          <ChevronRight size={21} />
        </button>
      </Show>
    </div>
  );
}
