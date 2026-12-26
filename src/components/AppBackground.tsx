import { createEffect, createMemo, createSignal, For, Show, onCleanup, onMount } from 'solid-js';
import { MotionArtwork } from './MotionArtwork';
import { useArtworkField } from '@/lib/color';
import { appearance } from '@/store/appearance';
import { playerStore } from '@/store/player';
import { uiStore } from '@/store/ui';
export function AppBackground() {
  const artistScene = () => !uiStore.fullscreen() && appearance.artistArt();
  const releaseScene = () => !uiStore.fullscreen() && appearance.releaseArt();
  const src = createMemo(
    () => artistScene() || releaseScene() || playerStore.current()?.thumb || appearance.fallbackArt(),
  );
  const field = useArtworkField(src);
  const rawFallback = createMemo(() => (field()?.fallback ? src() : null));
  const [layers, setLayers] = createSignal<string[]>([]);
  const [visible, setVisible] = createSignal(!document.hidden);
  const [systemStill, setSystemStill] = createSignal(
    matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  let fadeTimer: number | undefined;
  onMount(() => {
    const update = () => setVisible(!document.hidden);
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const motion = () => setSystemStill(media.matches);
    document.addEventListener('visibilitychange', update);
    media.addEventListener('change', motion);
    onCleanup(() => {
      document.removeEventListener('visibilitychange', update);
      media.removeEventListener('change', motion);
    });
  });
  createEffect(() => {
    const texture = field()?.texture;
    if (!texture) return;
    if (appearance.still() || systemStill()) {
      clearTimeout(fadeTimer);
      setLayers([texture]);
      return;
    }
    setLayers((old) => (old.at(-1) === texture ? old : [...old.slice(-1), texture]));
    clearTimeout(fadeTimer);
    fadeTimer = window.setTimeout(
      () => setLayers((old) => (old.at(-1) === texture ? [texture] : old)),
      900,
    );
  });
  onCleanup(() => clearTimeout(fadeTimer));
  return (
    <div
      class="vy-scene-ambient"
      data-scope={uiStore.fullscreen() ? 'stage' : 'library'}
      data-active={
        visible() &&
        uiStore.fullscreen() &&
        playerStore.playing() &&
        !appearance.still() &&
        !systemStill()
      }
      data-artist={!!artistScene()}
      data-release={!!releaseScene()}
      data-has-art={!!src()}
      aria-hidden="true"
    >
      <For each={layers()}>
        {(texture, i) => (
          <div class="vy-mesh-field" data-enter={layers().length > 1 && i() === layers().length - 1}>
            <div class="vy-mesh-texture" style={{ 'background-image': `url("${texture}")` }} />
          </div>
        )}
      </For>
      <Show when={!artistScene() ? rawFallback() : null}>
        {(source) => (
          <img class="pc-mesh-fallback-art" src={source()!} alt="" referrerPolicy="no-referrer" />
        )}
      </Show>
      <Show when={artistScene()}>
        {(source) => <img class="pc-artist-plane" src={source()} alt="" referrerPolicy="no-referrer" />}
      </Show>
      <Show when={!!artistScene() && appearance.artistMotion()} keyed>
        {(motion) => (
          <MotionArtwork
            class="pc-artist-motion-plane"
            url={motion.url}
            poster={motion.poster || artistScene() || undefined}
          />
        )}
      </Show>
      <div class="vy-mesh-shade" />
    </div>
  );
}
