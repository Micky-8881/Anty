// Where ships go: in columns along a sea lane, or spread around a station.
import { clamp, dist, between, shifted, along, beside } from './paths.js';

const ABOUT = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
const loopKm = (gap) => Math.min(15, 0.2 * gap); // a ship moves this far about its place

const AROUND = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]; // the six cells next to one of a honeycomb
const MOST_CELLS = 150;
const STEP_KM = 12; // to look for land between two places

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

// The places at sea around a point, on a honeycomb with cells `apart` km wide: the
// nearest first, and only those a ship reaches from there without crossing land.
function* water(middle, apart, land) {
  const loop = loopKm(apart);
  const seen = new Set(['0,0']);
  const queue = [[0, 0]];
  for (let i = 0; i < queue.length && i < MOST_CELLS; i++) {
    const [q, r] = queue[i];
    const spot = shifted(middle, (q + r / 2) * apart, r * 0.866 * apart);
    if (!ABOUT.some(([a, b]) => land.dry(shifted(spot, a * loop, b * loop)))) yield spot;
    for (const [dq, dr] of AROUND) {
      const next = `${q + dq},${r + dr}`;
      if (seen.has(next)) continue;
      const beyond = shifted(spot, (dq + dr / 2) * apart, dr * 0.866 * apart);
      const steps = Math.ceil(apart / STEP_KM);
      if (Array.from({ length: steps }, (_, k) => between(spot, beyond, (k + 1) / steps)).some(land.dry)) continue;
      seen.add(next);
      queue.push([q + dq, r + dr]);
    }
  }
}

const waters = new WeakMap(); // land → "place|gap" → { found: places at sea, more: the rest }

/**
 * `n` places on the open water around a point, `gap` km apart (down to half of
 * that if they do not fit) and away from the `taken` ones: { spot, loop }. Null
 * if there is no such water.
 */
export function berths(station, n, gap, taken, land) {
  if (!waters.has(land)) waters.set(land, new Map());
  const known = waters.get(land);
  // Fleets that go to the same place share what was found out about its water.
  const rough = station.map((x) => Math.round(x * 5) / 5);
  const middle = land.dry(rough) ? station : rough;
  for (const apart of [gap, 0.75 * gap, 0.55 * gap]) {
    const key = `${middle}|${apart}`;
    if (!known.has(key)) known.set(key, { found: [], more: water(middle, apart, land) });
    const { found, more } = known.get(key);
    const free = [];
    for (let i = 0; free.length < n; i++) {
      if (i === found.length) {
        const next = more.next();
        if (next.done) break;
        found.push(next.value);
      }
      if (taken.every((other) => dist(other, found[i]) >= 0.9 * apart)) free.push({ spot: found[i], loop: loopKm(apart) });
    }
    if (free.length === n) return free;
  }
  return null;
}

/**
 * `n` ships in columns along a track while the first one goes from km `from` to
 * km `to`, each `step` km behind the one before: { behind, aside, turn, loop,
 * wide }. The columns go to the right of the route (`side` 1) or to its left
 * (-1); where that is land, closer to it or on the other side.
 */
export function columns(way, n, { from, to, gap, step, lanes, side }, land) {
  const wide = lanes * 0.75 * gap;
  const loop = loopKm(gap);
  const placed = { start: [], end: [] };
  return Array.from({ length: n }, (_, i) => {
    const behind = i * step;
    const lane = side * ((i % lanes) + 0.6) * 0.75 * gap;
    const position = (km, x) => beside(way, clamp(km - behind, 0, way.total), x, wide);
    const afloat = (km, x) => !land || ABOUT.every(([a, b]) => !land.dry(position(km + a * loop, x + (b * loop) / 2)));
    const clear = (km, others) => {
      const free = [1, 0.5, -0.5, -1, 0.2, -0.2, 1.5, -1.5].map((share) => share * lane).filter((x) => afloat(km, x));
      const x = free.find((x) => others.every((other) => dist(other, position(km, x)) > 0.6 * gap)) ?? free[0] ?? 0;
      others.push(position(km, x));
      return x;
    };
    const aside = clear(from, placed.start);
    // With sea around it a ship moves a little about its place; in a strait it keeps to the route.
    return { behind, wide, aside, turn: (from === to ? aside : clear(to, placed.end)) - aside, loop: aside ? loop : 0 };
  });
}
