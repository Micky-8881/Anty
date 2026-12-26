// The world as a campaign has left it: the same tables as the data, with what
// the player has conquered, built, bought and lost, and what the others have
// lost. The wars of the campaign are played on it. Pure.
import { R } from './params.js';
import { forcePool, medianSpendPerSoldier } from './forces.js';
import { productionRate } from './industry.js';
import { techFactor } from './technology.js';
import { FIGHTERS, FLEET, MISSILES, NAMES, VEHICLES, kitOf, levelsOf, mastered, modernised, stopsOf } from './arsenal.js';
import { part, peopled } from './people.js';

const WHOLE = 1 - 1e-9;
const SHIPS = ['carriers', 'amphib', 'cruisers', 'destroyers', 'frigates', 'corvettes', 'subsConv'];
const FULL = { people: 1, tanks: 1, aircraft: 1, ships: 1 };

const tables = new WeakMap();
/** The countries by id and the spending on a soldier in the middle one. */
export function indexed({ countries }) {
  if (!tables.has(countries)) {
    tables.set(countries, { byId: Object.fromEntries(countries.map((c) => [c.id, c])), median: medianSpendPerSoldier(countries) });
  }
  return tables.get(countries);
}

/** Whether the world knows that it makes nuclear weapons of its own and has put sanctions on it (atom.js). */
export const caught = ({ found }) => (found ?? null) !== null;
export const isWhole = (land) => land.share >= WHOLE;
/** The countries that are his to cross: whole or most of them. */
export const landsOf = ({ lands }) => Object.keys(lands).filter((id) => lands[id].share >= R.holdLeast);
/** What land yields against what it did before it was taken. */
export const yieldOf = ({ grown }) => R.landYield + (1 - R.landYield) * grown;
/** The level of the player in each branch of research (arsenal.js), with what the countries taken whole have taught. */
export const arsenalOf = ({ you, lands, tech }, data) => (
  levelsOf([you, ...Object.keys(lands).filter((id) => isWhole(lands[id]))], tech, data));
/** The part of its forces that a country has left. */
export const leftOf = ({ left }, id) => ({ ...FULL, ...left[id] });

/** Adds up something of the land taken: f(country, with the people it has left, share of it, yield). */
export function overLands(realm, data, f) {
  const { byId } = indexed(data);
  return Object.entries(realm.lands).reduce((sum, [id, land]) => sum + f(peopled(realm, byId[id]), land.share, yieldOf(land), land), 0);
}

/** The soldiers in active service: those there were and are left, and the ones called up. */
export function soldiers(realm, data) {
  const { byId } = indexed(data);
  const me = byId[realm.you];
  return Math.round((me.active ?? 0) * leftOf(realm, realm.you).people * part(realm, me) + realm.extra.soldiers);
}

/** Who watches what has been taken: { need (soldiers), posted (how many there are), cover (0 to 1) }. */
export function watch(realm, data) {
  const need = overLands(realm, data, ({ pop }, share, _, { loose, grown }) => (
    ((pop ?? 0) * (loose + R.treatyWatch * (share - loose)) * (1 - grown) * R.garrisonPer1000) / 1000));
  const posted = Math.min(need, R.garrisonArmy * soldiers(realm, data));
  return { need, posted, cover: need > 0 ? posted / need : 1 };
}

// What the factories of a country build in a year: { tanks, aircraft, ships }.
function builds(country, row) {
  const { tanks, aircraft, ships } = productionRate(country, row ?? null, 0);
  return { tanks: tanks.perYear, aircraft: aircraft.perYear, ships: ships.perYear };
}

/** How many levels of a branch have been researched beyond those that the country had. */
export const stepsOf = (realm, branch, data) => arsenalOf(realm, data)[branch] - mastered(realm.you, data)[branch];
/** The part of a nuclear attack that the country stops today, with its fleet in space. */
export const shieldOf = (realm, data) => stopsOf(arsenalOf(realm, data).shield, realm.extra);

/** What its own factories of a kind cost against what they did: less with each level of research. */
export const cheaper = (realm, plant, data) => (1 - R.techCheap * stepsOf(realm, 'industry', data))
  * (plant === 'space' ? 1 - R.spaceCheap * stepsOf(realm, 'space', data) : 1);
