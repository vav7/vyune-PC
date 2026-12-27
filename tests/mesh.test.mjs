import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELD_SIZE, spatialField, paletteOf } from '../src/lib/mesh.ts';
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
  assert.ok(Math.abs(at(field, 30, 30)[0] - at(field, 31, 30)[0]) < 4);
  assert.equal(field.length, N * N * 4);
  assert.match(paletteOf(artwork(() => [220, 60, 30]))[0], /^rgb\(/);
});
