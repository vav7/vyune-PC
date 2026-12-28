import { A, useLocation } from '@solidjs/router';
import { For } from 'solid-js';
import { House, LayoutGrid, Search, Star, VyuneMark, List } from '@/components/symbols/SfIcons';
import { SettingsDialog } from '@/components/SettingsDialog';
const links = [
  { to: '/', label: 'Home', Icon: House },
  { to: '/browse', label: 'Browse', Icon: LayoutGrid },
  { to: '/search', label: 'Search', Icon: Search },
  { to: '/favorites', label: 'Favorites', Icon: Star },
  { to: '/queue', label: 'Up Next', Icon: List },
];
export function Sidebar() {
  const loc = useLocation();
  return (
    <aside class="pc-sidebar" aria-label="Main navigation">
      <div class="pc-brand" data-tauri-drag-region>
        <VyuneMark />
        <span>Vyune</span>
      </div>
      <nav>
        <For each={links}>
          {(item) => (
            <A
              href={item.to}
              end={item.to === '/'}
              aria-current={loc.pathname === item.to ? 'page' : undefined}
              class="pc-nav-item"
            >
              <item.Icon size={19} />
              <span>{item.label}</span>
            </A>
          )}
        </For>
      </nav>
      <SettingsDialog />
    </aside>
  );
}
