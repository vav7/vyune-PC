import { Show, type JSX } from 'solid-js';
import { exitPresence } from '@/lib/exitPresence';
import { opticalGlass } from '@/lib/opticalGlass';

export function GlassPopup(props: {
  open: boolean;
  class: string;
  label: string;
  children: JSX.Element;
}) {
  const present = exitPresence(() => props.open, 170);
  function navigate(event: KeyboardEvent & { currentTarget: HTMLDivElement }) {
    if (event.target instanceof HTMLInputElement) return;
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'),
    );
    if (!buttons.length) return;
    event.preventDefault();
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next].focus();
  }
  return (
    <Show when={present()}>
      <div
        class={'pc-popup pc-reading-glass ' + props.class}
        use:opticalGlass="reading"
        role="group"
        aria-label={props.label}
        inert={!props.open}
        data-open={props.open}
        onKeyDown={navigate}
      >
        {props.children}
      </div>
    </Show>
  );
}
