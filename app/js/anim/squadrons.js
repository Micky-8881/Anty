// Types of aircraft and ships: what each country has, and which icon of its
// forces is which. Pure.
import { dist, between, shifted } from './paths.js';

export const FIGHTERS = new Set(['stealth', 'sixth', 'seventh', 'eighth', 'heavy', 'light', 'delta']);
const SUPPORT = ['radar', 'tanker', 'drone'];
const REAR = new Set(['bomber', 'wing']); // they fly from the base furthest from the front
const RAD = Math.PI / 180;

/** The aircraft of a country, { type: how many }: those that fight and those that help. Without a breakdown, fighters. */
export function aircraftOf(id, data) {
  const kinds = Object.entries(data.air?.[id]?.kinds ?? { light: 1 });
  const pick = (help) => Object.fromEntries(kinds.filter(([kind]) => SUPPORT.includes(kind) === help));
  return { combat: pick(false), support: pick(true) };
}

/** The ships of a country by class; `sub` are the submarines that fight. */
export function shipsOf(country) {
  const n = (...keys) => keys.reduce((sum, key) => sum + (country[key] ?? 0), 0);
  return { destroyer: n('cruisers', 'destroyers'), frigate: n('frigates', 'corvettes'), amphib: n('amphib'),
    sub: n('subsConv', 'subsNuclear') - n('subsBallistic') };
}

/**
 * `n` icons dealt among { type: amount } in proportion, mixed, as a list of
 * types. The types left without any get one more, up to `spare` of them.
 */
export function deal(amounts, n, spare = 0) {
  const total = Object.values(amounts).reduce((sum, x) => sum + x, 0);
  if (!(total > 0) || !n) return [];
  const parts = Object.entries(amounts).filter(([, x]) => x > 0)
    .map(([type, x]) => ({ type, x, exact: (x / total) * n, icons: Math.floor((x / total) * n) }));
  const missing = n - parts.reduce((sum, p) => sum + p.icons, 0);
  for (const part of [...parts].sort((a, b) => (b.exact % 1) - (a.exact % 1)).slice(0, missing)) part.icons++;
  for (const part of parts.filter((p) => !p.icons).sort((a, b) => b.x - a.x).slice(0, spare)) part.icons = 1;
  return parts.flatMap(({ type, icons }) => Array.from({ length: icons }, (_, i) => ({ type, turn: (i + 0.5) / icons })))
    .sort((a, b) => a.turn - b.turn).map(({ type }) => type);
}

/**
 * The flights of a group of aircraft, in pairs of the same type. `shapes` is
 * what deal() gave; the first `afloat` fighters take off from `deck`; target(n)
 * gives a place to go to, and `turn` when each pair leaves.
 */
export function flights({ shapes, bases, deck, afloat, target, turn, gap }) {
  const out = [];
  const leaders = new Map(); // type → a flight without its wingman
  let onDeck = 0;
  for (const shape of shapes) {
    const leader = leaders.get(shape);
    if (leader) {
      leaders.delete(shape);
      const [east, north] = [leader.to[0] - leader.from[0], leader.to[1] - leader.from[1]];
      const size = Math.hypot(east, north) || 1;
      const apart = (REAR.has(shape) ? 0.9 : 0.6) * gap;
      out.push({ ...leader, off: [(north / size) * apart, (-east / size) * apart], lag: 0.02 });
      continue;
    }
    const naval = deck && onDeck < afloat && FIGHTERS.has(shape);
    if (!naval && !bases.length) continue;
    if (naval) onDeck += 2;
    const base = naval ? null : REAR.has(shape) ? bases.at(-1) : bases[out.length % bases.length];
    const from = base ? [base.lng, base.lat] : deck;
    const flight = { shape, base, from, to: target(from), offset: turn(), off: [0, 0], lag: 0 };
    leaders.set(shape, flight);
    out.push(flight);
  }
  return out;
}

const WAITS = { tanker: 0.2, radar: 0.4, drone: 0.95 }; // how far from the base to the front each one waits

/**
 * The aircraft that wait in the air instead of attacking: { shape, at, wide }
 * with `wide` in km. Radar aircraft and tankers stay closer to their base,
 * `origin`, than to any of the bases of the enemy, `rivals`.
 */
export function patrolsOf(support, origin, front, gap, rivals = []) {
  const goal = front.reduce((best, spot) => (dist(spot, origin) < dist(best, origin) ? spot : best));
  const [east, north] = [(goal[0] - origin[0]) * Math.cos(goal[1] * RAD), goal[1] - origin[1]];
  const size = Math.hypot(east, north) || 1;
  return Object.keys(WAITS).filter((shape) => support[shape] > 0).map((shape, i) => {
    // Side by side, not in a line.
    const aside = (i - 1) * 1.4 * gap;
    const spot = (far) => shifted(between(origin, goal, far * WAITS[shape]),
      (north / size) * far * aside, (-east / size) * far * aside);
    const safe = (at) => rivals.every((base) => dist(base, at) > dist(origin, at));
    const at = shape === 'drone' ? spot(1) : [1, 0.75, 0.5, 0.25, 0].map(spot).find(safe) ?? origin;
    return { shape, wide: (shape === 'drone' ? 0.9 : 1.5) * gap, at };
  });
}
