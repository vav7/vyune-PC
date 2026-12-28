import { onCleanup, onMount, type Accessor } from 'solid-js';
import { opticalPixel, profiles, type GlassKind } from './opticalProfile';

declare module 'solid-js' {
  namespace JSX {
    interface Directives {
      opticalGlass: GlassKind;
    }
  }
}

const NS = 'http://www.w3.org/2000/svg';
const make = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
) => {
  const el = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  return el;
};
let serial = 0;
let defs: SVGDefsElement | undefined;
let host: SVGSVGElement | undefined;
let users = 0;
function getDefs() {
  if (!defs) {
    host = make('svg', { width: 0, height: 0, 'aria-hidden': 'true', focusable: 'false' });
    host.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;overflow:hidden';
    defs = make('defs');
    host.append(defs);
    document.body.append(host);
  }
  return defs;
}
const cache = new Map<string, { map: string; shine: string }>();
function texture(w: number, h: number, kind: GlassKind, corner: number) {
  const key = `${kind}:${w}:${h}:${corner}`;
  const old = cache.get(key);
  if (old) {
    cache.delete(key);
    cache.set(key, old);
    return old;
  }
  const canvas = document.createElement('canvas');
  const ratio = Math.min(1, 960 / w, 480 / h);
  canvas.width = Math.max(1, Math.ceil(w * ratio));
  canvas.height = Math.max(1, Math.ceil(h * ratio));
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const map = ctx.createImageData(canvas.width, canvas.height);
  const shine = ctx.createImageData(canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y++)
    for (let x = 0; x < canvas.width; x++) {
      const p = opticalPixel(
        ((x + 0.5) * w) / canvas.width,
        ((y + 0.5) * h) / canvas.height,
        w,
        h,
        kind,
        corner,
      );
      const i = (y * canvas.width + x) * 4;
      map.data[i] = p.r;
      map.data[i + 1] = p.g;
      map.data[i + 2] = 128;
      map.data[i + 3] = 255;
      shine.data[i] = shine.data[i + 1] = shine.data[i + 2] = 255;
      shine.data[i + 3] = p.shine;
    }
  ctx.putImageData(map, 0, 0);
  const mapUrl = canvas.toDataURL('image/png');
  ctx.putImageData(shine, 0, 0);
  const result = { map: mapUrl, shine: canvas.toDataURL('image/png') };
  cache.set(key, result);
  while (cache.size > 24) cache.delete(cache.keys().next().value!);
  return result;
}

/** Solid directive: apply to the material itself, never to the foreground text. */
export function opticalGlass(el: HTMLElement, value: Accessor<GlassKind>) {
  onMount(() => {
    const kind = value(),
      p = profiles[kind];
    el.dataset.optical = kind;
    el.style.setProperty('--optical-filter', 'brightness(1)');
    el.style.setProperty('--optical-shine', 'none');
    if (
      !CSS.supports('backdrop-filter', 'url(#test)') ||
      !('SVGFEDisplacementMapElement' in window)
    ) {
      onCleanup(() => {
        delete el.dataset.optical;
        el.style.removeProperty('--optical-filter');
        el.style.removeProperty('--optical-shine');
      });
      return;
    }
    const id = 'vy-optic-' + ++serial;
    const filter = make('filter', {
      id,
      x: '0%',
      y: '0%',
      width: '100%',
      height: '100%',
      'color-interpolation-filters': 'sRGB',
    });
    const lens = make('feImage', {
      width: '100%',
      height: '100%',
      preserveAspectRatio: 'none',
      result: 'lens',
    });
    // Chromium crops multi-pass SVG backdrop graphs at their intermediate region.
    // Keep the live glass lens to a single displacement pass; preblur in CSS.
    filter.append(
      lens,
      make('feDisplacementMap', {
        in: 'SourceGraphic',
        in2: 'lens',
        scale: p.scale,
        xChannelSelector: 'R',
        yChannelSelector: 'G',
      }),
    );
    getDefs().append(filter);
    users++;
    let timer = 0,
      last = '';
    const refresh = () => {
      const w = el.offsetWidth,
        h = el.offsetHeight;
      if (!w || !h || document.documentElement.hasAttribute('data-opaque')) return;
      const corner = Math.min(
        w / 2,
        h / 2,
        parseFloat(getComputedStyle(el).borderTopLeftRadius) || p.radius,
      );
      const key = w + ':' + h + ':' + corner;
      if (key === last) return;
      const tex = texture(w, h, kind, corner);
      if (!tex) return;
      lens.setAttribute('href', tex.map);
      el.style.setProperty('--optical-shine', 'url("' + tex.shine + '")');
      el.style.setProperty('--optical-filter', `url(#${id})`);
      el.dataset.optical = kind;
      last = key;
    };
    const queue = () => {
      clearTimeout(timer);
      timer = window.setTimeout(refresh, 100);
    };
    const ro = new ResizeObserver(queue);
    ro.observe(el);
    refresh();
    // Restore after transparency is re-enabled, even if geometry has not resized.
    const mo = new MutationObserver(queue);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-opaque'] });
    onCleanup(() => {
      clearTimeout(timer);
      ro.disconnect();
      mo.disconnect();
      filter.remove();
      users--;
      if (!users) {
        host?.remove();
        host = undefined;
        defs = undefined;
      }
      el.style.removeProperty('--optical-filter');
      el.style.removeProperty('--optical-shine');
      delete el.dataset.optical;
    });
  });
}
