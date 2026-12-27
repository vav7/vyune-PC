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
  Behavior,
} from '@/components/PlayerControls';
import {
  ChevronDown,
  Maximize,
  Minimize,
  LyricsSymbol,
  LyricsProviderSymbol,
  StageViewSymbol,
  List,
  Check,
} from '@/components/symbols/SfIcons';
import { QueueList } from '@/components/QueueList';
import { LyricsView, LyricStrip } from './LyricsView';
import { playerStore as p } from '@/store/player';
import { uiStore } from '@/store/ui';
import { readTtml } from '@/lib/timedLyrics';
import { exitPresence } from '@/lib/exitPresence';
import { toggleWindowFullscreen, windowFullscreen } from '@/lib/windowMode';
export function FullScreenPlayer() {
  const [view, setView] = createSignal<'art' | 'lyrics' | 'queue'>('art');
  const [sources, setSources] = createSignal(false);
  const [reveal, setReveal] = createSignal(false);
  const lyricsVisible = () => uiStore.fullscreen() && view() === 'lyrics';
  const detailsVisible = () => uiStore.fullscreen() && view() !== 'lyrics';
  const lyricsPresent = exitPresence(lyricsVisible);
  const detailsPresent = exitPresence(detailsVisible);
  createEffect(() => {
    if (!uiStore.fullscreen()) {
      setView('art');
      setSources(false);
      setReveal(false);
    }
  });

  const [albumMotion] = createResource(
    () =>
      uiStore.fullscreen() &&
      view() === 'art' &&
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
  let ttmlInput!: HTMLInputElement;
  let fileRevision = 0;
  createEffect(() => {
    p.current()?.id;
    uiStore.fullscreen();
    fileRevision++;
    setSources(false);
  });
  async function loadLocal(file: File | undefined) {
    const id = p.current()?.id;
    if (!file || !id) return;
    if (file.size > 2_000_000) {
      uiStore.showToast('Lyric file is too large');
      return;
    }
    const ticket = ++fileRevision;
    try {
      const xml = await file.text();
      if (ticket !== fileRevision) return;
      const payload = readTtml(xml);
      if (!payload) {
        uiStore.showToast('Invalid timed TTML file');
        return;
      }
      p.useLocalLyrics(id, payload);
      setSources(false);
    } catch {
      if (ticket === fileRevision) uiStore.showToast('Could not read lyric file');
    }
  }
  const close = () => {
    setView('art');
    setSources(false);
    setReveal(false);
    uiStore.setFullscreen(false);
  };
  return (
    <Show when={uiStore.fullscreen() && p.current()}>
      {(track) => (
        <div class="pc-stage" data-view={view()} data-reveal={reveal()}>
          <div class="pc-stage-tools">
            <button
              class="pc-icon pc-control-glass"
              aria-label="Exit full screen player"
              onClick={close}
            >
              <ChevronDown size={22} />
            </button>
            <button
              class="pc-icon pc-control-glass"
              aria-label={windowFullscreen() ? 'Exit window full screen' : 'Enter window full screen'}
              onClick={() => void toggleWindowFullscreen()}
            >
              <Show when={windowFullscreen()} fallback={<Maximize size={21} />}>
                <Minimize size={21} />
              </Show>
            </button>
          </div>
          <input
            ref={ttmlInput}
            type="file"
            accept=".ttml,.xml,application/ttml+xml"
            hidden
            onChange={(e) => {
              void loadLocal(e.currentTarget.files?.[0]);
              e.currentTarget.value = '';
            }}
          />
          <div class="pc-stage-layout">
            <div class="pc-stage-left">
              <button
                class="pc-cover-button"
                aria-label={view() === 'lyrics' ? 'Show player controls' : 'Album artwork'}
                onClick={() => {
                  if (view() === 'lyrics') setReveal((v) => !v);
                }}
              >
                <Artwork src={track().thumb} alt={track().title} class="pc-stage-art" priority />
                <Show
                  when={view() === 'art' && albumMotion()?.id === track().id && albumMotion()?.url}
                  keyed
                >
                  {(url) => <MotionArtwork class="pc-album-motion" url={url} poster={track().thumb} />}
                </Show>
              </button>
            </div>
            <div class="pc-stage-lyric-tools">
              <div class="pc-capsule pc-control-glass">
                <button
                  aria-label="Lyrics"
                  aria-pressed={view() === 'lyrics'}
                  onClick={() => {
                    setView((v) => (v === 'lyrics' ? 'art' : 'lyrics'));
                    setReveal(false);
                    setSources(false);
                  }}
                >
                  <LyricsSymbol size={24} active={view() === 'lyrics'} />
                </button>
                <div
                  class="pc-menu-anchor"
                  onKeyDown={(e) => {
                    if (e.key !== 'Escape' || !sources()) return;
                    e.stopPropagation();
                    setSources(false);
                    e.currentTarget.querySelector('button')?.focus();
                  }}
                  onFocusOut={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) setSources(false);
                  }}
                >
                  <button
                    aria-label="Lyrics source"
                    aria-expanded={sources()}
                    onClick={() => setSources((v) => !v)}
                  >
                    <LyricsProviderSymbol size={24} />
                  </button>
                  <Show when={sources()}>
                    <div class="pc-source-menu pc-reading-glass">
                      <strong>Lyrics source</strong>
                      <div class="pc-source-list" role="group" aria-label="Available providers">
                        <button
                          class="pc-lyric-source-action"
                          aria-pressed={!p.lyricsSource() && !p.localActive()}
                          onClick={() => {
                            fileRevision++;
                            p.chooseLyricsSource('');
                            setSources(false);
                          }}
                        >
                          <span>Automatic</span>
                          <Show when={!p.lyricsSource() && !p.localActive()}>
                            <Check size={16} />
                          </Show>
                        </button>
                        <For each={p.lyricProviders()}>
                          {(provider) => (
                            <button
                              class="pc-lyric-source-action"
                              disabled={!provider.configured}
                              aria-pressed={p.lyricsSource() === provider.id && !p.localActive()}
                              title={
                                !provider.configured
                                  ? 'Connect your lyrics service in Settings'
                                  : undefined
                              }
                              onClick={() => {
                                fileRevision++;
                                p.chooseLyricsSource(provider.id);
                                setSources(false);
                              }}
                            >
                              <span>{provider.label}</span>
                              <Show when={p.lyricsSource() === provider.id && !p.localActive()}>
                                <Check size={16} />
                              </Show>
                            </button>
                          )}
                        </For>
                      </div>
                      <button
                        class="pc-lyric-source-action pc-source-local"
                        onClick={() => ttmlInput.click()}
                      >
                        <span>Open timed TTML file</span>
                        <Show when={p.localActive()}>
                          <Check size={16} />
                        </Show>
                      </button>
                      <Show when={!p.extendedLyrics()}>
                        <small>Connect your VyuneHD lyrics service in Settings for more sources.</small>
                      </Show>
                    </div>
                  </Show>
                </div>
              </div>
              <small>
                {p.lyrics()?.source ||
                  (p.lyricsLoading()
                    ? 'Loading…'
                    : p.lyricsSource()
                      ? 'No lyrics from source'
                      : 'Automatic')}
              </small>
            </div>
            <Show when={detailsPresent()}>
              <div class="pc-stage-footer" data-visible={detailsVisible()} inert={!detailsVisible()}>
                <Behavior />
                <button
                  class="pc-icon pc-control-glass pc-next-btn"
                  aria-label={view() === 'queue' ? 'Artwork' : 'Up Next'}
                  aria-pressed={view() === 'queue'}
                  onClick={() => setView((v) => (v === 'queue' ? 'art' : 'queue'))}
                >
                  <Show when={view() === 'queue'} fallback={<List size={22} />}>
                    <StageViewSymbol mode="Art" active />
                  </Show>
                </button>
              </div>
            </Show>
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
                        <div class="pc-capsule pc-control-glass pc-mode">
                          <button aria-pressed="true" onClick={() => setView('art')}>
                            <StageViewSymbol mode="Art" active /> Artwork
                          </button>
                          <button disabled title="Desktop video capability is not available">
                            <StageViewSymbol mode="MV" active={false} /> Video
                          </button>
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
                                    <A href={artistPath(name, track().artistIds?.[i()])} onClick={close}>
                                      {name}
                                    </A>
                                  </>
                                )}
                              </For>
                            </p>
                          </div>
                          <div class="pc-title-actions">
                            <Favorite />
                            <TrackMenu onQueue={() => setView('queue')} />
                          </div>
                        </div>
                        <LyricStrip />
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
                    <div class="pc-revealed-controls pc-reading-glass">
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
  );
}
