// The play/pause button: runs the war a week at a time while the map moves.
const WEEK_MS = 2400;
const sign = (d) => `<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="${d}"/></svg>`;
const PLAY = sign('M2 1l9 5-9 5z');
const PAUSE = sign('M2 1h3v10H2zM7 1h3v10H7z');

/**
 * week() plays one week and says whether the war goes on; frame(t) draws the
 * moment t (0 to 1) of the week. With reduced motion only the weeks go by.
 */
export function createPlayer(button, { week, frame }) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let running = false;
  let t = 0;
  let last = 0;
  let loop = 0;
  let clock = 0;
  let resting = 'Reproducir';

  function paint() {
    button.innerHTML = running ? `${PAUSE}Pausa` : `${PLAY}${resting}`;
    button.setAttribute('aria-label', running ? 'Pausar la guerra' : 'Reproducir la guerra semana a semana');
  }
  function pause() {
    running = false;
    cancelAnimationFrame(loop);
    clearInterval(clock);
    paint();
  }
  function tick(now) {
    if (!running) return;
    // A tab that was hidden goes on from where it was, without skipping weeks.
    t += Math.min(0.25, Math.max(0, now - last) / WEEK_MS);
    last = now;
    if (t >= 1) {
      t = 0;
      if (!week()) {
        pause();
        return;
      }
    }
    frame(t);
    loop = requestAnimationFrame(tick);
  }
  button.addEventListener('click', () => {
    if (running) {
      pause();
      return;
    }
    running = true;
    paint();
    if (reduced.matches) {
      clock = setInterval(() => {
        if (!week()) pause();
      }, WEEK_MS);
      return;
    }
    last = performance.now();
    loop = requestAnimationFrame(tick);
  });
  paint();

  return {
    /** Stop, back to the start of the week. */
    stop() {
      t = 0;
      pause();
    },
    /** Whether there is something to play, and what the button says at rest. */
    offer({ playable, label }) {
      button.disabled = !playable;
      resting = label;
      paint();
    },
  };
}
