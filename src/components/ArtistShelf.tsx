import { playerStore } from '@/store/player';
import { createMemo, createSignal, For, Show } from 'solid-js';
import { Play } from '@/components/symbols/SfIcons';
import { api } from '@/lib/api';
import type { ArtistShelf as Shelf, MediaCard as Card } from '@/lib/types';
import { Artwork } from './Artwork';
import { MediaCard } from './MediaCard';
import { ShelfRail } from './ShelfRail';

function ShelfItem(props: { item: Card }) {
  return (
    <Show when={props.item.kind === 'video'} fallback={<MediaCard item={props.item} />}>
      <a
        class="pc-media-card pc-performance"
        data-kind="video"
        href={'https://www.youtube.com/watch?v=' + encodeURIComponent(props.item.id)}
        onClick={(event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          playerStore.watch(props.item);
        }}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={'Watch ' + props.item.title + ' on YouTube'}
      >
        <div class="pc-performance-frame">
          <Artwork src={props.item.thumb} alt="" class="aspect-video w-full" />
          <span>
            <Play size={16} />
          </span>
        </div>
        <strong title={props.item.title}>{props.item.title}</strong>
        <small>{props.item.subtitle || 'YouTube'}</small>
      </a>
    </Show>
  );
}

export function ArtistShelf(props: Shelf) {
  const [all, setAll] = createSignal(false);
  const [overflow, setOverflow] = createSignal(false);
  const [extra, setExtra] = createSignal<Card[]>();
  const [loading, setLoading] = createSignal(false);
  const [failed, setFailed] = createSignal(false);
  const items = createMemo(() => {
    const unique = new Map<string, Card>();
    for (const item of [...props.items, ...(extra() ?? [])])
      unique.set(item.kind + ':' + item.id, item);
    return Array.from(unique.values());
  });
  const expand = async () => {
    setAll(true);
    if (!props.browseId || loading() || extra()) return;
    setLoading(true);
    setFailed(false);
    try {
      setExtra(await api.getArtistShelf(props.browseId, props.params));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };
  const cards = () => (
    <For each={all() ? items() : props.items}>{(item) => <ShelfItem item={item} />}</For>
  );
  return (
    <Show when={props.items.length}>
      <section class="pc-artist-section" aria-label={props.title}>
        <div class="pc-section-heading">
          <h2>{props.title}</h2>
          <Show when={all() || overflow() || props.browseId}>
            <button
              class="pc-section-link"
              aria-expanded={all()}
              onClick={() => (all() ? setAll(false) : void expand())}
            >
              {all() ? 'Show fewer' : props.browseId ? 'See all' : 'See all ' + props.items.length}
            </button>
          </Show>
        </div>
        <Show
          when={all()}
          fallback={
            <ShelfRail
              label={props.title}
              class="pc-shelf pc-artist-rail"
              onOverflowChange={setOverflow}
            >
              {cards()}
            </ShelfRail>
          }
        >
          <div class="pc-release-grid" aria-busy={loading()}>
            {cards()}
          </div>
          <Show when={loading()}>
            <p role="status" class="pc-release-meta">
              Loading more…
            </p>
          </Show>
          <Show when={failed()}>
            <button class="pc-section-link" onClick={expand}>
              Retry loading more
            </button>
          </Show>
        </Show>
      </section>
    </Show>
  );
}
