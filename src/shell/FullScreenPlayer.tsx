import { VideoPlayer } from './VideoPlayer';
import { playerPull } from '@/lib/playerMotion';
import { opticalGlass } from '@/lib/opticalGlass';
import { A } from '@solidjs/router';
import { artistPath, trackPath } from '@/lib/navigation';
import { createEffect, createResource, createSignal, For, Show } from 'solid-js';
import { MotionArtwork } from '@/components/MotionArtwork';
import { appearance } from '@/store/appearance';
import { api } from '@/lib/api';
import { Artwork } from '@/components/Artwork';
import {
  Favorite,
  TrackMenu,
  Transport,
  Scrubber,
  VolumeControl,
  ShuffleControl,
  RepeatControl,
} from '@/components/PlayerControls';
import {
  Maximize,
  Minimize,
  LyricsSymbol,
  StageViewSymbol,
  List,
} from '@/components/symbols/SfIcons';
import { QueueList } from '@/components/QueueList';
import { LyricsView, LyricStrip } from './LyricsView';
import { playerStore as p } from '@/store/player';
import { uiStore } from '@/store/ui';
import { LyricsSourceMenu } from './LyricsSourceMenu';
import { exitPresence } from '@/lib/exitPresence';
import { toggleWindowFullscreen, windowFullscreen } from '@/lib/windowMode';
export function FullScreenPlayer() {
  const [view, setView] = createSignal<'art' | 'lyrics' | 'queue'>('art');
  const [reveal, setReveal] = createSignal(false);
  const lyricsVisible = () => uiStore.fullscreen() && view() === 'lyrics';
  const detailsVisible = () => uiStore.fullscreen() && view() !== 'lyrics';
  const lyricsPresent = exitPresence(lyricsVisible);
  const detailsPresent = exitPresence(detailsVisible);
  createEffect(() => {
    if (!uiStore.fullscreen()) {
      setView('art');
      setReveal(false);
    }
  });

  const [albumMotion] = createResource(
    () =>
      uiStore.fullscreen() &&
      !p.video() &&
      p.current()?.source !== 'local' &&
      !appearance.still() &&
      !appearance.opaque() &&
      p.current()?.title
        ? p.current()!
        : false,
    async (track) => {
      try {
        return { id: track.id, url: await api.getAlbumMotion(track) };
      } catch {
        return null;
      }
    },
  );
  const close = () => {
    setView('art');
    setReveal(false);
    uiStore.setFullscreen(false);
  };
  return (
    <Show
      when={p.video()}
      keyed
      fallback={
        <Show when={uiStore.fullscreen() && p.current()}>
          {(track) => (
            <div class="pc-stage" data-view={view()} data-reveal={reveal()}>
              <div class="pc-stage-tools">
                <button
                  class="pc-grabber"
                  title="Close Now Playing (Esc)"
                  aria-label="Exit full screen player"
                  {...playerPull(false, close)}
                >
                  <span />
                </button>
                <button
                  use:opticalGlass="control"
                  class="pc-icon pc-control-glass"
                  aria-label={
                    windowFullscreen() ? 'Exit window full screen' : 'Enter window full screen'
                  }
                  onClick={() => void toggleWindowFullscreen()}
                >
                  <Show when={windowFullscreen()} fallback={<Maximize size={21} />}>
                    <Minimize size={21} />
                  </Show>
                </button>
              </div>
              <div class="pc-stage-layout">
                <div class="pc-stage-left">
                  <Show
                    when={track().isVideo && p.local()?.media}
                    keyed
                    fallback={
                      <button
                        class="pc-cover-button"
                        aria-label={view() === 'lyrics' ? 'Show player controls' : 'Show lyrics'}
                        aria-expanded={view() === 'lyrics' ? reveal() : undefined}
                        onClick={() => {
                          if (view() === 'lyrics') setReveal((v) => !v);
                          else setView('lyrics');
                        }}
                      >
                        <Artwork
                          src={track().thumb}
                          alt={track().title}
                          class="pc-stage-art"
                          priority
                        />
                        <Show when={albumMotion()?.id === track().id && albumMotion()?.url} keyed>
                          {(url) => (
                            <MotionArtwork
                              class="pc-album-motion"
                              url={url}
                              poster={track().thumb}
                            />
                          )}
                        </Show>
                      </button>
                    }
                  >
                    {(media) => <div class="pc-local-video">{media}</div>}
                  </Show>
                </div>
                <div class="pc-stage-lyric-tools flex flex-col items-center gap-1.5">
                  <div
                    class="pc-stage-corner-capsule pc-capsule pc-control-glass"
                    use:opticalGlass="control"
                  >
                    <button
                      class="pc-icon"
                      aria-label="Lyrics"
                      aria-pressed={lyricsVisible()}
                      onClick={() => {
                        setView(lyricsVisible() ? 'art' : 'lyrics');
                        setReveal(false);
                      }}
                    >
                      <LyricsSymbol size={21} active={lyricsVisible()} />
                    </button>
                    <LyricsSourceMenu compact />
                  </div>
                  <span class="pc-provider-caption" role="status">
                    {p.lyrics()?.source ||
                      (p.lyricsLoading()
                        ? 'Loading…'
                        : p.lyricsSource()
                          ? 'No lyrics from source'
                          : 'Automatic')}
                  </span>
                </div>
                <div class="pc-stage-footer">
                  <div
                    use:opticalGlass="control"
                    class="pc-stage-corner-capsule pc-capsule pc-control-glass"
                  >
                    <ShuffleControl />
                    <RepeatControl />
                    <button
                      class="pc-icon pc-next-btn"
                      aria-label={view() === 'queue' ? 'Artwork' : 'Up Next'}
                      aria-pressed={view() === 'queue'}
                      onClick={() => {
                        setReveal(false);
                        setView(view() === 'queue' ? 'art' : 'queue');
                      }}
                    >
                      <Show when={view() === 'queue'} fallback={<List size={20} />}>
                        <StageViewSymbol mode="Art" active />
                      </Show>
                    </button>
                  </div>
                  <TrackMenu
                    onQueue={() => {
                      setReveal(false);
                      setView('queue');
                    }}
                  />
                </div>
                <div class="pc-stage-content">
                  <Show when={detailsPresent()}>
                    <div
                      class="pc-stage-right pc-stage-pane"
                      data-visible={detailsVisible()}
                      inert={!detailsVisible()}
                    >
                      <Show
                        when={view() === 'queue'}
                        fallback={
                          <>
                            <div class="pc-stage-origin">
                              Playing from {p.playingFrom()}
                              {p.playingFrom() === 'Album' && track().album
                                ? '  •  ' + track().album
                                : ''}
                            </div>
                            <div class="pc-stage-title">
                              <div>
                                <h1>
                                  <A
                                    href={trackPath(track()) || '#'}
                                    onClick={(e) => {
                                      if (trackPath(track())) close();
                                      else e.preventDefault();
                                    }}
                                  >
                                    {track().title}
                                  </A>
                                </h1>
                                <p>
                                  <For each={track().artists}>
                                    {(name, i) => (
                                      <>
                                        <Show when={i() > 0}>, </Show>
                                        <A
                                          href={artistPath(name, track().artistIds?.[i()])}
                                          onClick={close}
                                        >
                                          {name}
                                        </A>
                                      </>
                                    )}
                                  </For>
                                </p>
                              </div>
                              <div class="pc-title-actions">
                                <Show when={!p.local()}>
                                  <Favorite />
                                </Show>
                              </div>
                            </div>
                            <Show
                              when={p.status() !== 'error'}
                              fallback={
                                <button class="pc-retry" onClick={() => void p.toggle()}>
                                  Playback failed. Try again
                                </button>
                              }
                            >
                              <LyricStrip />
                            </Show>
                          </>
                        }
                      >
                        <QueueList />
                      </Show>
                      <Scrubber />
                      <Transport />
                      <VolumeControl />
                    </div>
                  </Show>
                  <Show when={lyricsPresent()}>
                    <div
                      class="pc-focus-lyrics pc-stage-pane"
                      data-visible={lyricsVisible()}
                      inert={!lyricsVisible()}
                    >
                      <LyricsView large />
                      <Show when={reveal()}>
                        <div
                          use:opticalGlass="reading"
                          class="pc-revealed-controls pc-reading-glass"
                        >
                          <button
                            class="pc-text-action"
                            onClick={() => {
                              setView('art');
                              setReveal(false);
                            }}
                          >
                            Artwork
                          </button>
                          <Transport compact />
                          <Scrubber />
                        </div>
                      </Show>
                    </div>
                  </Show>
                </div>
              </div>
            </div>
          )}
        </Show>
      }
    >
      {(item) => <VideoPlayer {...item} />}
    </Show>
  );
}
