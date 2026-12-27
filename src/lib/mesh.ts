export const FIELD_SIZE = 64;
const N = FIELD_SIZE;
const linear = Array.from({ length: 256 }, (_, i) =>
  i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4,
);
const gamma = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const clamp = (x: number, lo = 0, hi = N - 1) => Math.max(lo, Math.min(hi, x));
const luminance = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// Keep each region's colour and luminance; make light limits independent of hue.
export function spatialField(data: Uint8ClampedArray): Uint8Array {
  const pixels = new Float32Array(N * N * 3);
  let maxChroma = 0;
  for (let i = 0; i < N * N; i++) {
    const a = (data[i * 4 + 3] ?? 0) / 255;
    const r = (linear[data[i * 4]] ?? 0.008) * a,
      g = (linear[data[i * 4 + 1]] ?? 0.012) * a,
      b = (linear[data[i * 4 + 2]] ?? 0.018) * a;
    const l = luminance(r, g, b);
    const c = Math.max(r, g, b) - Math.min(r, g, b);
    maxChroma = Math.max(maxChroma, c);
    const factor = 0.43 + 0.3 / (1 + 3 * l);
    pixels[i * 3] = r * factor;
    pixels[i * 3 + 1] = g * factor;
    pixels[i * 3 + 2] = b * factor;
  }
  // Three separable box convolutions approximate a broad Gaussian in O(N²).
  let src = pixels;
  for (const radius of [5, 7, 8]) {
    for (const vertical of [false, true]) {
      const out = new Float32Array(src.length);
      const count = radius * 2 + 1;
      for (let line = 0; line < N; line++) {
        const at = (i: number) => (vertical ? clamp(i) * N + line : line * N + clamp(i)) * 3;
        let r = 0,
          g = 0,
          b = 0;
        for (let i = -radius; i <= radius; i++) {
          const j = at(i);
          r += src[j];
          g += src[j + 1];
          b += src[j + 2];
        }
        for (let i = 0; i < N; i++) {
          const j = at(i);
          out[j] = r / count;
          out[j + 1] = g / count;
          out[j + 2] = b / count;
          const leave = at(i - radius),
            enter = at(i + radius + 1);
          r += src[enter] - src[leave];
          g += src[enter + 1] - src[leave + 1];
          b += src[enter + 2] - src[leave + 2];
        }
      }
      src = out;
    }
  }
  // A neutral cover stays neutral. A uniform colour still has a gentle light falloff.
  const result = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x,
        j = i * 3;
      const l = luminance(src[j], src[j + 1], src[j + 2]);
      const light = 0.66 + 0.34 * Math.exp(-((x / N - 0.2) ** 2 + (y / N - 0.28) ** 2) * 3);
      for (let c = 0; c < 3; c++) {
        const v = Math.max(0, l + (src[j + c] - l) * (maxChroma > 0.03 ? 1.17 : 1));
        result[i * 4 + c] = clamp(gamma(0.008 + v * light), 0, 255);
      }
      result[i * 4 + 3] = 255;
    }
  return result;
}

export function paletteOf(data: Uint8ClampedArray) {
  let r = 0,
    g = 0,
    b = 0,
    w = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255,
      chroma =
        (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2])) /
        255;
    const weight = a * (0.25 + chroma * chroma);
    r += data[i] * weight;
    g += data[i + 1] * weight;
    b += data[i + 2] * weight;
    w += weight;
  }
  const rgb = w ? [r / w, g / w, b / w] : [42, 46, 54];
  return [1.1, 0.75, 0.48, 0.23].map(
    (scale) => 'rgb(' + rgb.map((v) => Math.round(clamp(v * scale, 0, 255))).join(' ') + ')',
  );
}
