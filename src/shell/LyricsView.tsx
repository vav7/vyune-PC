import { createEffect, createMemo, For, Show } from 'solid-js';
import { playerStore } from '@/store/player';

export function LyricsView(props: { large?: boolean }) {
  let containerRef: HTMLDivElement | undefined;

  const activeIndex = createMemo(() => {
    const data = playerStore.lyrics();
    if (!data?.synced || !data.lines.length) return -1;
    const ms = playerStore.positionSec() * 1000;
    let idx = -1;
    for (let i = 0; i < data.lines.length; i++) {
      if (data.lines[i].timeMs <= ms + 120) idx = i;
      else break;
    }
    return idx;
  });

  createEffect(() => {
    const idx = activeIndex();
    if (idx < 0 || !containerRef) return;
    const el = containerRef.querySelector<HTMLElement>(`[data-lyric-idx="${idx}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  return (
    <div ref={containerRef} class={`vy-scroll ${props.large ? 'px-6 py-[22vh]' : 'px-5 py-8'}`}>
      <Show
        when={!playerStore.lyricsLoading()}
        fallback={
          <div class="grid h-48 place-items-center text-[13px] text-white/45">Loading lyrics…</div>
        }
      >
        <Show
          when={playerStore.lyrics()}
          fallback={
            <div class="grid h-48 place-items-center text-center text-[13px] text-white/45">
              No lyrics available for this track.
            </div>
          }
        >
          {(data) => (
            <Show
              when={data().synced && data().lines.length > 0}
              fallback={
                <div class="whitespace-pre-wrap text-[14px] leading-relaxed text-white/75">
                  {data().plain}
                </div>
              }
            >
              <div class={`flex flex-col ${props.large ? 'gap-5' : 'gap-3.5'}`}>
                <For each={data().lines}>
                  {(line, idx) => {
                    const isActive = () => idx() === activeIndex();
                    const isPast = () => idx() < activeIndex();
                    return (
                      <button
                        type="button"
                        data-lyric-idx={idx()}
                        onClick={() => void playerStore.seek(line.timeMs / 1000)}
                        class={`vy-lyric-line text-left font-bold leading-[1.22] tracking-[-0.025em] ${
                          props.large ? 'text-[clamp(24px,2.8vw,34px)]' : 'text-[17px]'
                        } ${
                          isActive()
                            ? 'scale-[1.03] text-white opacity-100'
                            : isPast()
                              ? 'text-white/35 hover:text-white/70'
                              : 'text-white/46 hover:text-white/82'
                        }`}
                      >
                        {line.text || '• • •'}
                      </button>
                    );
                  }}
                </For>
                <div class="pt-4 text-[11px] text-white/35">Source: {data().source}</div>
              </div>
            </Show>
          )}
        </Show>
      </Show>
    </div>
  );
}
