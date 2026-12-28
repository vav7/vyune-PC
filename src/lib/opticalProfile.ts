// An analytic rounded-rectangle lens. No per-frame sampling or random noise.
// Distances are in CSS pixels; the displacement texture is only rebuilt on resize.
export type GlassKind = 'dock' | 'control' | 'reading' | 'thumb' | 'switch';
export const profiles = {
  dock: { radius: 999, bevel: 15, depth: 20, scale: 38 },
  control: { radius: 999, bevel: 10, depth: 15, scale: 30 },
  reading: { radius: 18, bevel: 10, depth: 13, scale: 26 },
  thumb: { radius: 999, bevel: 7, depth: 9, scale: 18 },
  switch: { radius: 999, bevel: 10, depth: 7, scale: 18 },
} as const;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function opticalPixel(
  x: number,
  y: number,
  w: number,
  h: number,
  kind: GlassKind,
  corner: number = profiles[kind].radius,
) {
  const p = profiles[kind];
  const r = Math.min(corner, w / 2, h / 2);
  const bevel = Math.min(p.bevel, r * 0.83);
  const px = x - w / 2,
    py = y - h / 2;
  const qx = Math.abs(px) - (w / 2 - r),
    qy = Math.abs(py) - (h / 2 - r);
  const ox = Math.max(0, qx),
    oy = Math.max(0, qy);
  const length = Math.hypot(ox, oy);
  const distance = r - (length + Math.min(Math.max(qx, qy), 0));
  if (distance >= bevel || distance < 0) return { r: 128, g: 128, shine: 0 };
  const nx = length > 0.001 ? (Math.sign(px) * ox) / length : qx > qy ? Math.sign(px) : 0;
  const ny = length > 0.001 ? (Math.sign(py) * oy) / length : qy >= qx ? Math.sign(py) : 0;
  const u = clamp(distance / Math.max(bevel, 1), 0, 1);
  // Smooth convex shoulder, with a flatter inner surface. Snell's law, n=1.48.
  const slope = 3.1 * (1 - u) ** 2.5 - (kind === 'switch' ? 0.78 * Math.sin(Math.PI * u) ** 2 : 0);
  const incidence = Math.atan(slope);
  const transmitted = Math.asin(Math.sin(incidence) / 1.48);
  const shift = clamp(p.depth * Math.tan(incidence - transmitted), -p.scale * 0.46, p.scale * 0.46);
  // Simulate a directional reflection on the curved boundary, with a second
  // gentler reflection on the opposite shoulder. No noise or pointer painting.
  const light = -0.62 * nx - 0.78 * ny;
  const fresnel = (1 - Math.cos(incidence)) ** 1.4;
  const reflection = Math.min(
    0.21,
    fresnel *
      (0.13 + Math.max(0, light) * 0.53 + Math.max(0, -light) * 0.24) *
      (kind === 'reading' ? 0.36 : 0.49),
  );
  // Sample towards the centre. The readable face stays geometrically neutral.
  return {
    r: clamp(Math.round(127.5 - ((nx * shift) / p.scale) * 255), 0, 255),
    g: clamp(Math.round(127.5 - ((ny * shift) / p.scale) * 255), 0, 255),
    shine: Math.round(reflection * 255),
  };
}

// Only the corner squares vary on both axes. The straight edges repeat
// the same pixel across a row, and the middle band repeats a whole row.
export function paintLens(
  map: Uint8ClampedArray,
  shine: Uint8ClampedArray,
  width: number,
  height: number,
  w: number,
  h: number,
  kind: GlassKind,
  corner: number,
) {
  const radius = Math.min(corner, w / 2, h / 2);
  const edgeX = Math.ceil((radius * width) / w);
  const edgeY = Math.ceil((radius * height) / h);
  const stride = width * 4;
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    if (y > edgeY && y < height - edgeY) {
      map.copyWithin(row, row - stride, row);
      shine.copyWithin(row, row - stride, row);
      continue;
    }
    const py = ((y + 0.5) * h) / height;
    let middle: ReturnType<typeof opticalPixel> | undefined;
    for (let x = 0; x < width; x++) {
      const flat = x >= edgeX && x < width - edgeX;
      const p =
        flat && middle ? middle : opticalPixel(((x + 0.5) * w) / width, py, w, h, kind, corner);
      if (x === edgeX) middle = p;
      const i = row + x * 4;
      map[i] = p.r;
      map[i + 1] = p.g;
      map[i + 2] = 128;
      map[i + 3] = 255;
      shine[i] = shine[i + 1] = shine[i + 2] = 255;
      shine[i + 3] = p.shine;
    }
  }
}
