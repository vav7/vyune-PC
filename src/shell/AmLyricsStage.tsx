import { createEffect, createSignal, onCleanup, onMount, Show } from 'solid-js';
import { appearance } from '@/store/appearance';
import { playerStore } from '@/store/player';
import { readTtml } from '@/lib/timedLyrics';
import type { JSX } from 'solid-js';

type LyricsElement = HTMLElement & {
  ttml: string;
  duration?: number;
  currentTime: number;
  paused: boolean;
  interpolate: boolean;
  autoScroll: boolean;
  autoSnapAfterScroll: boolean;
  reducedMotion: boolean;
  lineMotion: 'staggered' | 'instant';
  noBlur: boolean;
  noAutoAlternates: boolean;
  fontFamily: string;
  highlightColor: string;
  updateComplete: Promise<unknown>;
};
type LyricsConstructor = {
  new (): LyricsElement;
  parseTTML?: (input: string) => { lines: unknown[] } | null;
};
export function AmLyricsStage(props: { ttml: string; fallback: JSX.Element }) {
  let host!: HTMLDivElement;
  let node: LyricsElement | undefined;
  let observer: ResizeObserver | undefined;
  let disposed = false;
  const [ready, setReady] = createSignal(false);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const syncMotion = () => {
    if (!node) return;
    node.reducedMotion = motion.matches || appearance.still();
    node.lineMotion = node.reducedMotion ? 'instant' : 'staggered';
    node.noBlur = node.reducedMotion;
  };
  const seek = (event: Event) => {
    const ms = (event as CustomEvent<{ timestamp: number }>).detail?.timestamp;
    if (Number.isFinite(ms) && ms >= 0) void playerStore.seek(ms / 1000);
  };
  onMount(async () => {
    try {
      if (!readTtml(props.ttml)) return;
      await import('@uimaxbai/am-lyrics/am-lyrics.js');
      if (disposed) return;
      const ctor = customElements.get('am-lyrics') as unknown as LyricsConstructor;
      // The pinned upstream parser must accept the document before attaching.
      // Invalid local files must never trigger its automatic network lookup.
      if (!ctor?.parseTTML?.(props.ttml)?.lines.length) return;
      const el = (node = new ctor());
      // Set measurable host dimensions before the first Lit layout.
      el.style.setProperty('--column-height', host.clientHeight + 'px');
      el.ttml = props.ttml;
      el.duration = playerStore.durationSec() * 1000;
      el.paused = playerStore.status() !== 'playing';
      el.interpolate = false; // Rust output clock is the single time authority.
      el.noAutoAlternates = true;
      el.autoScroll = true;
      el.autoSnapAfterScroll = true;
      el.fontFamily =
        '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter Variable", Inter, "Segoe UI", system-ui, sans-serif';
      el.highlightColor = appearance.light() ? '#171719' : '#ffffff';
      syncMotion();
      el.addEventListener('line-click', seek);
      host.append(el);
      await el.updateComplete;
      if (disposed) return;
      const style = document.createElement('style');
      style.textContent = `
        .download-controls,.format-select,.lyrics-toolbar,.toolbar,button[aria-label*="Download" i],
        button[title*="Download" i],a[download],.skeleton-line,button[aria-label="Toggle translation"],
        button[aria-label="Toggle romanization"] {display:none!important}
        .lyrics-footer {visibility:hidden;pointer-events:none;margin:0;padding:0;height:0}
        .lyrics-container:not(.is-unsynced) {padding-block:calc(var(--column-height) * .34) calc(var(--column-height) * .66)}
        .lyrics-container {box-sizing:border-box;height:100%;overflow-y:auto;scrollbar-width:none;
          --lyrics-scroll-padding-top:34%!important;--lyplus-font-size-base:var(--vy-size)!important;
          --am-lyrics-line-spacing:var(--vy-spacing)!important;--am-lyrics-line-height:1.26!important;--lyplus-inactive-text-opacity:.56!important;--am-lyrics-deselected-line-opacity:.63!important}
        .lyrics-line:not(.lyrics-footer),.lyrics-line-container p {font-weight:700!important;font-synthesis:none;letter-spacing:-.022em}
      `;
      el.shadowRoot?.append(style);
      observer = new ResizeObserver(() =>
        el.style.setProperty('--column-height', el.clientHeight + 'px'),
      );
      observer.observe(el);
      motion.addEventListener('change', syncMotion);
      // Allow the initial Lit update and shadow styling to settle, with real
      // height, before sending the first playback timestamp.
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (disposed) return;
      el.style.setProperty('--column-height', el.clientHeight + 'px');
      el.currentTime = playerStore.visualPosition() * 1000;
      setReady(true);
    } catch {
      node?.remove();
      node = undefined;
    }
  });
  createEffect(() => {
    const duration = playerStore.durationSec() * 1000,
      paused = playerStore.status() !== 'playing';
    if (ready() && node) {
      if (node.paused !== paused) node.paused = paused;
      if (node.duration !== duration) node.duration = duration;
    }
  });
  createEffect(() => {
    const ms = playerStore.visualPosition() * 1000;
    if (ready() && node && Math.abs(node.currentTime - ms) >= 1) node.currentTime = ms;
  });
  createEffect(() => {
    const ink = appearance.light() ? '#171719' : '#ffffff';
    if (ready() && node) node.highlightColor = ink;
  });
  createEffect(() => {
    appearance.still();
    if (ready()) syncMotion();
  });
  onCleanup(() => {
    disposed = true;
    observer?.disconnect();
    motion.removeEventListener('change', syncMotion);
    node?.removeEventListener('line-click', seek);
    node?.remove();
  });
  return (
    <div class="pc-am-wrapper">
      <div ref={host} class="pc-am-host" data-ready={ready()} />
      <Show when={!ready()}>{props.fallback}</Show>
    </div>
  );
}
