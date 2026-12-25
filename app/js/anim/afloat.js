// Where ships go: in columns along a sea lane, or spread around a station.
import { clamp, dist, between, shifted, along, beside } from './paths.js';

const ABOUT = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
const loopKm = (gap) => Math.min(15, 0.2 * gap); // a ship moves this far about its place

const AROUND = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]; // the six cells next to one of a honeycomb
const MOST_CELLS = 150;
const CELL = { long: 1.3, wide: 0.8 }; // of the honeycomb, along the course and across it
const STEP_KM = 12; // to look for land between two places
const STOP_KM = 40; // a column under way looks for water around it this often
const ASIDE = [1, 0.5, 0.2, 0, -0.2, -0.5, -1]; // where, in parts of its distance to the route

/** The point `at` km along a track or, where the map has land, the closest one at sea. */
export function seaward(way, at, land) {
  const here = along(way, at);
  if (!land?.dry(here)) return here;
  for (let off = 5; off < way.total; off += 5) {
    for (const km of [at + off, at - off]) {
      const point = km >= 0 && km <= way.total ? along(way, km) : null;
      if (point && !land.dry(point)) return point;
    }
  }
  return here;
}

/** The point of the sea lanes closest to a port that the map shows as water. */
export function offing(port, nodes, land) {
  let [best, km] = [port, Infinity];
  for (const node of nodes) {
    const away = dist(node, port);
    if (away < km && !land?.dry(node)) [best, km] = [node, away];
  }
  return best;
}

// The places at sea around a point, on a honeycomb of cells some `apart` km wide
// laid along the course: the nearest first, and only those a ship reaches from
// there without crossing land.
function* water(middle, apart, [east, north], land) {
  const loop = loopKm(apart);
  const seen = new Set(['0,0']);
  const queue = [[0, 0]];
  const cell = (from, q, r) => {
    const [along, across] = [(q + r / 2) * CELL.long * apart, r * 0.866 * CELL.wide * apart];
    return shifted(from, along * east - across * north, along * north + across * east);
  };
  for (let i = 0; i < queue.length && i < MOST_CELLS; i++) {
    const [q, r] = queue[i];
    const spot = cell(middle, q, r);
    if (!ABOUT.some(([a, b]) => land.dry(shifted(spot, a * loop, b * loop)))) yield spot;
    for (const [dq, dr] of AROUND) {
      const next = `${q + dq},${r + dr}`;
      if (seen.has(next)) continue;
      const beyond = cell(spot, dq, dr);
      const steps = Math.ceil(apart / STEP_KM);
      if (Array.from({ length: steps }, (_, k) => between(spot, beyond, (k + 1) / steps)).some(land.dry)) continue;
      seen.add(next);
      queue.push([q + dq, r + dr]);
    }
  }
}

const waters = new WeakMap(); // land → "place|gap|course" → { found: places at sea, more: the rest }

/**
 * `n` places on the open water around a point for ships with one `course`, some
 * `gap` km apart (down to half of that if they do not fit) and away from the
 * `taken` ones: { spot, loop }. Null if there is no such water.
 */
export function berths(station, n, gap, taken, course, land) {
  if (!waters.has(land)) waters.set(land, new Map());
  const known = waters.get(land);
  // Fleets that go to the same place share what was found out about its water.
  const rough = station.map((x) => Math.round(x * 5) / 5);
  const middle = land.dry(rough) ? station : rough;
  const way = course.map((x) => Math.round(x * 10) / 10);
  for (const apart of [gap, 0.75 * gap, 0.55 * gap]) {
    const key = `${middle}|${apart}|${way}`;
    if (!known.has(key)) known.set(key, { found: [], more: water(middle, apart, way, land) });
    const { found, more } = known.get(key);
    const free = [];
    for (let i = 0; free.length < n; i++) {
      if (i === found.length) {
        const next = more.next();
        if (next.done) break;
        found.push(next.value);
      }
      if (taken.every((other) => dist(other, found[i]) >= 0.8 * apart)) free.push({ spot: found[i], loop: loopKm(apart) });
    }
    if (free.length === n) return free;
  }
  return null;
}

const channels = new WeakMap(); // points of a route → "gap|lane" → how far aside at each stop

// How far from its route a column that sails `lane` km to the side of it goes at
// each point: closer to the route, or on its other side, where there is land.
function channel(way, lane, gap, wide, land) {
  if (!land) return () => lane;
  if (!channels.has(way.points)) channels.set(way.points, new Map());
  const known = channels.get(way.points);
  const key = `${gap}|${lane}`;
  if (!known.has(key)) known.set(key, []);
  const stops = known.get(key);
  const loop = loopKm(gap);
  const afloat = (km, x) => ABOUT.every(([a, b]) => !land.dry(beside(way, clamp(km + a * loop, 0, way.total), x + (b * loop) / 2, wide)));
  const stop = (k) => (stops[k] ??= ASIDE.map((share) => share * lane).find((x) => afloat(k * STOP_KM, x)) ?? 0);
  return (km) => {
    const at = clamp(km, 0, way.total) / STOP_KM;
    const k = Math.floor(at);
    return stop(k) + (stop(k + 1) - stop(k)) * (at - k);
  };
}

/**
 * `n` ships in columns along a track while the first one goes from km `from` to
 * km `to`, each `step` km behind the one before: { behind, aside(km), loop, wide }.
 * The columns go to the right of the route (`side` 1) or to its left (-1).
 */
export function columns(way, n, { from, to, gap, step, lanes, side }, land) {
  const wide = lanes * 0.75 * gap;
  const asides = Array.from({ length: lanes }, (_, i) => channel(way, side * (i + 0.6) * 0.75 * gap, gap, wide, land));
  return Array.from({ length: n }, (_, i) => {
    const behind = i * step;
    const aside = asides[i % lanes];
    // Waiting, with sea around it, a ship moves a little about its place.
    return { behind, wide, aside, loop: from === to && Math.abs(aside(from - behind)) > 0.4 * gap ? loopKm(gap) : 0 };
  });
}
