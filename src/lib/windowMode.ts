import { createSignal } from 'solid-js';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { uiStore } from '@/store/ui';
const [fullscreen, setFullscreen] = createSignal(false);
let pending = false;
export const windowFullscreen = fullscreen;
export async function syncWindowFullscreen() {
  try {
    setFullscreen(await getCurrentWindow().isFullscreen());
  } catch {
    setFullscreen(!!document.fullscreenElement);
  }
}
export async function toggleWindowFullscreen(force?: boolean) {
  if (pending) return;
  pending = true;
  try {
    const win = getCurrentWindow();
    const next = force ?? !(await win.isFullscreen());
    await win.setFullscreen(next);
    setFullscreen(await win.isFullscreen());
  } catch {
    try {
      const next = force ?? !document.fullscreenElement;
      if (next && !document.fullscreenElement) await document.documentElement.requestFullscreen();
      if (!next && document.fullscreenElement) await document.exitFullscreen();
      setFullscreen(!!document.fullscreenElement);
    } catch {
      uiStore.showToast('Full screen is unavailable');
    }
  } finally {
    pending = false;
  }
}
