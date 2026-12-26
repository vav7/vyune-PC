import { createEffect, createMemo, createResource, createSignal, onCleanup, For, Show } from 'solid-js';
import { useParams, useSearchParams } from '@solidjs/router';
import { MediaCard } from '@/components/MediaCard';
import { TrackRow } from '@/components/TrackRow';
import { ReleaseActions } from '@/components/ReleaseDetail';
import { appearance } from '@/store/appearance';
import { api } from '@/lib/api';
import { orderedReleases, releaseYear } from '@/lib/discography';
import type { MediaCard as Release } from '@/lib/types';

function ReleaseGrid(props: { title: string; items: Release[]; expanded?: boolean }) {
  const [all, setAll] = createSignal(false);
  createEffect(() => {
    props.items[0]?.id;
    setAll(false);
  });
  return (
    <Show when={props.items.length}>
      <section class="pc-artist-section">
        <div class="pc-section-heading">
          <h2>{props.title}</h2>
          <Show when={!props.expanded && props.items.length > 12}>
            <button
              class="pc-section-link"
              type="button"
              aria-expanded={all()}
              onClick={() => setAll((v) => !v)}
            >
              {all() ? 'Show fewer' : 'See all ' + props.items.length}
            </button>
          </Show>
        </div>
        <div class="pc-release-grid">
          <For each={all() || props.expanded ? props.items : props.items.slice(0, 12)}>
            {(item) => <MediaCard item={item} />}
          </For>
        </div>
      </section>
    </Show>
  );
}
export default function ArtistPage() {
  const params = useParams();
  const [search] = useSearchParams();
  const [showFullBio, setShowFullBio] = createSignal(false),
    [showAllSongs, setShowAllSongs] = createSignal(false),
    [logoFailed, setLogoFailed] = createSignal(false);
  const [artist, { refetch }] = createResource(
    () => ({ id: params.id ?? '', name: typeof search.name === 'string' ? search.name : '' }),
    (p) => api.getArtist(p.id, p.name || undefined),
  );
  const [motion] = createResource(
    () => (artist.state === 'ready' ? artist()?.name || false : false),
    async (name) => {
      try {
        return { name, ...(await api.getArtistMotion(name)) };
      } catch {
        return null;
      }
    },
  );
  const [discography] = createResource(
    () => (artist.state === 'ready' && artist()?.source === 'yt' ? artist()?.id || false : false),
    async (id) => {
      try {
        return { id, ...(await api.getArtistDiscography(id)) };
      } catch {
        return { id, albums: [], singles: [], partial: true };
      }
    },
  );
  createEffect(() => {
    params.id;
    search.name;
    setShowFullBio(false);
    setShowAllSongs(false);
    setLogoFailed(false);
  });
  createEffect(() => {
    if (artist.state === 'ready') appearance.setArtistArt(artist()?.banner || artist()?.thumb || null);
    else appearance.setArtistArt(null);
  });
  createEffect(() => {
    const art = motion();
    if (artist.state === 'ready' && art?.name === artist()?.name && art?.motion) {
      appearance.setArtistMotion({ url: art.motion, poster: art.preview });
      if (art.preview) appearance.setArtistArt(art.preview);
    } else appearance.setArtistMotion(null);
  });
  onCleanup(() => {
    appearance.setArtistArt(null);
    appearance.setArtistMotion(null);
  });
  const albums = createMemo(() =>
    orderedReleases([
      ...(artist.state === 'ready' ? (artist()?.albums ?? []) : []),
      ...(artist.state === 'ready' && discography()?.id === artist()?.id
        ? (discography()?.albums ?? [])
        : []),
    ]),
  );
  const singles = createMemo(() => {
    const ids = new Set(albums().map((a) => a.id));
    return orderedReleases([
      ...(artist.state === 'ready' ? (artist()?.singles ?? []) : []),
      ...(artist.state === 'ready' && discography()?.id === artist()?.id
        ? (discography()?.singles ?? [])
        : []),
    ]).filter((a) => !ids.has(a.id));
  });
  const latest = createMemo(() => orderedReleases([...albums(), ...singles()])[0]);
  return (
    <article class="pc-artist-page">
      <Show
        when={artist.state !== 'errored'}
        fallback={
          <div class="pc-empty">
            <h1>Artist unavailable</h1>
            <button class="vy-btn" onClick={() => void refetch()}>
              Try again
            </button>
          </div>
        }
      >
        <Show
          when={artist()}
          fallback={
            <div class="pc-artist-loading" role="status">
              <div />
              <p>Loading artist…</p>
            </div>
          }
        >
          {(data) => (
            <>
              <header class="pc-artist-banner" data-motion={!!appearance.artistMotion()}>
                <Show when={data().banner || data().thumb}>
                  <img
                    class="pc-artist-cover-source"
                    src={(data().banner || data().thumb)!}
                    alt=""
                    referrerPolicy="no-referrer"
                  />
                </Show>
                <div class="pc-artist-hero-shade" />
                <div class="pc-artist-hero-content">
                  <div>
                    <h1>
                      <Show
                        when={motion()?.name === data().name && motion()?.logo && !logoFailed()}
                        fallback={data().name}
                      >
                        <img
                          class="pc-artist-wordmark"
                          src={motion()!.logo!}
                          alt={data().name}
                          referrerPolicy="no-referrer"
                          onError={() => setLogoFailed(true)}
                        />
                      </Show>
                    </h1>
                    <Show when={data().followers}>
                      <p>{data().followers}</p>
                    </Show>
                  </div>
                  <ReleaseActions tracks={data().topTracks} />
                </div>
              </header>
              <div class="pc-catalog pc-artist-body">
                <div class="pc-artist-overview" data-latest={!!latest()}>
                  <Show when={data().topTracks.length}>
                    <section class="pc-artist-section">
                      <div class="pc-section-heading">
                        <h2>Top Songs</h2>
                        <Show when={data().topTracks.length > 6}>
                          <button
                            class="pc-section-link"
                            aria-expanded={showAllSongs()}
                            onClick={() => setShowAllSongs((v) => !v)}
                          >
                            {showAllSongs() ? 'Show fewer' : 'See all'}
                          </button>
                        </Show>
                      </div>
                      <div class="pc-artist-top">
                        <For each={showAllSongs() ? data().topTracks : data().topTracks.slice(0, 6)}>
                          {(track) => <TrackRow track={track} queue={data().topTracks} />}
                        </For>
                      </div>
                    </section>
                  </Show>
                  <Show when={latest()}>
                    {(item) => (
                      <section class="pc-artist-section pc-latest-release">
                        <h2>{releaseYear(item()) ? 'Latest Release' : 'Featured Release'}</h2>
                        <MediaCard item={item()} />
                      </section>
                    )}
                  </Show>
                </div>
                <ReleaseGrid title="Albums" items={albums()} />
                <ReleaseGrid title="Singles & EPs" items={singles()} />
                <Show when={discography.loading}>
                  <p class="pc-release-meta" role="status">
                    Loading more releases…
                  </p>
                </Show>
                <Show
                  when={
                    artist.state === 'ready' &&
                    discography()?.id === artist()?.id &&
                    discography()?.partial
                  }
                >
                  <p class="pc-release-meta">
                    Showing available releases. Some catalogue pages could not be loaded.
                  </p>
                </Show>
                <ReleaseGrid title="Similar Artists" items={data().relatedArtists ?? []} expanded />
                <Show when={data().description}>
                  <section class="pc-artist-section pc-artist-about">
                    <h2>About</h2>
                    <p classList={{ 'line-clamp-3': !showFullBio() }}>{data().description}</p>
                    <button
                      class="pc-section-link"
                      aria-expanded={showFullBio()}
                      onClick={() => setShowFullBio((v) => !v)}
                    >
                      {showFullBio() ? 'Show less' : 'Read more'}
                    </button>
                  </section>
                </Show>
              </div>
            </>
          )}
        </Show>
      </Show>
    </article>
  );
}
