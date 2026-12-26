// What a loss of the week looks like on the map: the shot, the explosion, what
// keeps burning and how much was lost. The scene says where and when
// (anim/hits.js), and the explosions themselves are in blast.js.
import { num, pct1 } from './format.js';
import { TINTS } from './sprites.js';
import { write, BODY } from './still.js';
import { topOf } from '../engine/arsenal.js';

const FULL = 2 * Math.PI;
const FLIGHT = 0.13; // part of the week a missile takes
const FAR = 0.24; // the same in the first strike, that comes from farther away
const TRAIL = 14; // puffs of smoke behind a missile
const RADIUS = { ground: 29, air: 23, sea: 28, works: 30 };
const FIGURE = { after: 0.03, long: 0.46, rise: 26 }; // of the week, and px
// The missiles of a campaign: how high they climb, the part of the week they take, the px between those that fly together and their colours.
const PLAIN = { climbs: 1, flight: null, apart: [0], smoke: '#e8e4dc', flame: 'rgba(255, 150, 50, 0.55)', core: '#fff3cf' };
const MISSILES = {
  cruise: { ...PLAIN, climbs: 0.35, flight: 0.2 },
  hyper: { ...PLAIN, climbs: 1.5, flight: 0.09, smoke: '#bfe6ff', flame: 'rgba(90, 190, 255, 0.75)', core: '#ffffff' },
  swarm: { ...PLAIN, climbs: 0.7, flight: 0.16, apart: [-9, -3, 4, 10], smoke: '#d9ccff', flame: 'rgba(170, 120, 255, 0.7)', core: '#f6efff' },
};
const LOST = { ground: ['soldado', 'soldados'], air: ['avión', 'aviones'], sea: ['buque', 'buques'] };
const AIMED = '#ff5a4a';

// Where a missile is at a part of its way: it climbs and falls on its target.
function arc(from, to, part, climbs = 1) {
  const far = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const lift = climbs * Math.min(90, 0.22 * far) * 4 * part * (1 - part);
  return [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part - lift];
}

// The shot on its way: a point of fire with its smoke; a torpedo leaves only bubbles.
function shot(c, from, to, part, torpedo, scale, look = PLAIN) {
  const spot = torpedo ? (t) => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t] : (t) => arc(from, to, t, look.climbs);
  c.save();
  c.fillStyle = torpedo ? '#d2ebff' : look.smoke;
  for (let i = TRAIL; i > 0; i--) {
    const t = part - (0.42 * i) / TRAIL;
    if (t < 0) continue;
    c.globalAlpha = (torpedo ? 0.5 : 0.62) * (1 - i / (TRAIL + 1));
    c.beginPath();
    c.arc(...spot(t), scale * (torpedo ? 1.2 : 1 + 0.14 * i), 0, FULL);
    c.fill();
  }
  if (!torpedo) {
    const [x, y] = spot(part);
    const [bx, by] = spot(Math.max(0, part - 0.02));
    const far = Math.hypot(x - bx, y - by) || 1;
    const [dx, dy] = [(x - bx) / far, (y - by) / far];
    c.globalAlpha = 1;
    c.lineCap = 'round';
    for (const [width, color, back] of [[4.6, look.flame, 8], [2.4, look.core, 5]]) {
      c.lineWidth = width * scale;
      c.strokeStyle = color;
      c.beginPath();
      c.moveTo(x - dx * back * scale, y - dy * back * scale);
      c.lineTo(x, y);
      c.stroke();
    }
  }
  c.restore();
}

/**
 * A loss at moment `t` (0 to 1) of the week: `at` and `from` are points of the
 * screen. When the map stands still, `t` is null and what is left of every loss shows.
 */
