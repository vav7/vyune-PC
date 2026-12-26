import test from 'node:test';
import assert from 'node:assert/strict';
import { paletteOf } from '../src/lib/mesh.ts';

test('flat and unreadable artwork share the dusk fallback', () => {
  assert.deepEqual(paletteOf(new Uint8ClampedArray(4096).fill(255)), paletteOf(new Uint8ClampedArray()));
});
test('two saturated hues survive and are independent of cover geometry', () => {
  const red = [255, 10, 10, 255],
    blue = [10, 10, 255, 255];
  const field = (a, b) =>
    paletteOf(
      new Uint8ClampedArray(
        Array(128)
          .fill([...a, ...b])
          .flat(),
      ),
    );
  const tones = field(red, blue);
  assert.deepEqual(tones, field(blue, red));
  assert.match(tones.slice(0, 2).join(' '), / 30\)/);
  assert.match(tones.slice(0, 2).join(' '), / 270\)/);
});
