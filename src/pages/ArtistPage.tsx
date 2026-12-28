import { opticalGlass } from '@/lib/opticalGlass';
import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  For,
  Show,
} from 'solid-js';
import { useParams, useSearchParams } from '@solidjs/router';
import { MediaCard } from '@/components/MediaCard';
import { TrackRow } from '@/components/TrackRow';
import { ShelfRail } from '@/components/ShelfRail';
import { Info, Play, Shuffle } from '@/components/symbols/SfIcons';
import { playCollection } from '@/components/ReleaseDetail';
import { uiStore } from '@/store/ui';
import { appearance } from '@/store/appearance';
import { api } from '@/lib/api';
import { orderedReleases, releaseYear } from '@/lib/discography';
import { artistSocials } from '@/lib/artistSocials';
import type { Track, MediaCard as Release } from '@/lib/types';

function ArtistActions(props: { tracks: Track[] }) {
  function showBiography() {
    const section = document.getElementById('pc-artist-about');
    if (!section) return uiStore.showToast('No artist biography available');
    const still = appearance.still() || matchMedia('(prefers-reduced-motion: reduce)').matches;
    section.focus({ preventScroll: true });
    section.scrollIntoView({ behavior: still ? 'instant' : 'smooth', block: 'start' });
  }
  return (
    <div class="pc-artist-actions">
      <button
        use:opticalGlass="control"
        class="pc-icon pc-control-glass"
        aria-label="Shuffle artist songs"
        disabled={!props.tracks.length}
        onClick={() => playCollection(props.tracks, true)}
      >
        <Shuffle size={22} />
      </button>
      <button
        class="pc-artist-play"
        aria-label="Play artist songs"
        disabled={!props.tracks.length}
        onClick={() => playCollection(props.tracks)}
      >
        <Play size={26} fill="currentColor" />
      </button>
      <button
        use:opticalGlass="control"
        class="pc-icon pc-control-glass"
        aria-label="About artist"
        onClick={showBiography}
      >
        <Info size={22} />
      </button>
    </div>
  );
}

function ReleaseGrid(props: { title: string; items: Release[] }) {
  const [all, setAll] = createSignal(false);
  const [overflow, setOverflow] = createSignal(false);
  return (
    <Show when={props.items.length}>
      <section class="pc-artist-section">
        <div class="pc-section-heading">
          <h2>{props.title}</h2>
          <Show when={all() || overflow()}>
            <button class="pc-section-link" aria-expanded={all()} onClick={() => setAll((v) => !v)}>
              {all() ? 'Show fewer' : 'See all ' + props.items.length}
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
              <For each={props.items}>{(item) => <MediaCard item={item} />}</For>
            </ShelfRail>
          }
        >
          <div class="pc-release-grid">
            <For each={props.items}>{(item) => <MediaCard item={item} />}</For>
          </div>
        </Show>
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
  const [socials] = createResource(
    () => (artist.state === 'ready' && artist()?.source === 'yt' ? artist()?.id || false : false),
    async (id) => ({ id, links: await api.getArtistSocials(id).catch(() => []) }),
  );
  const socialLinks = createMemo(() =>
    artistSocials(
      [
        ...(artist.state === 'ready' && socials()?.id === artist()?.id
          ? socials()?.links || []
          : []),
        artist.state === 'ready' ? artist()?.description || '' : '',
      ].join(' '),
    ),
  );
  const [motion] = createResource(
    () =>
      artist.state === 'ready' && artist()?.name
        ? { name: artist()!.name, song: artist()!.topTracks[0]?.title, id: artist()!.id }
        : false,
    async ({ name, song, id }) => {
      try {
        return { name, id, ...(await api.getArtistMotion(name, song)) };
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
    if (artist.state === 'ready')
      appearance.setArtistArt(artist()?.banner || artist()?.thumb || null);
    else appearance.setArtistArt(null);
  });
  createEffect(() => {
    const art = motion();
    if (artist.state === 'ready' && art?.id === artist()?.id) {
      if (art.preview) appearance.setArtistArt(art.preview);
      appearance.setArtistMotion(art.motion ? { url: art.motion, poster: art.preview } : null);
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
                        when={motion()?.id === data().id && motion()?.logo && !logoFailed()}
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
                  <ArtistActions tracks={data().topTracks} />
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
                        <For
                          each={showAllSongs() ? data().topTracks : data().topTracks.slice(0, 6)}
                        >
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
                <Show when={data().description || socialLinks().length}>
                  <section
                    id="pc-artist-about"
                    tabIndex={-1}
                    class="pc-artist-section pc-artist-about"
                  >
                    <h2>About</h2>
                    <Show when={data().description}>
                      <p classList={{ 'line-clamp-3': !showFullBio() }}>{data().description}</p>
                    </Show>
                    <div class="pc-social-links">
                      <For each={socialLinks()}>
                        {(social) => (
                          <a href={social.url} target="_blank" rel="noopener noreferrer">
                            {social.label}
                            <svg
                              width="12"
                              height="12"
                              viewBox="0 0 16 16"
                              fill="none"
                              aria-hidden="true"
                            >
                              <path
                                d="M5 11l6-6M5 5h6v6"
                                stroke="currentColor"
                                stroke-width="1.6"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                              />
                            </svg>
                          </a>
                        )}
                      </For>
                    </div>
                    <Show when={data().description && data().description!.length > 180}>
                      <button
                        class="pc-section-link"
                        aria-expanded={showFullBio()}
                        onClick={() => setShowFullBio((v) => !v)}
                      >
                        {showFullBio() ? 'Show less' : 'Read more'}
                      </button>
                    </Show>
                  </section>
                </Show>
                <ReleaseGrid title="Similar Artists" items={data().relatedArtists ?? []} />
              </div>
            </>
          )}
        </Show>
      </Show>
    </article>
  );
}
