import test from 'node:test';
import assert from 'node:assert/strict';
import { meshPixels, radianceOf } from '../src/lib/mesh.ts';

test('neutral artwork preserves local brightness without introducing color', () => {
  const data = new Uint8ClampedArray(32 * 32 * 4);
  for (let i = 0; i < 32 * 32; i++) {
    const value = i % 32 < 16 ? 40 : 220;
    data.set([value, value, value, 255], i * 4);
  }
  const field = radianceOf(data, 32, 32);
  assert.equal(field.length, 25);
  const pixels = meshPixels(field, 128);
  assert.equal(pixels.length, 128 * 128 * 4);
  assert.ok(pixels[0] < pixels[127 * 4]);
  for (let i = 0; i < pixels.length; i += 4) {
    assert.equal(pixels[i], pixels[i + 1]);
    assert.equal(pixels[i], pixels[i + 2]);
  }
});
