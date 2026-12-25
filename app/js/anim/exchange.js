// The nuclear attack with which a war ends, for the map: which countries launch
// and which are reached. Where it leaves from and falls inside each country is
// drawn by lot: the game knows no targets. Pure.
import { SIDES, fighting, other } from '../engine/roster.js';
import { makeRng } from '../engine/rng.js';
import { dist, shifted } from './paths.js';

const RAD = Math.PI / 180;
const SHOWN = 24; // missiles drawn in an attack, shared by the countries it reaches
const [FEW, MANY] = [4, 12]; // of them, for each country
const HOME = 6000; // km from the middle of a country: its land farther than that is overseas
const LIFT = 0.12; // how high they fly, by the angle they cover, with the radius of the Earth as 1: some 1,200 km between continents
// Parts of the time on the screen: when each attack begins, how long its missiles fly and between the first and the last.
const [STARTS, FLIGHT, SPREAD] = [[0.05, 0.5], 0.24, 0.13];

/**
 * The attacks, in order: [{ by, side, to }], countries by their code. Each one goes to the main
 * country of the other side and to those with nuclear weapons that fight with it.
 */
export function waves(state) {
  const { launch } = state.over ?? {};
  if (!launch) return [];
  const side = SIDES.find((s) => state[s] === launch.by);
  const reached = (s) => fighting(state.sides[s]).filter((m) => m.id === state[s] || m.nukes > 0).map((m) => m.id);
  return [{ by: launch.by, side, to: reached(other(side)) },
    ...(launch.answer ? [{ by: launch.answer, side: other(side), to: reached(side) }] : [])];
}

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

/**
 * What the map shows, or null if the war did not end this way: { waves, flights, places }. A flight
 * { by, to, side, from, at, start, end } goes from one point to another between two moments, 0 to 1.
 */
export function exchange(state, data) {
  const attacks = waves(state);
  if (!attacks.length) return null;
  const rng = makeRng(7919 * state.seed + state.week);
  const flights = attacks.flatMap(({ by, side, to }, i) => {
    const each = Math.min(MANY, Math.max(FEW, Math.round(SHOWN / to.length)));
    return to.flatMap((id) => Array.from({ length: each }, () => {
      const start = STARTS[i] + SPREAD * rng();
      return { by, to: id, side, from: anywhere(by, data, rng), at: anywhere(id, data, rng), start, end: start + FLIGHT };
    }));
  });
  return { waves: attacks, flights, places: flights.flatMap((f) => [f.from, flightAt(f, 0.5).at, f.at]) };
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
