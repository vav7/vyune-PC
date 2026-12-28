import { ConfirmAction } from '@/components/ConfirmAction';
import { GlassSwitch } from '@/components/GlassSwitch';
import { createSignal, onMount } from 'solid-js';
import { api } from '@/lib/api';
import { clearSwr } from '@/lib/swr';
import { libraryStore } from '@/store/library';
import { playerStore } from '@/store/player';
import { uiStore } from '@/store/ui';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function SettingsPage() {
  const [stats, setStats] = createSignal<{
    entries: number;
    dbBytes: number;
    streamEntries: number;
  } | null>(null);
  const [lyricsOrigin, setLyricsOrigin] = createSignal(playerStore.lyricsOrigin());
  const [busy, setBusy] = createSignal(false);

  const loadStats = async () => {
    try {
      setStats(await api.getCacheStats());
    } catch {
      // ignore
    }
  };

  onMount(() => void loadStats());

  const handleClearCache = async () => {
    setBusy(true);
    try {
      const removed = await api.clearCache();
      clearSwr();
      await loadStats();
      uiStore.showToast(`Cleared ${removed} cached entries`);
    } catch (err) {
      uiStore.showToast(`Could not clear cache: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleClearHistory = async () => {
    setBusy(true);
    try {
      await api.clearHistory();
      await libraryStore.refreshHistory();
      await loadStats();
      uiStore.showToast('Listening history cleared');
    } catch (err) {
      uiStore.showToast(`Could not clear history: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="pc-catalog pc-settings-detail max-w-[900px]">
      <h1>Settings</h1>
      <section>
        <h2>Playback</h2>
        <div class="pc-setting-group">
          <div class="pc-setting-detail-row">
            <div>
              <strong>Audio source</strong>
              <small>
                Prioritizes YouTube Music. JioSaavn is used only if the recording matches.
              </small>
            </div>
            <span class="pc-setting-value">Automatic</span>
          </div>
        </div>
      </section>
      <section>
        <h2>Lyrics sources</h2>
        <div class="pc-setting-group">
          <div class="pc-setting-detail-row flex-col !items-stretch">
            <label for="lyrics-service" class="font-semibold">
              VyuneHD lyrics service
            </label>
            <div class="pc-service-row">
              <input
                id="lyrics-service"
                type="url"
                value={lyricsOrigin()}
                placeholder="https://your-vyune-server.example"
                onInput={(e) => setLyricsOrigin(e.currentTarget.value)}
              />
              <button
                class="pc-done"
                onClick={() => {
                  if (playerStore.setLyricsOrigin(lyricsOrigin())) {
                    setLyricsOrigin(playerStore.lyricsOrigin());
                    uiStore.showToast('Lyrics preference saved');
                  } else uiStore.showToast('Enter an HTTPS or local service address');
                }}
              >
                Save
              </button>
            </div>
            <small>
              Optional. Providers receive song metadata. Leave blank to use available local sources.
            </small>
          </div>
          {playerStore.localEngine() && !playerStore.lyricsOrigin() && (
            <label class="pc-setting-detail-row">
              <strong>Use local lyrics engine</strong>
              <GlassSwitch
                label="Use local lyrics engine"
                checked={playerStore.useEngine()}
                onChange={playerStore.enableLocalEngine}
              />
            </label>
          )}
          <div class="pc-setting-detail-row">
            <strong>Connection</strong>
            <span class="pc-setting-value" role="status">
              {playerStore.lyricsUsingLocalFallback()
                ? 'Using local fallback'
                : playerStore.lyricsServiceStatus() === 'connected'
                  ? playerStore.lyricsOrigin()
                    ? 'Service connected'
                    : 'Local engine connected'
                  : playerStore.lyricsServiceStatus() === 'unavailable'
                    ? 'Unavailable'
                    : playerStore.lyricsOrigin()
                      ? 'Checks on next track'
                      : playerStore.localEngine() && playerStore.useEngine()
                        ? 'Local engine installed'
                        : 'Native sources only'}
            </span>
          </div>
        </div>
      </section>
      <section>
        <h2>Cache and history</h2>
        <div class="pc-setting-group">
          <div class="pc-setting-detail-row">
            <strong>Cached items</strong>
            <span class="pc-setting-value tabular-nums">{stats()?.entries ?? '—'}</span>
          </div>
          <div class="pc-setting-detail-row">
            <strong>Storage used</strong>
            <span class="pc-setting-value tabular-nums">
              {stats() ? formatBytes(stats()!.dbBytes) : '—'}
            </span>
          </div>
          <div class="pc-setting-detail-row">
            <strong>Stream cache</strong>
            <span class="pc-setting-value tabular-nums">{stats()?.streamEntries ?? '—'}</span>
          </div>
          <div class="pc-setting-detail-row">
            <div>
              <strong>Clear cache</strong>
              <small>Favorites are kept.</small>
            </div>
            <button
              class="pc-text-action pc-destructive"
              disabled={busy()}
              onClick={() => void handleClearCache()}
            >
              Clear cache
            </button>
          </div>
          <div class="pc-setting-detail-row">
            <strong>Listening history</strong>
            <ConfirmAction
              label="Clear history"
              title="Clear listening history?"
              detail="Recently played songs will be removed from this device. Your favorites will stay."
              disabled={busy()}
              confirm={handleClearHistory}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
