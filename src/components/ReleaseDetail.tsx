import { opticalGlass } from '@/lib/opticalGlass';
import { children, createMemo, For, Show, type JSX } from 'solid-js';
import { Artwork } from './Artwork';
import { TrackRow } from './TrackRow';
import { Play, Shuffle } from './symbols/SfIcons';
import { playerStore } from '@/store/player';
import type { Track } from '@/lib/types';

export function playCollection(tracks: Track[], shuffle = false) {
  const list = [...tracks];
  if (shuffle)
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
  if (list.length) void playerStore.playTrack(list[0], list);
}

export function ReleaseActions(props: { tracks: Track[] }) {
  return (
    <div class="pc-release-actions">
      <button
        type="button"
        use:opticalGlass="control"
        class="pc-release-shuffle pc-control-glass"
        aria-label="Shuffle"
        title="Shuffle"
        disabled={!props.tracks.length}
        onClick={() => playCollection(props.tracks, true)}
      >
        <Shuffle size={21} />
      </button>
      <button
        type="button"
        class="pc-release-play"
        disabled={!props.tracks.length}
        onClick={() => playCollection(props.tracks)}
      >
        <Play size={17} fill="currentColor" />
        Play
      </button>
    </div>
  );
}
export function ReleaseDetail(props: {
  title: string;
  thumb?: string | null;
  credit: JSX.Element;
  meta?: string;
  tracks: Track[];
  album?: boolean;
}) {
  const credit = children(() => props.credit);
  // Catalog subtitles can repeat the release type, year and track count.
  // Keep the original linked artist element intact when present.
  const byline = createMemo(() => {
    const value = credit();
    if (typeof value !== 'string') return value;
    const parts = value
      .split(/\s*[•·]\s*/)
      .filter(
        (part) =>
          part &&
          part !== props.meta &&
          !/^(?:album|single|ep|playlist|\d+\s+(?:songs?|tracks?|mins?|minutes?|hrs?|hours?)(?:,.*)?)$/i.test(
            part,
          ),
      );
    return [...new Set(parts)].join(' · ');
  });
  const summary = createMemo(() => {
    const count = props.tracks.length;
    const seconds = Math.round(
      props.tracks.reduce((sum, t) => sum + Math.max(0, t.duration || 0), 0),
    );
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    return [
      props.meta,
      count ? count + (count === 1 ? ' song' : ' songs') : '',
      minutes ? minutes + ' min' : '',
      remainder && count === 1 ? remainder + ' sec' : '',
    ]
      .filter(Boolean)
      .join(' · ');
  });
  return (
    <article class="pc-catalog pc-release-detail">
      <header class="pc-release-header">
        <Artwork src={props.thumb} alt={props.title} class="pc-release-cover" priority />
        <div class="pc-release-copy">
          <h1>{props.title}</h1>
          <div class="pc-release-credit">
            <Show when={byline()}>{(value) => <span>{value()}</span>}</Show>
            <Show when={summary()}>
              <span>{summary()}</span>
            </Show>
          </div>
          <ReleaseActions tracks={props.tracks} />
        </div>
      </header>
      <section class="pc-release-tracks">
        <Show
          when={props.tracks.length}
          fallback={<div class="pc-empty">No tracks available.</div>}
        >
          <For each={props.tracks}>
            {(track, index) => (
              <TrackRow
                track={track}
                queue={props.tracks}
                index={index() + 1}
                numbered={props.album}
                showAlbum={!props.album}
              />
            )}
          </For>
        </Show>
      </section>
    </article>
  );
}
