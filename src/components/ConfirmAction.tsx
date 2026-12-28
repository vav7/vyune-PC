import { AlertDialog } from '@kobalte/core/alert-dialog';
import { createSignal } from 'solid-js';
import { opticalGlass } from '@/lib/opticalGlass';

export function ConfirmAction(props: {
  label: string;
  title: string;
  detail: string;
  disabled?: boolean;
  confirm: () => void;
}) {
  const [open, setOpen] = createSignal(false);
  return (
    <AlertDialog open={open()} onOpenChange={setOpen}>
      <AlertDialog.Trigger disabled={props.disabled} class="pc-text-action pc-destructive">
        {props.label}
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay class="pc-confirm-shade" />
        <AlertDialog.Content class="pc-confirm">
          <div class="pc-popup pc-reading-glass" data-open="true" use:opticalGlass="reading">
            <AlertDialog.Title>{props.title}</AlertDialog.Title>
            <AlertDialog.Description>{props.detail}</AlertDialog.Description>
            <footer>
              <AlertDialog.CloseButton aria-label="Cancel">Cancel</AlertDialog.CloseButton>
              <button
                onClick={() => {
                  setOpen(false);
                  props.confirm();
                }}
              >
                {props.label}
              </button>
            </footer>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog>
  );
}
