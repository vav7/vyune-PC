# Desktop music design notebook

## Observation method

Measured the signed-out [New page](https://music.apple.com/us/new) and [Search](https://music.apple.com/us/search) at 1280 × 720 CSS pixels in a dark browser. Values below come from rendered geometry and computed styles. They describe one storefront, viewport and account state. Screenshot crops may be scaled. The country and subscription prompts reduce usable height. No music was played during inspection.

## New and navigation

| Surface | Measurements | Interaction and hierarchy |
| --- | --- | --- |
| Sidebar | x 0, width 260, measured height 575, background rgba(38,38,40,.6) | Wordmark first. Search, Home, New and Radio use small line icons and labels. The selected item has a soft rectangular fill. A fine vertical divider separates content. |
| Sidebar footer | x 12, width 235. Open action y 481, height 22. Account action y 519, height 36 | External action sits above a fully rounded white button. These are service-specific. Vyune keeps Settings in this position. |
| Main column | x 260, usable width 1005, content x 300, width 925 | 40 px side inset with scroll space at the trailing edge. Scrolling content extends well beyond the viewport. |
| Main title | y 32, 34 px, 700 weight, 40 px line | Bright text at 92% white. The title starts at the same left edge as cards and shelves. |
| Featured caption | x 300, y 101. Label 11/14 px, 600 weight, 64% white | Small uppercase category label followed by up to two lines of 17/22 px text at 400. Secondary line uses 64% white. |
| Feature artwork | x 300 and 780, y 176, 460 × 264, 20 px gap | Slight rounding, clean edges, common baseline at y 440 even for different caption lengths. First graphic fills the frame with saturated blue, next uses a portrait against purple. |
| Following shelf | heading around y 487, cover tops around y 519 | Chevron attached to heading. Five square covers across, approximately 172 px per cover, 20 px gaps. Artwork carries its own branding. |
| Idle transport | container x 260 y 501, 1020 × 54. Visible pill approximately 666 × 54 | Floating centered pill, fine rim and soft backdrop. Shuffle, previous, play, next, repeat are disabled. Centered mark, queue and mute on the right. Color comes through from the cards below. |

## Search and suggestions

- Search moves focus into a single pill at x 556 y 12, 412 × 38, 13/16 px type, near-black fill (31,31,31), blue focus ring. It remains above the category grid.
- Category text begins at x 300, 536, 772 and 1009. Observed row origins for labels are y 202, 344 and 485. White 15/20 px semibold labels sit low and left over duotone imagery. Visible examples pair green with a group, hot pink with a portrait, yellow with Hits, orange with Country and purple with R&B.
- A typed artist query opens a listbox at x 556 y 53, 334 × 577, radius 9. The field is wider than the list. The gap is 3 px. Material measures rgba(40,40,40,.7), blur(60px) saturate(2.2). Warm red at the top and cool purple below come from different underlying tiles.
- Three text suggestions at y 60, 83 and 106 use 321 × 23 rows, radius 3 and 13/16 px type. A separator leads to 321 × 61 results beginning at y 135. Circular artist images and square album images distinguish entity types. Titles sit over muted type and artist credits.
- Search exposed an expanded combobox, a searchbox, a listbox and options. Selecting the artist produced a centered error with a retry action in this session. The message measured 17/22 px, centered near y 265. Retry subsequently loaded the artist view documented below. Up Next accepted focus, but its content did not resolve reliably.

## Artist, album and playlist

### [Artist page](https://music.apple.com/us/artist/taylor-swift/159260351)

- The hero fills the main column from x 260 to 1265 and from y 0 to 517. The portrait is off center, framed by dark negative space on the left. The image falls to nearly black at its base. The rail stays separately readable.
- A centered 282 × 74 artist wordmark sits at x 621 y 368. A one-pixel accessible heading remains in the tree. Its computed 42/50 px style describes the heading, not the painted wordmark.
- A circular 56 px play action contrasts with approximately 36 px info and favorite actions. Their centers align, with about 16 px clear space between controls. Share and more use 28–30 px hit regions at the upper right. The favorite action was unavailable signed out.
- Featured Album and Top Songs headings align at y 549. Both use 17/22 px text at weight 700. The first cover is 160 × 160 at x 300 y 584. The adjoining song columns start at x 627 and x 953. A 40 px image repeats every 60 px vertically, with the next two at y 644 and 704. Rows have a primary song label, a second line for release and year, and an overflow button. The title link in this web view points to the recording within a release. Vyune intentionally uses a direct play button for the title.
- Observed shelves after the initial group included Essential Albums, Albums, Singles & EPs, Music Videos, Artist Playlists, Live Albums and Compilations. Do not fabricate an empty shelf if the provider lacks it. An edge control measured 28 × 52 with capsule ends, a 50% charcoal fill, 60 px blur and 180% saturation. Treat these as size observations at one breakpoint.

### [Album page](https://music.apple.com/us/album/the-life-of-a-showgirl-the-encore/6814997249)

- The primary cover is a 270 px square at x 300 y 52. An inset 238 px square image layer shares the same bottom edge at y 322. The heading starts at x 604 y 78 with a 34 px cover-to-copy gap. It measures 621 × 30 in this sample, 26/30 px at weight 700. An explicit marker, linked artist, genre and year distinguish this view from a playlist.
- Editorial copy occupies a secondary area above the main action. The signed-out preview pill measured 130 × 36, white, 24 px radius, 15/20 px at weight 600. Related square artwork lower down measured 172 px at a 192 px pitch. The album action and secondary shelf controls remain independent.

### [Playlist page](https://music.apple.com/us/playlist/taylor-swift-essentials/pl.3950454ced8c45a3b0cc693c2a7db97b)

- A dark photo under a warm tan label supplies the cover. The page behind it is close to black, the sidebar slightly lighter. Artwork arrived after the text. Both the placeholder and final square held the same bounds. A compact share and overflow capsule sits at the top right.
- Cover geometry matches the album. The title begins at x 604 y 108 in 26/30 px bold, with the curator link beneath at a lighter weight. A three-line excerpt uses 13/18 px regular text in 440 × 54 at x 604 y 217. The 130 × 36 main action begins at x 604 y 286 and finishes flush with the artwork.
- The list starts 40 px below the cover. The column header measures 925 × 32 at x 300 y 362 with 12/15 px semibold labels. Song, artist, album and time start near x 307, 635, 868 and 1158 respectively. The first row starts at y 394. Each 54 px row has 40 px artwork, restrained horizontal dividers, a brighter title, ellipsized secondary text, a right-aligned duration and a trailing menu. The floating bar overlaps content during scroll, so the final row needs enough bottom padding to clear it.

## Image reference index

These twelve entries are qualitative notes from image-search descriptions. They are separate from the measured web views. Links point to the associated pages, which may update or serve different localized images.

| Reference | Observation and design implication |
| --- | --- |
| [MUNA, web lyrics](https://support.apple.com/ja-jp/guide/music-web/welcome/web) | A square cover sits over a compact stack of title, artist, timeline and transport. Give the lyrics an independent right column. |
| [Deeper Well, album](https://support.apple.com/tr-tr/guide/music-web/apdm5e4a7164/web) | A green sleeve with a small red accent anchors the page. Align album actions above the list and retain the navigation rail. |
| [Lauren Daigle, web lyrics](https://support.apple.com/en-gb/guide/music-web/apdm5e4a7164/1.0/web/1.0) | A bright portrait balances a quieter reading surface. Give the current line the highest luminance and preserve adjacent context. |
| [What Now, Windows](https://support.apple.com/zh-tw/guide/music-windows/welcome/windows) | Library destinations sit beside discovery. Playback actions belong near release information. Only show format badges with verified metadata. |
| [Jupiter, fullscreen](https://support.apple.com/ko-kr/guide/music-web/apdm5e4a7164/web) | Bright red and blue artwork remains intact. Keep playback position and volume in separate rows. |
| [Jupiter, macOS](https://support.apple.com/fr-ch/guide/music/musf438ffc97/mac) | Pinned destinations on the left, numbered songs in the middle, lyrics on the right. Durations align at the trailing edge. |
| [Pop, macOS editorial example](https://medium.com/the-useful-tech/5-new-mac-apps-from-2025-youve-probably-never-heard-of-4d75657d78bf) | A large event promotion leads smaller shelves. Separate the host desktop widgets from the music interface when evaluating density. |
| [Changes, fullscreen](https://support.apple.com/guide/music-web/view-lyrics-apdm5e4a7164/web) | Album art and transport form one group. Highlight the active phrase without putting a box around each line. |
| [Jupiter, web album](https://support.apple.com/fr-fr/guide/music-web/apdm5e4a7164/web) | Artwork and track list share the viewport. A transport above the list illustrates an older layout. Keep one transport in Vyune. |
| [Lauren Daigle, Spanish web](https://support.apple.com/es-mx/guide/music-web/apdm5e4a7164/web) | A colored primary action sits under the album identity. Test longer localized side navigation and ensure a translucent pane remains legible. |
| [Red Flags, web](https://support.apple.com/fr-be/guide/music-web-review/welcome/web) | Diffused cover color supplies depth. Keep the crisp sleeve and timed text above the ambient surface. |
| [Multi-artist Spanish remix, web beta](https://myapple.pl/posts/27228-teksty-piosenek-dostepne-w-wersji-beta-internetowego-klienta-apple-music) | Long credits stress narrow columns. Preserve title visibility, truncate credits visually and keep each artist navigable. |

## Supplied desktop examples

- Album view, 1575 × 905. Approximately 338 px square cover at x 50 y 54. Heading to the right with muted album details. A circular shuffle and white Play pill share a baseline. One fine divider above the song. Dark burgundy and warm auburn light behind the artwork. The active player is about 835 × 70, with a short thin scrubber below the credit.
- Video view, 1920 × 1080. A landscape picture about 1037 × 583 starts at x 96. Right column begins near x 1219. A small origin line precedes title, credits, lyric cue, elapsed time, remaining time, transport and volume. Cover mode uses an approximately 882 px square and shifts the right column left.
- Lyric views. The art shrinks to make space for a large reading column. Preserve Devanagari shaping and generous line spacing. The active phrase is white, the next phrase dimmer, neighboring lines progressively softer. Keep the close handle centered and source controls out of the reading column.
- Earlier queue and favorites screenshots. A large low-detail brown field behind sparse lists makes broad bands obvious. The idle mark feels disconnected from disabled buttons. Replace that center with a useful recent-track or search action.
- Blue cover reference. Retain the blue body, pale highlights and lower red accent in the stage. A close-cropped single dominant color would miss the smaller warm region.

## Implementation decisions and checks

- Keep the library calm and let full artwork color return in Now Playing. Avoid full-window live backdrop blur. Limit the strongest blur to the suggestions panel. Keep opaque mode and reduced motion independent.
- Keep one navigation grid across Home, Browse, Search, Favorites, Queue, Artist, Album and Playlist. Prefer a real action to a disabled icon cluster in the empty state. Keep file opening available when offline.
- Home receives square covers from the catalog. Center the whole cover in a wider color field instead of cropping faces or inventing a vinyl disc. Use a shared image baseline and align carousel arrows to the image.
- Song title and cover select the recording. Artist and album links remain distinct. Keep retry, queue and menu reachable by keyboard. A hosted video must retain its provider controls. Local media uses the shared seek, volume and transport surface.
- [Kobalte](https://kobalte.dev/docs/core/components/tooltip) provides tooltips and a [volume popover](https://kobalte.dev/docs/core/components/popover). [Ark UI](https://ark-ui.com/docs/components/tooltip) and [Corvu](https://corvu.dev/docs/primitives/dialog/) were also reviewed. Use the compatible Solid 1 release, component-level imports and existing native inputs. Avoid a second styling system.
- Review at 900 × 620, 1024 × 720, 1280 × 800 and 1440 × 900. Check visible focus, Escape, arrow keys, narrow sidebar states, long credits, no horizontal document overflow, empty queue, failed media and returning to the mini player.
