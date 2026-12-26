export function paletteOf(data: Uint8ClampedArray) {
  const bins = Array.from({ length: 24 }, (_, i) => ({ h: i * 15, weight: 0 }));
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
  }
  const chosen: typeof bins = [];
  for (const bin of bins.sort((a, b) => b.weight - a.weight)) {
    if (bin.weight < 0.045 || chosen.length === 2) break;
    if (chosen.every((other) => Math.abs(other.h - bin.h) >= 75 && Math.abs(other.h - bin.h) <= 285))
      chosen.push(bin);
  }
  // Monochrome and unreadable covers share a dusk palette.
  const first = chosen[0]?.h ?? 282;
  const accent = chosen[1]?.h;
  // Warm covers need a cooler shadow to keep dark blends from turning brown.
  const second =
    first < 95 && (accent === undefined || accent < 145)
      ? (first + 270) % 360
      : (accent ?? (chosen.length ? (first + 82) % 360 : 342));
  const tone = (h: number, light: number, chroma: number) =>
    'oklch(' + light + ' ' + chroma + ' ' + h + ')';
  return [
    tone(first, 0.67, 0.21),
    tone(second, 0.61, 0.215),
    tone(first, 0.4, 0.14),
    tone(second, 0.23, 0.08),
  ];
}
