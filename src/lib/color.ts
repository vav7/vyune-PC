const colorCache = new Map<string, [number, number, number]>();

/**
 * Tiny offscreen canvas sampler to tint the ambient glow from active artwork.
 * Falls back cleanly to Vyune's signature crimson (#c11b2e) if CORS blocks pixels.
 */
export function extractDominantColor(url: string | null | undefined): Promise<[number, number, number]> {
  const fallback: [number, number, number] = [193, 27, 46];
  if (!url) return Promise.resolve(fallback);
  const cached = colorCache.get(url);
  if (cached) return Promise.resolve(cached);

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 12;
        c.height = 12;
        const ctx = c.getContext('2d');
        if (!ctx) return resolve(fallback);
        ctx.drawImage(img, 0, 0, 12, 12);
        const data = ctx.getImageData(0, 0, 12, 12).data;
        let r = 0, g = 0, b = 0, count = 0;
        for (let i = 0; i < data.length; i += 4) {
          const pr = data[i], pg = data[i + 1], pb = data[i + 2];
          const max = Math.max(pr, pg, pb);
          const min = Math.min(pr, pg, pb);
          // Skip near-black / near-white / flat grey pixels for richer tint
          if (max < 42 || (max > 235 && min > 215)) continue;
          const weight = 1 + (max - min) / 128;
          r += pr * weight;
          g += pg * weight;
          b += pb * weight;
          count += weight;
        }
        if (count === 0) return resolve(fallback);
        const rgb: [number, number, number] = [
          Math.min(235, Math.round(r / count)),
          Math.min(235, Math.round(g / count)),
          Math.min(235, Math.round(b / count)),
        ];
        colorCache.set(url, rgb);
        resolve(rgb);
      } catch {
        resolve(fallback);
      }
    };
    img.onerror = () => resolve(fallback);
    img.src = url;
  });
}
