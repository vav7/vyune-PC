// Deterministic frontend IPC fixture; does not access remote audio, catalog or lyrics.
// Run after npm run build with Playwright and a local Chrome/Chromium available.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const req = createRequire(import.meta.url);
const { chromium } = req(process.env.VY_PLAYWRIGHT_MODULE || 'playwright');
const dist = path.resolve('dist'),
  out = process.env.VY_SMOKE_OUT || '/tmp/pc-port-renders';
await mkdir(out, { recursive: true });
const titles = [
  'Rose Tide',
  'Glass Shore',
  'Aqua Film',
  'Night Arcade',
  'Amber Roads',
  'Azure Lines',
  'Stillwater',
  'Paper Satellites',
];
const palette = [
  ['#b5274b', '#681534', '#f0a892'],
  ['#346f79', '#8fcfc3', '#dff5e7'],
  ['#27406b', '#ee745d', '#7bbade'],
  ['#40305f', '#a29de3', '#fbc6b7'],
  ['#8b5427', '#efad4d', '#fbdab0'],
  ['#164c75', '#84bcda', '#d6d8d5'],
];
function art(i) {
  // Original high-contrast artwork fixture: bright cool highlights and small warm accents.
  // This exercises an asymmetric sleeve rather than only evenly split colour bands.
  if (i === 2)
    return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600"><defs><radialGradient id="a" cx=".66" cy=".28" r=".8"><stop stop-color="#e5f4ed"/><stop offset=".35" stop-color="#91b8be"/><stop offset=".7" stop-color="#274d72"/><stop offset="1" stop-color="#111a2d"/></radialGradient><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1c3257"/><stop offset=".5" stop-color="#0d1a30"/><stop offset="1" stop-color="#507780"/></linearGradient></defs><rect width="600" height="600" fill="url(#a)"/><path d="M0 0H235Q155 145 296 260T206 600H0Z" fill="url(#b)"/><path d="M450 32Q340 130 395 220T540 352Q455 408 600 486V0Z" fill="#a7ced0" opacity=".69"/><path d="M0 430Q170 280 340 475T600 410V600H0Z" fill="#192d43" opacity=".7"/><rect x="258" y="222" width="36" height="164" rx="17" fill="#bb394e" transform="rotate(-19 275 304)"/><text x="32" y="550" font-family="sans-serif" font-size="31" font-weight="600" fill="white">AQUA FILM</text></svg>`;
  const [a, b, c] = palette[i % palette.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600"><defs><linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="600" height="600" fill="url(#sky)"/><circle cx="345" cy="207" r="130" fill="${c}" opacity=".86"/><path d="M0 280Q170 90 330 340T600 260V600H0Z" fill="${a}" opacity=".86"/><path d="M0 410Q170 230 360 423T600 370V600H0Z" fill="${b}" opacity=".74"/><text x="32" y="542" font-size="24" font-weight="600" fill="white" font-family="sans-serif">${titles[i % titles.length].toUpperCase()}</text></svg>`;
}
const server = createServer(async (request, res) => {
  const p = new URL(request.url, 'http://localhost').pathname;
  if (p === '/wordmark.svg') {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
    return res.end(
      '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="160"><text x="320" y="112" text-anchor="middle" fill="white" font-family="serif" font-size="94" font-weight="bold" font-style="italic">Studio Demo</text></svg>',
    );
  }
  if (p.startsWith('/art/')) {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
    return res.end(art(Number(p.split('/').at(-1).split('.')[0])));
  }
  const file = path.join(dist, p.startsWith('/assets/') ? p : 'index.html');
  try {
    const b = await readFile(file);
    res.writeHead(200, {
      'Content-Type': file.endsWith('.js')
        ? 'text/javascript'
        : file.endsWith('.css')
          ? 'text/css'
          : file.endsWith('.woff2')
            ? 'font/woff2'
            : 'text/html',
    });
    res.end(b);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const tracks = titles.map((title, i) => ({
  id: 'demo-' + i,
  source: 'fixture',
  title,
  artists: [i % 3 === 0 ? 'Studio Demo' : 'North Studio'],
  artistIds: ['UC-demo'],
  album: 'Aqua Film',
  albumId: 'album-demo',
  duration: 128 + i * 13,
  thumb: base + '/art/' + i + '.svg',
  explicit: false,
  playCount: 0,
  isVideo: false,
}));
const albums = [0, 2, 4, 5, 7].map((i) => ({
  kind: 'album',
  id: 'album-' + i,
  title: titles[i],
  subtitle: 'Studio Demo',
  thumb: base + '/art/' + i + '.svg',
  source: 'fixture',
}));
const cards = [1, 3, 6, 7].map((i) => ({
  kind: 'playlist',
  id: 'list-' + i,
  title: 'Collection ' + i,
  subtitle: 'Studio Demo',
  thumb: base + '/art/' + i + '.svg',
  source: 'fixture',
}));
const genres = [
  'Latin',
  'Pop',
  'K-Pop',
  'J-Pop',
  'Rock',
  'Alternative',
  'Hard Rock',
  'Punk',
  'Metal',
  'Indie',
  'Soundtracks',
  'Classical',
  'Hip-Hop',
  'Jazz',
  'R&B',
  'Electronic',
].map((title, i) => ({
  id: 'genre-' + i,
  title,
  query: title,
  color: ['#ef458c', '#ea613c', '#eaa512', '#be457a'][Math.floor(i / 4) % 4],
}));
const browser = await chromium.launch({
  ...(process.env.VYUNE_CHROMIUM ? { executablePath: process.env.VYUNE_CHROMIUM } : {}),
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    ...(process.env.VY_GPU
      ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
      : ['--disable-gpu', '--disable-webgl']),
  ],
});
const evidence = { screens: [], checks: [], errors: [] };
const externalRequests = [];
const motionFixture = process.env.VY_MOTION_FIXTURE;
const fakeArt = 'https://mvod.itunes.apple.com/itunes-assets/HLSMusic211/fixture/';
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  serviceWorkers: 'block',
});
page.setDefaultTimeout(process.env.VY_GPU ? 45000 : 15000);
await page.route('**/*', async (r) => {
  const url = r.request().url();
  if (url.startsWith('https://www.youtube-nocookie.com/embed/performance-0?'))
    return r.fulfill({
      contentType: 'text/html',
      body: `<video autoplay muted playsinline></video><script>
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const video = document.querySelector('video');
        video.srcObject = canvas.captureStream(20);
        setInterval(() => {
          ctx.fillStyle = 'rgb(0,80,' + (Date.now() % 255) + ')';
          ctx.fillRect(0,0,300,150);
        }, 50);
        video.ontimeupdate = () => {
          if (video.currentTime > 0.15) video.dataset.playing = 'true';
        };
      </script>`,
    });
  if (url.startsWith(base)) return r.continue();
  if (motionFixture && url.startsWith(fakeArt)) {
    const file = new URL(url).pathname.split('/').at(-1);
    const headers = { 'access-control-allow-origin': '*' };
    if (file === 'master.m3u8')
      return r.fulfill({
        status: 200,
        headers,
        contentType: 'application/vnd.apple.mpegurl',
        body: '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,CODECS="avc1.42c01e"\nvariant.m3u8\n',
      });
    if (file === 'variant.m3u8' || /^clip-\d+\.ts$/.test(file))
      return r.fulfill({
        status: 200,
        headers,
        contentType: file.endsWith('.ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl',
        body: await readFile(path.join(motionFixture, file)),
      });
  }
  externalRequests.push(url);
  return r.abort();
});
await page.emulateMedia({ reducedMotion: 'reduce' });
page.on('pageerror', (e) => evidence.errors.push(e.message));
await page.addInitScript(
  ({ tracks, albums, cards, genres, motionFixture }) => {
    let next = 1;
    const callbacks = new Map(),
      listeners = new Map();
    if (location.search === '?video-test') {
      tracks[2].source = 'yt';
      tracks[2].id = 'performance-0';
      window.__failPlayback = true;
    }
    window.__calls = [];
    window.__full = false;
    window.__race = false;
    window.__slowSearch = false;
    const emit = (event, payload) => {
      for (const h of listeners.get(event) || []) callbacks.get(h)?.({ event, id: h, payload });
    };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let active = null;
    const status = (track, status = 'playing') => ({
      trackId: track.id,
      status,
      positionSec: 12,
      durationSec: track.duration,
      volume: 0.85,
      error: null,
    });
    window.__TAURI_INTERNALS__ = {
      metadata: {
        currentWindow: { label: 'main' },
        currentWebview: { label: 'main', windowLabel: 'main' },
      },
      transformCallback: (cb) => {
        const id = next++;
        callbacks.set(id, cb);
        return id;
      },
      unregisterCallback: (id) => callbacks.delete(id),
      runCallback: (id, data) => callbacks.get(id)?.(data),
      invoke: async (cmd, args = {}) => {
        window.__calls.push({ cmd, args });
        switch (cmd) {
          case 'plugin:window|is_fullscreen':
            return window.__full;
          case 'plugin:window|set_fullscreen':
            window.__full = args.value;
            return;
          case 'get_artist_socials':
            return ['https://x.com/studio_demo'];
          case 'plugin:event|listen': {
            const a = listeners.get(args.event) || [];
            a.push(args.handler);
            listeners.set(args.event, a);
            return args.handler;
          }
          case 'plugin:event|unlisten':
            return;
          case 'get_cache_stats':
            return { entries: 125, dbBytes: 2400000, streamEntries: 14 };
          case 'get_home_feed':
            return {
              globalTracks: tracks,
              newReleases: albums,
              shelves: [{ title: 'Essentials', items: cards }],
            };
          case 'get_genres':
            return genres;
          case 'get_suggestions':
            return {
              queries: ['aqua film', 'aqua film studio demo', 'aqua film album'],
              tracks: tracks.slice(0, 6),
              cards: [],
            };
          case 'search_all':
            if (window.__slowSearch) await sleep(900);
            return { tracks: tracks.slice(0, 6), albums, playlists: cards, artists: [] };
          case 'get_album':
            return {
              id: args.id,
              title: 'Aqua Film',
              source: 'fixture',
              subtitle: 'Studio Demo',
              artist: 'Studio Demo',
              thumb: tracks[2].thumb,
              tracks,
            };
          case 'get_playlist':
            if (args.id === 'retry-demo' && !window.__retried) {
              window.__retried = true;
              throw new Error('Temporary playlist error');
            }
            return {
              id: args.id,
              source: 'fixture',
              title: 'Collection detail',
              subtitle: 'Studio Demo',
              thumb: tracks[1].thumb,
              tracks,
            };
          case 'get_album_motion':
            return motionFixture && args.title === 'Glass Shore'
              ? 'https://mvod.itunes.apple.com/itunes-assets/HLSMusic211/fixture/master.m3u8'
              : null;
          case 'get_artist_motion':
            return motionFixture
              ? {
                  motion:
                    'https://mvod.itunes.apple.com/itunes-assets/HLSMusic211/fixture/master.m3u8',
                  preview: tracks[2].thumb,
                  logo: new URL('/wordmark.svg', tracks[0].thumb).href,
                }
              : { logo: new URL('/wordmark.svg', tracks[0].thumb).href };
          case 'get_artist_discography':
            return {
              albums: [
                {
                  ...albums[0],
                  id: 'extended-album',
                  title: 'Extended release',
                  subtitle: 'Album • 2027',
                },
              ],
              singles: [
                {
                  ...albums[1],
                  id: 'extra-single',
                  title: 'Studio single',
                  subtitle: 'Single • 2026',
                },
                ...Array.from({ length: 10 }, (_, i) => ({
                  ...albums[i % albums.length],
                  id: 'single-' + i,
                  title: 'Studio EP ' + i,
                  subtitle: 'EP • 2025',
                })),
              ],
              partial: false,
            };
          case 'get_artist_shelf':
            if (args.id !== 'live-more' || args.params !== 'live-only')
              throw Error('Wrong shelf target');
            return [0, 1, 2, 3].map((i) => ({
              ...albums[i % albums.length],
              kind: 'video',
              id: 'performance-' + i,
              title: 'Live session ' + i,
            }));
          case 'get_artist':
            return {
              id: args.id,
              source: 'yt',
              name: 'Studio Demo',
              description: 'Artist biography. https://www.instagram.com/studio_demo/',
              banner: tracks[2].thumb,
              thumb: tracks[2].thumb,
              topTracks: tracks,
              albums: [
                ...albums,
                ...Array.from({ length: 8 }, (_, i) => ({
                  ...albums[i % albums.length],
                  id: 'more-' + i,
                  title: 'More release ' + i,
                })),
              ],
              shelves: [
                {
                  title: 'Music Videos',
                  items: albums
                    .slice(0, 3)
                    .map((album, i) => ({ ...album, kind: 'video', id: 'clip-' + i })),
                },
                {
                  title: 'Live Performances',
                  browseId: 'live-more',
                  params: 'live-only',
                  items: [
                    { ...albums[0], kind: 'video', id: 'performance-0', title: 'Live session 0' },
                  ],
                },
                {
                  title: 'Featured on',
                  items: cards.slice(0, 2).map((card) => ({ ...card, kind: 'playlist' })),
                },
              ],
              relatedArtists: [
                { ...albums[0], kind: 'artist', id: 'UC-related', title: 'Related Demo' },
              ],
            };
          case 'has_local_lyrics':
            return sessionStorage.getItem('fixture-engine') === 'installed';
          case 'get_web_lyrics':
            return {
              primary: {
                source: 'LyricsPlus fixture',
                providerId: 'lyricsplus',
                isSynced: true,
                isWordSynced: true,
                lines: [
                  {
                    timestamp: 10000,
                    endtime: 14000,
                    text: [
                      { text: 'Crystal ', timestamp: 10000, endtime: 12000 },
                      { text: 'horizon', timestamp: 12000, endtime: 14000 },
                    ],
                  },
                ],
              },
              providers: [
                { id: 'lyricsplus', label: 'LyricsPlus', configured: true },
                { id: 'musixmatch', label: 'Musixmatch', configured: false },
              ],
            };
          case 'get_lyrics':
            return {
              source: 'Fixture lyrics',
              synced: true,
              lines: [
                'Light dissolves into the blue',
                'A horizon made of silence',
                'The colour drifts across the sky',
                'Everything becomes still',
                'The night opens into light',
                'The world in softer colours',
              ].map((text, i) => ({ text, timeMs: i * 5000 })),
            };
          case 'list_favorites':
            return tracks.slice(0, 2);
          case 'list_history':
            return tracks.slice(4, 8);
          case 'get_radio':
            return [];
          case 'prefetch_track':
            return;
          case 'play_track': {
            const track = args.track;
            if (window.__failPlayback) throw new Error('No playable stream found');
            if (window.__race && track.id === 'demo-0') {
              await new Promise((resolve) => {
                window.__resolveOld = resolve;
              });
              throw new Error('Controlled older request failed');
            }
            await sleep(50);
            active = track;
            emit('playback:state', status(track));
            return;
          }
          case 'audio_pause':
            if (active) emit('playback:state', status(active, 'paused'));
            return;
          case 'audio_resume':
            if (active) emit('playback:state', status(active));
            return;
          case 'audio_seek':
            return;
          case 'audio_stop':
            return;
          default:
            return;
        }
      },
    };
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
  },
  { tracks, albums, cards, genres, motionFixture: !!motionFixture },
);
async function snap(name) {
  await page.waitForTimeout(180);
  await page.screenshot({ path: out + '/' + name + '.png' });
  const metrics = await page.evaluate(() => ({
    w: innerWidth,
    h: innerHeight,
    documentOverflow: document.documentElement.scrollWidth - innerWidth,
    meshLayers: document.querySelectorAll('.vy-mesh-field').length,
    orbs: document.querySelectorAll('.vy-orb').length,
  }));
  evidence.screens.push({ name, ...metrics });
}
async function check(name, fn) {
  try {
    await fn();
    evidence.checks.push({ name, passed: true });
  } catch (e) {
    evidence.checks.push({ name, passed: false, error: String(e) });
    console.error(name, e.message);
  }
}
try {
  await page.goto(base);
  await page.getByRole('heading', { name: 'Home', exact: true }).waitFor();
  await page.locator('.pc-feature').first().waitFor();
  await page.waitForFunction(() => !!document.querySelector('.vy-mesh-field'));
  await snap('home-idle');
  await check('Idle dock and volume keyboard controls', async () => {
    assert.equal(await page.locator('.pc-dock .pc-transport').count(), 0);
    const volume = page.getByRole('button', { name: 'Show volume controls' });
    await volume.click();
    const slider = page.locator('.pc-volume-pop input');
    await slider.focus();
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => window.__calls.some((c) => c.cmd === 'audio_set_volume'));
    await page.keyboard.press('Escape');
    await slider.waitFor({ state: 'detached' });
  });
  await check('Edge glass navigation on home spotlight', async () => {
    const rail = page.locator('.pc-spotlight-rail');
    const next = page.getByRole('button', { name: 'Next highlights' });
    const prev = page.getByRole('button', { name: 'Previous highlights', includeHidden: true });
    await next.waitFor();
    const position = await next.evaluate((el) => {
      const r = el.getBoundingClientRect(),
        rail = el.parentElement.querySelector('.pc-sleeve').getBoundingClientRect();
      return {
        right: el.parentElement.firstElementChild.getBoundingClientRect().right - r.right,
        center: r.y + r.height / 2 - rail.y,
        height: rail.height,
        glass: getComputedStyle(el).backdropFilter,
      };
    });
    assert.ok(position.right >= 0 && position.right < 12);
    assert.ok(Math.abs(position.center - position.height / 2) < 5);
    assert.match(position.glass, /blur|vy-optic/);
    await next.click();
    await page.waitForFunction(() => document.querySelector('.pc-spotlight-rail').scrollLeft > 10);
    await prev.click();
    await page.waitForFunction(() => document.querySelector('.pc-spotlight-rail').scrollLeft < 5);
  });
  await check('Native fullscreen entry and exit', async () => {
    await page.getByRole('button', { name: 'Enter window full screen' }).click();
    await page.getByRole('button', { name: 'Exit window full screen' }).waitFor();
    assert.equal(await page.evaluate(() => window.__full), true);
    await page.keyboard.press('F11');
    await page.getByRole('button', { name: 'Enter window full screen' }).waitFor();
    assert.equal(await page.evaluate(() => window.__full), false);
  });
  await check('Artwork derived idle scene', async () => {
    assert.ok((await page.locator('.vy-mesh-field').count()) <= 2);
    assert.equal(await page.locator('.vy-orb').count(), 0);
    const background = await page
      .locator('.vy-mesh-texture')
      .last()
      .evaluate((el) => getComputedStyle(el).backgroundImage);
    assert.match(background, /url\(.*data:image\/png/);
    const surface = page.locator('.pc-ambient-gpu');
    await surface.waitFor({ state: 'attached' });
    if (process.env.VY_GPU) {
      await page.waitForFunction(
        () => document.querySelector('.pc-ambient-gpu')?.dataset.renderer === 'gpu',
      );
      assert.ok(
        await surface.evaluate((el) => Math.abs(el.width - innerWidth * devicePixelRatio) < 2),
      );
    }
  });
  await check('Favorites and empty queue use independent colors', async () => {
    const art = () =>
      page
        .locator('.vy-mesh-texture')
        .last()
        .evaluate((el) => el.style.backgroundImage);
    const home = await art();
    await page.getByRole('link', { name: 'Up Next', exact: true }).click();
    await page.locator('.vy-scene-ambient[data-has-art=false]').waitFor({ state: 'attached' });
    await snap('idle-queue');
    const idle = await art();
    assert.notEqual(idle, home);
    await page.getByRole('link', { name: 'Favorites', exact: true }).click();
    await page.locator('.vy-scene-ambient[data-has-art=true]').waitFor({ state: 'attached' });
    await snap('idle-favorites');
    assert.notEqual(await art(), idle);
    await page.getByRole('link', { name: 'Home', exact: true }).click();
    await page.locator('.pc-feature').first().waitFor();
  });
  await check('Settings and reduce transparency', async () => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.locator('.pc-settings-dialog[open]').waitFor();
    await snap('settings');
    await page.getByRole('button', { name: 'Sleep timer, Off' }).click();
    const timer = page.getByRole('group', { name: 'Sleep timer' });
    await timer.getByRole('button', { name: '15 minutes' }).focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Sleep timer, 30 minutes' }).click();
    await snap('timer-menu');
    await timer.getByRole('button', { name: 'Off' }).click();
    const sw = page.getByRole('switch', { name: 'AutoPlay' });
    const before = await sw.getAttribute('aria-checked');
    const thumb = sw.locator('.glass-switch-thumb');
    await thumb.evaluate((el) => {
      if (!el.style.getPropertyValue('--optical-filter').includes('vy-optic'))
        throw Error('missing optical switch thumb');
    });
    const swBounds = await sw.boundingBox();
    await page.mouse.move(swBounds.x + swBounds.width / 2, swBounds.y + swBounds.height / 2);
    await page.mouse.down();
    assert.match(await thumb.evaluate((el) => getComputedStyle(el).backdropFilter), /vy-optic/);
    await snap('switch-pressed');
    const shape = await thumb.boundingBox();
    assert.ok(shape.width / shape.height > 1.45);
    await page.mouse.move(swBounds.x - 20, swBounds.y - 20);
    await page.mouse.up();
    if ((await sw.getAttribute('aria-checked')) !== before) await sw.click();
    await sw.focus();
    await page.keyboard.press('Space');
    assert.notEqual(await sw.getAttribute('aria-checked'), before);
    await page.keyboard.press('Space');
    assert.equal(await sw.getAttribute('aria-checked'), before);
    const frost = page.getByRole('switch', { name: 'Frosted glass' });
    await frost.click();
    assert.equal(await page.locator('filter[id^="vy-optic-"]').count(), 0);
    await frost.click();
    await page.waitForFunction(() =>
      document
        .querySelector('footer.pc-dock')
        .style.getPropertyValue('--optical-filter')
        .includes('vy-optic'),
    );
    const toggle = page.getByRole('switch', { name: 'Reduce transparency' });
    await toggle.click();
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-opaque'));
    assert.equal(
      await page
        .locator('footer.pc-dock')
        .evaluate((el) => getComputedStyle(el, '::before').backdropFilter),
      'none',
    );
    await toggle.click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
  });
  await check('Native command palette and readable settings page', async () => {
    await page.keyboard.press('Control+k');
    await page.locator('dialog.vy-palette[open]').waitFor();
    await snap('quick-actions');
    await page.keyboard.press('Escape');
    await page.goto(base + '/settings');
    await page.getByText('125', { exact: true }).waitFor();
    await snap('settings-detail-dark');
    await page.getByRole('button', { name: 'Clear history' }).click();
    const warning = page.getByRole('alertdialog');
    await warning.waitFor();
    await snap('history-confirmation');
    await page.keyboard.press('Escape');
    await warning.waitFor({ state: 'detached' });
    assert.equal(
      await page.evaluate(() => window.__calls.some((c) => c.cmd === 'clear_history')),
      false,
    );
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('switch', { name: 'Light mode' }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await snap('settings-detail-light');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('switch', { name: 'Light mode' }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('link', { name: 'Home', exact: true }).click();
    await page.locator('.pc-feature').first().waitFor();
  });
  await check('Empty lyrics panel waits for a song', async () => {
    await page.getByRole('button', { name: 'Toggle queue panel' }).click();
    const panel = page.locator('.pc-side-panel');
    await panel.getByRole('button', { name: 'Lyrics', exact: true }).click();
    await panel.getByText('Play a song to see its lyrics.').waitFor();
    assert.equal(await panel.getByRole('button', { name: 'Retry lyrics' }).count(), 0);
    await panel.getByRole('button', { name: 'Close side panel' }).click();
    await panel.waitFor({ state: 'detached' });
  });
  await check('Native event mock and compact dock', async () => {
    await page.getByRole('button', { name: 'Play Aqua Film', exact: true }).click();
    await page.getByRole('button', { name: 'Open full screen player for Aqua Film' }).waitFor();
    await page.locator('footer').getByRole('button', { name: 'Pause', exact: true }).waitFor();
    await page.locator('main').evaluate((el) => (el.scrollTop = 0));
    const seek = page.locator('footer').getByRole('slider', { name: 'Seek position' });
    const bounds = await seek.boundingBox();
    assert.ok(bounds.width >= 220 && bounds.height >= 16);
    await seek.evaluate((el) => {
      el.value = '12';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForFunction(() =>
      window.__calls.some((c) => c.cmd === 'audio_seek' && c.args.seconds === 12),
    );
    await snap('home-playing');
    const dock = page.locator('footer.pc-dock');
    assert.match(
      await dock.evaluate((el) => getComputedStyle(el, '::before').backdropFilter),
      /url\(.*vy-optic/,
    );
    const glass = await dock.evaluate(async (el) => {
      const image = new Image();
      image.src = document
        .querySelector(el.style.getPropertyValue('--optical-filter').slice(4, -1) + ' feImage')
        .getAttribute('href');
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      const sample = (x, y) => context.getImageData(x, y, 1, 1).data;
      const mid = Math.floor(image.height / 2);
      return {
        left: sample(1, mid)[0],
        center: sample(image.width / 2, mid)[0],
        right: sample(image.width - 2, mid)[0],
        width: image.width,
        target: el.offsetWidth,
      };
    });
    assert.equal(glass.width, glass.target);
    assert.ok(glass.left > 160 && glass.right < 96 && Math.abs(glass.center - 128) <= 1);
    const opt = await dock.evaluate((el) => el.style.getPropertyValue('--optical-filter'));
    await dock.evaluate((el) => el.style.setProperty('--optical-filter', 'brightness(1)'));
    await snap('dock-without-refraction');
    await dock.evaluate((el, opt) => el.style.setProperty('--optical-filter', opt), opt);
    await dock.locator('.pc-dock-credit').hover();
    await dock.getByRole('button', { name: 'More options' }).click();
    const menu = dock.getByRole('group', { name: 'Track actions' });
    await menu.waitFor();
    // Lens rasterization follows the first paint and the resize debounce.
    await page.waitForFunction(
      (el) => getComputedStyle(el).backdropFilter.includes('vy-optic-'),
      await menu.elementHandle(),
      { timeout: 3000 },
    );
    assert.match(await menu.evaluate((el) => getComputedStyle(el).backdropFilter), /vy-optic-/);
    await snap('player-actions');
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
  });
  await check('Shared artwork expansion and return', async () => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.locator('.pc-dock-credit > button').click();
    await page.locator('.pc-stage').waitFor();
    await page.waitForFunction(() =>
      document.getAnimations().some((a) => a.effect?.pseudoElement?.includes('player-cover')),
    );
    await page.waitForFunction(() => !document.documentElement.dataset.playerMotion);
    await page.keyboard.press('Escape');
    await page.locator('.pc-dock-cover').waitFor();
    await page.waitForFunction(() => !document.documentElement.dataset.playerMotion);
    const cover = await page.locator('.pc-dock-cover').boundingBox();
    const cx = cover.x + cover.width / 2,
      cy = cover.y + cover.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, cy - 95, { steps: 8 });
    await page.mouse.up();
    await page.locator('.pc-stage').waitFor();
    await page.waitForFunction(() => !document.documentElement.dataset.playerMotion);
    const handle = await page.locator('.pc-grabber').boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + 120, { steps: 8 });
    await page.mouse.up();
    await page.locator('.pc-dock-cover').waitFor();
    await page.waitForFunction(() => !document.documentElement.dataset.playerMotion);
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });
  await check('Fullscreen square and separate lyrics', async () => {
    await page.getByRole('button', { name: 'Open full screen player for Aqua Film' }).click();
    await page.locator('.pc-stage').waitFor();
    await page.locator('.pc-ambient-gpu').waitFor({ state: 'attached' });
    if (process.env.VY_GPU)
      await page.waitForFunction(
        () => document.querySelector('.pc-ambient-gpu')?.dataset.renderer === 'gpu',
      );
    const r = await page.locator('.pc-stage-art').boundingBox();
    assert.ok(Math.abs(r.width - r.height) < 2);
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector('.vy-frame')).opacity === '0',
    );
    const viewport = page.viewportSize();
    assert.ok(
      r.width >= Math.min(0.35 * viewport.width, 0.7 * viewport.height, viewport.height - 190),
    );
    assert.ok(r.y > 0 && r.y + r.height < viewport.height);
    const playButton = page.locator('.pc-stage .pc-play');
    const play = await playButton.boundingBox();
    assert.ok(play.width >= 68 && Math.abs(play.width - play.height) < 2);
    assert.equal(await playButton.evaluate((el) => getComputedStyle(el).backdropFilter), 'none');
    await snap('stage-art');
    assert.equal(await page.locator('.pc-stage-right .pc-transport button').count(), 3);
    assert.equal(await page.locator('.pc-stage-lyric-tools .pc-capsule button').count(), 2);
    assert.match(
      await page
        .locator('.pc-stage-lyric-tools .pc-capsule')
        .evaluate((el) => getComputedStyle(el, '::before').backdropFilter),
      /vy-optic/,
    );
    await page.getByRole('slider', { name: 'Seek position' }).focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => window.__calls.some((c) => c.cmd === 'audio_seek'));
    await snap('stage-slider-focus');
    const sourceButton = page.getByRole('button', { name: 'Lyrics source' });
    assert.ok((await sourceButton.boundingBox()).width < 65);
    await sourceButton.click();
    await page.keyboard.press('Escape');
    await page.locator('.pc-source-menu').waitFor({ state: 'detached' });
    await sourceButton.click();
    assert.ok(await page.locator('.pc-provider-caption').getByText('Fixture lyrics').isVisible());
    assert.ok(await page.getByRole('button', { name: 'LRCLIB', exact: true }).isEnabled());
    assert.ok(await page.getByRole('button', { name: 'LyricsPlus', exact: true }).isDisabled());
    await page.getByRole('button', { name: 'Lyrics source' }).click();
    await page.getByRole('button', { name: 'Lyrics', exact: true }).click();
    await page.locator('.pc-focus-lyrics').waitFor();
    await page.locator('.pc-am-host[data-ready=true] am-lyrics').waitFor();
    await page.waitForFunction(() =>
      document.querySelector('am-lyrics')?.shadowRoot?.querySelector('.lyrics-line'),
    );
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(() => {
      const root = document.querySelector('am-lyrics')?.shadowRoot;
      const active = root?.querySelector('.lyrics-line.active');
      return (
        active &&
        getComputedStyle(active).filter === 'none' &&
        getComputedStyle(active).opacity === '1' &&
        [...root.querySelectorAll('.lyrics-line:not(.active)')].some((line) =>
          getComputedStyle(line).filter.includes('blur('),
        )
      );
    });
    await snap('stage-lyrics');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'Show player controls' }).click();
    const sample =
      '<tt xmlns="http://www.w3.org/ns/ttml"><body><div><p begin="10s" end="14s"><span begin="10s" end="11s">Silver </span><span begin="11s" end="12s">horizons </span><span begin="12s" end="14s">unfold</span></p><p begin="14s" end="18s"><span begin="14s" end="16s">Quiet </span><span begin="16s" end="18s">colors</span></p></div></body></tt>';
    await page.locator('.pc-stage input[type=file]').setInputFiles({
      name: 'original.ttml',
      mimeType: 'application/ttml+xml',
      buffer: Buffer.from(sample),
    });
    await page.locator('.pc-am-host[data-ready=true] am-lyrics').waitFor();
    await page.waitForFunction(() =>
      document.querySelector('am-lyrics')?.shadowRoot?.querySelector('.lyrics-line'),
    );
    assert.ok(
      await page
        .locator('am-lyrics')
        .evaluate((el) => el.shadowRoot.textContent.includes('Silver')),
    );
    assert.equal(await page.locator('am-lyrics').evaluate((el) => el.noAutoAlternates), true);
    await snap('stage-hd-lyrics');
    assert.deepEqual(externalRequests, []);
    const renderer = page.locator('am-lyrics');
    assert.equal(await renderer.evaluate((el) => el.lineMotion), 'instant');
    const effects = () =>
      renderer.evaluate((el) => {
        const css = getComputedStyle(el);
        return ['--am-lyrics-glow-radius', '--am-lyrics-character-rise-peak'].map((key) =>
          css.getPropertyValue(key).trim(),
        );
      });
    assert.deepEqual(await effects(), ['0px', '0px']);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(
      () => document.querySelector('am-lyrics')?.lineMotion === 'staggered',
    );
    assert.deepEqual(await effects(), ['3.5px', '-1px']);
    await renderer.evaluate((el) =>
      el.dispatchEvent(new CustomEvent('line-click', { detail: { timestamp: 10500 } })),
    );
    await page.waitForFunction(() =>
      window.__calls.some((c) => c.cmd === 'audio_seek' && c.args.seconds === 10.5),
    );
    await page.waitForFunction(() => document.querySelector('am-lyrics').currentTime < 11000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'Artwork', exact: true }).click();
    await page.getByRole('button', { name: 'Lyrics source' }).click();
    assert.equal(await renderer.count(), 0);
    await page.getByRole('button', { name: 'Automatic', exact: true }).click();
    await page.getByRole('button', { name: 'Lyrics', exact: true }).click();
    await page.locator('.pc-am-host[data-ready=true] am-lyrics').waitFor();
    await page.getByRole('button', { name: 'Show player controls' }).click();
    await page.locator('.pc-revealed-controls').waitFor();
    await page.getByRole('button', { name: 'Artwork', exact: true }).click();
    await page.getByRole('button', { name: 'Up Next', exact: true }).click();
    await page.locator('.pc-stage .pc-queue-list').waitFor();
    await snap('stage-queue');
    await page.getByRole('button', { name: 'Reorder Rose Tide', exact: true }).press('ArrowDown');
    assert.ok(
      (await page.locator('.pc-stage .pc-queue-row').first().innerText()).includes('Glass Shore'),
    );
    await page.getByRole('button', { name: 'Reorder Rose Tide', exact: true }).press('ArrowUp');
    await page.getByRole('button', { name: 'Exit full screen player' }).click();
  });
  await check('Glass corners, theme contrast and reversible panel motion', async () => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const toggle = page.getByRole('button', { name: 'Toggle lyrics panel' });
    await toggle.click();
    const panel = page.locator('.pc-side-panel');
    await panel.waitFor();
    await page.waitForTimeout(380);
    assert.equal(await panel.getAttribute('data-open'), 'true');
    assert.match(await panel.evaluate((el) => getComputedStyle(el).backdropFilter), /blur/);
    assert.notEqual(
      await page
        .locator('.pc-side-panel .pc-plain-lyrics')
        .evaluate((el) => getComputedStyle(el).maskImage),
      'none',
    );
    await snap('dark-side-lyrics');
    const source = panel.getByRole('button', { name: 'Lyrics source' });
    await source.click();
    await panel.getByRole('button', { name: 'LRCLIB', exact: true }).waitFor();
    const menu = await panel.locator('.pc-source-menu').boundingBox();
    const bounds = await panel.boundingBox();
    assert.ok(menu.x >= bounds.x && menu.x + menu.width <= bounds.x + bounds.width);
    assert.ok(menu.y > bounds.y);
    await snap('side-sources');
    await page.keyboard.press('Escape');
    await panel.locator('.pc-source-menu').waitFor({ state: 'detached' });
    await toggle.click();
    assert.equal(await panel.getAttribute('data-open'), 'false');
    assert.equal(await panel.evaluate((el) => el.inert), true);
    await page.waitForTimeout(80);
    await toggle.click();
    await page.waitForTimeout(380);
    assert.equal(await panel.getAttribute('data-open'), 'true');
    await toggle.click();
    await panel.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('switch', { name: 'Light mode' }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await toggle.click();
    await page.waitForTimeout(380);
    await snap('light-side-lyrics');
    assert.ok(
      await panel.evaluate((el) => {
        const rgb = getComputedStyle(el).color.match(/\d+/g).map(Number);
        return rgb.every((n) => n < 65);
      }),
    );
    assert.ok(
      await page
        .locator('.pc-feature-play svg')
        .first()
        .evaluate((el) => {
          const rgb = getComputedStyle(el).color.match(/\d+/g).map(Number);
          return rgb.every((n) => n < 65);
        }),
    );
    await toggle.click();
    await panel.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Open full screen player for Aqua Film' }).click();
    await page.waitForTimeout(400);
    const transport = page.locator('.pc-stage .pc-transport:not(.pc-transport-compact)');
    assert.equal(await transport.evaluate((el) => getComputedStyle(el).backgroundImage), 'none');
    assert.equal(await transport.evaluate((el) => getComputedStyle(el).backdropFilter), 'none');
    const corner = await page.locator('.pc-stage-lyric-tools').boundingBox();
    assert.ok(corner.x < 40 && corner.y > 750);
    await snap('light-stage-art');
    await page.getByRole('button', { name: 'Lyrics', exact: true }).click();
    await page.locator('.pc-am-host[data-ready=true] am-lyrics').waitFor();
    await page.waitForTimeout(380);
    assert.equal(await page.locator('am-lyrics').evaluate((el) => el.highlightColor), '#171719');
    await snap('light-stage-lyrics');
    await page.getByRole('button', { name: 'Lyrics', exact: true }).click();
    await page.waitForTimeout(70);
    await page.getByRole('button', { name: 'Lyrics', exact: true }).click();
    await page.waitForTimeout(380);
    assert.equal(await page.locator('.pc-focus-lyrics[data-visible=true]').count(), 1);
    await page.getByRole('button', { name: 'Exit full screen player' }).click();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('switch', { name: 'Light mode' }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });
  await check('Older play error is ignored', async () => {
    await page.evaluate(() => (window.__race = true));
    await page.getByRole('button', { name: 'Play Rose Tide', exact: true }).click();
    await page.waitForFunction(() => typeof window.__resolveOld === 'function');
    await page.getByRole('button', { name: 'Play Glass Shore', exact: true }).click();
    await page.getByRole('button', { name: 'Open full screen player for Glass Shore' }).waitFor();
    await page.evaluate(() => window.__resolveOld());
    await page.waitForTimeout(250);
    assert.ok(
      !(await page.locator('.vy-toast').innerText()).includes('Controlled older request failed'),
    );
    await page.evaluate(() => (window.__race = false));
  });
  await check('Browse and centered suggestions', async () => {
    await page.getByRole('link', { name: 'Browse', exact: true }).click();
    await page.locator('.pc-genre-grid').waitFor();
    await snap('browse');
    await page.getByRole('link', { name: 'Search', exact: true }).click();
    const q = page.getByRole('combobox', { name: 'Search music' });
    await q.fill('aqua');
    await page.getByRole('listbox').waitFor();
    assert.ok((await q.boundingBox()).y >= 29);
    await snap('search');
    assert.equal(
      await page.evaluate(() => window.__calls.filter((x) => x.cmd === 'search_all').length),
      0,
    );
    await q.press('Enter');
    await page.getByRole('heading', { name: 'Songs', exact: true }).waitFor();
    await snap('search-results');
    assert.equal(
      await page.evaluate(() => window.__calls.filter((x) => x.cmd === 'search_all').length),
      1,
    );
    await page.getByRole('button', { name: 'Playlists', exact: true }).click();
    await page.locator('main a[href^="/playlist/"]').first().click();
    await page.locator('.pc-release-header').waitFor();
    await page.goBack();
    await page.locator('.pc-search-filters button[aria-pressed=true]').waitFor();
    assert.equal(await q.inputValue(), 'aqua');
    assert.equal(
      await page.locator('.pc-search-filters button[aria-pressed=true]').innerText(),
      'Playlists',
    );
    assert.equal(
      await page.evaluate(() => window.__calls.filter((x) => x.cmd === 'search_all').length),
      1,
    );
    await page.getByRole('button', { name: 'All', exact: true }).click();
  });
  await check('Search clear invalidates old result', async () => {
    const q = page.getByRole('combobox', { name: 'Search music' });
    await page.evaluate(() => (window.__slowSearch = true));
    await q.fill('slow');
    await q.press('Enter');
    await page.waitForFunction(() =>
      window.__calls.some((x) => x.cmd === 'search_all' && x.args.query === 'slow'),
    );
    await q.fill('');
    await page.waitForTimeout(1100);
    assert.equal(await q.inputValue(), '');
    assert.equal(await page.getByRole('heading', { name: 'Songs', exact: true }).count(), 0);
    await snap('search-cleared');
  });
  await check('Web provider bridge and source selection', async () => {
    await page.goto(base + '/settings');
    await page.getByLabel('VyuneHD lyrics service').fill('http://127.0.0.1:3000');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.goto(base + '/');
    await page.getByRole('button', { name: 'Play Aqua Film', exact: true }).click();
    await page.getByRole('button', { name: 'Open full screen player for Aqua Film' }).click();
    await page.getByRole('button', { name: 'Lyrics source' }).click();
    // The fixture always returns LyricsPlus, even when another source was requested.
    await page.getByRole('button', { name: 'lrc.red', exact: true }).click();
    await page.getByText('No lyrics from source', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Lyrics source' }).click();
    assert.ok(await page.getByRole('button', { name: 'Musixmatch', exact: true }).isDisabled());
    await page.getByRole('button', { name: 'LyricsPlus', exact: true }).click();
    await page.getByText('LyricsPlus fixture', { exact: true }).waitFor();
    assert.ok(
      await page.evaluate(() =>
        window.__calls.some((x) => x.cmd === 'get_web_lyrics' && x.args.provider === 'lyricsplus'),
      ),
    );
    await page.getByRole('button', { name: 'Lyrics', exact: true }).click();
    await page.locator('.pc-am-host[data-ready=true] am-lyrics').waitFor();
    await page.waitForFunction(() =>
      document.querySelector('am-lyrics')?.shadowRoot?.textContent?.includes('Crystal'),
    );
    await snap('provider-hd');
    await page.getByRole('button', { name: 'Exit full screen player' }).click();
    await page.goto(base + '/settings');
    await page.getByLabel('VyuneHD lyrics service').fill('');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
  });
  await check('Local engine without a server and native-only preference', async () => {
    await page.evaluate(() => sessionStorage.setItem('fixture-engine', 'installed'));
    await page.goto(base + '/');
    await page.getByRole('button', { name: 'Play Aqua Film', exact: true }).click();
    await page.waitForFunction(() =>
      window.__calls.some((x) => x.cmd === 'get_web_lyrics' && x.args.origin === ''),
    );
    await page.goto(base + '/settings');
    await page.getByRole('switch', { name: 'Use local lyrics engine' }).click();
    await page.goto(base + '/');
    await page.getByRole('button', { name: 'Play Aqua Film', exact: true }).click();
    await page.waitForFunction(() => window.__calls.some((x) => x.cmd === 'get_lyrics'));
    await page.waitForTimeout(550);
    assert.equal(
      await page.evaluate(() => window.__calls.some((x) => x.cmd === 'get_web_lyrics')),
      false,
    );
    await page.evaluate(() => {
      sessionStorage.removeItem('fixture-engine');
      localStorage.removeItem('vy-use-engine');
    });
  });
  await check('Artist discography and album tracks', async () => {
    await page.goto(base + '/artist/UC-demo');
    await page.getByRole('heading', { name: 'Studio Demo', exact: true }).waitFor();
    await page.getByText('Extended release', { exact: true }).first().waitFor();
    await page.locator('.pc-artist-wordmark').waitFor();
    assert.ok(await page.getByRole('heading', { name: 'Albums', exact: true }).isVisible());
    assert.ok(await page.getByRole('heading', { name: 'Singles & EPs', exact: true }).isVisible());
    const topSongs = page.locator('.pc-artist-top .pc-track-row');
    assert.equal(await topSongs.count(), 6);
    const firstSong = topSongs.first().locator('button').first();
    await topSongs.first().getByRole('button', { name: tracks[0].title, exact: true }).click();
    await page.waitForFunction(
      (id) => window.__calls.some((c) => c.cmd === 'play_track' && c.args.track.id === id),
      tracks[0].id,
    );
    await page.locator('.pc-artist-top').waitFor();
    await firstSong.focus();
    await page.keyboard.press('Shift+F10');
    const actions = page.getByRole('group', { name: 'Song actions' });
    await actions.getByRole('button', { name: 'Play next' }).waitFor();
    await snap('song-actions');
    await page.keyboard.press('Escape');
    await actions.waitFor({ state: 'hidden' });
    assert.ok(await firstSong.evaluate((el) => document.activeElement === el));
    await page
      .locator('.pc-artist-overview')
      .getByRole('button', { name: 'See all', exact: true })
      .click();
    assert.equal(await topSongs.count(), tracks.length);
    await page.getByRole('button', { name: 'Show fewer', exact: true }).click();
    assert.equal(await topSongs.count(), 6);
    if (motionFixture) {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.locator('.pc-artist-motion-plane').waitFor();
      const plane = await page.locator('.pc-artist-motion-plane').boundingBox();
      assert.equal(plane.width, 1440);
      await page.waitForFunction(
        () => document.querySelector('.pc-artist-motion-plane video')?.currentTime > 0.15,
        {},
        { timeout: 12000 },
      );
      await snap('artist-motion');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForFunction(
        () => document.querySelector('.pc-artist-motion-plane video')?.paused,
      );
    }
    const rail = page.locator('.pc-artist-rail').first();
    await page.getByRole('button', { name: 'Next Albums' }).click();
    const edge = await page.getByRole('button', { name: 'Next Albums' }).evaluate((el) => {
      const rail = el.parentElement.firstElementChild,
        r = el.getBoundingClientRect(),
        b = rail.getBoundingClientRect(),
        art = rail.firstElementChild.firstElementChild.getBoundingClientRect();
      return {
        right: b.right - r.right,
        mid: Math.abs(r.top + r.height / 2 - (art.top + art.height / 2)),
        glass: getComputedStyle(el).backdropFilter,
      };
    });
    assert.ok(edge.right >= 0 && edge.right < 12 && edge.mid < 5);
    assert.match(edge.glass, /blur|vy-optic/);
    await page.waitForFunction(() => document.querySelector('.pc-artist-rail').scrollLeft > 10);
    await snap('artist-carousel-both-edges');
    const forward = await rail.evaluate((el) => el.scrollLeft);
    await page.getByRole('button', { name: 'Previous Albums' }).click();
    await page.waitForFunction(
      (value) => document.querySelector('.pc-artist-rail').scrollLeft < value - 10,
      forward,
    );
    // Scroll offsets update before the resize observer and arrow state settle.
    if ((await rail.evaluate((el) => el.scrollLeft)) > 4)
      await page.getByRole('button', { name: 'Previous Albums' }).click();
    await page.waitForFunction(() => document.querySelector('.pc-artist-rail').scrollLeft < 5);
    assert.ok(
      await page
        .locator('#pc-artist-about')
        .evaluate(
          (el) =>
            !!(
              el.compareDocumentPosition(
                [...document.querySelectorAll('h2')].find(
                  (x) => x.textContent === 'Similar Artists',
                ),
              ) & Node.DOCUMENT_POSITION_FOLLOWING
            ),
        ),
    );
    await page.locator('main').evaluate((el) => (el.scrollTop = 0));
    await page.waitForFunction(
      () => Number(getComputedStyle(document.querySelector('.pc-artist-plane')).opacity) > 0.98,
    );
    await page.locator('.pc-artist-atmosphere[data-texture-ready=true]').waitFor();
    const mesh = await page
      .locator('.pc-artist-mesh')
      .evaluate((el) => getComputedStyle(el).backgroundImage);
    assert.match(mesh, /data:image\/png/);
    await snap('artist-hero');
    await page.getByRole('heading', { name: 'Albums', exact: true }).scrollIntoViewIfNeeded();
    await page.waitForFunction(
      () => Number(getComputedStyle(document.querySelector('.pc-artist-plane')).opacity) < 0.75,
    );
    await snap('artist');
    await page.getByRole('button', { name: 'Next Singles & EPs' }).click();
    await page.waitForFunction(
      () => document.querySelectorAll('.pc-artist-rail')[1].scrollLeft > 10,
    );
    await snap('artist-ep-carousel');
    await page.locator('main').evaluate((el) => (el.scrollTop = el.scrollHeight));
    await page.waitForFunction(
      () => Number(getComputedStyle(document.querySelector('.pc-artist-plane')).opacity) < 0.02,
    );
    assert.equal(
      await page.locator('.pc-artist-mesh').evaluate((el) => getComputedStyle(el).backgroundImage),
      mesh,
    );
    await snap('artist-deep-mesh');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(
      () => document.querySelector('.vy-scene-ambient')?.dataset.artistMoving === 'true',
    );
    const startTransform = await page
      .locator('.pc-artist-mesh')
      .evaluate((el) => getComputedStyle(el).transform);
    await page.waitForFunction(
      (start) => getComputedStyle(document.querySelector('.pc-artist-mesh')).transform !== start,
      startTransform,
    );
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector('.pc-artist-mesh')).animationName === 'none',
    );

    const live = page.locator('section[aria-label="Live Performances"]');
    await live.getByRole('button', { name: 'See all' }).click();
    await live.getByRole('link', { name: /Live session 3/ }).waitFor();
    assert.equal(await live.locator('a').count(), 4);
    assert.equal(
      await live.locator('a').first().getAttribute('href'),
      'https://www.youtube.com/watch?v=performance-0',
    );
    assert.match(
      await page.locator('section[aria-label="Featured on"] a').first().getAttribute('href'),
      /^\/playlist\//,
    );
    await snap('artist-performances');
    await live.locator('a').first().click();
    const dialog = page.getByRole('region', { name: 'Live session 0' });
    await dialog.frameLocator('iframe').locator('video[data-playing=true]').waitFor();
    assert.match(await dialog.locator('iframe').getAttribute('src'), /autoplay=1/);
    await dialog.getByRole('button', { name: 'Close video' }).click();
    await page.locator('.pc-video-stage').waitFor({ state: 'detached' });
    await live.getByRole('button', { name: 'Show fewer' }).click();
    await page.getByRole('button', { name: 'About artist' }).click();
    await page.locator('#pc-artist-about:focus').waitFor();
    assert.equal(
      await page.locator('.pc-social-links a').filter({ hasText: 'X' }).getAttribute('href'),
      'https://x.com/studio_demo',
    );
    assert.equal(
      await page
        .locator('.pc-social-links a')
        .filter({ hasText: 'Instagram' })
        .getAttribute('href'),
      'https://www.instagram.com/studio_demo/',
    );
    await page
      .locator('.pc-artist-page')
      .getByRole('link', { name: /Extended release/ })
      .last()
      .click();
    await page.locator('.pc-release-header').waitFor();
    assert.equal(await page.locator('.pc-track-number').count(), tracks.length);
    await snap('album');
    await page.getByRole('link', { name: 'Studio Demo', exact: true }).first().click();
    await page.locator('.pc-artist-banner').waitFor();
    await page.goto(base + '/playlist/retry-demo?source=fixture');
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByRole('heading', { name: 'Collection detail' }).waitFor();
    await page.getByRole('link', { name: 'Aqua Film', exact: true }).first().click();
    await page.locator('.pc-release-header').waitFor();
    assert.ok(page.url().includes('/album/'));
    await page.goto(base + '/');
    await page.getByRole('button', { name: 'Play Glass Shore', exact: true }).click();
    await page.getByRole('button', { name: 'Open full screen player for Glass Shore' }).waitFor();
  });
  await check('One ambient material across five navigation destinations', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('link', { name: 'Home', exact: true }).click();
    await page.getByRole('button', { name: 'Play Aqua Film', exact: true }).click();
    await page.getByRole('button', { name: 'Open full screen player for Aqua Film' }).waitFor();
    for (const name of ['Home', 'Browse', 'Search', 'Favorites', 'Up Next']) {
      await page.getByRole('link', { name, exact: true }).click();
      await page.waitForFunction(() =>
        document
          .querySelector('.vy-mesh-texture')
          ?.getAttribute('style')
          ?.includes('data:image/png'),
      );
      await page.waitForTimeout(250);
      await snap('ambient-' + name.toLowerCase().replace(' ', '-'));
      assert.equal(await page.locator('.vy-scene-ambient').count(), 1);
      assert.ok(
        await page
          .locator('.pc-sidebar')
          .evaluate((el) => getComputedStyle(el).backdropFilter !== 'none'),
      );
    }
    await page.getByRole('button', { name: 'Open full screen player for Aqua Film' }).click();
    await page.waitForFunction(() =>
      document.documentElement.style.getPropertyValue('--artwork-rail').includes('linear-gradient'),
    );
    await snap('cinematic-artwork');
    await page.getByRole('button', { name: 'More options' }).click();
    await page.getByRole('group', { name: 'Track actions' }).waitFor();
    await snap('cinematic-menu');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Lyrics', exact: true }).click();
    await page.waitForFunction(() =>
      document.querySelector('.pc-stage-lyric-tools [data-vy-lyrics-symbol="selected-outline"]'),
    );
    await snap('cinematic-lyrics');
    await page.getByRole('button', { name: 'Exit full screen player' }).click();
  });
  await check('Compact desktop width', async () => {
    await page.setViewportSize({ width: 900, height: 620 });
    await page.getByRole('link', { name: 'Home', exact: true }).click();
    await page.locator('.pc-feature').first().waitFor();
    await page.getByRole('button', { name: 'Play Glass Shore', exact: true }).click();
    await snap('compact-home');
    await page.getByRole('button', { name: 'Open full screen player for Glass Shore' }).click();
    await page.locator('.pc-stage').waitFor();
    for (const [width, height] of [
      [1280, 800],
      [1024, 720],
      [900, 620],
    ]) {
      await page.setViewportSize({ width, height });
      await snap(width === 900 ? 'compact-stage' : 'stage-' + width);
      const art = await page.locator('.pc-stage-art').boundingBox();
      const controls = await page.locator('.pc-stage-right').boundingBox();
      assert.ok(art.x + art.width < controls.x);
      assert.ok(controls.x + controls.width <= width);
    }
    assert.ok(evidence.screens.every((s) => s.documentOverflow === 0));
    if (motionFixture) {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForFunction(() => {
        const video = document.querySelector('.pc-album-motion[data-ready=true] video');
        return video?.muted && video.currentTime > 0.15 && video.loop;
      });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForFunction(
        () => document.querySelector('.pc-album-motion video')?.paused ?? true,
      );
    }
    await page.getByRole('button', { name: 'Exit full screen player' }).click();
  });
  await check('Local audio and video use the app transport without a network player', async () => {
    await page.goto(base);
    const open = async (name, mimeType, buffer) => {
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Open media file' }).click();
      await (await chooser).setFiles({ name, mimeType, buffer });
    };
    const wav = Buffer.alloc(80044);
    wav.write('RIFF');
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24);
    wav.writeUInt32LE(16000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(80000, 40);
    await open('Local test.wav', 'audio/wav', wav);
    const dock = page.locator('footer.pc-dock');
    await page.waitForFunction(
      () => Number(document.querySelector('footer .pc-seek input')?.value) > 0.1,
    );
    await dock.getByRole('button', { name: 'Pause', exact: true }).click();
    await dock.getByRole('button', { name: 'Play', exact: true }).waitFor();
    const webm = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const recorder = new MediaRecorder(canvas.captureStream(15), { mimeType: 'video/webm' });
      const ready = new Promise((resolve) => (recorder.ondataavailable = (e) => resolve(e.data)));
      recorder.start();
      for (let i = 0; i < 32; i++) {
        ctx.fillStyle = 'rgb(25,85,' + (90 + i) + ')';
        ctx.fillRect(0, 0, 300, 150);
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      recorder.stop();
      return Array.from(new Uint8Array(await (await ready).arrayBuffer()));
    });
    await open('Local picture.webm', 'video/webm', Buffer.from(webm));
    await page.waitForFunction(
      () => document.querySelector('.pc-local-video video')?.currentTime > 0.1,
    );
    await page.locator('.pc-stage .pc-play').click();
    await page.waitForFunction(() => document.querySelector('.pc-local-video video')?.paused);
    assert.equal(await page.locator('iframe').count(), 0);
    assert.equal(
      await page.evaluate(() => window.__calls.some((c) => c.cmd === 'play_track')),
      false,
    );
  });
  await check('Unavailable audio, manual retry and video handoff', async () => {
    await page.goto(base + '/?video-test');
    await page.getByRole('button', { name: 'Play Aqua Film', exact: true }).click();
    const dock = page.locator('footer.pc-dock');
    await page.locator('.pc-video-stage').waitFor();
    await page.getByRole('button', { name: 'Retry audio' }).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.pc-video-stage').waitFor({ state: 'detached' });
    await page.evaluate(() => (window.__failPlayback = false));
    await dock.getByRole('button', { name: 'Play', exact: true }).click();
    await page.waitForFunction(
      () => window.__calls.filter((c) => c.cmd === 'play_track').length === 2,
    );
    await dock.locator('.pc-dock-credit').hover();
    await dock.getByRole('button', { name: 'More options' }).click();
    await dock.getByRole('button', { name: 'Open video player' }).click();
    await page.waitForFunction(() => window.__calls.some((c) => c.cmd === 'audio_pause'));
    await page.getByRole('button', { name: 'Close video' }).click();
    await dock.getByRole('button', { name: 'Play', exact: true }).waitFor();
    await dock.getByRole('button', { name: 'Play', exact: true }).click();
    await page.waitForFunction(() => window.__calls.some((c) => c.cmd === 'audio_resume'));
  });
} catch (e) {
  evidence.error = String(e);
} finally {
  await writeFile(out + '/evidence.json', JSON.stringify(evidence, null, 2));
  await browser.close();
  server.close();
  console.log(JSON.stringify(evidence, null, 2));
}
if (evidence.error || evidence.errors.length || evidence.checks.some((c) => !c.passed))
  process.exitCode = 1;
