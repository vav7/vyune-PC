# VYUNE-PC

Native desktop rebuild of **VYUNE** built with **Tauri v2 + SolidJS + Tailwind v4 + Rust**.

## Stack
- **Shell & Backend:** Tauri v2 + Rust (`tokio`, `reqwest`, `rusqlite`, `symphonia`, `cpal`, `rtrb`, `des`, `window-vibrancy`)
- **Frontend:** SolidJS + TypeScript + Tailwind CSS v4 + `@solidjs/router` + `lucide-solid` (built with `bun` + Vite)
- **Standalone binary:** ~11 MB (no Bun/Node/Hono runtime or localhost server required)

## Development
```sh
bun install
bun run tauri dev
```

## Release Build
```sh
bun run tauri build --no-bundle
```

## Roadmap (Phase by Phase)
- [x] Phase 1: Clean Tauri v2 + SolidJS + Rust scaffold, JioSaavn 320 kbps playback, SQLite cache/favorites/history, synced lyrics, baseline Liquid Glass UI
- [ ] Phase 2: Full YouTube Music / InnerTube integration (search, charts, artist/album/playlist browsing, stream resolution)
- [ ] Phase 3: Fix search responsiveness & artist pages
- [ ] Phase 4: Polish UI, liquid glass physics, smooth spring animations, full-screen player (`Art` · `Motion` · `MV`)

## Timed lyrics

In the full-screen player, choose **Lyrics source → Open timed TTML file** for the current track (up to 2 MB). Choose Lyrics to open focus mode. Click the cover to reveal controls and return to Artwork. **Use automatic lyrics** clears the session override. Automatic line timings remain line-synced. No word timings are estimated.

The on-demand renderer uses [@uimaxbai/am-lyrics 1.11.2](https://github.com/binimum/am-lyrics) under [MPL-2.0](https://www.mozilla.org/MPL/2.0/). The original TTML is supplied directly to the element. The desktop app uses system fonts on Apple devices and bundled Inter Variable on Windows.
