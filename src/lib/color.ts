import { createResource, type Accessor } from 'solid-js';
import { FIELD_SIZE, paletteOf, spatialField, rasterizeField } from './mesh';
export const dusk = {
  palette: paletteOf(new Uint8ClampedArray()),
  pixels: spatialField(new Uint8ClampedArray()),
  texture: '',
  source: null as string | null,
};
type ArtworkField = typeof dusk;
const cache = new Map<string, ArtworkField>();
const pending = new Map<string, Promise<ArtworkField>>();
async function measure(url: string): Promise<ArtworkField> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  // Only use the artwork URL already returned by the catalog. No extra provider requests.
  img.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Artwork timeout')), 5000);
      img.decode().then(
        () => {
          clearTimeout(timeout);
          resolve();
        },
        (e) => {
          clearTimeout(timeout);
          reject(e);
        },
      );
    });
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = FIELD_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dusk;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, FIELD_SIZE, FIELD_SIZE);
    const data = ctx.getImageData(0, 0, FIELD_SIZE, FIELD_SIZE).data;
    // Spotlight tiles need just the palette. Defer rasterization until a scene uses this cover.
    let pixels: Float32Array | undefined;
    let texture = '';
    return {
      palette: paletteOf(data),
      source: url,
      get pixels() {
        return (pixels ??= spatialField(data));
      },
      get texture() {
        if (!texture) {
          const size = 512;
          canvas.width = canvas.height = size;
          ctx.putImageData(
            new ImageData(rasterizeField((pixels ??= spatialField(data)), size), size, size),
            0,
            0,
          );
          texture = canvas.toDataURL('image/png');
        }
        return texture;
      },
    };
  } catch {
    return dusk;
  }
}
export function artworkField(url: string): Promise<ArtworkField> {
  const hit = cache.get(url);
  if (hit) {
    cache.delete(url);
    cache.set(url, hit);
    return Promise.resolve(hit);
  }
  const old = pending.get(url);
  if (old) return old;
  const task = measure(url)
    .then((field) => {
      if (field.source) cache.set(url, field);
      while (cache.size > 24) cache.delete(cache.keys().next().value!);
      return field;
    })
    .finally(() => pending.delete(url));
  pending.set(url, task);
  return task;
}
export function useArtworkField(src: Accessor<string | null | undefined>) {
  const [value] = createResource(() => src() || false, artworkField);
  return value;
}
