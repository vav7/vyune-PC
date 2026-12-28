import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELD_SIZE, idleField, rasterizeField, spatialField, paletteOf } from '../src/lib/mesh.ts';
const N = FIELD_SIZE;
function artwork(fn) {
  const data = new Uint8ClampedArray(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) data.set([...fn(x, y), 255], (y * N + x) * 4);
  return data;
}
const at = (field, x, y) => Array.from(field.slice((y * N + x) * 4, (y * N + x) * 4 + 3));
test('spatial field preserves relative artwork placement', () => {
  const left = spatialField(artwork((x) => (x < N / 2 ? [220, 36, 30] : [20, 45, 215])));
  const right = spatialField(artwork((x) => (x < N / 2 ? [20, 45, 215] : [220, 36, 30])));
  assert.ok(at(left, 10, 32)[0] > at(left, 10, 32)[2]);
  assert.ok(at(left, 54, 32)[2] > at(left, 54, 32)[0]);
  assert.ok(at(right, 10, 32)[2] > at(right, 10, 32)[0]);
});
test('neutral and dark covers retain neutral lighting and do not invent a hue', () => {
  for (const rgb of [
    [0, 0, 0],
    [128, 128, 128],
    [255, 255, 255],
  ]) {
    const field = spatialField(artwork(() => rgb));
    for (let i = 0; i < field.length; i += 4)
      (assert.equal(field[i], field[i + 1]), assert.equal(field[i], field[i + 2]));
  }
});
test('light rolloff keeps a uniform cover dimensional, no pixel discontinuity', () => {
  const field = spatialField(artwork(() => [220, 60, 30]));
  assert.notDeepEqual(at(field, 12, 12), at(field, 63, 63));
  assert.ok(Math.abs(at(field, 30, 30)[0] - at(field, 31, 30)[0]) < 4 / 255);
  assert.equal(field.length, N * N * 4);
  assert.match(paletteOf(artwork(() => [220, 60, 30]))[0], /^rgb\(/);
});

test('diffusion removes alternating detail and keeps fractional color values', () => {
  const field = spatialField(artwork((x, y) => ((x + y) % 2 ? [255, 255, 255] : [0, 0, 0])));
  assert.ok(field instanceof Float32Array);
  assert.ok(field.every((value) => value >= 0 && value <= 1));
  assert.ok(!Number.isInteger(at(field, 32, 32)[0] * 255));
  const center = at(field, 32, 32)[0];
  assert.ok(Math.abs(center - at(field, 33, 32)[0]) < 0.01);
  assert.ok(Math.abs(center - at(field, 32, 33)[0]) < 0.01);
});

test('a small color accent survives dark artwork and the final display conversion', () => {
  const field = spatialField(
    artwork((x, y) => (Math.hypot(x - 29, y - 35) < 6 ? [238, 58, 38] : [18, 18, 18])),
  );
  const size = 320;
  const rgba = rasterizeField(field, size);
  assert.equal(rgba.length, size * size * 4);
  const pos = (175 * size + 145) * 4;
  assert.ok(rgba[pos] - rgba[pos + 2] > 55);
  assert.equal(rgba[pos + 3], 255);
  for (let x = 1; x < size; x++) {
    const index = (175 * size + x) * 4;
    assert.ok(Math.abs(rgba[index] - rgba[index - 4]) <= 3);
  }
});

test('empty queue colors remain independent of cover sampling', () => {
  const original = idleField();
  assert.ok(original.every((v) => Number.isFinite(v) && v >= 0 && v <= 1));
  assert.notDeepEqual(at(original, 12, 18), at(original, 40, 58));
  spatialField(artwork(() => [220, 90, 24]));
  assert.deepEqual(idleField(), original);
});

test('minor warm detail does not turn a dark sleeve into a warm full-screen wash', () => {
  const field = spatialField(
    artwork((x, y) => (Math.hypot(x - 45, y - 40) < 5 ? [240, 40, 35] : [11, 18, 36])),
  );
  const corner = at(field, 5, 5),
    accent = at(field, 45, 40);
  assert.ok(corner[2] > corner[0]);
  assert.ok(accent[0] > accent[2]);
  assert.ok(field.filter((v, i) => i % 4 === 0 && v > 0.32).length < FIELD_SIZE ** 2 * 0.22);
});

test('distinct small blue and violet marks spread beyond their edges on a red sleeve', () => {
  const field = spatialField(
    artwork((x, y) => {
      if (Math.hypot(x - 15, y - 12) < 3) return [25, 55, 255];
      if (Math.hypot(x - 12, y - 51) < 4) return [193, 32, 255];
      return x > 35 ? [210, 19, 31] : [27, 22, 24];
    }),
  );
  const blue = at(field, 20, 15);
  const violet = at(field, 17, 48);
  const red = at(field, 49, 41);
  assert.ok(blue[2] > blue[0] + 0.12);
  assert.ok(violet[2] > violet[1] + 0.12 && violet[0] > violet[1] + 0.07);
  assert.ok(red[0] > red[2] + 0.25);
});

test('ambient lighting compresses the tonal range while keeping muted colors distinct', () => {
  const sample = (rgb) => at(spatialField(artwork(() => rgb)), 32, 32);
  const [shadow] = sample([0, 0, 0]);
  const [white] = sample([255, 255, 255]);
  const [gray] = sample([125, 125, 125]);
  assert.ok(shadow > 0 && white - shadow < 0.75);
  assert.ok(gray > 0.33 && gray < 0.42);
  const [r, g, b] = sample([128, 96, 150]);
  assert.ok(b > r && r > g && b - g > (150 - 96) / 255);
});

test('a flat fractional color renders uniformly without a repeating pixel pattern', () => {
  const flat = new Float32Array(N * N * 4);
  for (let i = 0; i < flat.length; i += 4) flat.set([0.21, 0.135, 0.37, 1], i);
  const pixels = rasterizeField(flat, 137);
  const expected = [54, 34, 94, 255];
  assert.ok(pixels.every((channel, i) => channel === expected[i % 4]));
});
