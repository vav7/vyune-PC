export const FIELD_SIZE = 64;
const N = FIELD_SIZE;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

// Preserve the position of colored highlights, including small accents in dark artwork.
// The extra channel carries the sample weight through each separable convolution.
function diffuse(src: Float32Array, dst: Float32Array, radius: number, stride: number) {
  const count = radius * 2 + 1;
  const step = stride === 4 ? N * 4 : 4;
  for (let line = 0; line < N; line++) {
    for (let c = 0; c < 4; c++) {
      const start = line * step + c;
      let sum = (radius + 1) * src[start];
      for (let i = 1; i <= radius; i++) sum += src[start + i * stride];
      for (let i = 0; i < N; i++) {
        dst[start + i * stride] = sum / count;
        sum +=
          src[start + Math.min(i + radius + 1, N - 1) * stride] -
          src[start + Math.max(i - radius, 0) * stride];
      }
    }
  }
}

// Grade luminance separately from color so vivid covers keep their hues as highlights dim.
// Apply once to the floating-point field, before either renderer quantizes it.
function ambientChannel(luma: number, chroma: number) {
  const value = 0.012 + 0.8 * luma + 1.12 * chroma;
  if (value < 0.045) return 0.045 * Math.exp((value - 0.045) / 0.045);
  if (value > 0.84) return 1 - 0.16 * Math.exp((0.84 - value) / 0.16);
  return value;
}

// A quiet neutral scene when no artwork is available. All pages use the same pipeline.
export function idleField(): Float32Array {
  const field = new Float32Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / (N - 1),
        v = y / (N - 1);
      const cool = Math.exp(-6 * ((u - 0.18) ** 2 + (v - 0.32) ** 2));
      const silver = Math.exp(-7 * ((u - 0.82) ** 2 + (v - 0.74) ** 2));
      const warm = Math.exp(-8 * ((u - 0.2) ** 2 + (v - 0.94) ** 2));
      const r = 0.065 + 0.12 * cool + 0.25 * silver + 0.15 * warm;
      const g = 0.067 + 0.22 * cool + 0.29 * silver + 0.1 * warm;
      const b = 0.078 + 0.29 * cool + 0.3 * silver + 0.09 * warm;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const i = (y * N + x) * 4;
      field[i] = ambientChannel(luma, r - luma);
      field[i + 1] = ambientChannel(luma, g - luma);
      field[i + 2] = ambientChannel(luma, b - luma);
      field[i + 3] = 1;
    }
  return field;
}
const decode = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const encode = (x: number) =>
  x <= 0.0031308 ? 12.92 * x : 1.055 * Math.max(0, x) ** (1 / 2.4) - 0.055;

// Anchor broad color regions to the cover. Interpolate the cell averages with
// zero slope at each center, retaining a continuous surface between regions.
const GRID = 6;
const axis = Array.from({ length: N }, (_, index) => {
  const position = clamp(((index + 0.5) * GRID) / N - 0.5, 0, GRID - 1);
  const cell = Math.min(GRID - 2, Math.floor(position));
  const t = position - cell;
  return { cell, weight: t * t * (3 - 2 * t) };
});

function coverGrid(samples: Float32Array) {
  const grid = new Float32Array(GRID * GRID * 4);
  for (let y = 0; y < N; y++) {
    const row = Math.floor(((y + 0.5) * GRID) / N);
    for (let x = 0; x < N; x++) {
      const column = Math.floor(((x + 0.5) * GRID) / N);
      const dest = (row * GRID + column) * 4;
      const src = (y * N + x) * 4;
      for (let c = 0; c < 4; c++) grid[dest + c] += samples[src + c];
    }
  }
  for (let i = 0; i < grid.length; i += 4) {
    const weight = Math.max(0.001, grid[i + 3]);
    for (let c = 0; c < 3; c++) grid[i + c] = encode(grid[i + c] / weight);
  }
  return (x: number, y: number, c: number) => {
    const u = axis[x],
      v = axis[y];
    const top = (v.cell * GRID + u.cell) * 4 + c;
    const bottom = top + 4 * GRID;
    const a = grid[top] + u.weight * (grid[top + 4] - grid[top]);
    const b = grid[bottom] + u.weight * (grid[bottom + 4] - grid[bottom]);
    return a + v.weight * (b - a);
  };
}

