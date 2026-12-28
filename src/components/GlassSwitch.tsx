import { opticalGlass } from '@/lib/opticalGlass';

/** One accessible switch for every preference, including the active refractive thumb. */
export function GlassSwitch(props: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={props.label}
      aria-checked={props.checked}
      class="glass-switch"
      disabled={props.disabled}
      onClick={() => props.onChange(!props.checked)}
    >
      <span class="glass-switch-thumb" use:opticalGlass="switch" />
    </button>
  );
}
