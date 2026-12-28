// One shared cover surface travels between the two layouts. The player store
// owns playback throughout the transition, including interrupted gestures.
let running: ViewTransition | undefined;
let revision = 0;

export function movePlayer(open: boolean, commit: () => void) {
  const root = document.documentElement;
  const keyboard = document.activeElement?.matches(':focus-visible');
  const current = ++revision;
  running?.skipTransition();
  running = undefined;
  delete root.dataset.playerMotion;
  function measureDock() {
    const bounds = document.querySelector<HTMLElement>('.pc-dock')?.getBoundingClientRect();
    if (bounds)
      root.style.setProperty(
        '--dock-inset',
        [bounds.top, innerWidth - bounds.right, innerHeight - bounds.bottom, bounds.left]
          .map((n) => n + 'px')
          .join(' '),
      );
  }
  const source = document.querySelector(open ? '.pc-dock-cover' : '.pc-cover-button');
  if (
    !document.startViewTransition ||
    !source ||
    document.hidden ||
    root.hasAttribute('data-still') ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    commit();
    return;
  }
  if (open) measureDock();
  root.dataset.playerMotion = open ? 'expand' : 'collapse';
  const transition = document.startViewTransition(() => {
    if (revision !== current) return;
    commit();
    if (!open) measureDock();
    const target = document.querySelector<HTMLElement>(
      open ? '.pc-grabber' : '.pc-dock-credit > button',
    );
    if (keyboard) target?.focus({ preventScroll: true });
  });
  running = transition;
  void transition.ready.catch(() => {});
  const clear = () => {
    if (running !== transition) return;
    running = undefined;
    delete root.dataset.playerMotion;
  };
  void transition.finished.then(clear, clear);
}

// Only capture the cover and grabber. Lock the axis once the pointer leaves
// the tap area so a diagonal lift cannot skip a track on release.
export function playerPull(
  expanding: boolean,
  finish: () => void,
  skip?: (forward: boolean) => void,
) {
  let x = 0,
    y = 0,
    time = 0;
  let pointer: number | undefined;
  let surface: HTMLElement | null = null;
  let axis: 'horizontal' | 'vertical' | undefined;
  const distance = (e: PointerEvent) => (e.clientY - y) * (expanding ? -1 : 1);
  function end(e: PointerEvent) {
    if (pointer !== e.pointerId) return;
    pointer = undefined;
    const dx = e.clientX - x,
      dy = distance(e);
    const release =
      e.type === 'pointerup' &&
      axis === 'vertical' &&
      (dy > 72 || (dy > 24 && dy / Math.max(1, performance.now() - time) > 0.55));
    if (surface) {
      const from = surface.style.translate;
      surface.style.removeProperty('translate');
      if (from && !release)
        surface.animate([{ translate: from }, { translate: expanding ? '-50% 0' : '0 0' }], {
          duration: 260,
          easing: 'cubic-bezier(.2,.85,.25,1)',
        });
      surface = null;
    }
    if (release) finish();
    if (e.type === 'pointerup' && axis === 'horizontal' && Math.abs(dx) >= 72) skip?.(dx < 0);
  }
  return {
    onPointerDown(e: PointerEvent & { currentTarget: HTMLButtonElement }) {
      if (!e.isPrimary || e.button !== 0 || pointer !== undefined) return;
      axis = undefined;
      x = e.clientX;
      y = e.clientY;
      time = performance.now();
      pointer = e.pointerId;
      e.currentTarget.setPointerCapture(pointer);
      surface = e.currentTarget.closest<HTMLElement>(expanding ? '.pc-dock' : '.pc-stage');
    },
    onPointerMove(e: PointerEvent) {
      if (pointer !== e.pointerId || !surface) return;
      const dx = e.clientX - x,
        dy = distance(e);
      if (!axis && Math.hypot(dx, dy) < 7) return;
      axis ??= Math.abs(dx) > Math.abs(dy) * 1.5 ? 'horizontal' : 'vertical';
      if (
        document.documentElement.hasAttribute('data-still') ||
        matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        return;
      if (axis === 'horizontal') {
        if (skip) surface.style.translate = 'calc(-50% + ' + 36 * Math.tanh(dx / 100) + 'px) 0';
        return;
      }
      const pull = 72 * (Math.sqrt(1 + Math.max(0, dy) / 72) - 1);
      surface.style.translate = expanding ? '-50% -' + pull + 'px' : '0 ' + pull + 'px';
    },
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end,
    onClick(e: MouseEvent) {
      if (!axis || !e.detail) finish();
      axis = undefined;
    },
  };
}
