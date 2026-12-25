// Fingers, mouse and keys on the map. One finger turns the globe sideways and
// leaves vertical swipes to the page; two fingers zoom and move it.
const WHEEL = 0.0016; // zoom for each unit of the wheel
const TAP = 8; // px a finger may move in a tap

/**
 * turn(dx, dy), zoom(factor, at), tap(at, touch), hover(at) and rest(), called
 * once the globe has been let go; `at` are points of the element.
 */
export function listen(element, { turn, zoom, tap, hover, leave, rest }) {
  const down = new Map(); // pointer → where it is
  let travelled = 0;
  let resting = 0;
  const point = (event) => {
    const box = element.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };
  const soon = (ms) => {
    clearTimeout(resting);
    resting = setTimeout(rest, ms);
  };
  // The middle of two fingers and how far apart they are.
  const pinch = () => {
    const [[x0, y0], [x1, y1]] = [...down.values()];
    return { middle: [(x0 + x1) / 2, (y0 + y1) / 2], apart: Math.max(10, Math.hypot(x1 - x0, y1 - y0)) };
  };

  element.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    if (!down.size) travelled = 0;
    down.set(event.pointerId, point(event));
    if (event.pointerType === 'mouse') element.setPointerCapture(event.pointerId);
  });
  element.addEventListener('pointermove', (event) => {
    const at = point(event);
    const last = down.get(event.pointerId);
    if (!last) {
      if (event.pointerType === 'mouse') hover(at);
      return;
    }
    const [dx, dy] = [at[0] - last[0], at[1] - last[1]];
    travelled += Math.hypot(dx, dy);
    if (down.size === 2) {
      const before = pinch();
      down.set(event.pointerId, at);
      const after = pinch();
      turn(after.middle[0] - before.middle[0], after.middle[1] - before.middle[1]);
      zoom(after.apart / before.apart, after.middle);
      return;
    }
    down.set(event.pointerId, at);
    if (event.pointerType === 'touch') turn(dx, 0);
    else turn(dx, dy);
  });
  for (const type of ['pointerup', 'pointercancel']) {
    element.addEventListener(type, (event) => {
      if (!down.delete(event.pointerId)) return;
      if (type === 'pointerup' && !down.size && travelled < TAP) tap(point(event), event.pointerType === 'touch');
      if (!down.size) soon(0);
    });
  }
  element.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') leave();
  });
  // With two fingers the page must not scroll or zoom at the same time.
  const hold = (event) => {
    if (event.touches.length > 1 && event.cancelable) event.preventDefault();
  };
  element.addEventListener('touchstart', hold, { passive: false });
  element.addEventListener('touchmove', hold, { passive: false });
  element.addEventListener('gesturestart', (event) => event.preventDefault());
  element.addEventListener('dblclick', (event) => {
    zoom(2, point(event));
    soon(120);
  });
  element.addEventListener('wheel', (event) => {
    // Once it can go no further, the wheel goes back to the page.
    const lines = event.deltaMode === 1 ? 33 : 1;
    const pushed = Math.max(-240, Math.min(240, event.deltaY * lines)) * (event.ctrlKey ? 5 : 1);
    if (zoom(Math.exp(-WHEEL * pushed), point(event)) || event.ctrlKey) event.preventDefault();
    soon(160);
  }, { passive: false });
  element.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[event.key];
    if (step) turn(...step);
    else if (event.key === '+' || event.key === '-') zoom(event.key === '+' ? 1.4 : 1 / 1.4);
    else return;
    event.preventDefault();
    soon(160);
  });
}
