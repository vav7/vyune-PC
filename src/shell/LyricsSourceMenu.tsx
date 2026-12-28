import { GlassLens } from '@/components/GlassLens';
import { createEffect, createSignal, For, Show, onCleanup } from 'solid-js';
import { Check, ChevronDown } from '@/components/symbols/SfIcons';
import { playerStore as p } from '@/store/player';
import { uiStore } from '@/store/ui';
import { readTtml } from '@/lib/timedLyrics';

export function LyricsSourceMenu() {
  const [sources, setSources] = createSignal(false);
  const caption = () =>
    p.lyrics()?.source ||
    (p.lyricsLoading() ? 'Loading…' : p.lyricsSource() ? 'No lyrics from source' : 'Automatic');
  let ttmlInput!: HTMLInputElement;
  let fileRevision = 0;
  createEffect(() => {
    p.current()?.id;
    uiStore.fullscreen();
    fileRevision++;
    setSources(false);
  });
  onCleanup(() => {
    fileRevision++;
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
  return (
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
      <input
        ref={ttmlInput}
        type="file"
        hidden
        accept=".ttml,.xml,application/ttml+xml"
        onChange={(e) => {
          void loadLocal(e.currentTarget.files?.[0]);
          e.currentTarget.value = '';
        }}
      />
      <button
        class="pc-source-trigger pc-control-glass"
        aria-label="Lyrics source"
        aria-expanded={sources()}
        onClick={() => setSources((v) => !v)}
      >
        <Show when={p.lyrics()}>
          <Check size={15} />
        </Show>
        <span>{caption()}</span>
        <ChevronDown size={15} />
      </button>
      <Show when={sources()}>
        <div class="pc-source-menu pc-reading-glass">
            <GlassLens />
          <strong>Lyrics source</strong>
          <Show when={p.lyricsCached() || p.lyricsUsingLocalFallback()}>
            <small>{p.lyricsCached() ? 'Saved on this device' : 'Using the local engine'}</small>
          </Show>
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
                      ? provider.id === 'musixmatch'
                        ? 'Requires a configured provider key'
                        : 'Connect your lyrics service in Settings'
                      : undefined
                  }
                  onClick={() => {
                    fileRevision++;
                    p.chooseLyricsSource(provider.id);
                    setSources(false);
                  }}
                >
                  <span>{provider.label}</span>
                  <Show when={provider.match}>
                    {(match) => (
                      <span class="pc-source-quality" aria-hidden="true">
                        {{ word: 'Word sync', line: 'Line sync', plain: 'Text' }[match()]}
                      </span>
                    )}
                  </Show>
                  <Show when={p.lyricsSource() === provider.id && !p.localActive()}>
                    <Check size={16} />
                  </Show>
                </button>
              )}
            </For>
          </div>
          <button class="pc-lyric-source-action pc-source-local" onClick={() => ttmlInput.click()}>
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
  );
}
