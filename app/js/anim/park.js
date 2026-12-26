// The factories of a campaign, to be seen: how many old ones, new ones and arms
// plants the picture of the government and the map draw, and where. A drawing of
// what the campaign has invested, not a count of real factories. Pure.
import { emissions } from '../engine/planet.js';
import { arsenalOf, capacity, indexed, isWhole } from '../engine/world.js';
import { dist } from './paths.js';

const [FEW, MANY] = [3, 9]; // civil factories, by the size of the industry of the country
const RISING = 2; // being built at the same time, of each sort
const PLANTS = ['tanks', 'aircraft', 'ships', 'missiles', 'drones', 'space'];
const BOUGHT = ['missiles', 'drones', 'space']; // those that no country has before it pays for one
const LANDS = 8; // conquered countries with a factory on the map

/**
 * { old, fresh, rising (civil factories), arms: [{ kind, rising }], clean (level of its energy), robots (level
 * of its factories), smog (the part of the CO2 of its land that is left, 0 to 1) }. The new ones take the
 * place of the old: a few show from the first investment, and all once it equals the whole output of the country.
 */
export function park(realm, data) {
  const { you, works } = realm;
  const { own, before, known, cut, renewed } = emissions(realm, data);
  const made = capacity(realm, data);
  const all = Math.round(Math.min(MANY, Math.max(FEW, 3 + 1.6 * Math.log10(1 + (data.industry?.[you]?.mva ?? 0) / 1e9))));
  const fresh = renewed > 0 ? Math.min(all, Math.max(1, Math.round(all * Math.sqrt(renewed)))) : 0;
  const under = (kind) => works.filter((work) => work.kind === kind).length;
  const levels = arsenalOf(realm, data);
  return { old: all - fresh, fresh, rising: Math.min(RISING, under('civil')),
    arms: PLANTS.filter((kind) => (BOUGHT.includes(kind) ? realm.plants[kind] > 0 : made[kind].own >= 1) || under(kind))
      .map((kind) => ({ kind, rising: under(kind) > 0 })),
    clean: levels.clean, robots: levels.industry, smog: Math.min(1, known && before > 0 ? own / before : 1 - cut) };
}

const chosen = new WeakMap();
/** Points of a country far from each other, always in the same order: the first ones do not move when there are more. */
export function spots(id, n, { land, countries }) {
  if (!chosen.has(land)) chosen.set(land, new Map());
  const known = chosen.get(land);
  if (!known.has(id)) known.set(id, []);
  const list = known.get(id);
  const { lng, lat } = countries.find((c) => c.id === id);
  const inside = land.patches(id).filter(({ weight }) => weight >= 0.98).map(({ at }) => at);
  while (list.length < Math.min(n, inside.length)) {
    // The first by its middle and each one after it far from the others, but not at the ends of the country.
    const near = (at) => Math.min(...list.map((other) => dist(at, other)), Infinity);
    const worth = (at) => (list.length ? near(at) - 0.35 * dist(at, [lng, lat]) : -dist(at, [lng, lat]));
    list.push(inside.reduce((best, at) => (worth(at) > worth(best) ? at : best)));
  }
  return inside.length ? list.slice(0, n) : [[lng, lat]].slice(0, n);
}

// One of each sort by turns, so that where only a few fit there is something of everything.
const byTurns = (list) => {
  const sorts = [...new Set(list.map(({ kind, rising }) => `${kind} ${rising}`))].map((sort) => list.filter(({ kind, rising }) => `${kind} ${rising}` === sort));
  return Array.from({ length: Math.max(0, ...sorts.map((sort) => sort.length)) }, (_, i) => sorts.map((sort) => sort[i]).filter(Boolean)).flat();
};

/** The same factories on the land: [{ id, at, kind: 'old' | 'civil' | 'arms', makes, clean, rising }], with those of the countries taken whole. */
export function sites(realm, data) {
  const { old, fresh, rising, arms, clean } = park(realm, data);
  const row = [...Array.from({ length: old + fresh }, (_, i) => ({ kind: i < fresh ? 'civil' : 'old', rising: false })),
    ...arms.map((plant) => ({ kind: 'arms', makes: plant.kind, rising: plant.rising })),
    ...Array.from({ length: rising }, () => ({ kind: 'civil', rising: true }))];
  const home = spots(realm.you, row.length, data);
  const { byId } = indexed(data);
  const taken = Object.keys(realm.lands).filter((id) => isWhole(realm.lands[id])).sort((a, b) => (byId[b].gdp ?? 0) - (byId[a].gdp ?? 0)).slice(0, LANDS);
  return [...byTurns(home.map((at, i) => ({ id: realm.you, at, clean, ...row[i] }))),
    // What is taken changes its factories once it is integrated.
    ...taken.map((id) => ({ id, at: spots(id, 1, data)[0], clean, rising: false, kind: realm.lands[id].grown > 0.5 && realm.civil > 0 ? 'civil' : 'old' }))];
}
