export function paletteOf(data: Uint8ClampedArray) {
  const bins = Array.from({ length: 24 }, (_, i) => ({ h: i * 15, weight: 0, light: 0, chroma: 0 }));
  const linear = Array.from({ length: 256 }, (_, i) =>
    i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4,
  );
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 192) continue;
    const r = linear[data[i]],
      g = linear[data[i + 1]],
      b = linear[data[i + 2]];
    const l = Math.cbrt(0.412222 * r + 0.536333 * g + 0.051446 * b);
    const m = Math.cbrt(0.211903 * r + 0.6807 * g + 0.107397 * b);
    const s = Math.cbrt(0.088302 * r + 0.281719 * g + 0.629979 * b);
    const L = 0.210454 * l + 0.793618 * m - 0.004072 * s;
    const x = 1.977998 * l - 2.428592 * m + 0.450594 * s;
    const y = 0.025904 * l + 0.782772 * m - 0.808676 * s;
    const C = Math.hypot(x, y);
    if (L < 0.16 || L > 0.96 || C < 0.035) continue;
    const bin = bins[Math.round((Math.atan2(y, x) * 12) / Math.PI + 24) % 24];
    const weight = C * C * (bin.h >= 30 && bin.h <= 75 && C < 0.11 ? 0.3 : 1);
    bin.weight += weight;
    bin.light += L * weight;
    bin.chroma += C * weight;
  }
  const chosen: typeof bins = [];
  for (const bin of bins.sort((a, b) => b.weight - a.weight)) {
    if (bin.weight < 0.12 || chosen.length === 4) break;
    if (chosen.every((other) => Math.abs(other.h - bin.h) >= 45 && Math.abs(other.h - bin.h) <= 315))
      chosen.push(bin);
  }
  // Four distinct tonal anchors even for a monochromatic cover. Preserve the
  // source hue rather than inventing an unrelated complementary colour.
  if (!chosen.length) return ['oklch(.66 0 0)', 'oklch(.42 0 0)', 'oklch(.30 0 0)', 'oklch(.17 0 0)'];
  const offsets = [0.22, 0.065, -0.015, -0.21];
  const multipliers = [1.35, 1.18, 1.1, 0.78];
  return offsets.map((offset, i) => {
    const { h, weight, light, chroma } = chosen[i % chosen.length]!;
    const L = Math.min(0.77, Math.max(0.17, 0.34 + (0.32 * light) / weight + offset));
    const C = Math.min(0.24, Math.max(0.025, (chroma / weight) * multipliers[i]!));
    return 'oklch(' + L.toFixed(3) + ' ' + C.toFixed(3) + ' ' + h + ')';
  });
}

// Spatial mesh, sampled once from the same 64px decoded cover. Local hue
// clusters preserve the position of colored areas instead of averaging the
// entire sleeve into a single muddy hue. True monochrome remains neutral.
export function meshOf(data: Uint8ClampedArray, width = 64, height = 64): string[] {
  const tones: string[] = [];
  for (let y = 0; y < 3; y++)
    for (let x = 0; x < 3; x++) {
      const pixels: number[] = [];
      let light = 0,
        n = 0;
      for (let row = Math.floor((y * height) / 3); row < Math.floor(((y + 1) * height) / 3); row++)
        for (let col = Math.floor((x * width) / 3); col < Math.floor(((x + 1) * width) / 3); col++) {
          const i = (row * width + col) * 4;
          if (data[i + 3]! < 192) continue;
          pixels.push(data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!);
          light += (0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!) / 255;
          n++;
        }
      const source = paletteOf(new Uint8ClampedArray(pixels))[0]!;
      const [, l, c, h] = source.match(/oklch\(([^ ]+) ([^ ]+) ([^ )]+)\)/) || [];
      const lum = n ? light / n : 0;
      const L = Math.max(0.21, Math.min(0.76, 0.27 + lum * 0.5 + (Number(l) - 0.55) * 0.26));
      const C = Math.max(0, Math.min(0.22, Number(c) * 0.87));
      tones.push('oklch(' + L.toFixed(3) + ' ' + C.toFixed(3) + ' ' + h + ')');
    }
  return tones;
}
/**
 * The approved Salon Crystal field: preserve its nine original anchors
 * verbatim in position and hue, gently increase chroma and tonal range.
 * No new color pools, averages or palette reordering.
 */
export function polishedCrystalMesh(mesh: string[], strength = 1): string[] {
  const k = Math.max(0, Math.min(1, strength));
  if (k === 0) return [...mesh];
  return mesh.map((tone) => {
    const m = tone.match(/^oklch\(([^ ]+) ([^ ]+) ([^ )]+)\)$/);
    if (!m) return tone;
    const L = Number(m[1]),
      C = Number(m[2]),
      H = m[3];
    const polishedL = Math.max(0.18, Math.min(0.79, 0.5 + (L - 0.5) * (1 + 0.045 * k)));
    const polishedC = Math.max(0, Math.min(0.24, C * (1 + 0.08 * k)));
    return 'oklch(' + polishedL.toFixed(4) + ' ' + polishedC.toFixed(4) + ' ' + H + ')';
  });
}
/**
 * Sample actual cover luminance and hue through a Gaussian local aperture,
 * not the most saturated hue in each tile. This retains pale highlights,
 * shadows, neutral photos and small color accents. One decode per cover.
 */
