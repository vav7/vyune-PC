import test from 'node:test';
import assert from 'node:assert/strict';
import { opticalPixel, paintLens, profiles } from '../src/lib/opticalProfile.ts';

test('flat centre preserves foreground-facing field and opposed edges refract inward', () => {
  for (const kind of Object.keys(profiles)) {
    const w = 220,
      h = 56;
    const centre = opticalPixel(w / 2, h / 2, w, h, kind);
    const left = opticalPixel(2, h / 2, w, h, kind);
    const right = opticalPixel(w - 2, h / 2, w, h, kind);
    const top = opticalPixel(w / 2, 2, w, h, kind);
    const bottom = opticalPixel(w / 2, h - 2, w, h, kind);
    assert.equal(centre.r, 128);
    assert.equal(centre.g, 128);
    assert.ok(left.r > 128 && right.r < 128);
    assert.ok(top.g > 128 && bottom.g < 128);
    assert.ok(Math.abs(left.r + right.r - 255) <= 1);
    assert.ok(Math.abs(top.g + bottom.g - 255) <= 1);
  }
});
test('lens map stays finite and bounded with rounded corners and tiny control sizes', () => {
  for (const kind of Object.keys(profiles))
    for (const [w, h] of [
      [16, 16],
      [48, 32],
      [860, 64],
      [340, 510],
    ]) {
      for (let y = 0.5; y < h; y += 3)
        for (let x = 0.5; x < w; x += 3) {
          const p = opticalPixel(x, y, w, h, kind);
          assert.ok([p.r, p.g].every((v) => Number.isInteger(v) && v >= 0 && v <= 255));
        }
    }
});
test('curved rim converges smoothly to a neutral face', () => {
  for (const kind of Object.keys(profiles).filter((k) => k !== 'switch')) {
    const p = profiles[kind];
    let previous = 255;
    for (let x = 0.5; x <= p.bevel + 1; x += 0.5) {
      const value = opticalPixel(x, 28, 220, 56, kind).r;
      assert.ok(value <= previous);
      previous = value;
    }
    assert.equal(previous, 128);
  }
});

test('switch lip has a convex outer rim and concave inner shoulder', () => {
  assert.ok(opticalPixel(1, 14, 40, 28, 'switch').r > 128);
  assert.ok(opticalPixel(7, 14, 40, 28, 'switch').r < 128);
  assert.equal(opticalPixel(20, 14, 40, 28, 'switch').r, 128);
});

test('repeated lens strips match full per-pixel evaluation', () => {
  for (const [kind, w, h, width, height, r] of [
    ['dock', 760, 64, 760, 64, 32],
    ['reading', 320, 380, 233, 276, 22.5],
    ['switch', 41, 23, 41, 23, 11.5],
    ['control', 35, 35, 35, 35, 17.5],
  ]) {
    const map = new Uint8ClampedArray(width * height * 4);
    const shine = new Uint8ClampedArray(map.length);
    paintLens(map, shine, width, height, w, h, kind, r);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const p = opticalPixel(((x + 0.5) * w) / width, ((y + 0.5) * h) / height, w, h, kind, r);
        const i = (y * width + x) * 4;
        assert.equal(map[i], p.r);
        assert.equal(map[i + 1], p.g);
        assert.equal(shine[i + 3], p.shine);
      }
  }
});
