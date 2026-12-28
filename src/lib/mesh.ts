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

// An empty queue has its own low-light palette.
export function idleField(): Float32Array {
  const field = new Float32Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / (N - 1),
        v = y / (N - 1);
      const blue = Math.exp(-9 * ((u - 0.18) ** 2 + (v - 0.34) ** 2));
      const violet = Math.exp(-10 * ((u - 0.74) ** 2 + (v - 0.12) ** 2));
      const rose = Math.exp(-8 * ((u - 0.55) ** 2 + (v - 0.96) ** 2));
      field.set(
        [
          0.075 + 0.09 * blue + 0.24 * violet + 0.48 * rose,
          0.072 + 0.32 * blue + 0.12 * violet + 0.055 * rose,
          0.13 + 0.51 * blue + 0.45 * violet + 0.18 * rose,
          1,
        ],
        (y * N + x) * 4,
      );
    }
  }
  return field;
}

// Collect distinct chromatic regions before diffusion can average small marks
// into the surrounding ink. Each hue retains a weighted position on the sleeve.
function coverAccents(data: Uint8ClampedArray) {
  const bins = Array.from({ length: 16 }, () => ({ mass: 0, x: 0, y: 0, rgb: [0, 0, 0] }));
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255,
      g = data[i + 1] / 255,
      b = data[i + 2] / 255;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (chroma < 0.095) continue;
    const angle = Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b);
    const bin = bins[(Math.round((angle * 8) / Math.PI) + 16) % 16];
    const mass = (chroma * chroma * data[i + 3]) / 255;
    bin.mass += mass;
    bin.x += (mass * ((i / 4) % N)) / (N - 1);
    bin.y += (mass * Math.floor(i / (4 * N))) / (N - 1);
    for (let c = 0; c < 3; c++) bin.rgb[c] += (mass * data[i + c]) / 255;
  }
  const peaks: number[] = [];
  for (const k of bins.map((_, i) => i).sort((a, b) => bins[b].mass - bins[a].mass)) {
    if (bins[k].mass < 1 || peaks.length === 6) break;
    if (peaks.every((j) => Math.abs(j - k) > 1 && Math.abs(j - k) < 15)) peaks.push(k);
  }
  return peaks.map((k) => {
    const { mass, x, y, rgb } = bins[k];
    // Separate neighboring hues without moving an accent to the opposite edge.
    const u = clamp(x / mass + 0.12 * Math.sin(k * 2.4), 0.1, 0.9);
    const v = clamp(y / mass + 0.13 * Math.cos(k * 2.4), 0.12, 0.88);
    return { u, v, rgb: rgb.map((c) => c / mass), strength: Math.min(0.86, 0.21 * Math.log1p(mass)) };
  });
}

// Keep the entire scene in floating point until the display or PNG conversion.
export function spatialField(data: Uint8ClampedArray): Float32Array {
  const field = new Float32Array(N * N * 4);
  const scratch = new Float32Array(field.length);
  const accents = coverAccents(data);
  for (let i = 0; i < data.length && i < field.length; i += 4) {
    const r = data[i] / 255,
      g = data[i + 1] / 255,
      b = data[i + 2] / 255;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const weight = (data[i + 3] / 255) * (1 + 7 * chroma * chroma);
    field[i] = r * weight;
    field[i + 1] = g * weight;
    field[i + 2] = b * weight;
    field[i + 3] = weight;
  }

  // A broad Gaussian approximation leaves only large pools of light.
  for (const radius of [5, 6, 7, 6]) {
    diffuse(field, scratch, radius, 4);
    diffuse(scratch, field, radius, 4 * N);
  }
  for (let y = 0; y < N; y++) {
    const v = y / (N - 1);
    for (let x = 0; x < N; x++) {
      const u = x / (N - 1);
      const i = (y * N + x) * 4;
      const weight = Math.max(0.001, field[i + 3]);
      let total = 1;
      for (let c = 0; c < 3; c++) field[i + c] /= weight;
      for (const accent of accents) {
        const d = (u - accent.u) ** 2 + 0.85 * (v - accent.v) ** 2;
        const influence = accent.strength * Math.exp(-13 * d);
        total += influence;
        for (let c = 0; c < 3; c++) field[i + c] += accent.rgb[c] * influence;
      }
      for (let c = 0; c < 3; c++) field[i + c] /= total;
      const r = field[i],
        g = field[i + 1],
        b = field[i + 2];
      const luminance = 0.213 * r + 0.715 * g + 0.072 * b;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      // Preserve the cover's light/dark range. A dimmer saddle separates two
      // pools of reflected color without adding black over the entire scene.
      const key = Math.exp(-6 * ((u - 0.16) ** 2 + (v - 0.17) ** 2));
      const bounce = Math.exp(-7 * ((u - 0.78) ** 2 + (v - 0.82) ** 2));
      const exposure = 0.67 + 0.44 * key + 0.41 * bounce;
      const brightness = 0.028 + exposure * (0.78 * luminance + 0.16 * Math.sqrt(luminance));
      const saturation = exposure * (1.12 + 1.28 / (1 + 3 * chroma));
      for (let c = 0; c < 3; c++) {
        const channel = brightness + saturation * (field[i + c] - luminance);
        // A soft shoulder avoids clipped flat color patches on vivid covers.
        field[i + c] =
          channel > 0.82
            ? 1 - 0.18 * Math.exp((0.82 - channel) / 0.18)
            : channel < 0.065
              ? 0.065 * Math.exp((channel - 0.065) / 0.065)
              : channel;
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
