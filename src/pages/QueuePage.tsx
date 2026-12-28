import { A } from '@solidjs/router';
import { Show } from 'solid-js';
import { playerStore } from '@/store/player';
import { QueueList } from '@/components/QueueList';
export default function QueuePage() {
  return (
    <section class="pc-catalog">
      <QueueList />
      <Show when={!playerStore.queue().length}>
        <A href="/browse" class="pc-section-link">
          Browse music
        </A>
      </Show>
    </section>
  );
}
