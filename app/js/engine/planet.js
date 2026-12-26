// The CO2 of a campaign: what the country of the player and its conquests emit
// once new factories take the place of old ones and clean energy goes into them,
// next to the whole world. The figures are those of the World Bank; the rest,
// game rules. Pure.
import { R } from './params.js';
import { CLEANS } from './arsenal.js';
import { part, peopled } from './people.js';
import { arsenalOf, civilWorth, indexed, isWhole } from './world.js';

/**
 * Millions of tonnes a year: { own (what the player emits now), before (what the same land emitted in the
 * data), world, start (all the countries, now and in the data) }, and the parts, 0 to 1, { cut (what clean energy
 * takes away), renewed (of the industry of the country that is new) }. `known` is false without a figure of it.
 */
export function emissions(realm, data) {
  const { byId } = indexed(data);
  const { co2 = {}, world: start = 0 } = data.climate ?? {};
  const { you, lands } = realm;
  const of = (id) => co2[id] ?? 0;
  const share = (id) => lands[id]?.share ?? 0;
  const cut = CLEANS[arsenalOf(realm, data).clean];
  const gdp = peopled(realm, byId[you]).gdp ?? 0;
  const renewed = realm.civil > 0 ? Math.min(1, (realm.civil * 1e6 * civilWorth(realm, data)) / Math.max(1, gdp)) : 0;
  const home = of(you) * (1 - realm.lost) * part(realm, byId[you]) * (1 - (realm.ruin ?? 0)) * (1 - renewed * (1 - R.newDirt)) * (1 - cut);
  const taken = Object.keys(lands);
  // What is taken gets clean energy as it is integrated.
  const conquered = taken.reduce((sum, id) => sum + share(id) * of(id) * part(realm, byId[id]) * (1 - cut * lands[id].grown), 0);
  const before = of(you) + taken.reduce((sum, id) => sum + share(id) * of(id), 0);
  // The others copy some of the clean energy, and those with fewer people emit less.
  const spread = 1 - R.cleanSpread * cut;
  const missing = Object.keys(realm.gone).filter((id) => id !== you && !(lands[id] && isWhole(lands[id])))
    .reduce((sum, id) => sum + (1 - share(id)) * of(id) * (1 - part(realm, byId[id])), 0);
  const others = start - before + of(you) * realm.lost - missing;
  return { known: co2[you] !== undefined, own: home + conquered, before, start, world: home + conquered + others * spread, cut, renewed };
}
