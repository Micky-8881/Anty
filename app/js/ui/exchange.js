// The nuclear attack with which a war ends, over the globe: it plays by itself
// before the card of the ending, with a caption that says who launches and which
// countries are reached.
import { flightAt } from '../anim/exchange.js';
import { TINTS } from './sprites.js';
import { escapeHtml, list } from './format.js';

const FULL = 2 * Math.PI;
const LONG = 15000; // ms
const STEPS = 30; // points of the line of a flight
const BLAST = 0.3; // part of the time that an explosion lasts
const RADIUS = 11; // px
const QUIET = 0.02; // part of the time between two explosions that are heard
const TITLES = ['Primer ataque nuclear', 'Respuesta nuclear'];

const lines = new WeakMap(); // flight → the points of its line
const lineOf = (flight) => {
  if (!lines.has(flight)) lines.set(flight, Array.from({ length: STEPS + 1 }, (_, i) => flightAt(flight, i / STEPS)));
  return lines.get(flight);
};

/** Draws the attack at moment `t` (0 to 1); at 1, the lines of the flights and what burns stay. */
export function drawExchange(c, camera, { flights }, t, { blasts, scale = 1 }) {
  const spot = ({ at, high }) => camera.above(at, high);
  c.save();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (const flight of flights) {
    const part = Math.min(1, (t - flight.start) / (flight.end - flight.start));
    if (part <= 0) continue;
    const [pale, strong] = TINTS[flight.side];
    const way = [...lineOf(flight).slice(0, Math.floor(part * STEPS) + 1), flightAt(flight, part)].map(spot);
    c.beginPath();
    way.forEach((at, i) => { if (at) c[i && way[i - 1] ? 'lineTo' : 'moveTo'](...at); });
    const flying = part < 1;
    c.globalAlpha = flying ? 0.28 : 0.1;
    c.strokeStyle = strong;
    c.lineWidth = 5 * scale;
    c.stroke();
    c.globalAlpha = flying ? 0.95 : 0.42;
    c.strokeStyle = pale;
    c.lineWidth = 1.3 * scale;
    c.stroke();
    const head = way.at(-1);
    if (!flying || !head) continue;
    c.globalAlpha = 0.45;
    c.fillStyle = strong;
    c.beginPath();
    c.arc(...head, 5.5 * scale, 0, FULL);
    c.fill();
    c.globalAlpha = 1;
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(...head, 2.4 * scale, 0, FULL);
    c.fill();
  }
  c.restore();
  for (const { at, end } of flights) {
    const place = t >= end && camera.above(at, 0);
    if (!place) continue;
    const age = Math.min(1, (t - end) / BLAST);
    blasts.draw(c, 'ground', ...place, RADIUS * scale, age, end * 97 % 1 < 0.5);
    blasts.glow(c, ...place, 2.4 * RADIUS * scale, age / 2);
  }
}

/** globe.launch(t) draws a moment of it; `room` is called when the caption comes, and `done` once it is over. */
export function createExchange(root, { byId, globe, sound, room, done }) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let plan = null; // the one under way
  let [t, last, loop, stage, heard] = [0, 0, 0, -1, 0];
  const flag = (id) => `<span aria-hidden="true">${byId[id].flag}</span> ${escapeHtml(byId[id].name)}`;

  function caption(i) {
    if (stage === i) return;
    stage = i;
    const { by, to } = plan.waves[i];
    root.innerHTML = `<p role="status"><strong>${TITLES[i]}</strong><span>${flag(by)} alcanza a ${list(to.map(flag))}.</span>
        <small>Los puntos salen al azar dentro de cada país: no son objetivos reales.</small></p>
      <button type="button">Saltar</button>`;
  }
  function stop() {
    cancelAnimationFrame(loop);
    plan = null;
    root.hidden = true;
  }
  function finish() {
    stop();
    globe.launch(1);
    room();
    done();
  }
  function tick(now) {
    // A tab that was hidden goes on from where it was.
    t += Math.min(250, Math.max(0, now - last)) / LONG;
    last = now;
    if (t >= 1) {
      finish();
      return;
    }
    const answers = plan.flights.filter((f) => f.by === plan.waves[1]?.by);
    caption(answers.some((f) => f.start <= t) ? 1 : 0);
    if (plan.flights.some(({ end }) => end > heard && end <= t) && t - heard > QUIET) {
      sound.hit('ground');
      heard = t;
    }
    globe.launch(t);
    loop = requestAnimationFrame(tick);
  }
  root.addEventListener('click', ({ target }) => { if (target.closest('button')) finish(); });

  return {
    /** Play an attack of exchange(); false, and nothing happens, if there is none or the player wants no motion. */
    play(next) {
      if (!next || reduced.matches) return false;
      stop();
      plan = next;
      [t, stage, heard] = [0, -1, 0];
      caption(0);
      root.hidden = false;
      globe.launch(0);
      room();
      globe.look(plan.places);
      last = performance.now();
      loop = requestAnimationFrame(tick);
      return true;
    },
    /** Put it away unless it is the attack of the war on the map. */
    keep(next) {
      if (plan && plan !== next) stop();
    },
    busy: () => plan !== null,
  };
}
