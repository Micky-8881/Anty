// The nuclear attack with which a war ends, for the map: which countries launch
// and which are reached. Where it leaves from and falls inside each country is
// drawn by lot: the game knows no targets. Pure.
import { attacks } from '../engine/escalation.js';
import { makeRng } from '../engine/rng.js';
import { dist, shifted } from './paths.js';

const RAD = Math.PI / 180;
const SHOWN = 24; // missiles drawn in an attack, shared by the countries it reaches
const [FEW, MANY] = [4, 12]; // of them, for each country
const HOME = 6000; // km from the middle of a country: its land farther than that is overseas
const LIFT = 0.12; // how high they fly, by the angle they cover, with the radius of the Earth as 1: some 1,200 km between continents
// Parts of the time on the screen: when each attack begins, how long its missiles fly and between the first and the last.
const [STARTS, FLIGHT, SPREAD] = [[0.05, 0.5], 0.24, 0.13];
const STOPPED = 0.72; // part of its way where a shield stops a missile
const ORBIT = { high: 0.1, most: 18, wide: 1500 }; // of the fleet in space: height, satellites drawn and km around its country
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

// Any point on the land of a country, all with the same chance.
function anywhere(id, { land, countries }, rng) {
  const { lng, lat } = countries.find((c) => c.id === id);
  const every = land.patches(id);
  const patches = every.filter(({ at }) => dist(at, [lng, lat]) < HOME);
  const all = patches.reduce((sum, p) => sum + p.weight, 0);
  const wide = Math.sqrt(every.km2);
  for (let tries = 0; all > 0 && tries < 40; tries++) {
    let left = rng() * all;
    const { at } = patches.find((p) => (left -= p.weight) <= 0) ?? patches.at(-1);
    const spot = shifted(at, (rng() - 0.5) * wide, (rng() - 0.5) * wide);
    if (land.holds(id, spot)) return spot;
  }
  return patches[0]?.at ?? [lng, lat];
}

// The fleet that a country has in space, over it: more satellites when there are more, but not one for each.
function guard(state, { countries }) {
  const { shield } = state.over;
  const member = shield?.hit && Object.values(state.sides).flatMap(({ members }) => members).find(({ id }) => id === shield.id);
  const { interceptors = 0, defenders = 0 } = member?.orbit ?? {};
  const n = interceptors + defenders < 1 ? 0 : Math.min(ORBIT.most, 2 + Math.round(4 * Math.log10(interceptors + 10 * defenders)));
  const { lng, lat } = countries.find((c) => c.id === shield?.id) ?? {};
  return Array.from({ length: n }, (_, i) => {
    const far = ORBIT.wide * Math.sqrt((i + 0.5) / n);
    return { at: shifted([lng, lat], far * Math.cos(i * GOLDEN), far * Math.sin(i * GOLDEN)), high: ORBIT.high, ship: i < Math.min(4, defenders) };
  });
}

/**
 * What the map shows, or null if the war did not end this way: { waves, flights, places, shield, from, fleet }. A flight
 * { by, to, side, from, at, start, end, stopped } goes from one point to another between two moments, 0 to 1;
 * one that a shield stops goes only a part of its way, `stopped`. In a campaign the first attack leaves
 * `from` 'land', 'sea' or 'air', as it was ordered: `pads` are the points of the map where its ships or aircraft are.
 * `fleet` is what the country with a shield has in space: [{ at, high, ship }].
 */
export function exchange(state, data, pads = []) {
  const waves = attacks(state);
  if (!waves.length) return null;
  const { shield, launch } = state.over;
  const rng = makeRng(7919 * state.seed + state.week);
  const flights = waves.flatMap(({ by, side, to }, i) => {
    const each = Math.min(MANY, Math.max(FEW, Math.round(SHOWN / to.length)));
    const caught = (id) => (id === shield?.id ? Math.round(shield.stops * each) : 0);
    return to.flatMap((id) => Array.from({ length: each }, (_, n) => {
      const start = STARTS[i] + SPREAD * rng();
      const flight = { by, to: id, side, from: !i && pads.length ? pads[Math.floor(rng() * pads.length)] : anywhere(by, data, rng), at: anywhere(id, data, rng), start, end: start + FLIGHT };
      return n < caught(id) ? { ...flight, end: start + STOPPED * FLIGHT, stopped: STOPPED } : flight;
    }));
  });
  return { waves, shield: shield?.hit ? shield : null, from: launch.from ?? null, flights, fleet: guard(state, data), places: flights.flatMap((f) => [f.from, flightAt(f, 0.5).at, f.at]) };
}

const vector = ([lng, lat]) => [Math.cos(lat * RAD) * Math.cos(lng * RAD), Math.cos(lat * RAD) * Math.sin(lng * RAD), Math.sin(lat * RAD)];

/** Where a flight is at a part of its way (0 to 1): { at: [lng, lat], high }, over the shortest way between its ends. */
export function flightAt({ from, at }, part) {
  const [a, b] = [vector(from), vector(at)];
  const angle = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
  if (angle < 1e-6) return { at: from, high: 0 };
  const [p, q] = [Math.sin((1 - part) * angle), Math.sin(part * angle)];
  const [x, y, z] = a.map((n, i) => p * n + q * b[i]);
  return { at: [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD],
    high: part > 0 && part < 1 ? LIFT * angle * Math.sin(Math.PI * part) : 0 };
}
