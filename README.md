# VYUNE-PC

Native desktop rebuild of **VYUNE** built with **Tauri v2 + SolidJS + Tailwind v4 + Rust**.

## Stack
- **Shell & Backend:** Tauri v2 + Rust (`tokio`, `reqwest`, `rusqlite`, `symphonia`, `cpal`, `rtrb`, `des`)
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

## Now Playing

Select the cover in the bottom player to expand Now Playing. Drag the narrow bar under the title and cover to seek. Use the lower-left speech bubble to switch between the artwork and lyrics. While lyrics are open, select the cover to show or hide playback controls. Use the top handle or Esc to return to the library.

The background takes its colors from the current artwork. The desktop window has an opaque base so other windows cannot show through. **Reduce transparency** replaces translucent controls with solid surfaces. **Reduce motion** also disables the moving background and timed line blur.

## Timed lyrics

In Now Playing, use the source button in the lower right to choose a provider or **Open timed TTML file** for the current track (up to 2 MB). The menu shows reported matches by timing type. **Automatic** clears the override. A new track starts in automatic mode. Tracks with line timestamps keep line timing.

The on-demand renderer uses [@uimaxbai/am-lyrics 1.11.2](https://github.com/binimum/am-lyrics) under [MPL-2.0](https://www.mozilla.org/MPL/2.0/). The original TTML is supplied directly to the element. The desktop app uses system fonts on Apple devices and bundled Inter Variable on Windows.

### Local lyrics engine on Windows

With Bun installed and a trusted VyuneHD checkout with its dependencies available, run `bun scripts/install-lyrics.mjs "C:\path\to\VyuneHD"` before launching the desktop app. This builds a separate lookup executable in `%LOCALAPPDATA%\app.vyune.desktop`. Rebuild it after updating the provider engine.

The default installer contains the two native sources. To include your local helper in a personal Windows installer, run the following commands in PowerShell from the desktop checkout.

```powershell
bun scripts/install-lyrics.mjs "C:\path\to\VyuneHD" --personal-installer
npm run tauri build -- --bundles nsis --config "$env:TEMP\vyune-lyrics.conf.json"
```

The installer configuration is generated outside the checkout. The app checks the local data folder first, then the bundled helper. A provider may require additional credentials or have no matching recording.

The app detects the engine on startup. Each lookup sends track metadata to the selected providers over the internet. The helper exits after each lookup. Disable **Use local lyrics engine** under Lyrics sources to use only the two built-in sources. If a configured server is unreachable, the app can fall back to the enabled local engine. Successful extended matches are cached by recording and provider for up to seven days. Provisional line matches expire after three minutes. Misses are retried on the next lookup.

### Optional lyrics service

LRCLIB and NetEase work directly. To use the wider provider list, open **Settings → Cache and history → Lyrics sources**, enter the HTTPS origin of your VyuneHD service or a local address such as `http://127.0.0.1:3000`, then select **Save**. The service receives track metadata and recording identifiers for lyrics. Clear the address and save to disconnect.

Use **Lyrics source** at the bottom of the Lyrics panel or in Now Playing to choose a provider. The panel waits for a song before offering a lookup. Check the connection status in Settings after loading a track. The available sources depend on the connected server and its credentials. Automatic selection can replace a line-synced result when better timing arrives. Word highlighting uses timed TTML spans or valid word intervals supplied by the service. Missing or overlapping word intervals fall back to line timing.

## Verification

Run `node --test tests/*.test.mjs` with Node 24, `bun test tests/lyrics-providers.test.ts`, `npm run build`, and `cargo test --manifest-path src-tauri/Cargo.toml`. After building, run `node tests/desktop-ui-smoke.mjs` with Playwright and Chromium available. The browser fixture uses mock IPC and local test data.

- `VY_PLAYWRIGHT_MODULE` and `VYUNE_CHROMIUM` can point to an existing Playwright module and browser executable.
- `VY_SMOKE_OUT` sets the screenshot and report directory.
- `VY_MOTION_FIXTURE` enables the silent artwork test using a local HLS folder containing `variant.m3u8` and numbered `clip-00.ts` segments.
