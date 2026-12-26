# VYUNE-PC

Native desktop rebuild of **VYUNE** built with **Tauri v2 + SolidJS + Tailwind v4 + Rust**.

## Stack
- **Shell & Backend:** Tauri v2 + Rust (`tokio`, `reqwest`, `rusqlite`, `symphonia`, `cpal`, `rtrb`, `des`, `window-vibrancy`)
- **Frontend:** SolidJS + TypeScript + Tailwind CSS v4 + `@solidjs/router` + `lucide-solid` (built with `bun` + Vite)
- **Standalone binary:** Core playback runs without a separate web server.

## Development
```sh
bun install
bun run tauri dev
```

## Release Build
```sh
bun run tauri build --no-bundle
```

The Windows release executable is `src-tauri/target/release/vyune-desktop.exe`. The build uses Bun for the frontend hook and Cargo for the desktop application.

To create the Windows installer, run `npm run tauri build -- --bundles nsis`. The installer appears in `src-tauri/target/release/bundle/nsis`.

## Search, artist and release pages

Typing shows suggestions. Press Enter for full results. Back restores the submitted query and filter. On track rows, select the title to open the release when available or the artist credit to open the artist page.

Artist pages show the first six songs while additional albums and singles load. Choose **See all** to expand Top Songs. A partial catalogue notice appears if a request fails or reaches the page or release limit. Albums and playlists share a detail view with Play, Shuffle, and per-track controls.

Where available, silent artist artwork fills the background. Artwork mode looks up the album directly using Apple catalog metadata. When an HLS presentation lists separate audio tracks, the player opens only the video playlist. Missing or unsupported clips keep the still cover. Choose **Reduce motion** or **Reduce transparency** in Settings to disable motion artwork.

## Timed lyrics

In the full-screen player, choose **Lyrics source → Open timed TTML file** for the current track (up to 2 MB). Choose Lyrics to open focus mode. Click the cover to reveal controls and return to Artwork. **Automatic** clears the session override. Automatic line timings remain line-synced. No word timings are estimated.

The on-demand renderer uses [@uimaxbai/am-lyrics 1.11.2](https://github.com/binimum/am-lyrics) under [MPL-2.0](https://www.mozilla.org/MPL/2.0/). The original TTML is supplied directly to the element. The desktop app uses system fonts on Apple devices and bundled Inter Variable on Windows.

### Local lyrics engine on Windows

With Bun installed and a trusted VyuneHD checkout with its dependencies available, run `bun scripts/install-lyrics.mjs "C:\path\to\VyuneHD"` before launching the desktop app. This builds a separate lookup executable in `%LOCALAPPDATA%\app.vyune.desktop`. The desktop installer excludes this optional executable. Rebuild it after updating the provider engine.

The app detects the engine on startup. Each lookup sends track metadata to the selected providers over the internet. The helper exits after each lookup. Disable **Use local lyrics engine** under Lyrics sources to use only the two built-in sources. A configured server takes precedence over the local engine.

### Optional lyrics service

LRCLIB and NetEase work directly. To use the wider provider list, open **Settings → Cache and history → Lyrics sources**, enter the HTTPS origin of your VyuneHD service or a local address such as `http://127.0.0.1:3000`, then select **Save**. The service receives track metadata and recording identifiers for lyrics. Clear the address and save to disconnect.

Open **Lyrics source** in Artwork mode to choose a provider. Check the connection status in Settings after loading a track. The available sources depend on the connected server and its credentials. Automatic selection can replace a line-synced result when better timing arrives. Word highlighting uses timed TTML spans or valid word intervals supplied by the service. Missing or overlapping word intervals fall back to line timing.

## Verification

Run `node --test tests/*.test.mjs` with Node 24, `npm run build`, and `cargo check --manifest-path src-tauri/Cargo.toml`. After building, run `node tests/desktop-ui-smoke.mjs` with Playwright and Chromium available. The browser fixture uses mock IPC and local test data.

- `VY_PLAYWRIGHT_MODULE` and `VYUNE_CHROMIUM` can point to an existing Playwright module and browser executable.
- `VY_SMOKE_OUT` sets the screenshot and report directory.
- `VY_MOTION_FIXTURE` enables the silent artwork test using a local HLS folder containing `variant.m3u8` and numbered `clip-00.ts` segments.
