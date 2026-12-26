// The research of a campaign (realm.js): its branches and levels, what each one
// costs and what it is worth. A level only multiplies the strength of a whole
// branch. The first ones exist, the second are being developed and the last do
// not exist. Game rules on real budgets. Pure.
import { R } from './params.js';
import { techIndex } from './technology.js';

const STAGES = ['existe hoy', 'en desarrollo', 'futurista'];
/** The groups of the branches. */
export const FIELDS = ['Armas', 'Nuclear', 'Civil'];

// Who has tested a defence against ballistic missiles, and who the largest conventional bombs.
const SHIELDED = ['USA', 'RUS', 'CHN', 'ISR', 'IND'];
const GIANTS = ['USA', 'RUS'];
// Who has hydrogen bombs for sure, and who else has nuclear weapons.
const HYDROGEN = ['USA', 'RUS', 'GBR', 'FRA', 'CHN'];
const ATOMIC = ['IND', 'PAK', 'ISR', 'PRK'];

/**
 * `costs` are those of the first levels in millions of dollars: each one after them costs R.techFuture times
 * the one before. `years` are those that each level takes, if not R.techYears. `made` tells the level that a country masters from what it makes and `exists` how real each
 * level is, if it is not one of each of STAGES.
 */
export const BRANCHES = {
  fighters: { name: 'Cazas', field: 'Armas', levels: ['Caza furtivo (5.ª generación)', 'Caza de 6.ª generación', 'Caza de 7.ª generación', 'Caza de 8.ª generación'],
    costs: [R.techFighters1, R.techFighters2], made: (arms) => (arms.stealth ? 1 : 0) },
  bombers: { name: 'Bombarderos', field: 'Armas', levels: ['Bombardero estratégico', 'Bombardero furtivo nuevo', 'Bombardero autónomo'],
    costs: [R.techBombers1, R.techBombers2], made: (arms) => (arms.bomber ? 1 : 0) },
  ships: { name: 'Buques y submarinos', field: 'Armas', levels: ['Submarino nuclear', 'Acorazado nuevo', 'Flota autónoma'],
    costs: [R.techShips1, R.techShips2], made: (arms) => (arms.nuclearSub ? 1 : 0) },
  land: { name: 'Tanques y drones', field: 'Armas', levels: ['Dron de combate', 'Tanque de nueva generación', 'Robots de combate'],
    costs: [R.techLand1, R.techLand2], made: (arms) => (arms.drone ? 1 : 0) },
  missiles: { name: 'Misiles', field: 'Armas', levels: ['Misil de crucero', 'Misil hipersónico', 'Enjambre de misiles'],
    costs: [R.techMissiles1, R.techMissiles2], made: (arms) => (arms.hypersonic ? 2 : arms.missile ? 1 : 0) },
  bombs: { name: 'Bombas sin radiación', field: 'Armas', levels: ['Bomba gigante', 'Bomba de nueva generación', 'Bomba de plasma'],
    costs: [R.techBombs1, R.techBombs2], made: (arms, id) => (GIANTS.includes(id) ? 1 : 0) },
  nuclear: { name: 'Armas nucleares', field: 'Nuclear', levels: ['Bomba atómica', 'Bomba de hidrógeno', 'Bomba de fusión pura'],
    costs: [R.techNuclear1, R.techNuclear2], years: R.nuclearYears, exists: ['existe hoy', 'existe hoy', 'futurista'],
    made: (arms, id) => (HYDROGEN.includes(id) ? 2 : ATOMIC.includes(id) ? 1 : 0) },
  shield: { name: 'Escudo antinuclear', field: 'Nuclear', levels: ['Defensa antimisiles', 'Interceptores en el espacio', 'Escudo láser'],
    costs: [R.techShield1, R.techShield2], made: (arms, id) => (SHIELDED.includes(id) ? 1 : 0) },
  industry: { name: 'Fábricas', field: 'Civil', levels: ['Fábrica robotizada', 'Fábrica sin personal', 'Fábrica autónoma'],
    costs: [R.techIndustry1, R.techIndustry2], made: (arms) => (arms.tanks && arms.aircraft && arms.ship ? 1 : 0) },
  clean: { name: 'Energía limpia', field: 'Civil', levels: ['Energía solar y eólica', 'Hidrógeno verde', 'Energía de fusión'],
    costs: [R.techClean1, R.techClean2, R.techClean3], made: () => 0 },
  medicine: { name: 'Medicina', field: 'Civil', levels: ['Refugios y hospitales', 'Medicina regenerativa', 'Nanomedicina'],
    costs: [R.techMedicine1, R.techMedicine2], made: () => 0 },
};
/** The highest level of a branch. */
export const topOf = (branch) => BRANCHES[branch].levels.length;
/** How real a level is. */
export const stageOf = (branch, level) => (BRANCHES[branch].exists ?? STAGES)[Math.min(level, STAGES.length) - 1];
export const NAMES = Object.keys(BRANCHES);
/** Nothing researched. */
export const NONE = Object.freeze(Object.fromEntries(NAMES.map((branch) => [branch, 0])));

/** The part of the missiles of a nuclear attack that a shield of each level stops, from none. */
export const STOPS = [0, R.shield1, R.shield2, R.shield3];
/** The power of the bombs of each level, 1 the most. */
export const POWER = [0, R.bombPower1, R.bombPower2, 1];
/** The part of the people that a nuclear attack of each level kills if nothing stops it. */
const DEADLY = [0, R.nuclearAtomic, R.nuclearPeople, R.nuclearFusion];
/** The part of the people of a country that `member`, of a coalition, kills with a nuclear attack that nothing stops. */
export const deadly = ({ id, nuclear }) => DEADLY[Math.max(nuclear, BRANCHES.nuclear.made(null, id))];
/** The part of the CO2 that each level of clean energy takes away. */
export const CLEANS = [0, R.clean1, R.clean2, R.clean3];