/** What the new civil industry produces against what it was built for, with its research and clean energy. */
export const civilWorth = (realm, data) => 1 + R.techCivil * stepsOf(realm, 'industry', data) + R.cleanCivil * arsenalOf(realm, data).clean;

/**
 * What each kind of factory builds in a year for the player: { own, abroad } (abroad: what can be imported;
 * nobody sells missiles, warheads or satellites, nor any arms to who has been caught making its own bomb). Those of ships
 * count in frigates, those of missiles in cruise missiles, those of drones in the simplest ones and those of space in satellites.
 */
export function capacity(realm, data) {
  const { byId } = indexed(data);
  const home = { ...builds(byId[realm.you], data.industry?.[realm.you]), missiles: R.missileYear, warheads: R.warheadYear,
    drones: arsenalOf(realm, data).drones > 0 ? R.droneYear : 0, space: R.spaceYear * (1 + R.spaceMore * stepsOf(realm, 'space', data)) };
  const open = caught(realm) ? 0 : 1 - realm.alarm / 100; // sanctions close the market
  const abroad = { tanks: R.importTanks, aircraft: R.importAircraft, ships: R.importShips, missiles: 0, warheads: 0, drones: R.importDrones, space: 0 };
  const more = 1 + R.techMore * stepsOf(realm, 'industry', data);
  return Object.fromEntries(Object.keys(home).map((kind) => [kind, {
    own: more * (home[kind] + (realm.plants[kind] ?? 0) + overLands(realm, data, (c, share, worth) => share * worth * (builds(c, data.industry?.[c.id])[kind] ?? 0))),
    abroad: open * abroad[kind],
  }]));
}

// The player's own row, with all that is his.
function mine(realm, data) {
  const { byId } = indexed(data);
  const base = byId[realm.you];
  const left = leftOf(realm, realm.you);
  const { extra } = realm;
  const kept = 1 - realm.lost;
  const { ruin = 0 } = realm; // what a nuclear attack left
  const here = part(realm, base); // of its people
  const add = (key, whole = 1) => (base[key] ?? 0) * kept * whole + overLands(realm, data, (c, share) => share * (c[key] ?? 0));
  const active = soldiers(realm, data) - Math.round(watch(realm, data).posted);
  // As much is spent on each soldier as before: the new ones are as good as those there were.
  const each = base.active > 0 ? (base.milex ?? 0) / base.active : null;
  const row = { ...base, pop: Math.round(add('pop', here)), areaKm2: add('areaKm2'),
    gdp: (base.gdp ?? 0) * kept * here * (1 - ruin) + realm.civil * civilWorth(realm, data) * 1e6 + overLands(realm, data, (c, share, worth) => share * worth * (c.gdp ?? 0)),
    active, milex: each === null ? (base.milex ?? 0) + (extra.soldiers * soldierCost(base, data)) / R.soldierShare : active * each };
  for (const key of ['reserve', 'paramilitary']) row[key] = keep(base[key], left.people * here);
  // The tanks and the fighters of each generation are among the others; the drones, apart.
  const units = Object.keys(VEHICLES).filter((type) => Math.round(extra[type] ?? 0) > 0);
  row.tanks = keep(base.tanks, left.tanks, extra.tanks + units.filter((type) => VEHICLES[type].branch === 'land').reduce((sum, type) => sum + Math.round(extra[type]), 0));
  for (const type of units) row[type] = Math.round(extra[type]);
  const ahead = Object.keys(FIGHTERS).filter((type) => Math.round(extra[type] ?? 0) > 0);
  row.aircraft = keep(base.aircraft, left.aircraft, extra.aircraft + ahead.reduce((sum, type) => sum + Math.round(extra[type]), 0));
  for (const type of ahead) row[type] = Math.round(extra[type]);
  row.attackHelis = keep(base.attackHelis, left.tanks);
  for (const type of SHIPS) row[type] = keep(base[type], left.ships, extra[type]);
  const missiles = base.subsBallistic ?? 0;
  if (base.subsNuclear || extra.subsNuclear) row.subsNuclear = missiles + keep((base.subsNuclear ?? 0) - missiles, left.ships, extra.subsNuclear);
  if (base.nukes || extra.warheads || realm.spent) row.nukes = Math.max(0, (base.nukes ?? 0) - (realm.spent ?? 0)) + Math.floor(extra.warheads ?? 0);
  if (!overLands(realm, data, () => 1) && !realm.lost && here === 1) Object.assign(row, { pop: base.pop, areaKm2: base.areaKm2 });
  if (base.landlocked && coasts(realm, data).length) row.landlocked = false;
  return row;
}

