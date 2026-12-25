// Moves the war on the map: a week when you give your orders, or one after the
// other with ▶.
const WEEK_MS = 2400;
const sign = (d) => `<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="${d}"/></svg>`;
const PLAY = sign('M2 1l9 5-9 5z');
const PAUSE = sign('M2 1h3v10H2zM7 1h3v10H7z');

/**
 * week() plays one more week, puts it on the map and says whether the war goes
 * on; frame(t) draws its moment t (0 to 1) and rest() how it ends. With reduced
 * motion the weeks go by without moving anything.
 */
export function createPlayer(button, { week, frame, rest }) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let looping = false;
  let going = true; // the war goes on after the week on the map
  let t = 1;
  let last = 0;
  let loop = 0;
  let clock = 0;
  let label = 'Reproducir';

  function paint() {
    button.innerHTML = looping ? `${PAUSE}Pausa` : `${PLAY}${label}`;
    button.setAttribute('aria-label', looping ? 'Pausar la guerra' : 'Reproducir la guerra semana a semana');
  }
  function halt() {
    cancelAnimationFrame(loop);
    clearTimeout(clock);
    loop = 0;
  }
  function finish() {
    t = 1;
    loop = 0;
    rest();
    if (looping && going) next();
    else if (looping) {
      looping = false;
      paint();
    }
  }
  function tick(now) {
    // A tab that was hidden goes on from where it was, without skipping weeks.
    t += Math.min(0.25, Math.max(0, now - last) / WEEK_MS);
    last = now;
    if (t >= 1) {
      finish();
      return;
    }
    frame(t);
    loop = requestAnimationFrame(tick);
  }
  // Moves the week on the map, from the moment it was left at.
  function move() {
    halt();
    last = performance.now();
    frame(t);
    loop = requestAnimationFrame(tick);
  }
  function next() {
    halt();
    t = reduced.matches ? 1 : 0;
    going = week();
    if (t < 1) {
      move();
      return;
    }
    rest();
    if (looping) clock = setTimeout(finish, WEEK_MS);
  }

  button.addEventListener('click', () => {
    looping = !looping;
    paint();
    if (!looping) halt();
    else if (t < 1) move();
    else next();
  });
  paint();

  return {
    /** Play one week. */
    once() {
      looping = false;
      paint();
      next();
    },
    /** Move a week that is already played: draw() puts it on the map. */
    show(draw) {
      halt();
      going = true;
      t = reduced.matches ? 1 : 0;
      draw();
      if (t < 1) move();
    },
    /** Stop where the week ends; the map is not drawn. */
    stop() {
      looping = false;
      halt();
      t = 1;
      paint();
    },
    /** Whether a week is under way on the map. */
    busy: () => t < 1,
    /** Whether there is something to play, and what the button says at rest. */
    offer(next) {
      button.disabled = !next.playable;
      ({ label } = next);
      paint();
    },
  };
}
