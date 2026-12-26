import { createEffect, createSignal, For, onMount, Show } from 'solid-js';
import { Artwork } from '@/components/Artwork';
import { MediaCard } from '@/components/MediaCard';
import { TrackRow } from '@/components/TrackRow';
import { api } from '@/lib/api';
import { formatTime, joinArtists } from '@/lib/format';
import { readSwr, writeSwr } from '@/lib/swr';
import { useArtworkField } from '@/lib/color';
import type { HomeFeed, Track } from '@/lib/types';
import { libraryStore } from '@/store/library';
import { playerStore } from '@/store/player';
import { appearance } from '@/store/appearance';
import { Play, ChevronLeft, ChevronRight } from '@/components/symbols/SfIcons';
function Feature(props: { track: Track; tracks: Track[] }) {
  const field = useArtworkField(() => props.track.thumb);
  return (
    <section
      class="pc-feature"
      style={{
        '--art-tone': field()?.palette[0] ?? '#777',
        '--art-mid': field()?.palette[1] ?? '#444',
        '--art-shadow': field()?.palette[3] ?? '#202024',
      }}
    >
      <div class="pc-sleeve">
        <Artwork
          src={props.track.thumb}
          alt={props.track.title}
          class="size-full rounded-[10px]"
          priority
        />
      </div>
      <div class="pc-feature-credit">
        <strong>{props.track.title}</strong>
        <span>{joinArtists(props.track.artists)}</span>
      </div>
      <button
        class="pc-feature-play"
        aria-label={'Play ' + props.track.title + ' spotlight'}
        onClick={() => void playerStore.playTrack(props.track, props.tracks)}
      >
        <span>
          <Play size={23} />
        </span>
        {formatTime(props.track.duration)}
      </button>
    </section>
  );
}
export default function HomePage() {
  const cached = readSwr<HomeFeed>('home_feed_v4', 30 * 60000, true);
  const [feed, setFeed] = createSignal<HomeFeed | null>(cached);
  const [loading, setLoading] = createSignal(!cached);
  const [error, setError] = createSignal(false);
  let rail!: HTMLDivElement;
  async function load() {
    setError(false);
    setLoading(!feed());
    try {
      const next = await api.getHomeFeed();
      const complete = next.globalTracks.length && next.newReleases.length && next.shelves.length >= 3;
      if (complete || !feed()) {
        const available = next.globalTracks.length || next.newReleases.length || next.shelves.length;
        setFeed(available ? next : null);
      }
      if (complete) writeSwr('home_feed_v4', next, true);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }
  onMount(() => {
    void load();
  });
  createEffect(() =>
    appearance.reportArt(
      feed()?.globalTracks.find((t) => t.thumb)?.thumb ||
        feed()?.newReleases.find((t) => t.thumb)?.thumb,
    ),
  );
  return (
    <div class="pc-catalog">
      <h1>Home</h1>
      <Show
        when={!loading()}
        fallback={
          <div class="pc-loading">
            <i />
            <i />
          </div>
        }
      >
        <Show
          when={feed()}
          fallback={
            <div class="pc-empty">
              {error() ? 'Couldn’t load music.' : 'No music available.'}
              <button class="vy-btn" onClick={() => void load()}>
                Try again
              </button>
            </div>
          }
        >
          {(data) => (
            <>
              <Show when={data().globalTracks.length}>
                <section class="pc-spotlight">
                  <h2>Chart highlights</h2>
                  <div class="pc-rail-actions">
                    <button
                      aria-label="Previous highlights"
                      class="vy-icon-btn"
                      onClick={() =>
                        rail.scrollBy({ left: -rail.clientWidth * 0.52, behavior: 'smooth' })
                      }
                    >
                      <ChevronLeft size={20} />
                    </button>
                    <button
                      aria-label="Next highlights"
                      class="vy-icon-btn"
                      onClick={() =>
                        rail.scrollBy({ left: rail.clientWidth * 0.52, behavior: 'smooth' })
                      }
                    >
                      <ChevronRight size={20} />
                    </button>
                  </div>
                  <div class="pc-spotlight-rail" ref={rail}>
                    <For each={data().globalTracks.slice(0, 6)}>
                      {(track) => <Feature track={track} tracks={data().globalTracks} />}
                    </For>
                  </div>
                </section>
              </Show>
              <Show when={data().newReleases.length}>
                <section>
                  <h2>New releases</h2>
                  <div class="pc-shelf">
                    <For each={data().newReleases}>{(item) => <MediaCard item={item} />}</For>
                  </div>
                </section>
              </Show>
              <Show when={libraryStore.history().length}>
                <section>
                  <h2>Recently played</h2>
                  <div class="pc-shelf">
                    <For each={libraryStore.history().slice(0, 14)}>
                      {(track) => (
                        <button
                          class="pc-history-card"
                          onClick={() => void playerStore.playTrack(track, libraryStore.history())}
                        >
                          <Artwork
                            src={track.thumb}
                            alt={track.title}
                            class="aspect-square rounded-[10px]"
                          />
                          <strong>{track.title}</strong>
                          <small>{joinArtists(track.artists)}</small>
                        </button>
                      )}
                    </For>
                  </div>
                </section>
              </Show>
              <Show when={data().globalTracks.length}>
                <section>
                  <h2>Global Top {Math.min(20, data().globalTracks.length)}</h2>
                  <div class="pc-chart-list">
                    <For each={data().globalTracks.slice(0, 20)}>
                      {(track) => <TrackRow track={track} queue={data().globalTracks} />}
                    </For>
                  </div>
                </section>
              </Show>
              <For each={data().shelves}>
                {(shelf) => (
                  <section>
                    <h2>{shelf.title}</h2>
                    <div class="pc-shelf">
                      <For each={shelf.items}>{(item) => <MediaCard item={item} />}</For>
                    </div>
                  </section>
                )}
              </For>
            </>
          )}
        </Show>
      </Show>
    </div>
  );
}
