import { GlassSwitch } from './GlassSwitch';
import { opticalGlass } from '@/lib/opticalGlass';
import { A } from '@solidjs/router';
import { GlassPopup } from './GlassPopup';
import { Check, ChevronDown } from './symbols/SfIcons';
import { createSignal, For, Show } from 'solid-js';
import { appearance } from '@/store/appearance';
import { playerStore } from '@/store/player';
import { Settings } from './symbols/SfIcons';
function PreferenceToggle(props: {
  label: string;
  checked: () => boolean;
  change: (v: boolean) => void;
}) {
  return (
    <label class="glass-setting-row">
      {props.label}
      <GlassSwitch label={props.label} checked={props.checked()} onChange={props.change} />
    </label>
  );
}
function TimerMenu() {
  const [open, setOpen] = createSignal(false);
  let trigger!: HTMLButtonElement;
  const label = (minutes: number) => (minutes ? minutes + ' minutes' : 'Off');
  return (
    <div class="glass-setting-row">
      Sleep timer
      <div
        class="pc-menu-anchor"
        onFocusOut={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open()) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
            trigger.focus();
          }
        }}
      >
        <button
          class="pc-timer-trigger"
          ref={trigger}
          aria-label={'Sleep timer, ' + label(playerStore.sleepMinutes())}
          aria-expanded={open()}
          onClick={() => setOpen(!open())}
        >
          {label(playerStore.sleepMinutes())}
          <ChevronDown size={14} />
        </button>
        <GlassPopup open={open()} class="pc-timer-menu" label="Sleep timer">
          <For each={[0, 15, 30, 45, 60]}>
            {(n) => (
              <button
                aria-pressed={n === playerStore.sleepMinutes()}
                onClick={() => {
                  playerStore.setSleepTimer(n);
                  setOpen(false);
                  trigger.focus();
                }}
              >
                {label(n)}
                <Show when={n === playerStore.sleepMinutes()}>
                  <Check size={16} />
                </Show>
              </button>
            )}
          </For>
        </GlassPopup>
      </div>
    </div>
  );
}

export function SettingsDialog() {
  let dialog!: HTMLDialogElement;
  return (
    <>
      <button
        class="pc-settings-button"
        type="button"
        aria-label="Settings"
        onClick={() => dialog.showModal()}
      >
        <Settings size={20} />
        <span>Settings</span>
      </button>
      <dialog
        ref={dialog}
        use:opticalGlass="reading"
        class="pc-settings-dialog pc-reading-glass"
        aria-labelledby="settings-title"
        onClick={(e) => {
          if (e.target === dialog) dialog.close();
        }}
      >
        <h2 id="settings-title">Settings</h2>
        <div class="pc-preferences">
          <h3>Appearance</h3>
          <div class="pc-pref-group">
            <PreferenceToggle
              label="Light mode"
              checked={appearance.light}
              change={appearance.setLight}
            />
            <PreferenceToggle
              label="Frosted glass"
              checked={appearance.frosted}
              change={appearance.setFrosted}
            />
            <PreferenceToggle
              label="Reduce motion"
              checked={appearance.still}
              change={appearance.setStill}
            />
          </div>
          <h3>Playback</h3>
          <div class="pc-pref-group">
            <PreferenceToggle
              label="AutoPlay"
              checked={playerStore.autoplay}
              change={playerStore.setAutoplay}
            />
            <TimerMenu />
          </div>
          <h3>Accessibility</h3>
          <div class="pc-pref-group">
            <PreferenceToggle
              label="Reduce transparency"
              checked={appearance.opaque}
              change={appearance.setOpaque}
            />
            <A class="glass-setting-row" href="/settings" onClick={() => dialog.close()}>
              Cache and history
            </A>
          </div>
        </div>
        <footer>
          <button class="pc-done" onClick={() => dialog.close()}>
            Done
          </button>
        </footer>
      </dialog>
    </>
  );
}
