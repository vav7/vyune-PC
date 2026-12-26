import { A, useLocation } from '@solidjs/router';
import { Compass, Heart, Home, ListMusic, Search, Command } from 'lucide-solid';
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

  const isCurrent = (to: string, end?: boolean) =>
    end ? location.pathname === to : location.pathname.startsWith(to);

  return (
    <aside class="vy-pane flex h-full min-h-0 flex-col overflow-hidden" aria-label="Main navigation">
      {/* Brand header (doubles as window drag handle) */}
      <div data-tauri-drag-region class="flex h-[74px] shrink-0 items-center gap-3 px-5">
        <div class="grid size-10 shrink-0 place-items-center rounded-[10px] bg-white/[0.08] ring-1 ring-inset ring-white/15">
          <LogoMark size={24} />
        </div>
        <div class="flex min-w-0 flex-col">
          <span class="text-[16px] font-bold tracking-[0.2em] text-white">VYUNE</span>
          <span class="text-[7.5px] font-medium tracking-[0.22em] text-white/50">FEEL EVERY FREQUENCY</span>
        </div>
      </div>

      {/* Navigation */}
      <nav class="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pt-1">
        {PRIMARY.map(({ to, label, Icon, end }) => (
          <A
            href={to}
            end={end}
            class={`flex h-9 items-center gap-2.5 rounded-[8px] px-3 text-[13.5px] font-medium transition-colors ${
              isCurrent(to, end)
                ? 'bg-white/[0.11] font-semibold text-white'
                : 'text-white/65 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <Icon size={17} class={isCurrent(to, end) ? 'text-[#ff4f62]' : 'text-current'} />
            <span class="truncate">{label}</span>
          </A>
        ))}

        <div class="mt-5 mb-1 px-3 text-[10.5px] font-bold tracking-[0.12em] text-white/40 uppercase">Library</div>

        {LIBRARY.map(({ to, label, Icon }) => (
          <A
            href={to}
            class={`flex h-9 items-center gap-2.5 rounded-[8px] px-3 text-[13.5px] font-medium transition-colors ${
              isCurrent(to)
                ? 'bg-white/[0.11] font-semibold text-white'
                : 'text-white/65 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <Icon size={17} class={isCurrent(to) ? 'text-[#ff4f62]' : 'text-current'} />
            <span class="truncate">{label}</span>
          </A>
        ))}
      </nav>

      {/* Bottom quick actions trigger */}
      <div class="border-t border-white/[0.07] p-3">
        <button
          type="button"
          onClick={() => uiStore.setPaletteOpen(true)}
          class="flex h-9 w-full items-center justify-between rounded-[8px] bg-white/[0.05] px-3 text-[12.5px] font-medium text-white/70 transition-colors hover:bg-white/[0.10] hover:text-white"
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
