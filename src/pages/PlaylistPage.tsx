import { createEffect, createResource, onCleanup, Show } from 'solid-js';
import { useParams, useSearchParams } from '@solidjs/router';
import { ReleaseDetail } from '@/components/ReleaseDetail';
import { appearance } from '@/store/appearance';
import { api } from '@/lib/api';
export default function PlaylistPage() {
  const params = useParams();
  const [search] = useSearchParams();
  const [playlist, { refetch }] = createResource(
    () => ({
      id: params.id ?? '',
      source: typeof search.source === 'string' ? search.source : undefined,
    }),
    (p) => api.getPlaylist(p.id, p.source),
  );
  createEffect(() =>
    appearance.setReleaseArt(playlist.state === 'ready' ? playlist()?.thumb || null : null),
  );
  onCleanup(() => appearance.setReleaseArt(null));
  return (
    <Show
      when={playlist.state !== 'errored'}
      fallback={
        <div class="pc-empty">
          <h1>Playlist unavailable</h1>
          <button class="vy-btn" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      }
    >
      <Show
        when={playlist()}
        fallback={
          <p class="pc-empty" role="status">
            Loading playlist…
          </p>
        }
      >
        {(data) => (
          <ReleaseDetail
            title={data().title}
            thumb={data().thumb}
            tracks={data().tracks}
            credit={data().subtitle}
          />
        )}
      </Show>
    </Show>
  );
}
