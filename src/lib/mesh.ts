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

// Keep the entire scene in floating point until the display or PNG conversion.
export function spatialField(data: Uint8ClampedArray): Float32Array {
  const field = new Float32Array(N * N * 4);
  const scratch = new Float32Array(field.length);
  for (let i = 0; i < data.length && i < field.length; i += 4) {
    const r = data[i] / 255,
      g = data[i + 1] / 255,
      b = data[i + 2] / 255;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const weight = (data[i + 3] / 255) * (1 + 3.5 * chroma);
    field[i] = r * weight;
    field[i + 1] = g * weight;
    field[i + 2] = b * weight;
    field[i + 3] = weight;
  }

  // A broad Gaussian approximation leaves only large pools of light.
  for (const radius of [8, 10, 11]) {
    diffuse(field, scratch, radius, 4);
    diffuse(scratch, field, radius, 4 * N);
  }
  for (let y = 0; y < N; y++) {
    const v = y / (N - 1);
    for (let x = 0; x < N; x++) {
      const u = x / (N - 1);
      const i = (y * N + x) * 4;
      const weight = Math.max(0.001, field[i + 3]);
      const r = field[i] / weight,
        g = field[i + 1] / weight,
        b = field[i + 2] / weight;
      const luminance = 0.213 * r + 0.715 * g + 0.072 * b;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      // A wide soft key on the artwork and a dimmer reflection below the text.
      const key = Math.exp(-4 * ((u - 0.22) ** 2 + (v - 0.26) ** 2));
      const bounce = Math.exp(-7 * ((u - 0.76) ** 2 + (v - 0.87) ** 2));
      const exposure = 0.73 + 0.23 * key + 0.13 * bounce;
      const brightness = 0.055 + (0.74 * luminance + 0.09 * Math.sqrt(luminance)) * exposure;
      const saturation = exposure * (1.75 - 0.65 * chroma);
      for (let c = 0; c < 3; c++) {
        const color = field[i + c] / weight;
        field[i + c] = clamp(brightness + saturation * (color - luminance), 0.035, 0.985);
      }
      field[i + 3] = 1;
    }
  }
  return field;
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
