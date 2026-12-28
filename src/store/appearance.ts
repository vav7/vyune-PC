import { createEffect, createSignal } from 'solid-js';
const [light, setLight] = createSignal(localStorage.getItem('vy-theme') === 'light');
const [frosted, setFrosted] = createSignal(localStorage.getItem('vy-frosted') === 'true');
const [opaque, setOpaque] = createSignal(localStorage.getItem('vy-opaque') === 'true');
const [still, setStill] = createSignal(localStorage.getItem('vy-still') === 'true');
const [artistMotion, setArtistMotion] = createSignal<{
  url: string;
  poster?: string | null;
} | null>(null);
const [artistArt, setArtistArt] = createSignal<string | null>(null);
const [releaseArt, setReleaseArt] = createSignal<string | null>(null);
const [fallbackArt, reportArt] = createSignal<string | null>(null);
export const appearance = {
  light,
  setLight,
  frosted,
  setFrosted,
  opaque,
  setOpaque,
  still,
  setStill,
  artistArt,
  artistMotion,
  setArtistMotion,
  releaseArt,
  setReleaseArt,
  setArtistArt,
  fallbackArt,
  reportArt: (src?: string | null) => {
    reportArt(src || null);
  },
};
export function initAppearance() {
  createEffect(() => {
    document.documentElement.toggleAttribute('data-frosted', frosted());
    localStorage.setItem('vy-frosted', String(frosted()));
  });
  createEffect(() => {
    document.documentElement.dataset.vyTheme = light() ? 'light' : 'dark';
    localStorage.setItem('vy-theme', light() ? 'light' : 'dark');
  });
  createEffect(() => {
    document.documentElement.toggleAttribute('data-opaque', opaque());
    localStorage.setItem('vy-opaque', String(opaque()));
  });
  createEffect(() => {
    document.documentElement.toggleAttribute('data-still', still());
    localStorage.setItem('vy-still', String(still()));
  });
}
