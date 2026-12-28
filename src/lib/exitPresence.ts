import { createEffect, createSignal, onCleanup, type Accessor } from 'solid-js';
import { appearance } from '@/store/appearance';

// Keep the outgoing view only while its visible exit transition completes.
export const PANEL_MOTION_MS = 340;
export function exitPresence(open: Accessor<boolean>, duration = PANEL_MOTION_MS) {
  const [present, setPresent] = createSignal(open());
  createEffect(() => {
    if (open()) {
      setPresent(true);
      return;
    }
    if (appearance.still() || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPresent(false);
      return;
    }
    if (!present()) return;
    const timer = window.setTimeout(() => setPresent(false), duration);
    onCleanup(() => window.clearTimeout(timer));
  });
  return present;
}
