import { movePlayer } from '@/lib/playerMotion';
import { createSignal } from 'solid-js';

export type SidePanelMode = 'lyrics' | 'up-next' | null;

const [sidebarHidden, setSidebarHidden] = createSignal(false);
const [sidePanel, setSidePanel] = createSignal<SidePanelMode>(null);
const [fullscreen, showPlayer] = createSignal(false);
let requested = false;
function setFullscreen(next: boolean) {
  if (next === requested) return;
  requested = next;
  movePlayer(next, () => showPlayer(next));
}
const [paletteOpen, setPaletteOpen] = createSignal(false);
const [toast, setToast] = createSignal<string | null>(null);

let toastTimer: number | undefined;

function showToast(msg: string) {
  setToast(msg);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => setToast(null), 2600);
}

function toggleSidePanel(mode: Exclude<SidePanelMode, null>) {
  setSidePanel((cur) => (cur === mode ? null : mode));
}

export const uiStore = {
  sidebarHidden,
  toggleSidebar: () => setSidebarHidden((h) => !h),
  sidePanel,
  setSidePanel,
  toggleSidePanel,
  fullscreen,
  setFullscreen,
  toggleFullscreen: () => setFullscreen(!requested),
  paletteOpen,
  setPaletteOpen,
  toast,
  showToast,
  clearToast: () => {
    window.clearTimeout(toastTimer);
    setToast(null);
  },
};
