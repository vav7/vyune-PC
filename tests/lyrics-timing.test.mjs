// Original synthetic timing only. Node 22.6+ (type-stripping support).
import test from 'node:test';
import assert from 'node:assert/strict';
import { activeLine, parseTime } from '../src/lib/timedLyrics.ts';
test('lookup crosses boundaries and resets on backward seek', () => {
  const lines = [
    { timeMs: 1000, text: 'A' },
    { timeMs: 2400, text: 'B' },
    { timeMs: 3100, text: 'C' },
  ];
  assert.equal(activeLine(lines, 0), -1);
  assert.equal(activeLine(lines, 1000), 0);
  assert.equal(activeLine(lines, 2399), 0);
  assert.equal(activeLine(lines, 2400), 1);
  assert.equal(activeLine(lines, 9999), 2);
  assert.equal(activeLine(lines, 500), -1);
  assert.equal(activeLine([], 100), -1);
});
test('TTML clock and offset expressions retain the original millisecond time', () => {
  for (const [value, expected] of [
    ['1.25s', 1250],
    ['500ms', 500],
    ['0:03.125', 3125],
    ['01:02:03.456', 3723456],
  ])
    assert.equal(parseTime(value), expected);
  for (const value of [null, '', 'bad', '12frames', '-1s']) assert.ok(Number.isNaN(parseTime(value)));
});

import { lineTtml } from '../src/lib/timedLyrics.ts';
import { orderedReleases } from '../src/lib/discography.ts';
import { selectSilentVariant, validArtworkPlaylist } from '../src/lib/motionArtwork.ts';
test('line TTML escapes text without manufacturing word timing', () => {
  const result = lineTtml(
    [
      { timeMs: 1000, text: 'A & B' },
      { timeMs: 3000, text: 'C' },
    ],
    5,
  );
  assert.match(result, /<p begin="1s" end="3s">A &amp; B<\/p>/);
  assert.doesNotMatch(result, /<span/);
});
test('discography deduplicates by ID while preserving separate editions', () => {
  const make = (id, subtitle) => ({ id, subtitle, kind: 'album', title: 'Release', source: 'fixture' });
  assert.deepEqual(
    orderedReleases([make('a', '2020'), make('b', '2025'), make('a', '2020')]).map((x) => x.id),
    ['b', 'a'],
  );
});
test('motion artwork accepts only explicit video-only Apple CDN variants', () => {
  const base = 'https://art.mzstatic.com/master.m3u8';
  const master =
    '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=50000,CODECS="avc1.64001e,mp4a.40.2"\naudio.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=60000,RESOLUTION=640x360,CODECS="avc1.64001e"\nvideo.m3u8';
  assert.equal(selectSilentVariant(master, base), 'https://art.mzstatic.com/video.m3u8');
  assert.equal(selectSilentVariant('#EXTM3U\n#EXTINF:1,\nsegment.ts', base), null);
  assert.equal(
    selectSilentVariant(
      '#EXTM3U\n#EXT-X-STREAM-INF:AUDIO="main",CODECS="avc1.64001e"\nvideo.m3u8',
      base,
    ),
    null,
  );
  assert.equal(selectSilentVariant(master, 'https://evil.example/master.m3u8'), null);
});

test('artwork playlists reject encrypted segments and foreign initialization files', () => {
  const base = 'https://art.mzstatic.com/variant.m3u8';
  const sample = '#EXTM3U\n#EXTINF:1,\nclip.ts\n';
  assert.equal(validArtworkPlaylist(sample, base), true);
  assert.equal(validArtworkPlaylist(sample + '#EXT-X-KEY:METHOD=SAMPLE-AES', base), false);
  assert.equal(
    validArtworkPlaylist(sample + '#EXT-X-MAP:URI="https://example.com/init.mp4"', base),
    false,
  );
  assert.equal(validArtworkPlaylist(sample + 'https://example.com/clip.ts', base), false);
});

test('separate audio renditions never enter the artwork player', () => {
  const base = 'https://mvod.itunes.apple.com/itunes-assets/HLSMusic211/master.m3u8';
  const master = [
    '#EXTM3U',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="stereo",URI="audio.m3u8"',
    '#EXT-X-STREAM-INF:AUDIO="stereo",CODECS="hvc1.1,mp4a.40.2",RESOLUTION=1920x1080',
    'art_video_hevc.m3u8',
    '#EXT-X-STREAM-INF:AUDIO="stereo",CODECS="avc1.64001f,mp4a.40.2",RESOLUTION=1280x720',
    'art_video_avc.m3u8',
  ].join('\n');
  assert.equal(selectSilentVariant(master, base), new URL('art_video_avc.m3u8', base).href);
  assert.equal(selectSilentVariant(master.replace(',URI="audio.m3u8"', ''), base), null);
  assert.equal(selectSilentVariant(master.replaceAll('_video_', '_audio_'), base), null);
});
