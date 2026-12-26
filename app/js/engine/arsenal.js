// The research of a campaign (realm.js): seven branches of three levels, what
// each one costs and what it is worth in a war. A level only multiplies the
// strength of a whole branch. The first ones exist, the second are being
// developed and the last do not exist. Game rules on real budgets. Pure.
import { R } from './params.js';
import { techIndex } from './technology.js';

/** The highest level; those above the first two are fiction. */
export const TOP = 3;
/** How real each level is. */
export const STAGES = ['existe hoy', 'en desarrollo', 'futurista'];

// Who has tested a defence against ballistic missiles, and who the largest conventional bombs.
const SHIELDED = ['USA', 'RUS', 'CHN', 'ISR', 'IND'];
const GIANTS = ['USA', 'RUS'];

/** `costs` are those of the first two levels in millions of dollars; `made` tells the level that a country masters from what it makes. */
export const BRANCHES = {
  fighters: { name: 'Cazas', levels: ['Caza furtivo', 'Caza de sexta generación', 'Caza autónomo'],
    costs: [R.techFighters1, R.techFighters2], made: (arms) => (arms.stealth ? 1 : 0) },
  bombers: { name: 'Bombarderos', levels: ['Bombardero estratégico', 'Bombardero furtivo nuevo', 'Bombardero autónomo'],
    costs: [R.techBombers1, R.techBombers2], made: (arms) => (arms.bomber ? 1 : 0) },
  ships: { name: 'Buques y submarinos', levels: ['Submarino nuclear', 'Acorazado nuevo', 'Flota autónoma'],
    costs: [R.techShips1, R.techShips2], made: (arms) => (arms.nuclearSub ? 1 : 0) },
  land: { name: 'Tanques y drones', levels: ['Dron de combate', 'Tanque de nueva generación', 'Robots de combate'],
    costs: [R.techLand1, R.techLand2], made: (arms) => (arms.drone ? 1 : 0) },
  missiles: { name: 'Misiles', levels: ['Misil de crucero', 'Misil hipersónico', 'Enjambre de misiles'],
    costs: [R.techMissiles1, R.techMissiles2], made: (arms) => (arms.hypersonic ? 2 : arms.missile ? 1 : 0) },
  shield: { name: 'Escudo antinuclear', levels: ['Defensa antimisiles', 'Interceptores en el espacio', 'Escudo láser'],
    costs: [R.techShield1, R.techShield2], made: (arms, id) => (SHIELDED.includes(id) ? 1 : 0) },
  bombs: { name: 'Bombas sin radiación', levels: ['Bomba gigante', 'Bomba de nueva generación', 'Bomba de plasma'],
    costs: [R.techBombs1, R.techBombs2], made: (arms, id) => (GIANTS.includes(id) ? 1 : 0) },
};
export const NAMES = Object.keys(BRANCHES);
/** Nothing researched. */
export const NONE = Object.freeze(Object.fromEntries(NAMES.map((branch) => [branch, 0])));

/** The part of the missiles of a nuclear attack that a shield of each level stops, from none. */
export const STOPS = [0, R.shield1, R.shield2, R.shield3];
/** The power of the bombs of each level, 1 the most. */
export const POWER = [0, R.bombPower1, R.bombPower2, 1];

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
  return level < TOP ? costs[level - 1] : R.techFuture * costs.at(-1);
};

/** The weeks that a level takes in a country: fewer the more advanced it is. */
export const weeksOf = (id, level, { industry, tech }) => Math.round(52 * R.techYears * level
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

/** All that a country takes to a war (roster.js): { edge, shield (the part it stops), bombs (their level) }. */
export const kitOf = (id, levels, data) => ({ edge: edgeOf(id, levels, data), shield: STOPS[levels.shield], bombs: levels.bombs });

const HELPERS = ['radar', 'tanker', 'drone'];
/** The aircraft of a country by type (air.json) once the new models replace a part of the old ones. */
export function modernised(id, levels, data) {
  const row = data.air?.[id];
  const base = mastered(id, data);
  const total = data.countries.find((c) => c.id === id).aircraft ?? 0;
  const models = (row?.models ?? [['Caza sin desglose', 'light', total]]).map((model) => [...model]);
  for (const [branch, kinds] of [['fighters', ['stealth', 'stealth', 'stealth']], ['bombers', ['bomber', 'wing', 'wing']]]) {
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
  const some = models.filter(([, , n]) => n > 0);
  const kinds = {};
  for (const [, kind, n] of some) kinds[kind] = (kinds[kind] ?? 0) + n;
  return { ...row, kinds, models: some };
}