export function spatialField(data: Uint8ClampedArray): Float32Array {
  const detail = new Float32Array(N * N * 4);
  const scratch = new Float32Array(detail.length);
  // Average in linear light; the sleeve's actual area and brightness determine the result.
  // Only a modest local chroma preference prevents a small accent disappearing in the blur.
  for (let i = 0; i < data.length && i < detail.length; i += 4) {
    const r = data[i] / 255,
      g = data[i + 1] / 255,
      b = data[i + 2] / 255;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const w = (data[i + 3] / 255) * (1 + 0.3 * chroma);
    detail.set([decode(r) * w, decode(g) * w, decode(b) * w, w], i);
  }
  const grid = coverGrid(detail);
  for (const radius of [3, 4, 5, 6]) {
    diffuse(detail, scratch, radius, 4);
    diffuse(scratch, detail, radius, N * 4);
  }
  const field = new Float32Array(detail.length);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4,
        u = x / (N - 1),
        v = y / (N - 1);
      const local = Math.max(0.001, detail[i + 3]);
      const rgb = [0, 1, 2].map((c) => 0.72 * encode(detail[i + c] / local) + 0.28 * grid(x, y, c));
      const luma = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
      const top = Math.exp(-5 * ((u - 0.23) ** 2 + (v - 0.18) ** 2));
      const low = Math.exp(-6 * ((u - 0.82) ** 2 + (v - 0.79) ** 2));
      const exposure = 0.72 + 0.18 * top + 0.19 * low;
      const mid = 0.025 + exposure * (0.9 * luma + 0.1 * Math.sqrt(Math.max(0, luma)));
      const saturation = 1.02 + 0.12 * top + 0.1 * low;
      for (let c = 0; c < 3; c++) {
        field[i + c] = ambientChannel(mid, (rgb[c] - luma) * saturation);
      }
      field[i + 3] = 1;
    }
  return field;
}

// Lightly tinted track colours come from separate parts of the same spatial field.
export function artworkRail(field: Float32Array, light: boolean) {
  const stops = [
    [0.14, 0.68],
    [0.51, 0.25],
    [0.86, 0.74],
  ].map(([u, v]) => {
    const i = (Math.round(v * (N - 1)) * N + Math.round(u * (N - 1))) * 4;
    const mix = light ? 0.42 : 0.69,
      target = light ? 0.12 : 0.96;
    return (
      'rgb(' +
      [0, 1, 2].map((c) => Math.round(255 * (field[i + c] * (1 - mix) + target * mix))).join(' ') +
      ')'
    );
  });
  return 'linear-gradient(90deg, ' + stops.join(', ') + ')';
}

// The static surface shares the stage color field. Interpolate before the single
// display conversion so adjacent samples can differ by fractions of a byte.
export function rasterizeField(field: Float32Array, size: number) {
  const rgba = new Uint8ClampedArray(size * size * 4);
  const scale = (N - 1) / Math.max(1, size - 1);
  for (let y = 0; y < size; y++) {
    const y0 = Math.min(N - 2, Math.floor(y * scale));
    const v = y * scale - y0;
    for (let x = 0; x < size; x++) {
      const x0 = Math.min(N - 2, Math.floor(x * scale));
      const u = x * scale - x0;
      const offset = (y0 * N + x0) * 4;
      const dest = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) {
        const top = offset + c,
          bottom = top + N * 4;
        const a = field[top] + u * (field[top + 4] - field[top]);
        const b = field[bottom] + u * (field[bottom + 4] - field[bottom]);
        rgba[dest + c] = 255 * (a + v * (b - a));
      }
      rgba[dest + 3] = 255;
    }
  }
  return rgba;
}

export function paletteOf(data: Uint8ClampedArray) {
  let r = 0,
    g = 0,
    b = 0,
    w = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255,
      chroma =
        (Math.max(data[i], data[i + 1], data[i + 2]) -
          Math.min(data[i], data[i + 1], data[i + 2])) /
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
