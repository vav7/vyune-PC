import { createResource, For } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { api } from '@/lib/api';

export default function BrowsePage() {
  const [genres] = createResource(() => api.getGenres());
  const navigate = useNavigate();

  return (
    <div class="flex flex-col gap-6 px-6 pt-3 pb-28">
      <div>
        <h1 class="text-[28px] font-bold tracking-[-0.03em] text-white">Browse</h1>
        <p class="text-[13px] text-white/55">Explore moods, genres, and global sounds</p>
      </div>

      <div class="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
        <For each={genres() ?? []}>
          {(g) => (
            <button
              type="button"
              onClick={() => navigate(`/search?q=${encodeURIComponent(g.query)}`)}
              class="group relative flex h-32 items-end overflow-hidden rounded-[14px] border border-white/10 p-4 text-left transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98]"
              style={{
                background: `linear-gradient(135deg, ${g.color}cc 0%, ${g.color}44 100%)`,
              }}
            >
              <span class="text-[19px] font-bold tracking-[-0.02em] text-white drop-shadow-md">
                {g.title}
              </span>
            </button>
          )}
        </For>
      </div>
    </div>
  );
}