/** The missiles that can be bought and launched (salvo.js): `level` is the one of that branch that they need. */
export const MISSILES = {
  cruise: { names: ['misil de crucero', 'misiles de crucero'], price: R.priceCruise, worth: R.salvoCruise, level: 1 },
  hyper: { names: ['misil hipersónico', 'misiles hipersónicos'], price: R.priceHyper, worth: R.salvoHyper, level: 2 },
  swarm: { names: ['enjambre de misiles', 'enjambres de misiles'], price: R.priceSwarm, worth: R.salvoSwarm, level: 3 },
};
/** The fighters that can be bought by generation: `worth` in aircraft of today, and how the map draws them. */
export const FIGHTERS = {
  gen6: { name: 'Caza de 6.ª generación', price: R.priceGen6, worth: R.perGen6, level: 2, kind: 'sixth' },
  gen7: { name: 'Caza de 7.ª generación', price: R.priceGen7, worth: R.perGen7, level: 3, kind: 'seventh' },
  gen8: { name: 'Caza de 8.ª generación', price: R.priceGen8, worth: R.perGen8, level: 4, kind: 'eighth' },
};

/** The level that a country masters in each branch before any research. */
export function mastered(id, { industry, tech }) {
  const arms = { ...industry?.[id]?.makes, ...tech?.[id]?.makes };
  return Object.fromEntries(NAMES.map((branch) => [branch, BRANCHES[branch].made(arms, id)]));
}

/** The highest level of each branch among what was `researched` and what the countries `ids` master. */
export function levelsOf(ids, researched, data) {
  const known = [{ ...NONE, ...researched }, ...ids.map((id) => mastered(id, data))];
  return Object.fromEntries(NAMES.map((branch) => [branch, Math.max(...known.map((levels) => levels[branch]))]));
}

/** What a level costs before the prices of the country, in millions of dollars. */
export const costOf = (branch, level) => {
  const { costs } = BRANCHES[branch];
  return costs[level - 1] ?? costs.at(-1) * R.techFuture ** (level - costs.length);
};

/** The weeks that a level takes in a country: fewer the more advanced it is. */
export const weeksOf = (id, level, { industry, tech }, branch) => Math.round(52 * (BRANCHES[branch]?.years ?? R.techYears) * level
  * (2 - (techIndex(tech?.[id], industry?.[id]?.makes) ?? 0)));

/**
 * What the levels are worth in a war to `id`: { air, navy, ground, bombing, fire },
 * each 1 without research. What it mastered already counts in its technology.
 */
export function edgeOf(id, levels, data) {
  const base = mastered(id, data);
  const steps = (branch) => levels[branch] - base[branch];
  return {
    air: 1 + R.techEdge * steps('fighters'),
    navy: 1 + R.techEdge * steps('ships'),
    ground: 1 + R.techEdge * steps('land'),
    bombing: 1 + R.techBombing * steps('bombers'),
    fire: 1 + R.techFire * steps('missiles'),
  };
}

/**
 * All that a country takes to a war (roster.js): { edge, shield (the part it stops), bombs (their level),
 * missiles (how many of each type), nuclear (the level of its nuclear weapons), cure (the part of its dead that its medicine saves) }.
 */
export const kitOf = (id, levels, data, missiles = {}) => ({ edge: edgeOf(id, levels, data), shield: STOPS[levels.shield], bombs: levels.bombs,
  missiles, nuclear: levels.nuclear, cure: R.techCure * levels.medicine });

const HELPERS = ['radar', 'tanker', 'drone'];
/** The aircraft of a country by type (air.json) once the new models replace a part of the old ones; `bought` are those of FIGHTERS that it has. */
export function modernised(id, levels, data, bought = {}) {
  const row = data.air?.[id];
  const base = mastered(id, data);
  const total = data.countries.find((c) => c.id === id).aircraft ?? 0;
  const models = (row?.models ?? [['Caza sin desglose', 'light', total]]).map((model) => [...model]);
  for (const [branch, kinds] of [['fighters', ['stealth', 'sixth', 'seventh', 'eighth']], ['bombers', ['bomber', 'wing', 'wing']]]) {
    const steps = levels[branch] - base[branch];
    const old = models.filter(([, kind, n]) => !HELPERS.includes(kind) && n > 0);
    const all = old.reduce((sum, [, , n]) => sum + n, 0);
    if (!steps || !all) continue;
    let left = Math.max(1, Math.round((branch === 'fighters' ? R.techFleet : R.techFleet / 3) * steps * all));
    let made = 0;
    for (const model of old.sort((x, y) => y[2] - x[2])) {
      const swap = Math.min(left, model[2], Math.ceil((left * model[2]) / all) + 1);
      model[2] -= swap;
      left -= swap;
      made += swap;
    }
    models.unshift([`${BRANCHES[branch].levels[levels[branch] - 1]} propio`, kinds[levels[branch] - 1], made]);
  }
  for (const [type, { name, kind }] of Object.entries(FIGHTERS)) models.unshift([name, kind, Math.round(bought[type] ?? 0)]);
  const some = models.filter(([, , n]) => n > 0);
  const kinds = {};
  for (const [, kind, n] of some) kinds[kind] = (kinds[kind] ?? 0) + n;
  return { ...row, kinds, models: some };
}