// A figure of the data times what is left of it, and what has been added; what was not known stays so.
const keep = (figure, part, more = 0) => ((figure === null || figure === undefined) && !more ? figure : Math.round((figure ?? 0) * part + more));

const coasts = (realm, data) => landsOf(realm).filter((id) => !indexed(data).byId[id].landlocked);

/** What a new soldier costs a year, in millions of dollars. */
export function soldierCost(country, data) {
  if (country.active > 0 && country.milex > 0) return (R.soldierShare * country.milex) / country.active;
  return (R.soldierShare * indexed(data).median * (country.prices ?? R.pricesUnknown)) / 1e6;
}

// Another country: what it has left, and less of all of it if a part of it is no longer its own.
function theirs(country, realm) {
  const land = realm.lands[country.id];
  if (land && isWhole(land)) {
    return { ...country, annexed: realm.you, pop: 0, gdp: 0, milex: 0, active: 0, reserve: 0, paramilitary: 0, tanks: 0, aircraft: 0, attackHelis: 0,
      ...Object.fromEntries(SHIPS.map((type) => [type, 0])), subsNuclear: 0, subsBallistic: 0, subsCruise: 0, nukes: 0 };
  }
  const here = part(realm, country);
  if (!land && !realm.left[country.id] && here === 1) return country;
  const rest = 1 - (land?.share ?? 0);
  const left = leftOf(realm, country.id);
  const row = { ...peopled(realm, country) };
  for (const key of ['pop', 'gdp', 'areaKm2', 'milex']) if (row[key]) row[key] *= rest;
  for (const key of ['active', 'reserve', 'paramilitary']) row[key] = keep(country[key], left.people * rest * here);
  for (const kind of ['tanks', 'aircraft']) row[kind] = keep(country[kind], left[kind] * rest);
  row.attackHelis = keep(country.attackHelis, left.tanks * rest);
  for (const type of SHIPS) row[type] = keep(country[type], left.ships * rest);
  const missiles = country.subsBallistic ?? 0;
  if (country.subsNuclear) row.subsNuclear = missiles + keep(country.subsNuclear - missiles, left.ships * rest);
  return row;
}

function factories(realm, data) {
  if (!data.industry) return data.industry;
  const all = { ...data.industry };
  for (const [id, land] of Object.entries(realm.lands)) {
    if (all[id]?.mva) all[id] = { ...all[id], mva: all[id].mva * (1 - land.share) };
  }
  const base = data.industry[realm.you] ?? {};
  const now = capacity(realm, data);
  const before = builds(indexed(data).byId[realm.you], base);
  const row = { ...base };
  const sum = (f) => overLands(realm, data, (c, share, worth) => share * worth * f(data.industry[c.id] ?? {}));
  const mva = (base.mva ?? 0) * (1 - realm.lost) + sum((r) => r.mva ?? 0);
  if (mva) row.mva = mva;
  const docks = sum((r) => r.yards ?? 0);
  if (docks) row.yards = (base.yards ?? 0) + docks;
  // `grown` is what the campaign has added to the figure of the data.
  for (const kind of ['tanks', 'aircraft']) {
    const grown = now[kind].own - before[kind];
    if (grown > 0) row[kind] = { ...base[kind], perYear: now[kind].own, grown };
  }
  const grown = now.ships.own - before.ships;
  if (grown > 0) Object.assign(row, { ships: { ...base.ships, frigates: (base.ships?.frigates ?? 0) + grown }, shipsGrown: grown });
  all[realm.you] = row;
  return all;
}

