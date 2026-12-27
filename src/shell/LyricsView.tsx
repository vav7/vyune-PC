import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { playerStore as p } from '@/store/player';
import { appearance } from '@/store/appearance';
import { activeLine, readTtml, lineTtml } from '@/lib/timedLyrics';
import { AmLyricsStage } from './AmLyricsStage';
import type { LyricLine } from '@/lib/types';

export function activeLyricIndex() {
  return activeLine(p.lyrics()?.lines ?? [], p.visualPosition() * 1000);
}
function PlainLyrics(props: {
  large?: boolean;
  lines: LyricLine[];
  plain?: string | null;
  synced: boolean;
}) {
  let box!: HTMLDivElement;
  const [manual, setManual] = createSignal(false);
  const index = createMemo(() => activeLine(props.lines, p.visualPosition() * 1000));
  createEffect(() => {
    props.lines;
    setManual(false);
  });
  createEffect(() => {
    const idx = index();
    if (!props.synced || manual() || idx < 0 || !box) return;
    const el = box.querySelector<HTMLElement>(`[data-lyric-idx="${idx}"]`);
    if (el)
      box.scrollTo({
        top: el.offsetTop - box.clientHeight * 0.34,
        behavior:
          appearance.still() || matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'instant'
            : 'smooth',
      });
  });
  return (
    <div class="pc-plain-wrap" data-large={!!props.large}>
      <div
        ref={box}
        class="pc-plain-lyrics"
        onWheel={() => setManual(true)}
        onTouchMove={() => setManual(true)}
        onKeyDown={(e) => {
          if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Tab'].includes(e.key)) setManual(true);
        }}
      >
        <Show
          when={props.synced && props.lines.length}
          fallback={
            <p dir="auto" class="pc-plain-untimed">
              {props.plain || 'No lyrics available for this track.'}
            </p>
          }
        >
          <For each={props.lines}>
            {(line, i) => (
              <button
                type="button"
                data-lyric-idx={i()}
                data-distance={index() < 0 ? 'near' : Math.abs(i() - index()) > 2 ? 'far' : 'near'}
                dir="auto"
                aria-current={index() === i() ? 'true' : undefined}
                onClick={() => {
                  setManual(false);
                  void p.seek(line.timeMs / 1000);
                }}
              >
                {line.text}
              </button>
            )}
          </For>
        </Show>
      </div>
      <Show when={manual() && props.synced}>
        <button class="pc-follow-lyrics pc-reading-glass" onClick={() => setManual(false)}>
          Follow lyrics
        </button>
      </Show>
    </div>
  );
}
export function LyricsView(props: { large?: boolean }) {
  const ttml = createMemo(() => {
    const sheet = p.lyrics();
    const raw = sheet?.ttml;
    if (raw && readTtml(raw)) return raw;
    return sheet?.synced ? lineTtml(sheet.lines, p.durationSec()) : null;
  });
  return (
    <div class="pc-lyrics-root" data-large={!!props.large}>
      <Show
        when={!p.lyricsLoading()}
        fallback={
          <p class="pc-lyrics-state" role="status">
            Loading lyrics…
          </p>
        }
      >
        <Show
          when={p.lyrics()}
          fallback={
            <div class="pc-lyrics-state" role="status">
              <p>
                {p.lyricsServiceStatus() === 'unavailable'
                  ? 'Couldn’t reach the lyrics engine.'
                  : p.lyricsSource()
                    ? 'This source has no match for this track.'
                    : 'No lyrics found for this track.'}
              </p>
              <button class="vy-btn" onClick={() => p.chooseLyricsSource('')}>
                {p.lyricsSource() ? 'Try automatic lookup' : 'Retry lyrics'}
              </button>
            </div>
          }
        >
          {(data) => {
            const plain = () => (
              <PlainLyrics
                large={props.large}
                lines={data().lines}
                plain={data().plain}
                synced={data().synced}
              />
            );
            return (
              <Show when={props.large && ttml()} keyed fallback={plain()}>
                {(raw) => <AmLyricsStage ttml={raw} fallback={plain()} />}
              </Show>
            );
          }}
        </Show>
      </Show>
    </div>
  );
}
export function LyricStrip() {
  const idx = createMemo(activeLyricIndex);
  const line = createMemo(() => {
    const l = p.lyrics()?.lines[idx()];
    return l && (l.endMs === undefined || p.visualPosition() * 1000 < l.endMs) ? l : undefined;
  });
  return (
    <div class="pc-one-line pc-lyric-strip" aria-live="off">
      <Show
        when={line()}
        keyed
        fallback={
          p.lyricsLoading()
            ? 'Loading lyrics…'
            : (p
                .lyrics()
                ?.plain?.split('\n')
                .find((line) => line.trim()) ?? '')
        }
      >
        {(l) => (
          <span dir="auto">
            {l.words?.length ? (
              <For each={l.words}>
                {(w) => {
                  const progress = () =>
                    Math.max(
                      0,
                      Math.min(
                        100,
                        ((p.visualPosition() * 1000 - w.timeMs) / Math.max(1, w.endMs - w.timeMs)) * 100,
                      ),
                    );
                  return (
                    <span class="pc-word" style={{ '--fill': progress() + '%' }}>
                      {w.text}
                    </span>
                  );
                }}
              </For>
            ) : (
              l.text
            )}
          </span>
        )}
      </Show>
    </div>
  );
}
