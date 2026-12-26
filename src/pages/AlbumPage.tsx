import { createEffect, createResource, onCleanup, Show } from 'solid-js';
import { A, useParams, useSearchParams } from '@solidjs/router';
import { ReleaseDetail } from '@/components/ReleaseDetail';
import { artistPath } from '@/lib/navigation';
import { appearance } from '@/store/appearance';
import { api } from '@/lib/api';
export default function AlbumPage() {
  const params = useParams();
  const [search] = useSearchParams();
  const [album, { refetch }] = createResource(
    () => ({
      id: params.id ?? '',
      title: String(search.title ?? ''),
      subtitle: String(search.subtitle ?? ''),
    }),
    (p) => api.getAlbum(p.id, p.title || undefined, p.subtitle || undefined),
  );
  createEffect(() => appearance.setReleaseArt(album.state === 'ready' ? album()?.thumb || null : null));
  onCleanup(() => appearance.setReleaseArt(null));
  return (
    <Show
      when={album.state !== 'errored'}
      fallback={
        <div class="pc-empty">
          <h1>Album unavailable</h1>
          <button class="vy-btn" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      }
    >
      <Show
        when={album()}
        fallback={
          <p class="pc-empty" role="status">
            Loading album…
          </p>
        }
      >
        {(data) => (
          <ReleaseDetail
            title={data().title}
            thumb={data().thumb}
            tracks={data().tracks}
            album
            meta={data().year ? String(data().year) : undefined}
            credit={
              <Show when={data().artist} fallback={data().subtitle}>
                <A href={artistPath(data().artist, data().artistId || undefined)}>{data().artist}</A>
              </Show>
            }
          />
        )}
      </Show>
    </Show>
  );
}
