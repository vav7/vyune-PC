import { createSignal, onMount } from 'solid-js';
import { Database, Trash2 } from 'lucide-solid';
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
    <div class="flex max-w-[760px] flex-col gap-7 px-6 pt-3 pb-32">
      <div>
        <h1 class="text-[28px] font-bold tracking-[-0.03em] text-white">Settings</h1>
        <p class="text-[13.5px] text-white/55">Playback source priority, cache, and storage</p>
      </div>

      {/* Audio Priority */}
      <section class="flex flex-col gap-3 rounded-[16px] border border-white/10 bg-white/[0.04] p-5">
        <h2 class="text-[16px] font-semibold text-white">Audio Playback</h2>
        <p class="text-[13px] leading-relaxed text-white/65">
          Plays the exact <strong class="text-white/90">YouTube Music (InnerTube)</strong> recording
          first so you never get a mismatched song. JioSaavn acts strictly as a secondary fallback and
          only plays when title, artist, and duration all pass strict verification.
        </p>
      </section>

      <section class="pc-settings-section">
        <h2>Lyrics sources</h2>
        <label class="pc-lyrics-service-label" for="lyrics-service">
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
            class="vy-btn"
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
        {playerStore.localEngine() && !playerStore.lyricsOrigin() && (
          <label class="flex items-center gap-2">
            <input
              type="checkbox"
              checked={playerStore.useEngine()}
              onChange={(e) => playerStore.enableLocalEngine(e.currentTarget.checked)}
            />
            Use local lyrics engine
          </label>
        )}
        <p class="pc-release-meta">
          An optional server takes priority over local lookup. Providers receive song metadata.
          {playerStore.localEngine() && playerStore.useEngine()
            ? ' Leave blank to use the installed lyrics engine.'
            : ' Leave blank for LRCLIB and NetEase.'}
          <br />
          <span role="status">
            {playerStore.lyricsUsingLocalFallback()
              ? 'Server unavailable. Using the local engine.'
              : playerStore.lyricsServiceStatus() === 'connected'
                ? playerStore.lyricsOrigin()
                  ? 'Service connected'
                  : 'Local engine connected'
                : playerStore.lyricsServiceStatus() === 'unavailable'
                  ? playerStore.lyricsOrigin()
                    ? 'Service unavailable. Check the address and server.'
                    : 'Local engine unavailable. Retry the lookup.'
                  : playerStore.lyricsOrigin()
                    ? 'Service will be checked on the next track.'
                    : playerStore.localEngine() && playerStore.useEngine()
                      ? 'Local engine installed.'
                      : 'Native sources only.'}
          </span>
        </p>
      </section>

      {/* Cache & Storage */}
      <section class="flex flex-col gap-4 rounded-[16px] border border-white/10 bg-white/[0.04] p-5">
        <div class="flex items-center gap-2.5">
          <Database size={17} class="text-white/70" />
          <h2 class="text-[16px] font-semibold text-white">Cache & Storage</h2>
        </div>

        <div class="grid grid-cols-3 gap-3">
          <div class="rounded-[12px] border border-white/8 bg-black/25 p-3.5">
            <div class="text-[11px] font-medium text-white/45 uppercase">Cached Items</div>
            <div class="mt-1 text-[20px] font-bold tabular-nums text-white">
              {stats()?.entries ?? '—'}
            </div>
          </div>
          <div class="rounded-[12px] border border-white/8 bg-black/25 p-3.5">
            <div class="text-[11px] font-medium text-white/45 uppercase">Database Size</div>
            <div class="mt-1 text-[20px] font-bold tabular-nums text-white">
              {stats() ? formatBytes(stats()!.dbBytes) : '—'}
            </div>
          </div>
          <div class="rounded-[12px] border border-white/8 bg-black/25 p-3.5">
            <div class="text-[11px] font-medium text-white/45 uppercase">Stream Cache</div>
            <div class="mt-1 text-[20px] font-bold tabular-nums text-white">
              {stats()?.streamEntries ?? '—'}
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={busy()}
            onClick={() => void handleClearCache()}
            class="vy-btn vy-btn-primary"
          >
            <Trash2 size={15} />
            Clear Cache
          </button>
          <button
            type="button"
            disabled={busy()}
            onClick={() => void handleClearHistory()}
            class="vy-btn"
          >
            Clear History
          </button>
        </div>
        <p class="text-[12px] text-white/45">
          Clearing cache removes cached search results, artwork/feed metadata, lyrics, and stream URLs.
          Your Favorites stay untouched.
        </p>
      </section>
    </div>
  );
}
