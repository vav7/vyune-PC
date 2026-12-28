import { Tooltip } from '@kobalte/core/tooltip';
import type { JSX } from 'solid-js';

export function ToolButton(props: {
  label: string;
  hint?: string;
  pressed?: boolean;
  action: () => void;
  children: JSX.Element;
}) {
  return (
    <Tooltip placement="top" openDelay={480} closeDelay={60} gutter={9}>
      <Tooltip.Trigger
        class="pc-icon"
        aria-label={props.label}
        aria-pressed={props.pressed}
        onClick={props.action}
      >
        {props.children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content class="pc-hint">{props.hint ?? props.label}</Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip>
  );
}
