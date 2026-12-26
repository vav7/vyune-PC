import { createEffect, createMemo, createSignal, For, Show, onCleanup, onMount } from 'solid-js';
import { useArtworkField } from '@/lib/color';
import { appearance } from '@/store/appearance';
import { playerStore } from '@/store/player';
import { uiStore } from '@/store/ui';
export function AppBackground() {
  const artistScene = () => !uiStore.fullscreen() && appearance.artistArt();
  const src = createMemo(
    () => artistScene() || playerStore.current()?.thumb || appearance.fallbackArt(),
  );
  const field = useArtworkField(src);
  const [layers, setLayers] = createSignal<string[]>([]);
  const [visible, setVisible] = createSignal(!document.hidden);
  onMount(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', update);
    onCleanup(() => document.removeEventListener('visibilitychange', update));
  });
  createEffect(() => {
    const texture = field()?.texture;
    if (texture) setLayers((old) => (old.at(-1) === texture ? old : [...old.slice(-1), texture]));
  });
  return (
    <div
      class="vy-scene-ambient"
      data-scope={uiStore.fullscreen() ? 'stage' : 'library'}
      data-active={visible()}
      data-artist={!!artistScene()}
      data-has-art={!!src()}
      aria-hidden="true"
    >
      <For each={layers()}>
        {(texture) => <div class="vy-mesh-field" style={{ 'background-image': `url("${texture}")` }} />}
      </For>
      <div class="vy-mesh-shade" />
      <Show when={artistScene()}>
        {(src) => <img class="pc-artist-plane" src={src()} alt="" referrerPolicy="no-referrer" />}
      </Show>
    </div>
  );
}
