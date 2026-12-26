import assert from 'node:assert/strict';
import test from 'node:test';
import { artistSocials } from '../src/lib/artistSocials.ts';
import { trackPath } from '../src/lib/navigation.ts';
import { lineTtml } from '../src/lib/timedLyrics.ts';
import { appleManifestUrl } from '../src/lib/motionArtwork.ts';

test('track links prefer release identity and preserve artist credits', () => {
  const track = { title: 'Track', artists: ['One & Two'], artistIds: ['UC123'] };
  assert.equal(trackPath(track), '/artist/UC123?name=One+%26+Two');
  assert.equal(
    trackPath({ ...track, album: 'Side A' }),
    '/album/search?title=Side+A&subtitle=One+%26+Two',
  );
  assert.equal(
    trackPath({ ...track, album: 'Side A', albumId: 'abc' }),
    '/album/abc?title=Side+A&subtitle=One+%26+Two',
  );
});
test('biography links require an explicit HTTPS social profile', () => {
  const bio =
    'http://x.com/unsafe https://example.org/p https://www.instagram.com/test/. https://youtube.com/';
  assert.deepEqual(artistSocials(bio), [{ label: 'Instagram', url: 'https://www.instagram.com/test/' }]);
});
test('editorial artwork accepts the designated path and rejects unrelated hosts and paths', () => {
  assert.ok(appleManifestUrl('https://mvod.itunes.apple.com/itunes-assets/HLSMusic211/test.m3u8'));
  assert.ok(!appleManifestUrl('https://mvod.itunes.apple.com/other/test.m3u8'));
  assert.ok(
    !appleManifestUrl('https://mvod.itunes.apple.com.example.org/itunes-assets/HLSMusic211/test.m3u8'),
  );
});
test('word conversion preserves exact intervals and falls back on overlapping tokens', () => {
  const line = {
    text: 'One two',
    timeMs: 0,
    endMs: 2500,
    words: [
      { text: 'One ', timeMs: 0, endMs: 1200 },
      { text: 'two', timeMs: 1500, endMs: 2500 },
    ],
  };
  assert.match(lineTtml([line], 3), /<span begin="1.5s" end="2.5s">two<\/span>/);
  line.words[1].timeMs = 900;
  assert.doesNotMatch(lineTtml([line], 3), /<span/);
});
