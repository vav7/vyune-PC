import { createEffect, createMemo, createSignal, For, Show, onCleanup, onMount } from 'solid-js';
import { useLocation } from '@solidjs/router';
import { libraryStore } from '@/store/library';
import { createAmbientRenderer } from '@/lib/ambientRenderer';
import { artworkRail } from '@/lib/mesh';
import { MotionArtwork } from './MotionArtwork';
import { dusk, useArtworkField } from '@/lib/color';
import { appearance } from '@/store/appearance';
import { playerStore } from '@/store/player';
import { uiStore } from '@/store/ui';
export function AppBackground() {
  const artistScene = () => !uiStore.fullscreen() && appearance.artistArt();
  const releaseScene = () => !uiStore.fullscreen() && appearance.releaseArt();
  const location = useLocation();
  const src = createMemo(() => {
    const playing = playerStore.current()?.thumb;
    if (uiStore.fullscreen()) return playing;
    const artwork = artistScene() || releaseScene();
    if (artwork) return artwork;
    switch (location.pathname) {
      case '/favorites':
        return libraryStore.favorites().find((song) => song.thumb)?.thumb || playing;
      case '/queue':
        return playing || playerStore.queue().find((song) => song.thumb)?.thumb;
      case '/':
      case '/search':
        return playing || appearance.fallbackArt();
      case '/browse':
        return playing;
      default:
        return playing;
    }
  });
  const measured = useArtworkField(src);
  const field = () => (src() ? (measured() ?? dusk) : dusk);
  // Artwork CDNs can allow display while denying canvas reads. Keep the cover visible
  // through a bounded, display-only blur in that case.
  const displayOnly = () => measured() === dusk && !artistScene() && !appearance.opaque() && src();
  createEffect(() => {
    document.documentElement.style.setProperty(
      '--artwork-rail',
      artworkRail(field().pixels, appearance.light()),
    );
  });
  onCleanup(() => document.documentElement.style.removeProperty('--artwork-rail'));
  const artistTexture = createMemo(() => {
    const value = field();
    return value?.source === artistScene() && value.texture ? value.texture : '';
  });
  const [layers, setLayers] = createSignal<string[]>([]);
  const [visible, setVisible] = createSignal(!document.hidden);
  const [systemStill, setSystemStill] = createSignal(
    matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [artistPlaneVisible, setArtistPlaneVisible] = createSignal(true);
  let scene!: HTMLDivElement;
  createEffect(() => {
    if (!artistScene()) return;
    const main = document.querySelector('main.vy-scroll');
    if (!main || !scene) return;
    let frame = 0;
    const paint = () => {
      frame = 0;
      const hero = document.querySelector<HTMLElement>('.pc-artist-banner');
      if (!hero) return;
      const height = hero.clientHeight;
      const scroll = Math.max(0, main.scrollTop);
      const progress = Math.min(1, scroll / Math.max(1, height));
      // Image moves with the content while the colour field remains screen-fixed.
      // A smoothstep avoids a sudden brightness jump near either endpoint.
      const mix = progress * progress * (3 - 2 * progress);
      setArtistPlaneVisible(progress < 0.97);
      scene.style.setProperty('--artist-hero-span', `${height}px`);
      scene.style.setProperty('--artist-plane-opacity', String(1 - mix));
      scene.style.setProperty('--artist-plane-shift', `${-Math.min(scroll, height) * 0.65}px`);
      scene.style.setProperty('--artist-mesh-progress', String(mix));
    };
    const update = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    main.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
    onCleanup(() => {
      main.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      cancelAnimationFrame(frame);
      setArtistPlaneVisible(true);
      for (const property of [
        '--artist-plane-opacity',
        '--artist-plane-shift',
        '--artist-hero-span',
        '--artist-mesh-progress',
      ])
        scene.style.removeProperty(property);
    });
  });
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
    const art = field() ?? dusk;
    const texture = art.texture
      ? 'url("' + art.texture + '")'
      : 'radial-gradient(ellipse at 22% 18%,#633b61,transparent 74%),radial-gradient(ellipse at 90% 74%,#274764,#141421 82%)';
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
      ref={scene}
      class="vy-scene-ambient"
      data-scope={uiStore.fullscreen() ? 'stage' : 'library'}
      data-active={
        visible() &&
        !artistScene() &&
        (playerStore.playing() || !playerStore.current()) &&
        !appearance.still() &&
        !systemStill()
      }
      data-artist={!!artistScene()}
      data-artist-moving={
        visible() &&
        !!artistScene() &&
        !appearance.still() &&
        !systemStill() &&
        !appearance.opaque()
      }
      data-release={!!releaseScene()}
      data-has-art={!!src()}
      aria-hidden="true"
    >
      <For each={layers()}>
        {(texture, i) => (
          <div
            class="vy-mesh-field"
            data-enter={layers().length > 1 && i() === layers().length - 1}
          >
            <div class="vy-mesh-texture" style={{ 'background-image': texture }} />
          </div>
        )}
      </For>
      <Show when={artistScene()} keyed>
        {(source) => (
          <div class="pc-artist-atmosphere" data-texture-ready={!!artistTexture()}>
            <Show when={!artistTexture()}>
              <img
                class="pc-artist-mesh-fallback"
                alt=""
                src={source}
                referrerPolicy="no-referrer"
              />
            </Show>
            <Show when={artistTexture()}>
              {(texture) => (
                <div
                  class="pc-artist-mesh"
                  style={{ 'background-image': 'url("' + texture() + '")' }}
                />
              )}
            </Show>
            <div class="pc-artist-mesh-contrast" />
          </div>
        )}
      </Show>
      <Show when={displayOnly()} keyed>
        {(url) => (
          <div class="vy-cover-diffusion">
            <img
              src={url}
              alt=""
              referrerPolicy="no-referrer"
              onError={(e) => (e.currentTarget.hidden = true)}
            />
          </div>
        )}
      </Show>
      <Show when={!artistScene() && !appearance.opaque() && !displayOnly()}>
        <AmbientSurface
          pixels={(field() ?? dusk).pixels}
          stage={uiStore.fullscreen()}
          light={appearance.light()}
          active={
            visible() &&
            (playerStore.playing() || !playerStore.current()) &&
            !appearance.still() &&
            !systemStill()
          }
          still={appearance.still() || systemStill()}
          visible={visible()}
        />
      </Show>
      <Show when={artistScene()}>
        {(source) => (
          <img class="pc-artist-plane" src={source()} alt="" referrerPolicy="no-referrer" />
        )}
      </Show>
      <Show when={!!artistScene() && appearance.artistMotion()} keyed>
        {(motion) => (
          <MotionArtwork
            class="pc-artist-motion-plane"
            url={motion.url}
            poster={motion.poster || artistScene() || undefined}
            active={artistPlaneVisible()}
          />
        )}
      </Show>
      <div class="vy-mesh-shade" />
    </div>
  );
}

function AmbientSurface(props: {
  pixels: Float32Array;
  light: boolean;
  stage: boolean;
  active: boolean;
  still: boolean;
  visible: boolean;
}) {
  let canvas!: HTMLCanvasElement;
  const [renderer, setRenderer] = createSignal<ReturnType<typeof createAmbientRenderer>>(null);
  onMount(() => {
    let engine: ReturnType<typeof createAmbientRenderer> = null;
    const create = () => {
      try {
        engine = createAmbientRenderer(canvas);
        setRenderer(engine);
      } catch {
        setRenderer(null);
      }
    };
    create();
    const resize = () => engine?.resize();
    const lost = (event: Event) => {
      event.preventDefault();
      engine?.dispose();
      engine = null;
      setRenderer(null);
    };
    window.addEventListener('resize', resize);
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', create);
    onCleanup(() => {
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', create);
      engine?.dispose();
    });
  });
  createEffect(() => renderer()?.setScene(props.stage, props.light));
  createEffect(() => renderer()?.setPixels(props.pixels));
  createEffect(() => renderer()?.setActive(props.active, props.still, props.visible));
  return (
    <canvas ref={canvas} class="pc-ambient-gpu" data-renderer={renderer() ? 'gpu' : 'fallback'} />
  );
}
