import { createEffect, onCleanup, onMount, Show } from 'solid-js';
import { Route, Router, useLocation, type RouteSectionProps } from '@solidjs/router';
import { ChevronLeft, ChevronRight, PanelLeft } from 'lucide-solid';
import { AppBackground } from '@/components/AppBackground';
import { CommandPalette } from '@/components/CommandPalette';
import { WindowControls } from '@/components/WindowControls';
import { FullScreenPlayer } from '@/shell/FullScreenPlayer';
import { PlayerBar } from '@/shell/PlayerBar';
import { SidePanel } from '@/shell/SidePanel';
import { Sidebar } from '@/shell/Sidebar';
import { libraryStore } from '@/store/library';
import { playerStore } from '@/store/player';
import { uiStore } from '@/store/ui';
import { syncWindowFullscreen, toggleWindowFullscreen, windowFullscreen } from '@/lib/windowMode';
import { appearance, initAppearance } from '@/store/appearance';

import HomePage from '@/pages/HomePage';
import SearchPage from '@/pages/SearchPage';
import BrowsePage from '@/pages/BrowsePage';
import FavoritesPage from '@/pages/FavoritesPage';
import QueuePage from '@/pages/QueuePage';
import AlbumPage from '@/pages/AlbumPage';
import ArtistPage from '@/pages/ArtistPage';
import PlaylistPage from '@/pages/PlaylistPage';
import SettingsPage from '@/pages/SettingsPage';

function Shell(props: RouteSectionProps) {
  initAppearance();
  const location = useLocation();
  let page!: HTMLDivElement;
  let activeAnimation: Animation | undefined;
  createEffect(() => {
    location.pathname;
    activeAnimation?.cancel();
    if (page && !appearance.still() && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      activeAnimation = page.animate(
        [
          { opacity: 0.65, transform: 'translateY(7px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 300, easing: 'cubic-bezier(.2,.82,.24,1)' },
      );
    }
  });
  onCleanup(() => activeAnimation?.cancel());
  onMount(() => {
    playerStore.initListeners();
    void libraryStore.load();

    void syncWindowFullscreen();
    const sync = () => void syncWindowFullscreen();
    window.addEventListener('resize', sync);
    document.addEventListener('fullscreenchange', sync);
    onCleanup(() => {
      window.removeEventListener('resize', sync);
      document.removeEventListener('fullscreenchange', sync);
    });
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[role=alertdialog]') || e.defaultPrevented) return;
      if (playerStore.video()) {
        if (e.key === 'Escape') playerStore.closeVideo();
        return;
      }
      if (e.key === 'F11') {
        e.preventDefault();
        void toggleWindowFullscreen();
        return;
      }
      if (e.key === 'Escape' && windowFullscreen()) {
        e.preventDefault();
        void toggleWindowFullscreen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.closest('input,textarea,button,select,a,[role=slider],[role=menuitem]') ||
          target.isContentEditable);
      if (e.key === 'Escape' && uiStore.fullscreen()) {
        uiStore.setFullscreen(false);
        return;
      }
      if (typing) return;

      if (e.code === 'Space') {
        e.preventDefault();
        void playerStore.toggle();
      } else if (e.key === 'ArrowRight') {
        void playerStore.seek(playerStore.positionSec() + 5);
      } else if (e.key === 'ArrowLeft') {
        void playerStore.seek(Math.max(0, playerStore.positionSec() - 5));
      } else if (e.key.toLowerCase() === 'f') {
        if (playerStore.current()) uiStore.toggleFullscreen();
      } else if (e.key.toLowerCase() === 'm') {
        void playerStore.toggleMute();
      }
    };

    window.addEventListener('keydown', onKey);
    onCleanup(() => window.removeEventListener('keydown', onKey));
  });

  return (
    <>
      <AppBackground />
      <div
        inert={uiStore.fullscreen()}
        class="vy-frame"
        data-stage={uiStore.fullscreen()}
        data-panel={uiStore.sidePanel() ? 'open' : 'closed'}
        data-sidebar={uiStore.sidebarHidden() ? 'hidden' : 'shown'}
      >
        {/* Left glass sidebar */}
        <div class="min-h-0 overflow-hidden">
          <Show when={!uiStore.sidebarHidden()}>
            <Sidebar />
          </Show>
        </div>

        {/* Center main scrolling pane */}
        <div class="pc-main-pane flex h-full min-h-0 flex-col">
          {/* Custom frameless window titlebar with Back / Forward nav */}
          <div
            data-tauri-drag-region
            class="pc-native-titlebar flex shrink-0 items-center justify-between px-3"
          >
            <div class="no-drag flex items-center gap-1">
              <button
                type="button"
                aria-label={uiStore.sidebarHidden() ? 'Show sidebar' : 'Hide sidebar'}
                onClick={() => uiStore.toggleSidebar()}
                class="vy-icon-btn !h-7 !w-7"
              >
                <PanelLeft size={15} />
              </button>
              <button
                type="button"
                aria-label="Go back"
                onClick={() => window.history.back()}
                class="vy-icon-btn !h-7 !w-7"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                aria-label="Go forward"
                onClick={() => window.history.forward()}
                class="vy-icon-btn !h-7 !w-7"
              >
                <ChevronRight size={16} />
              </button>
            </div>
            <WindowControls />
          </div>
          <main class="vy-scroll min-h-0 flex-1">
            <div ref={page} class="pc-page-content min-h-full">
              {props.children}
            </div>
          </main>
        </div>

        {/* Right optional docked Lyrics / Up Next panel */}
        <div class="pc-side-slot min-h-0 overflow-hidden">
          <SidePanel />
        </div>
      </div>

      <Show when={!uiStore.fullscreen()}>
        <PlayerBar />
      </Show>
      <FullScreenPlayer />
      <CommandPalette />

      <div
        class="vy-toast"
        data-show={uiStore.toast() ? 'true' : 'false'}
        role="status"
        aria-live="polite"
      >
        {uiStore.toast() ?? ''}
      </div>
    </>
  );
}

export default function App() {
  return (
    <Router root={Shell}>
      <Route path="/" component={HomePage} />
      <Route path="/search" component={SearchPage} />
      <Route path="/browse" component={() => <BrowsePage />} />
      <Route path="/favorites" component={FavoritesPage} />
      <Route path="/queue" component={QueuePage} />
      <Route path="/album/:id" component={AlbumPage} />
      <Route path="/artist/:id" component={ArtistPage} />
      <Route path="/playlist/:id" component={PlaylistPage} />
      <Route path="/settings" component={SettingsPage} />
    </Router>
  );
}
