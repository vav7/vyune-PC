import { createUniqueId, onCleanup, onMount } from 'solid-js';

// Project each pixel onto the nearest rounded edge. Encode the inward ray
// offset in red and green. A neutral center leaves the type area undisturbed.
function lensMap(width: number, height: number, radius: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const image = ctx.createImageData(width, height);
  const bevel = radius * 0.43;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x + 0.5 - Math.max(radius, Math.min(width - radius, x + 0.5));
      const dy = y + 0.5 - Math.max(radius, Math.min(height - radius, y + 0.5));
      const distance = Math.hypot(dx, dy);
      const edge = Math.max(0, Math.min(1, (distance - radius + bevel) / bevel));
      // Snell's law for a circular bevel and glass with refractive index 1.5.
      const normal = Math.asin(edge);
      const offset = Math.tan(normal - Math.asin(edge / 1.5)) * edge;
      const scale = (108 * offset) / Math.max(distance, 1);
      const i = 4 * (y * width + x);
      image.data[i] = 127.5 - dx * scale;
      image.data[i + 1] = 127.5 - dy * scale;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

export function GlassLens(props: { capsule?: boolean }) {
  let svg!: SVGSVGElement;
  const id = 'glass-lens-' + createUniqueId();
  let map!: SVGFEImageElement;
  onMount(() => {
    if (!CSS.supports('backdrop-filter', 'url(#lens)') || !('SVGFEDisplacementMapElement' in window))
      return;
    const surface = svg.parentElement;
    if (!surface) return;
    let timer = 0,
      previousSize = '';
    const refresh = () => {
      const width = surface.offsetWidth,
        height = surface.offsetHeight;
      if (!height || !width) return;
      const size = width + 'x' + height;
      if (size === previousSize) return;
      previousSize = size;
      const corner = parseFloat(getComputedStyle(surface).borderTopLeftRadius);
      const radius = Math.min(width / 2, height / 2, corner || 18);
      const url = lensMap(width, height, radius);
      if (!url) return;
      map.setAttribute('href', url);
      surface.style.setProperty('--refraction', 'url(#' + id + ')');
    };
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(refresh, 90);
    });
    observer.observe(surface);
    refresh();
    const shine = (e: PointerEvent) => {
      const rect = surface.getBoundingClientRect();
      surface.style.setProperty('--shine-x', e.clientX - rect.left + 'px');
    };
    if (props.capsule) surface.addEventListener('pointermove', shine, { passive: true });
    onCleanup(() => {
      observer.disconnect();
      clearTimeout(timer);
      surface.removeEventListener('pointermove', shine);
    });
  });
  return (
    <svg ref={svg} aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
      <defs>
        <filter id={id} x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
          <feImage ref={map} width="100%" height="100%" preserveAspectRatio="none" result="lens" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="lens"
            scale={props.capsule ? 24 : 12}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}