export function radianceOf(data: Uint8ClampedArray, width = 64, height = 64): string[] {
  const linear = Array.from({ length: 256 }, (_, i) =>
    i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4,
  );
  const out: string[] = [];
  // Precompute perceptual chroma once. Weight only actual local accents;
  // saturated highlights are not promoted to a whole-screen dominant hue.
  const labs = Array.from({ length: width * height }, (_, p) => {
    const i = p * 4,
      r = linear[data[i]!]!,
      g = linear[data[i + 1]!]!,
      b = linear[data[i + 2]!]!;
    const l = Math.cbrt(0.412222 * r + 0.536333 * g + 0.051446 * b),
      m = Math.cbrt(0.211903 * r + 0.6807 * g + 0.107397 * b),
      z = Math.cbrt(0.088302 * r + 0.281719 * g + 0.629979 * b);
    const a = 1.977998 * l - 2.428592 * m + 0.450594 * z,
      bb = 0.025904 * l + 0.782772 * m - 0.808676 * z;
    return { a, b: bb, c: Math.hypot(a, bb) };
  });
  const grid = 5;
  for (let gy = 0; gy < grid; gy++)
    for (let gx = 0; gx < grid; gx++) {
      const cx = gx / (grid - 1),
        cy = gy / (grid - 1);
      let r = 0,
        g = 0,
        b = 0,
        total = 0,
        accentA = 0,
        accentB = 0,
        accentWeight = 0;
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          const alpha = data[i + 3]! / 255;
          if (alpha < 0.08) continue;
          const dx = x / Math.max(1, width - 1) - cx,
            dy = y / Math.max(1, height - 1) - cy;
          const distance = dx * dx + dy * dy;
          if (distance > 0.18) continue;
          const w = Math.exp(-distance / (2 * 0.153 * 0.153)) * alpha;
          r += linear[data[i]!]! * w;
          g += linear[data[i + 1]!]! * w;
          b += linear[data[i + 2]!]! * w;
          total += w;
          const lab = labs[y * width + x]!;
          if (lab.c > 0.105) {
            const aw = w * lab.c * lab.c;
            accentA += lab.a * aw;
            accentB += lab.b * aw;
            accentWeight += aw;
          }
        }
      if (!total) {
        out.push('oklch(.27 0 0)');
        continue;
      }
      r /= total;
      g /= total;
      b /= total;
      const l = Math.cbrt(0.412222 * r + 0.536333 * g + 0.051446 * b);
      const m = Math.cbrt(0.211903 * r + 0.6807 * g + 0.107397 * b);
      const z = Math.cbrt(0.088302 * r + 0.281719 * g + 0.629979 * b);
      const L = 0.210454 * l + 0.793618 * m - 0.004072 * z;
      let A = 1.977998 * l - 2.428592 * m + 0.450594 * z;
      let B = 0.025904 * l + 0.782772 * m - 0.808676 * z;
      // Small, genuinely saturated features (e.g. red lettering on a blue
      // film poster) contribute a limited pool of light near their position.
      // A neutral photograph still has exactly zero chroma.
      if (accentWeight > 0) {
        const amount = Math.min(0.26, Math.sqrt(accentWeight / total) * 1.6);
        A = A * (1 - amount) + (accentA / accentWeight) * amount;
        B = B * (1 - amount) + (accentB / accentWeight) * amount;
      }
      const chroma = Math.hypot(A, B);
      // Soft exposure rolloff; deeper shadows, clean highlights.
      const light = Math.max(0.13, Math.min(0.84, 0.085 + 0.91 * L));
      const C = chroma < 0.005 ? 0 : Math.min(0.19, chroma * 1.1);
      const H = C === 0 ? 0 : ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
      out.push('oklch(' + light.toFixed(4) + ' ' + C.toFixed(4) + ' ' + H.toFixed(2) + ')');
    }
  return out;
}
/** A real interpolated color mesh: sample the OKLab coordinates and
 * smoothly interpolate between neighbouring vertices. Convert once to sRGB
 * pixels at tiny resolution; CSS only moves the resulting texture. */
export function meshPixels(mesh: string[], size = 64): Uint8ClampedArray {
  const vertices = mesh.map((tone) => {
    const [, L, C, H] = tone.match(/oklch\(([^ ]+) ([^ ]+) ([^ )]+)\)/) || [];
    const h = (Number(H) * Math.PI) / 180;
    return [Number(L), Number(C) * Math.cos(h), Number(C) * Math.sin(h)];
  });
  const side = Math.sqrt(vertices.length);
  if (!Number.isInteger(side) || side < 2) throw Error('Mesh must have a square grid');
  const extent = side - 1;
  const data = new Uint8ClampedArray(size * size * 4);
  const ease = (v: number) => v * v * (3 - 2 * v);
  const toSrgb = (v: number) =>
    Math.round(
      Math.max(0, Math.min(1, v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)) * 255,
    );
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x / Math.max(1, size - 1)) * extent,
        v = (y / Math.max(1, size - 1)) * extent;
      const ax = Math.min(extent - 1, Math.floor(u)),
        ay = Math.min(extent - 1, Math.floor(v));
      const sx = ease(u - ax),
        sy = ease(v - ay);
      const [L, A, B] = [0, 1, 2].map(
        (i) =>
          (1 - sy) *
            ((1 - sx) * vertices[ay * side + ax]![i]! + sx * vertices[ay * side + ax + 1]![i]!) +
          sy *
            ((1 - sx) * vertices[(ay + 1) * side + ax]![i]! +
              sx * vertices[(ay + 1) * side + ax + 1]![i]!),
      );
      const l = (L! + 0.3963377774 * A! + 0.2158037573 * B!) ** 3,
        m = (L! - 0.1055613458 * A! - 0.0638541728 * B!) ** 3,
        z = (L! - 0.0894841775 * A! - 1.291485548 * B!) ** 3;
      data.set(
        [
          toSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * z),
          toSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * z),
          toSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * z),
          255,
        ],
        (y * size + x) * 4,
      );
    }
  return data;
}
