import { createResource, type Accessor } from 'solid-js';
import { meshPixels, paletteOf, radianceOf } from './mesh';
export interface ArtworkField {
  palette: string[];
  mesh: string[];
  texture: string;
  fallback?: boolean;
}
export const neutralPalette = ['oklch(.66 0 0)', 'oklch(.42 0 0)', 'oklch(.30 0 0)', 'oklch(.17 0 0)'];
const cache = new Map<string, ArtworkField>();
const pending = new Map<string, Promise<ArtworkField>>();
function texture(mesh: string[]) {
  const canvas = document.createElement('canvas');
  const size = 256;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const image = ctx.createImageData(size, size);
  image.data.set(meshPixels(mesh, size));
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}
function neutral(): ArtworkField {
  const mesh = [
    'oklch(.42 0 0)',
    'oklch(.38 0 0)',
    'oklch(.25 0 0)',
    'oklch(.33 0 0)',
    'oklch(.28 0 0)',
    'oklch(.22 0 0)',
    'oklch(.20 0 0)',
    'oklch(.31 0 0)',
    'oklch(.18 0 0)',
  ];
  return { palette: neutralPalette, mesh, texture: texture(mesh), fallback: true };
}
async function measure(url: string): Promise<ArtworkField> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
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
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (!ctx) return neutral();
    ctx.drawImage(img, 0, 0, 32, 32);
    const data = ctx.getImageData(0, 0, 32, 32).data,
      palette = paletteOf(data),
      mesh = radianceOf(data, 32, 32);
    return { palette, mesh, texture: texture(mesh) };
  } catch {
    return neutral();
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
      cache.set(url, field);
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