export function drawHit(c, blasts, { kind, start, sub, size, first, bomb, missile }, { at, from, t, scale = 1 }) {
  const age = t === null ? 1 : t - start;
  if (age < 0) {
    const look = MISSILES[missile] ?? PLAIN;
    const flight = Math.min(start, first ? FAR : look.flight ?? FLIGHT);
    if (!from || age <= -flight) return;
    // Those of a swarm fly side by side.
    const far = Math.hypot(at[0] - from[0], at[1] - from[1]) || 1;
    for (const away of look.apart) {
      const [dx, dy] = [(-(at[1] - from[1]) / far) * away * scale, ((at[0] - from[0]) / far) * away * scale];
      shot(c, [from[0] + dx, from[1] + dy], [at[0] + dx, at[1] + dy], 1 + age / flight, Boolean(sub), scale, look);
    }
    return;
  }
  const r = RADIUS[kind] * size * scale;
  blasts.draw(c, bomb === topOf('bombs') ? 'plasma' : kind === 'works' ? 'ground' : kind, ...at, r, age, start * 97 % 1 < 0.5);
  blasts.glow(c, ...at, r, age);
}

/**
 * How much was lost, going up from the explosion that says it. `taken` holds the
 * boxes of the figures already written; one that falls on them is left out.
 */
export function drawFigure(c, { kind, start, lost }, { at: [x, y], t, scale = 1 }, taken) {
  const part = (t - start - FIGURE.after) / FIGURE.long;
  const n = Math.round(lost);
  const text = kind === 'works' ? `−${pct1(lost)} de sus fábricas` : `−${num(n)} ${LOST[kind][n === 1 ? 0 : 1]}`;
  if (part <= 0 || part >= 1 || (n < 1 && kind !== 'works')) return;
  const top = y - RADIUS[kind] * scale * 1.5 - FIGURE.rise * (1 - (1 - part) ** 3);
  const half = 4.2 * text.length;
  const box = { x0: x - half, x1: x + half, y0: top - 15, y1: top + 5 };
  if (taken.some((b) => b.x0 < box.x1 && b.x1 > box.x0 && b.y0 < box.y1 && b.y1 > box.y0)) return;
  taken.push(box);
  c.save();
  c.globalAlpha = Math.min(1, part / 0.08, (1 - part) / 0.25);
  write(c, text, x, top, `600 15px ${BODY}`, '#ffe2a8');
  c.restore();
}

/** The rings that go out from a submarine that its own side sees, at moment `t`. */
export function drawSonar(c, x, y, side, t, scale = 1) {
  c.save();
  [c.strokeStyle] = TINTS[side];
  c.lineWidth = 1.5;
  for (const late of [0, 0.5]) {
    const part = (2 * t + late) % 1;
    c.globalAlpha = 0.6 * (1 - part);
    c.beginPath();
    c.arc(x, y, (18 + 22 * part) * scale, 0, FULL);
    c.stroke();
  }
  c.restore();
}

/** The rings of a sonar around a submarine of the enemy. */
export function drawContact(c, x, y, scale = 1) {
  c.save();
  c.strokeStyle = '#ff9a8c';
  c.lineWidth = 1.4;
  for (const [r, alpha] of [[16, 0.8], [26, 0.45], [38, 0.2]]) {
    c.globalAlpha = alpha;
    c.beginPath();
    c.arc(x, y, r * scale, 0, FULL);
    c.stroke();
  }
  c.restore();
}

/** Something that the missiles can be told to hit; `near` is the one that is pointed at. */
export function drawMark(c, x, y, what, near, scale = 1) {
  const r = (near ? 13 : what === 'works' ? 8 : 6) * scale;
  c.save();
  c.lineWidth = near ? 2.6 : 1.8;
  c.strokeStyle = near ? '#ffffff' : AIMED;
  c.fillStyle = near ? 'rgba(255, 90, 74, 0.75)' : 'rgba(255, 90, 74, 0.35)';
  c.beginPath();
  // The factories are squares: the game draws them where there is no data.
  if (what === 'works') c.rect(x - r, y - r, 2 * r, 2 * r);
  else c.arc(x, y, r, 0, FULL);
  c.fill();
  c.stroke();
  c.restore();
}

/** The place where the missiles of the coming week have been told to fall. */
export function drawAim(c, x, y, scale = 1) {
  const r = 15 * scale;
  c.save();
  for (const [width, color] of [[5, 'rgba(0, 0, 0, 0.55)'], [2.2, AIMED]]) {
    c.lineWidth = width;
    c.strokeStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, FULL);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      c.moveTo(x + 0.5 * r * dx, y + 0.5 * r * dy);
      c.lineTo(x + 1.5 * r * dx, y + 1.5 * r * dy);
    }
    c.stroke();
  }
  c.restore();
}
