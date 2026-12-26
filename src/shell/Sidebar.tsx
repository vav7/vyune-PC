import { createEffect, onCleanup, onMount } from 'solid-js';
import { A, useLocation } from '@solidjs/router';
import { Command, Compass, Heart, Home, ListMusic, Search, Settings } from 'lucide-solid';
import { LogoMark } from '@/components/LogoMark';
import { uiStore } from '@/store/ui';

const PRIMARY = [
  { to: '/search', label: 'Search', Icon: Search },
  { to: '/', label: 'Home', Icon: Home, end: true },
  { to: '/browse', label: 'Browse', Icon: Compass },
];

const LIBRARY = [
  { to: '/favorites', label: 'Favorite Songs', Icon: Heart },
  { to: '/queue', label: 'Up Next', Icon: ListMusic },
];

export function Sidebar() {
  const location = useLocation();
  let navRef!: HTMLElement;
  let indicatorRef!: HTMLSpanElement;

  const isCurrent = (to: string, end?: boolean) =>
    end ? location.pathname === to : location.pathname.startsWith(to);

  const moveIndicator = () => {
    if (!navRef || !indicatorRef) return;
    const active = navRef.querySelector<HTMLElement>('[data-active="true"]');
    if (!active) {
      indicatorRef.style.opacity = '0';
      return;
    }
    const navRect = navRef.getBoundingClientRect();
    const actRect = active.getBoundingClientRect();
    const top = actRect.top - navRect.top + navRef.scrollTop;
    indicatorRef.style.opacity = '1';
    indicatorRef.style.height = `${actRect.height}px`;
    indicatorRef.style.transform = `translate3d(0, ${top}px, 0)`;
  };

  createEffect(() => {
    void location.pathname;
    requestAnimationFrame(moveIndicator);
  });

  onMount(() => {
    requestAnimationFrame(moveIndicator);
    const ro = new ResizeObserver(moveIndicator);
    if (navRef) ro.observe(navRef);
    onCleanup(() => ro.disconnect());
  });

  return (
    <aside class="vy-pane flex h-full min-h-0 flex-col overflow-hidden" aria-label="Main navigation">
      <div data-tauri-drag-region class="flex h-[74px] shrink-0 items-center gap-3 px-5">
        <div class="grid size-10 shrink-0 place-items-center rounded-[10px] bg-white/[0.08] ring-1 ring-inset ring-white/15 transition-transform duration-300 hover:scale-105">
          <LogoMark size={24} />
        </div>
        <div class="flex min-w-0 flex-col">
          <span class="text-[16px] font-bold tracking-[0.2em] text-white">VYUNE</span>
          <span class="truncate text-[7.5px] font-medium tracking-[0.22em] text-white/50">FEEL EVERY FREQUENCY</span>
        </div>
      </div>

      <nav ref={navRef} class="relative flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pt-1">
        <span ref={indicatorRef} class="vy-nav-indicator opacity-0" aria-hidden="true" />
        {PRIMARY.map(({ to, label, Icon, end }) => (
          <A
            href={to}
            end={end}
            data-active={isCurrent(to, end) ? 'true' : undefined}
            class={`relative z-10 flex h-9 items-center gap-2.5 rounded-[8px] px-3 text-[13.5px] font-medium transition-colors duration-150 ${
              isCurrent(to, end)
                ? 'font-semibold text-white'
                : 'text-white/65 hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <Icon size={17} class={`transition-colors ${isCurrent(to, end) ? 'text-[#ff4f62]' : 'text-current'}`} />
            <span class="truncate">{label}</span>
          </A>
        ))}

        <div class="mt-5 mb-1 px-3 text-[10.5px] font-bold tracking-[0.12em] text-white/40 uppercase">Library</div>

        {LIBRARY.map(({ to, label, Icon }) => (
          <A
            href={to}
            data-active={isCurrent(to) ? 'true' : undefined}
            class={`relative z-10 flex h-9 items-center gap-2.5 rounded-[8px] px-3 text-[13.5px] font-medium transition-colors duration-150 ${
              isCurrent(to)
                ? 'font-semibold text-white'
                : 'text-white/65 hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <Icon size={17} class={`transition-colors ${isCurrent(to) ? 'text-[#ff4f62]' : 'text-current'}`} />
            <span class="truncate">{label}</span>
          </A>
        ))}
      </nav>

      <div class="flex flex-col gap-1.5 border-t border-white/[0.07] p-3">
        <A
          href="/settings"
          class={`flex h-9 items-center gap-2.5 rounded-[8px] px-3 text-[13px] font-medium transition-colors ${
            isCurrent('/settings')
              ? 'bg-white/[0.11] font-semibold text-white'
              : 'text-white/65 hover:bg-white/[0.06] hover:text-white'
          }`}
        >
          <Settings size={16} class={isCurrent('/settings') ? 'text-[#ff475f]' : 'text-current'} />
          <span>Settings</span>
        </A>
        <button
          type="button"
          onClick={() => uiStore.setPaletteOpen(true)}
          class="flex h-9 w-full items-center justify-between rounded-[8px] bg-white/[0.05] px-3 text-[12.5px] font-medium text-white/70 transition-all hover:bg-white/[0.10] hover:text-white active:scale-[0.98]"
        >
          <span class="flex items-center gap-2">
            <Command size={14} />
            Quick Search
          </span>
          <kbd class="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/55">Ctrl K</kbd>
        </button>
      </div>
    </aside>
  );
}
