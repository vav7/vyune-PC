import { getCurrentWindow } from '@tauri-apps/api/window';
import { toggleWindowFullscreen, windowFullscreen } from '@/lib/windowMode';
import { Minus, Square, X, Maximize, Minimize } from 'lucide-solid';

export function WindowControls() {
  const win = getCurrentWindow();

  return (
    <div class="no-drag flex items-center gap-0.5">
      <button
        type="button"
        title="Full screen (F11)"
        aria-label={windowFullscreen() ? 'Exit window full screen' : 'Enter window full screen'}
        class="grid h-7 w-9 place-items-center rounded-md text-white/70 transition-colors hover:bg-white/10 hover:text-white"
        onClick={() => void toggleWindowFullscreen()}
      >
        {windowFullscreen() ? <Minimize size={14} /> : <Maximize size={14} />}
      </button>
      <button
        type="button"
        aria-label="Minimize window"
        class="grid h-7 w-9 place-items-center rounded-md text-white/70 transition-colors hover:bg-white/10 hover:text-white"
        onClick={() => void win.minimize()}
      >
        <Minus size={14} />
      </button>
      <button
        type="button"
        aria-label="Maximize or restore window"
        class="grid h-7 w-9 place-items-center rounded-md text-white/70 transition-colors hover:bg-white/10 hover:text-white"
        onClick={() => void win.toggleMaximize()}
      >
        <Square size={11} />
      </button>
      <button
        type="button"
        aria-label="Close window"
        class="grid h-7 w-9 place-items-center rounded-md text-white/70 transition-colors hover:bg-[#c11b2e] hover:text-white"
        onClick={() => void win.close()}
      >
        <X size={14} />
      </button>
    </div>
  );
}