const seas = new WeakMap(); // the network of sea lanes → the same with ports for who had none
function harbours(realm, data) {
  const { you } = realm;
  const from = indexed(data).byId[you].landlocked && data.sea ? coasts(realm, data) : [];
  if (!from.length) return data.sea;
  if (!seas.has(data.sea)) seas.set(data.sea, new Map());
  const known = seas.get(data.sea);
  const key = `${you}>${from}`;
  if (!known.has(key)) {
    known.set(key, { ...data.sea, ports: { ...data.sea.ports, [you]: from.flatMap((id) => data.sea.ports[id] ?? []) } });
  }
  return known.get(key);
}

/** The data (countries, industry, treaties, context, sea, air) after what `realm` tells, with `lands`: { who: [the countries it can cross] }, `held`: { country: the part of it that the player holds } and `arsenal`: { who: what its research is worth }. */
export function worldOf(data, realm) {
  const { you, lands } = realm;
  const levels = arsenalOf(realm, data);
  const base = mastered(you, data);
  const bought = [...Object.keys(FIGHTERS), ...Object.keys(VEHICLES)].some((type) => realm.extra[type] >= 0.5);
  const ahead = bought || NAMES.some((branch) => levels[branch] > base[branch]);
  const whole = (kinds) => Object.fromEntries(Object.keys(kinds).map((type) => [type, Math.floor(realm.extra[type] ?? 0)]));
  const gone = new Set(Object.keys(lands).filter((id) => isWhole(lands[id])));
  const stay = (ids) => ids.filter((id) => !gone.has(id));
  const settled = ({ sides }) => {
    const all = sides.flat();
    return all.some((id) => gone.has(id)) || (all.includes(you) && realm.wars.some(({ against }) => all.includes(against)));
  };
  return {
    ...data,
    countries: data.countries.map((c) => (c.id === you ? mine(realm, data) : theirs(c, realm))),
    industry: factories(realm, data),
    treaties: gone.size ? data.treaties.map((t) => ({ ...t, protects: stay(t.protects), guarantors: stay(t.guarantors) }))
      .filter((t) => t.protects.length && t.guarantors.length) : data.treaties,
    context: data.context && { ...data.context, ongoing: data.context.ongoing.filter((war) => !settled(war)) },
    sea: harbours(realm, data),
    ...(ahead && data.air && { air: { ...data.air, [you]: modernised(you, levels, data, realm.extra) } }),
    lands: { [you]: landsOf(realm) },
    arsenal: { [you]: kitOf(you, levels, data, whole(MISSILES), whole(FLEET)) },
    held: Object.fromEntries(Object.entries(lands).filter(([, land]) => !isWhole(land)).map(([id, { share }]) => [id, share])),
  };
}

/** The place of a country in the world, 1 for the first: { gdp, force, strength }. The force is the average of its part of all the armies, aircraft and fleets, a rule of the model. */
export function rank(world, id) {
  const { median } = indexed(world);
  const pools = world.countries.map((c) => {
    const pool = forcePool(c, median, techFactor(world.tech?.[c.id], world.industry?.[c.id]?.makes));
    const { air, navy, ground } = world.arsenal?.[c.id]?.edge ?? { air: 1, navy: 1, ground: 1 };
    return [c, { ...pool, air: air * pool.air, navy: navy * pool.navy, ground: ground * pool.ground, reserve: ground * pool.reserve }];
  });
  const total = (f) => pools.reduce((sum, [, pool]) => sum + f(pool), 0);
  const parts = [(p) => p.ground + p.reserve, (p) => p.air, (p) => p.navy].map((f) => ({ f, all: total(f) }));
  const strength = new Map(pools.map(([c, pool]) => [c.id, parts.reduce((sum, { f, all }) => sum + (all ? f(pool) / all : 0), 0) / parts.length]));
  const place = (value) => 1 + world.countries.filter((c) => value(c) > value(world.countries.find((x) => x.id === id))).length;
  return { gdp: place((c) => c.gdp ?? 0), force: place((c) => strength.get(c.id)), strength: strength.get(id) };
}

