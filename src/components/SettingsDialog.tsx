import { GlassSwitch } from './GlassSwitch';
import { opticalGlass } from '@/lib/opticalGlass';
import { A } from '@solidjs/router';
import { For } from 'solid-js';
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
            <label class="glass-setting-row">
              Sleep timer
              <select
                aria-label="Sleep timer"
                value={playerStore.sleepMinutes()}
                onChange={(e) => playerStore.setSleepTimer(Number(e.currentTarget.value))}
              >
                <option value={0}>Off</option>
                <For each={[15, 30, 45, 60]}>{(n) => <option value={n}>{n} minutes</option>}</For>
              </select>
            </label>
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
