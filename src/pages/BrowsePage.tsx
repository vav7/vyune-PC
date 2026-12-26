import { createResource, For, Show } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { api } from '@/lib/api';
export default function BrowsePage(props: { embedded?: boolean }) {
  const [genres, { refetch }] = createResource(() => api.getGenres());
  const navigate = useNavigate();
  return (
    <section class={props.embedded ? 'pc-genres-section' : 'pc-catalog'}>
      <Show when={!props.embedded}>
        <h1>Browse</h1>
      </Show>
      <h2>Genres</h2>
      <Show
        when={!genres.loading}
        fallback={
          <div class="pc-loading">
            <i />
            <i />
          </div>
        }
      >
        <Show
          when={genres.error == null}
          fallback={
            <div class="pc-empty">
              Couldn’t load genres.
              <button class="vy-btn" onClick={() => void refetch()}>
                Try again
              </button>
            </div>
          }
        >
          <div class="pc-genre-grid">
            <For each={genres() ?? []}>
              {(g) => (
                <button
                  type="button"
                  class="pc-genre-tile"
                  style={{ 'background-color': g.color }}
                  onClick={() => navigate('/search?q=' + encodeURIComponent(g.query))}
                >
                  <strong>{g.title}</strong>
                  <span class="pc-genre-chevron" aria-hidden="true">
                    ›
                  </span>
                </button>
              )}
            </For>
          </div>
        </Show>
      </Show>
    </section>
  );
}
